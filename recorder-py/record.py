# SPDX-License-Identifier: GPL-2.0-or-later
"""Grava o tráfego do Albion Online em um arquivo .pcap para análise posterior.

Requer Npcap (https://npcap.com) e `pip install -r recorder-py/requirements.txt`.
Só LÊ pacotes (captura passiva) — não altera nem injeta nada no jogo.

Uso:
    python recorder-py/record.py --name SeuNick       # escolhe a interface automaticamente
    python recorder-py/record.py --iface "Wi-Fi"      # força uma interface
    python recorder-py/record.py --list               # lista interfaces
    python recorder-py/record.py --stdout             # modo do app: pcap contínuo na saída padrão
Ctrl+C para parar. O arquivo fica em captures/.

No modo --stdout (usado pelo app de gravação), os pacotes saem como um pcap contínuo na saída padrão
e o estado sai em stderr, uma linha JSON por evento prefixada com "ANG ". O processo termina quando
a entrada padrão fecha (o app fechou).
"""

import argparse
import datetime
import json
import os
import sys
import threading
import time

from scapy.all import AsyncSniffer, PcapWriter
from scapy.arch.windows import get_windows_if_list

ALBION_PORTS = (5055, 5056, 5058)
# Igual ao StatisticsAnalysisTool: portas do Photon + qualquer fragmento IP
# (fragmentos não-iniciais não têm cabeçalho UDP, então o filtro de porta não os pega).
# ExitLag leva os pacotes do jogo para os relays dele, sem criptografia, num embrulho próprio
# (packages/protocol/src/pcap.ts unwrapExitLag): pega pelos três primeiros campos do embrulho.
# O ExitLag também usa IPv6 para os relays (uma rota por IPv4 e outra por IPv6, ou só IPv6): o BPF
# não indexa udp[] em IPv6, então lá os campos são lidos a partir do cabeçalho IPv6 (40 + 8 bytes).
EXITLAG = "udp[12:2] = 0x0501 and udp[16:2] = 0x0502 and udp[20:2] = 0x0503"
EXITLAG6 = "ip6 and ip6[6] = 17 and ip6[52:2] = 0x0501 and ip6[56:2] = 0x0502 and ip6[60:2] = 0x0503"
SILENCE_SECONDS = 20
BPF_FILTER = "(udp and ({})) or (udp and {}) or ({}) or (ip[6:2] & 0x3fff != 0)".format(
    " or ".join(f"port {p}" for p in ALBION_PORTS), EXITLAG, EXITLAG6
)


def interfaces():
    out = []
    for i in get_windows_if_list():
        ips = [a for a in i.get("ips", []) if "." in a and not a.startswith(("127.", "169.254."))]
        if ips:
            out.append((i["name"], i["description"], ips))
    return out


def detect_interface(candidates, seconds=8, quiet=False):
    """Escuta todas as interfaces por alguns segundos e devolve a que tem tráfego do Albion."""
    if not quiet:
        print(f"Procurando tráfego do Albion por {seconds}s em {len(candidates)} interfaces (deixe o jogo aberto)...")
    counts = {}
    sniffers = []
    for name, _, _ in candidates:
        counts[name] = 0

        def bump(_pkt, n=name):
            counts[n] += 1

        s = AsyncSniffer(iface=name, filter=BPF_FILTER, prn=bump, store=False)
        try:
            s.start()
            sniffers.append(s)
        except Exception as error:  # interface sem suporte
            print(f"  ignorando {name}: {error}", file=sys.stderr)
    time.sleep(seconds)
    for s in sniffers:
        try:
            s.stop()
        except Exception:
            pass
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
    # O app fecha a entrada padrão ao sair: encerra junto, sem deixar processo órfão.
    threading.Thread(target=lambda: (sys.stdin.read(), os._exit(0)), daemon=True).start()
    writer = PcapWriter(sys.stdout.buffer, append=False, sync=True, linktype=1)
    lock = threading.Lock()
    last = [time.time()]

    def save(pkt):
        with lock:
            writer.write(pkt)
            last[0] = time.time()

    while True:
        iface = args.iface
        since = time.time()
        while not iface:
            status("searching", interfaces=len(candidates))
            iface = detect_interface(candidates, seconds=6, quiet=True)
            if not iface:
                status("noTraffic")
                time.sleep(search_pause(time.time() - since))
                candidates = interfaces()
        status("capturing", iface=iface)
        last[0] = time.time()
        sniffer = AsyncSniffer(iface=iface, filter=BPF_FILTER, prn=save, store=False)
        sniffer.start()
        # O jogo manda pacotes o tempo todo enquanto está conectado. Silêncio longo: o jogo fechou, a
        # placa caiu ou o tráfego mudou de caminho (VPN ligada, Wi-Fi trocado). Volta a procurar em
        # todas as placas. Com --iface fixo, fica nela.
        while args.iface or time.time() - last[0] < SILENCE_SECONDS:
            time.sleep(2)
        try:
            sniffer.stop()
        except Exception:
            pass
        candidates = interfaces()


def main():
    parser = argparse.ArgumentParser(description="Gravador de tráfego do Albion Online")
    parser.add_argument("--iface", help="nome da interface (veja --list)")
    parser.add_argument("--list", action="store_true", help="lista as interfaces e sai")
    parser.add_argument("--out", help="arquivo de saída (.pcap)")
    parser.add_argument("--name", help="seu nick no jogo (vai no nome do arquivo, para juntar as gravações da guild)")
    parser.add_argument("--stdout", action="store_true", help="modo do app: pcap contínuo na saída padrão")
    args = parser.parse_args()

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
    out = args.out or os.path.join("captures", f"luta-{who + '-' if who else ''}{stamp}.pcap")
    writer = PcapWriter(out, append=False, sync=True, linktype=1)
    stats = {"packets": 0}

    def save(pkt):
        writer.write(pkt)
        stats["packets"] += 1

    sniffer = AsyncSniffer(iface=iface, filter=BPF_FILTER, prn=save, store=False)
    sniffer.start()
    print(f"Gravando {iface} -> {out}  (Ctrl+C para parar)")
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
        sniffer.stop()
        writer.close()
    print(f"\nSalvo: {out} ({stats['packets']} pacotes)")
    print(f"Confira com:  pnpm ang validate {out}")
    print(f"Analise com:  pnpm ang analyze {out} <gravações dos outros jogadores...>")


if __name__ == "__main__":
    main()
