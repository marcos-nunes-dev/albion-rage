# SPDX-License-Identifier: GPL-2.0-or-later
"""Diagnóstico de captura com ExitLag/NoPing/VPN.

Escuta todas as placas (inclusive a de loopback do Npcap) por alguns segundos, sem filtro de porta,
e conta o tráfego UDP por placa: o jogo direto (portas do Photon), o embrulho do ExitLag (IPv4 e IPv6,
packages/protocol/src/pcap.ts unwrapExitLag) e pacotes Photon em qualquer deslocamento (túneis sem
criptografia de outros programas). Termina com um veredito e grava um relatório na Área de Trabalho
para o jogador mandar. Empacotado sozinho (build-diagnose.ps1): roda com dois cliques, só pede o Npcap.

    python recorder-py/diagnose.py --seconds 30
"""

import argparse
import os
import struct
import subprocess
import sys
import time
from collections import Counter, defaultdict

from scapy.all import IP, UDP, AsyncSniffer, IPv6, conf

ALBION_PORTS = {5055, 5056, 5058}
TOOLS = ("exitlag", "noping", "wtfast", "gearup", "mudfish", "nordvpn", "protonvpn", "wireguard", "openvpn", "albion-online", "albion rage")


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


def is_exitlag(b: bytes) -> bool:
    return len(b) > 31 and b[0] == 1 and b[3] == 0 and b[4:6] == b"\x05\x01" and b[8:10] == b"\x05\x02" and b[12:15] == b"\x05\x03\x10"


def running_tools():
    try:
        out = subprocess.run(["tasklist", "/FO", "CSV", "/NH"], capture_output=True, text=True, creationflags=0x08000000).stdout
    except Exception as error:
        return [f"(não deu para listar: {error})"]
    names = sorted({line.split('","')[0].strip('"') for line in out.splitlines() if line})
    return [n for n in names if any(t in n.lower() for t in TOOLS)]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--seconds", type=int, default=30)
    args = ap.parse_args()
    lines = []

    def say(text=""):
        print(text)
        lines.append(text)

    say("Albion Rage: diagnóstico de captura")
    say(time.strftime("%Y-%m-%d %H:%M:%S"))
    tools = running_tools()
    say("Programas abertos: " + (", ".join(tools) or "nenhum dos conhecidos"))
    game_open = any("albion-online" in t.lower() for t in tools)

    ifaces = [i for i in conf.ifaces.values() if getattr(i, "network_name", None)]
    stats = defaultdict(lambda: {"udp": 0, "albion": 0, "x4": 0, "x6": 0, "photon": Counter(), "other": Counter(), "sample": {}})

    def handler(name):
        def on(pkt):
            ip = pkt.getlayer(IP) or pkt.getlayer(IPv6)
            udp = pkt.getlayer(UDP)
            if not ip or not udp:
                return
            s = stats[name]
            s["udp"] += 1
            sport, dport = udp.sport, udp.dport
            raw = bytes(udp.payload) if udp.payload else b""
            if sport in ALBION_PORTS or dport in ALBION_PORTS:
                s["albion"] += 1
                return
            if is_exitlag(raw):
                s["x6" if pkt.haslayer(IPv6) else "x4"] += 1
                return
            off = photon_offset(raw)
            if off is not None:
                s["photon"][(off, sport, dport)] += 1
            if sport in (53, 137, 138, 1900, 5353, 5355) or dport in (53, 137, 138, 1900, 5353, 5355):
                return
            remote = f"{ip.dst}:{dport}" if dport < sport else f"{ip.src}:{sport}"
            s["other"][remote] += 1
            s["sample"].setdefault(remote, raw[:32].hex())

        return on

    sniffers = []
    for i in ifaces:
        try:
            sn = AsyncSniffer(iface=i, filter="udp", prn=handler(i.name), store=False)
            sn.start()
            sniffers.append((i, sn))
        except Exception as error:
            say(f"ignorando {i.name}: {error}")
    if not sniffers:
        say("\nNão deu para escutar nenhuma placa: o Npcap está instalado? (o instalador do Albion Rage instala)")
    print(f"\nEscutando {len(sniffers)} placas por {args.seconds}s. Fique andando no jogo...")
    time.sleep(args.seconds)
    for _, sn in sniffers:
        try:
            sn.stop()
        except Exception:
            pass

    total = Counter()
    for i, _ in sniffers:
        s = stats.get(i.name)
        if not s or not s["udp"]:
            continue
        total.update({k: s[k] for k in ("albion", "x4", "x6")})
        total["photon"] += sum(s["photon"].values())
        say(f"\n== {i.name} ({i.description})  udp={s['udp']}  jogo_direto={s['albion']}  exitlag_ipv4={s['x4']}  exitlag_ipv6={s['x6']}")
        for (off, sp, dp), c in s["photon"].most_common(4):
            say(f"   photon em túnel: {c} pacotes, deslocamento {off}, portas {sp}->{dp}")
        for remote, c in s["other"].most_common(5):
            say(f"   {c:6d}  {remote}  {s['sample'][remote]}")

    say("\n=== Resultado ===")
    if not game_open:
        say("O Albion não está aberto. Abra o jogo, entre no personagem e rode de novo.")
    elif total["albion"]:
        say("O jogo está indo DIRETO, sem passar pelo ExitLag (rota desligada, ou o jogo foi aberto antes de ativar).")
        say("O Albion Rage grava normalmente assim.")
    elif total["x4"] or total["x6"]:
        via = " e ".join(v for v, k in (("IPv4", "x4"), ("IPv6", "x6")) if total[k])
        say(f"O jogo passa pelo ExitLag ({via}). O Albion Rage grava assim desde a versão 0.7.1: confira a versão do app.")
    elif total["photon"]:
        say("O jogo passa por um túnel sem criptografia que o app ainda não conhece: mande este arquivo.")
    else:
        say("Nenhum tráfego do jogo visível (túnel criptografado ou programa desconhecido): mande este arquivo.")

    desktop = os.path.join(os.path.expanduser("~"), "Desktop")
    out = os.path.join(desktop if os.path.isdir(desktop) else os.getcwd(), "albion-rage-diagnostico.txt")
    with open(out, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    print(f"\nRelatório salvo em: {out}")
    if getattr(sys, "frozen", False):
        input("\nAperte Enter para fechar.")


if __name__ == "__main__":
    main()
