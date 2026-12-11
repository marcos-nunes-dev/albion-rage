# SPDX-License-Identifier: GPL-2.0-or-later
"""Grava o tráfego do Albion Online em um arquivo .pcap para análise posterior.

Requer Npcap (https://npcap.com) e `pip install -r recorder-py/requirements.txt`.
Só LÊ pacotes (captura passiva) — não altera nem injeta nada no jogo.

Uso:
    python recorder-py/record.py --name SeuNick       # escolhe a interface automaticamente
    python recorder-py/record.py --iface "Wi-Fi"      # força uma interface
    python recorder-py/record.py --list               # lista interfaces
    python recorder-py/record.py --stdout             # modo do app: pcap contínuo na saída padrão
    python recorder-py/record.py --stdout --from-file captura.pcap   # o mesmo, lendo um pcap (teste)
Ctrl+C para parar. O arquivo fica em captures/.

No modo --stdout (usado pelo app de gravação), os pacotes saem como um pcap contínuo na saída padrão
e o estado sai em stderr, uma linha JSON por evento prefixada com "ANG ". O processo termina quando
a entrada padrão fecha (o app fechou).

Os pacotes não são dissecados: o socket de captura do scapy (libpcap/Npcap) entrega os bytes crus e eles
vão direto para o pcap, com buffer (descarregado a cada ~100 ms ou 64 KB). Dissecar cada pacote no scapy
e gravar com flush por pacote custava ~370 µs por pacote; cru, ~2 µs.
"""

import argparse
import datetime
import json
import os
import struct
import sys
import threading
import time

import logging

# Import enxuto: só a captura do scapy (não scapy.all, que carrega todas as camadas)
from scapy.arch.windows import get_windows_if_list
from scapy.config import conf

# Sem as camadas carregadas, o socket avisa que não sabe dissecar o tipo de enlace a cada placa aberta:
# não disseca nada mesmo (bytes crus), então o aviso só sujaria o stderr que o app lê.
logging.getLogger("scapy.runtime").setLevel(logging.ERROR)

ALBION_PORTS = (5055, 5056, 5058)
# Portas do Photon + fragmento IP de UDP (fragmentos não-iniciais não têm cabeçalho UDP, então o filtro
# de porta não os pega; os de TCP e outros protocolos, de qualquer app, ficam de fora).
# ExitLag leva os pacotes do jogo para os relays dele, sem criptografia, num embrulho próprio
# (packages/protocol/src/pcap.ts unwrapExitLag): pega pelos três primeiros campos do embrulho.
# O ExitLag também usa IPv6 para os relays (uma rota por IPv4 e outra por IPv6, ou só IPv6): o BPF
# não indexa udp[] em IPv6, então lá os campos são lidos a partir do cabeçalho IPv6 (40 + 8 bytes).
EXITLAG = "udp[12:2] = 0x0501 and udp[16:2] = 0x0502 and udp[20:2] = 0x0503"
EXITLAG6 = "ip6 and ip6[6] = 17 and ip6[52:2] = 0x0501 and ip6[56:2] = 0x0502 and ip6[60:2] = 0x0503"
SILENCE_SECONDS = 20
BPF_FILTER = "(udp and ({})) or (udp and {}) or ({}) or (ip[9] = 17 and ip[6:2] & 0x3fff != 0)".format(
    " or ".join(f"port {p}" for p in ALBION_PORTS), EXITLAG, EXITLAG6
)

# O pcap que sai: o mesmo cabeçalho do PcapWriter do scapy (microssegundos, snaplen 65535, Ethernet).
LINKTYPE_ETHERNET = 1
# Placas sem Ethernet entregam o IP puro: o túnel do Cloudflare WARP (DLT_RAW, 12 no Npcap) e outras
# placas de VPN. O stream é um pcap só, marcado Ethernet, e a placa pode mudar no meio da gravação: cada
# pacote dessas placas ganha um cabeçalho Ethernet falso (MACs zerados, tipo pela versão do IP).
RAW_IP_LINKTYPES = (12, 14, 101, 228, 229)
LOOPBACK_LINKTYPES = (0, 108)
ETHER_IPV4 = bytes(12) + b"\x08\x00"
ETHER_IPV6 = bytes(12) + b"\x86\xdd"
PCAP_HEADER = struct.pack("<IHHiIII", 0xA1B2C3D4, 2, 4, 0, 0, 65535, LINKTYPE_ETHERNET)
FLUSH_SECONDS = 0.1
FLUSH_BYTES = 64 * 1024


