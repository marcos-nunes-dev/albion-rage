# SPDX-License-Identifier: GPL-2.0-or-later
"""Testes do helper de captura sem placa nem Npcap: python recorder-py/test_record.py

O modo do app (--stdout) lido de um pcap (--from-file) passa pelo mesmo escritor da captura ao vivo:
a saída tem de ser byte a byte o que o escritor antigo (scapy PcapWriter, pacote dissecado, sync)
gravava. Opcional: RECORD_PCAP=<captura real> confere também uma captura do app e mede o custo.
"""

import io
import os
import subprocess
import sys
import tempfile
import time
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import record  # noqa: E402
from scapy.layers.inet import IP, UDP, fragment  # noqa: E402
from scapy.layers.inet6 import IPv6  # noqa: E402
from scapy.layers.l2 import Ether  # noqa: E402
from scapy.packet import Raw  # noqa: E402
from scapy.utils import PcapWriter, RawPcapReader  # noqa: E402


def old_writer(path):
    """O que o helper até 0.9.8 gravava para os mesmos pacotes: Ether dissecado + PcapWriter(sync)."""
    out = io.BytesIO()
    w = PcapWriter(out, append=False, sync=True, linktype=1)
    for data, meta in RawPcapReader(path):
        p = Ether(data)
        p.time = meta.sec + meta.usec / 1e6
        w.write(p)
    return out.getvalue()


def new_stream(path):
    """O modo do app lendo o pcap: o pcap contínuo que sai em stdout."""
    run = subprocess.run(
        [sys.executable, os.path.join(HERE, "record.py"), "--stdout", "--from-file", path],
        stdin=subprocess.DEVNULL,
        capture_output=True,
        timeout=600,
    )
    assert run.returncode == 0, run.stderr.decode("utf8", "replace")
    assert b'"event": "capturing"' in run.stderr
    return run.stdout


def sample_pcap():
    """Pacotes do jogo (portas do Photon), fragmentos IP, embrulho do ExitLag em IPv4 e IPv6."""
    exitlag = bytes([1, 40, 0, 0, 5, 1, 1, 9, 5, 2, 1, 1, 5, 3, 16]) + bytes(16) + b"x" * 20
    pkts = [
        Ether() / IP(src="10.0.0.2", dst="5.188.125.1") / UDP(sport=50000, dport=5056) / Raw(b"\xf3" * 60),
        Ether() / IP(src="5.188.125.1", dst="10.0.0.2") / UDP(sport=5056, dport=50000) / Raw(b"\x00" * 1200),
        *[Ether() / f for f in fragment(IP(src="5.188.125.1", dst="10.0.0.2") / UDP(sport=5056, dport=50000) / Raw(b"\x01" * 3000), fragsize=1400)],
        Ether() / IP(src="10.0.0.2", dst="1.2.3.4") / UDP(sport=61744, dport=29634) / Raw(exitlag),
        Ether() / IPv6(src="fe80::1", dst="2001:db8::1") / UDP(sport=61745, dport=41494) / Raw(exitlag),
    ]
    f = tempfile.NamedTemporaryFile(suffix=".pcap", delete=False)
    f.close()
    w = PcapWriter(f.name, append=False, sync=True, linktype=1)
    for i, p in enumerate(pkts):
        p.time = 1_765_000_000 + i * 0.123457
        w.write(p)
    w.close()
    return f.name, len(pkts)


class HelperOutput(unittest.TestCase):
    def test_same_bytes_as_the_old_writer(self):
        path, n = sample_pcap()
        out = new_stream(path)
        self.assertEqual(out, old_writer(path))
        self.assertEqual(sum(1 for _ in RawPcapReader(io.BytesIO(out))), n)

    def test_buffer_flushes_on_size_and_time(self):
        sink = io.BytesIO()
        out = record.PcapOut(sink)
        self.assertEqual(len(sink.getvalue()), 24)  # the header goes at once
        out.write(1.5, b"a" * 100)
        self.assertEqual(len(sink.getvalue()), 24)  # buffered
        time.sleep(record.FLUSH_SECONDS + 0.02)
        out.tick()
        self.assertEqual(len(sink.getvalue()), 24 + 16 + 100)
        for _ in range(700):
            out.write(2.0, b"b" * 100)
        self.assertGreaterEqual(len(sink.getvalue()), record.FLUSH_BYTES)

    def test_raw_ip_adapters_come_out_as_ethernet(self):
        """Placa de túnel (Cloudflare WARP: IP puro, sem Ethernet): o stream segue Ethernet, IPv4 e IPv6."""
        ips = [
            IP(src="172.16.0.2", dst="85.234.70.71") / UDP(sport=50000, dport=5056) / Raw(b"\xf3" * 60),
            IPv6(src="2606:4700::1", dst="2001:db8::1") / UDP(sport=50001, dport=5056) / Raw(b"\x00" * 40),
        ]
        for linktype, prefix in ((101, b""), (12, b""), (108, b"\x00\x00\x00\x02")):
            f = tempfile.NamedTemporaryFile(suffix=".pcap", delete=False)
            f.close()
            w = PcapWriter(f.name, append=False, sync=True, linktype=linktype)
            for p in ips:
                w.write(prefix + bytes(p))
            w.close()
            frames = [data for data, _ in RawPcapReader(io.BytesIO(new_stream(f.name)))]
            self.assertEqual([Ether(d)[UDP].dport for d in frames], [5056, 5056], linktype)
            self.assertEqual([Ether(d).type for d in frames], [0x0800, 0x86DD], linktype)
            self.assertEqual(frames[0][14:], bytes(ips[0]), linktype)

    @unittest.skipUnless(os.environ.get("RECORD_PCAP"), "RECORD_PCAP=<captura real> para conferir uma captura do app")
    def test_a_real_capture(self):
        path = os.environ["RECORD_PCAP"]
        t = time.process_time()
        out = new_stream(path)
        n = sum(1 for _ in RawPcapReader(io.BytesIO(out)))
        with open(path, "rb") as f:
            original = f.read()
        # the app's journal of the old helper's stream: the same bytes come out again
        self.assertEqual(out, original)
        print(f"\n  {n} pacotes; processo filho mede o custo: {(time.process_time() - t):.2f} s CPU aqui")


if __name__ == "__main__":
    unittest.main(verbosity=2)
