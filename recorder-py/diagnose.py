"""Diagnóstico de captura com ExitLag/NoPing/VPN.

Escuta todas as placas (inclusive a de loopback do Npcap) por alguns segundos, sem filtro de porta,
e conta o tráfego UDP por placa e por porta. Em cada pacote procura um cabeçalho Photon (o protocolo do
Albion) em qualquer deslocamento: se o jogo passa embrulhado por um túnel sem criptografia, ele aparece
aqui com o deslocamento do embrulho.

    python recorder-py/diagnose.py --seconds 20
"""

import argparse
import struct
import time
from collections import Counter, defaultdict

from scapy.all import IP, UDP, AsyncSniffer, IPv6, Raw, conf

ALBION_PORTS = {5055, 5056, 5058}


def photon_offset(payload: bytes, max_offset: int = 96):
    """Deslocamento onde começa um pacote Photon plausível, ou None.

    Cabeçalho: peerId u16, flags u8, nComandos u8, timestamp u32, challenge u32 (12 bytes).
    Cada comando: tipo u8 (1..12), canal u8, flags u8, reservado u8, tamanho u32 (inclui os 12 do
    cabeçalho do comando), seq u32. Aceita quando os tamanhos dos comandos fecham com o pacote.
    """
    for off in range(0, min(max_offset, len(payload) - 24) + 1):
        n = payload[off + 3]
        if not 1 <= n <= 40:
            continue
        pos = off + 12
        ok = True
        for _ in range(n):
            if pos + 12 > len(payload):
                ok = False
                break
            kind = payload[pos]
            size = struct.unpack_from(">I", payload, pos + 4)[0]
            if not 1 <= kind <= 12 or size < 12 or pos + size > len(payload):
                ok = False
                break
            pos += size
        if ok and pos == len(payload):
            return off
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--seconds", type=int, default=20)
    args = ap.parse_args()

    ifaces = [i for i in conf.ifaces.values() if getattr(i, "network_name", None)]
    stats = defaultdict(lambda: {"udp": 0, "ports": Counter(), "photon": Counter(), "albion": 0})

    def handler(name):
        def on(pkt):
            ip = pkt.getlayer(IP) or pkt.getlayer(IPv6)
            udp = pkt.getlayer(UDP)
            if not ip or not udp:
                return
            s = stats[name]
            s["udp"] += 1
            sport, dport = udp.sport, udp.dport
            if sport in ALBION_PORTS or dport in ALBION_PORTS:
                s["albion"] += 1
            remote = (ip.dst, dport) if dport < sport else (ip.src, sport)
            s["ports"][f"{remote[0]}:{remote[1]}"] += 1
            raw = bytes(udp.payload) if udp.payload else b""
            off = photon_offset(raw)
            if off is not None:
                s["photon"][(off, sport, dport)] += 1

        return on

    sniffers = []
    for i in ifaces:
        try:
            sn = AsyncSniffer(iface=i, filter="udp", prn=handler(i.name), store=False)
            sn.start()
            sniffers.append((i, sn))
        except Exception as error:
            print(f"ignorando {i.name}: {error}")
    print(f"Escutando {len(sniffers)} placas por {args.seconds}s...")
    time.sleep(args.seconds)
    for _, sn in sniffers:
        try:
            sn.stop()
        except Exception:
            pass

    for i, _ in sniffers:
        s = stats.get(i.name)
        if not s:
            continue
        print(f"\n== {i.name} ({i.description})  udp={s['udp']}  portas_albion={s['albion']}")
        for remote, c in s["ports"].most_common(6):
            print(f"   {c:6d}  {remote}")
        for (off, sp, dp), c in s["photon"].most_common(6):
            print(f"   photon: {c:6d} pacotes  deslocamento={off}  {sp}->{dp}")


if __name__ == "__main__":
    main()