def as_ethernet(linktype):
    """Função que leva um pacote da placa ao formato Ethernet do pcap que sai, ou None se já é Ethernet."""
    if linktype in RAW_IP_LINKTYPES:
        skip = 0
    elif linktype in LOOPBACK_LINKTYPES:  # loopback: 4 bytes de família antes do IP
        skip = 4
    else:
        return None

    def wrap(data):
        if len(data) <= skip:
            return data
        return (ETHER_IPV6 if data[skip] >> 4 == 6 else ETHER_IPV4) + data[skip:]

    return wrap


class PcapOut:
    """Escreve registros pcap num arquivo binário, com buffer: um flush a cada ~100 ms ou 64 KB."""

    def __init__(self, out):
        self.out = out
        self.buf = bytearray(PCAP_HEADER)
        self.flushed = time.monotonic()
        self.lock = threading.Lock()
        self.flush()

    def write(self, ts, data):
        sec = int(ts)
        usec = int(round((ts - sec) * 1e6))
        if usec >= 1000000:
            sec, usec = sec + 1, usec - 1000000
        with self.lock:
            self.buf += struct.pack("<IIII", sec, usec, len(data), len(data))
            self.buf += data
            if len(self.buf) >= FLUSH_BYTES:
                self._flush()

    def tick(self):
        """Chamado no laço da captura (a cada pacote ou a cada 100 ms sem pacote)."""
        if self.buf and time.monotonic() - self.flushed >= FLUSH_SECONDS:
            self.flush()

    def flush(self):
        with self.lock:
            self._flush()

    def _flush(self):
        if self.buf:
            self.out.write(self.buf)
            self.buf = bytearray()
        self.out.flush()
        self.flushed = time.monotonic()


def frames_live(iface, keep_going):
    """Bytes crus de cada pacote da placa (BPF aplicado no driver), sem dissecar: (ts, bytes).
    Entrega (None, None) a cada ~100 ms sem pacote, para o laço poder checar silêncio e descarregar."""
    sock = conf.L2listen(iface=iface, filter=BPF_FILTER)
    try:
        wrap = as_ethernet(sock.pcap_fd.datalink())
    except Exception:  # sem o tipo de enlace: Ethernet, como antes
        wrap = None
    try:
        while keep_going():
            _, data, ts = sock.recv_raw()
            if data is None:
                yield None, None
            else:
                yield ts, wrap(data) if wrap else data
    finally:
        sock.close()


def frames_file(path):
    """Os pacotes de um pcap gravado (teste offline do mesmo caminho de saída)."""
    from scapy.utils import RawPcapReader

    reader = RawPcapReader(path)
    wrap = as_ethernet(reader.linktype)
    for data, meta in reader:
        yield meta.sec + meta.usec / 1e6, wrap(data) if wrap else data


# Descrições das placas ligadas (com algum endereço), da última listagem: o Diagnóstico do app procura
# VPNs nelas. Antes o app rodava cinco `reg query` escondidos para saber o mesmo.
ADAPTERS_UP = []


def interfaces():
    global ADAPTERS_UP
    out = []
    up = []
    for i in get_windows_if_list():
        every = [a for a in i.get("ips", []) if not a.startswith(("127.", "169.254.", "fe80", "::1"))]
        if every:
            up.append(i.get("description") or i["name"])
        ips = [a for a in every if "." in a]
        if ips:
            out.append((i["name"], i["description"], ips))
    ADAPTERS_UP = up
    return out


