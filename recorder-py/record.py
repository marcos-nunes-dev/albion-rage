"""Grava o tráfego do Albion Online em um arquivo .pcap para análise posterior.

Requer Npcap (https://npcap.com) e `pip install -r recorder-py/requirements.txt`.
Só LÊ pacotes (captura passiva) — não altera nem injeta nada no jogo.

Uso:
    python recorder-py/record.py                      # escolhe a interface automaticamente
    python recorder-py/record.py --iface "Wi-Fi"      # força uma interface
    python recorder-py/record.py --list               # lista interfaces
Ctrl+C para parar. O arquivo fica em captures/.
"""

import argparse
import datetime
import os
import sys
import time

from scapy.all import AsyncSniffer, PcapWriter
from scapy.arch.windows import get_windows_if_list

ALBION_PORTS = (5055, 5056, 5058)
# Igual ao StatisticsAnalysisTool: portas do Photon + qualquer fragmento IP
# (fragmentos não-iniciais não têm cabeçalho UDP, então o filtro de porta não os pega).
BPF_FILTER = "(udp and ({})) or (ip[6:2] & 0x3fff != 0)".format(
    " or ".join(f"port {p}" for p in ALBION_PORTS)
)


def interfaces():
    out = []
    for i in get_windows_if_list():
        ips = [a for a in i.get("ips", []) if "." in a and not a.startswith(("127.", "169.254."))]
        if ips:
            out.append((i["name"], i["description"], ips))
    return out


def detect_interface(candidates, seconds=8):
    """Escuta todas as interfaces por alguns segundos e devolve a que tem tráfego do Albion."""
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
            print(f"  ignorando {name}: {error}")
    time.sleep(seconds)
    for s in sniffers:
        try:
            s.stop()
        except Exception:
            pass
    best = max(counts, key=counts.get)
    return best if counts[best] > 0 else None


def main():
    parser = argparse.ArgumentParser(description="Gravador de tráfego do Albion Online")
    parser.add_argument("--iface", help="nome da interface (veja --list)")
    parser.add_argument("--list", action="store_true", help="lista as interfaces e sai")
    parser.add_argument("--out", help="arquivo de saída (.pcap)")
    args = parser.parse_args()

    candidates = interfaces()
    if args.list:
        for name, desc, ips in candidates:
            print(f"{name:40} {desc:50} {', '.join(ips)}")
        return

    iface = args.iface or detect_interface(candidates)
    if not iface:
        print("Nenhum tráfego do Albion encontrado. Abra o jogo (logado) ou use --iface.")
        sys.exit(1)

    os.makedirs("captures", exist_ok=True)
    out = args.out or os.path.join("captures", datetime.datetime.now().strftime("luta-%Y%m%d-%H%M%S.pcap"))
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
        while True:
            time.sleep(5)
            print(f"  {stats['packets']} pacotes", end="\r", flush=True)
    except KeyboardInterrupt:
        pass
    finally:
        sniffer.stop()
        writer.close()
    print(f"\nSalvo: {out} ({stats['packets']} pacotes)")
    print(f"Analise com: pnpm ang analyze {out}")


if __name__ == "__main__":
    main()