_adapters_sent = None


def report_adapters():
    """Modo do app: as placas ligadas, uma linha quando mudam."""
    global _adapters_sent
    if ADAPTERS_UP != _adapters_sent:
        _adapters_sent = list(ADAPTERS_UP)
        status("adapters", list=_adapters_sent)


def detect_interface(candidates, seconds=8, quiet=False):
    """Escuta todas as interfaces por alguns segundos e devolve a que tem tráfego do Albion."""
    if not quiet:
        print(f"Procurando tráfego do Albion por {seconds}s em {len(candidates)} interfaces (deixe o jogo aberto)...")
    counts = {}
    deadline = time.monotonic() + seconds

    def count(name):
        try:
            for _, data in frames_live(name, lambda: time.monotonic() < deadline):
                if data is not None:
                    counts[name] += 1
        except Exception as error:  # interface sem suporte
            print(f"  ignorando {name}: {error}", file=sys.stderr)

    threads = []
    for name, _, _ in candidates:
        counts[name] = 0
        t = threading.Thread(target=count, args=(name,), daemon=True)
        t.start()
        threads.append(t)
    for t in threads:
        t.join(seconds + 2)
    if not counts:
        return None
    best = max(counts, key=counts.get)
    return best if counts[best] > 0 else None


# Sem tráfego do jogo (jogo fechado), a procura escuta todas as placas por alguns segundos: a cada ~10 s
# nos primeiros minutos, depois a cada minuto (dois na bateria). Antes procurava a cada 10 s para sempre.
SEARCH_FAST_SECONDS = 5 * 60
SEARCH_PAUSE = 4
SEARCH_PAUSE_SLOW = 60 - 6
SEARCH_PAUSE_BATTERY = 120 - 6


def on_battery():
    """Notebook na bateria (Windows: GetSystemPowerStatus); em dúvida, não."""
    try:
        import ctypes

        class PowerStatus(ctypes.Structure):
            _fields_ = [
                ("ACLineStatus", ctypes.c_ubyte),
                ("BatteryFlag", ctypes.c_ubyte),
                ("BatteryLifePercent", ctypes.c_ubyte),
                ("SystemStatusFlag", ctypes.c_ubyte),
                ("BatteryLifeTime", ctypes.c_ulong),
                ("BatteryFullLifeTime", ctypes.c_ulong),
            ]

        ps = PowerStatus()
        return bool(ctypes.windll.kernel32.GetSystemPowerStatus(ctypes.byref(ps))) and ps.ACLineStatus == 0
    except Exception:
        return False


def search_pause(searching_for):
    """Quanto esperar entre duas procuras, pelo tempo que já se procura sem achar."""
    if searching_for < SEARCH_FAST_SECONDS:
        return SEARCH_PAUSE
    return SEARCH_PAUSE_BATTERY if on_battery() else SEARCH_PAUSE_SLOW


def status(event, **fields):
    """Linha de estado para o app (modo --stdout)."""
    print("ANG " + json.dumps({"event": event, **fields}), file=sys.stderr, flush=True)


def run_stdout(args, candidates):
    """Modo do app: espera o jogo aparecer, grava em pcap contínuo na saída padrão."""
    out = PcapOut(sys.stdout.buffer)
    if args.from_file:
        status("capturing", iface=os.path.basename(args.from_file))
        for ts, data in frames_file(args.from_file):
            out.write(ts, data)
        out.flush()
        return

    # O app fecha a entrada padrão ao sair: encerra junto, sem deixar processo órfão.
    threading.Thread(target=lambda: (sys.stdin.read(), os._exit(0)), daemon=True).start()
    while True:
        report_adapters()
        iface = args.iface
        since = time.time()
        while not iface:
            status("searching", interfaces=len(candidates))
            iface = detect_interface(candidates, seconds=6, quiet=True)
            if not iface:
                status("noTraffic")
                time.sleep(search_pause(time.time() - since))
                candidates = interfaces()
                report_adapters()
        status("capturing", iface=iface)
        last = time.time()
        # O jogo manda pacotes o tempo todo enquanto está conectado. Silêncio longo: o jogo fechou, a
        # placa caiu ou o tráfego mudou de caminho (VPN ligada, Wi-Fi trocado). Volta a procurar em
        # todas as placas. Com --iface fixo, fica nela.
        try:
            for ts, data in frames_live(iface, lambda: args.iface or time.time() - last < SILENCE_SECONDS):
                if data is not None:
                    out.write(ts, data)
                    last = time.time()
                out.tick()
        except OSError as error:  # a placa sumiu (adaptador desligado, VPN desconectada)
            status("searching", error=str(error))
            time.sleep(SEARCH_PAUSE)
        out.flush()
        candidates = interfaces()


def main():
    parser = argparse.ArgumentParser(description="Gravador de tráfego do Albion Online")
    parser.add_argument("--iface", help="nome da interface (veja --list)")
    parser.add_argument("--list", action="store_true", help="lista as interfaces e sai")
    parser.add_argument("--out", help="arquivo de saída (.pcap)")
    parser.add_argument("--name", help="seu nick no jogo (vai no nome do arquivo, para juntar as gravações da guild)")
    parser.add_argument("--stdout", action="store_true", help="modo do app: pcap contínuo na saída padrão")
    parser.add_argument("--from-file", help="com --stdout: lê os pacotes de um pcap em vez da placa (teste)")
    args = parser.parse_args()

    if args.stdout and args.from_file:
        run_stdout(args, [])
        return
    try:
        candidates = interfaces()
    except Exception as error:  # Npcap ausente ou sem permissão
        if args.stdout:
            status("noCapture", error=str(error))
            sys.exit(2)
        raise
    if args.stdout:
        run_stdout(args, candidates)
        return
    if args.list:
        for name, desc, ips in candidates:
            print(f"{name:40} {desc:50} {', '.join(ips)}")
        return

    iface = args.iface or detect_interface(candidates)
    if not iface:
        print("Nenhum tráfego do Albion encontrado.")
        print("  - Abra o jogo e entre no personagem antes de iniciar o gravador.")
        print("  - Se usa ExitLag, NoPing, WTFast ou VPN, desligue para o teste (o tráfego passa por um túnel).")
        print('  - Ou escolha a placa manualmente: --list e depois --iface "Nome".')
        sys.exit(1)

    os.makedirs("captures", exist_ok=True)
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    who = "".join(c for c in (args.name or "") if c.isalnum() or c in "-_")
    out_path = args.out or os.path.join("captures", f"luta-{who + '-' if who else ''}{stamp}.pcap")
    stats = {"packets": 0}
    stop = threading.Event()

    def record():
        with open(out_path, "wb") as f:
            out = PcapOut(f)
            for ts, data in frames_live(iface, lambda: not stop.is_set()):
                if data is not None:
                    out.write(ts, data)
                    stats["packets"] += 1
                out.tick()
            out.flush()

    worker = threading.Thread(target=record, daemon=True)
    worker.start()
    print(f"Gravando {iface} -> {out_path}  (Ctrl+C para parar)")
    print("Dica: comece a gravar ANTES de entrar no mapa da luta, para capturar quem é quem.")
    try:
        idle = 0
        last = 0
        while True:
            time.sleep(5)
            print(f"  {stats['packets']} pacotes", end="\r", flush=True)
            idle = idle + 5 if stats["packets"] == last else 0
            last = stats["packets"]
            if idle == 30:
                print("\n  Atenção: nenhum pacote do Albion há 30 s (jogo fechado? ExitLag/VPN ativo?)")
    except KeyboardInterrupt:
        pass
    finally:
        stop.set()
        worker.join(2)
    print(f"\nSalvo: {out_path} ({stats['packets']} pacotes)")
    print(f"Confira com:  pnpm ang validate {out_path}")
    print(f"Analise com:  pnpm ang analyze {out_path} <gravações dos outros jogadores...>")


if __name__ == "__main__":
    main()
