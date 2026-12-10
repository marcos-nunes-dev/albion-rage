import { createGzip, gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import {
  deserialize,
  type EventData,
  eventData,
  eventMessage,
  P,
  PcapStream,
  PcapWriter,
  PhotonPacketBuilder,
  PhotonParser,
  Reader,
  readAlbionUdp,
} from '../src'

describe('protocol18', () => {
  it('decodes the encoder output', () => {
    const msg = eventMessage(6, {
      0: P.int(-12345),
      1: P.long(9007199254740000),
      2: P.float(-512.5),
      3: P.str('Ação ✓'),
      4: P.floats([1.5, -2.25]),
      5: P.ints([0, -1, 300000]),
      6: P.shorts([-2, 7]),
      7: P.strings(['a', '']),
      8: P.bytes([1, 255]),
      9: P.byte(200),
    })
    const { parameters: p } = eventData(new Reader(msg, 2))
    expect(p[252]).toBe(6)
    expect(p[0]).toBe(-12345)
    expect(p[1]).toBe(9007199254740000)
    expect(p[2]).toBe(-512.5)
    expect(p[3]).toBe('Ação ✓')
    expect(p[4]).toEqual([1.5, -2.25])
    expect(p[5]).toEqual([0, -1, 300000])
    expect(p[6]).toEqual([-2, 7])
    expect(p[7]).toEqual(['a', ''])
    expect([...(p[8] as Buffer)]).toEqual([1, 255])
    expect(p[9]).toBe(200)
  })

  it('handles zero / short-form types', () => {
    // Int1Negative(12) 5, BooleanTrue(28), ShortZero(29), Int2(13) 0x0102 LE
    const r = new Reader(Buffer.from([12, 5, 28, 29, 13, 0x02, 0x01]))
    expect(deserialize(r)).toBe(-5)
    expect(deserialize(r)).toBe(true)
    expect(deserialize(r)).toBe(0)
    expect(deserialize(r)).toBe(0x0102)
  })
})

describe('photon parser', () => {
  it('reassembles fragmented reliable commands', () => {
    const msg = eventMessage(29, { 0: P.int(7), 1: P.str('x'.repeat(300)) })
    const packets = new PhotonPacketBuilder().packets(msg, { fragmentSize: 64 })
    expect(packets.length).toBeGreaterThan(3)

    const seen: EventData[] = []
    const parser = new PhotonParser({ onEvent: (ev) => seen.push(ev) })
    for (const p of packets.reverse()) parser.handlePayload(p, { ts: 0 })

    expect(seen).toHaveLength(1)
    expect(seen[0]?.parameters[1]).toHaveLength(300)
    expect(parser.stats.fragmentsCompleted).toBe(1)
  })

  it('skips reliable commands resent on the same connection', () => {
    const [packet] = new PhotonPacketBuilder().packets(eventMessage(6, { 0: P.int(1) }))
    const seen: EventData[] = []
    const parser = new PhotonParser({ onEvent: (ev) => seen.push(ev) })
    parser.handlePayload(packet as Buffer, { ts: 0, connection: 'a' })
    parser.handlePayload(packet as Buffer, { ts: 10, connection: 'a' })
    expect(seen).toHaveLength(1)
    expect(parser.stats.retransmissions).toBe(1)

    // Same sequence number on another connection (new server, or a second interface) is new data.
    parser.handlePayload(packet as Buffer, { ts: 20, connection: 'b' })
    expect(seen).toHaveLength(2)
  })
})

describe('pcap stream', () => {
  it('yields the same datagrams as the file reader, whatever the chunk sizes', () => {
    const pcap = new PcapWriter()
    for (let i = 0; i < 50; i++) pcap.udp(1_700_000_000_000 + i * 7, Buffer.alloc(20 + (i % 9) * 300, i))
    const file = pcap.toBuffer()
    const expected = [...readAlbionUdp(file)].map((d) => [d.ts, d.payload.length, d.payload[0]])
    const stream = new PcapStream()
    const got: unknown[] = []
    // the whole records of each push, after the header: the file again (a journal can cut it anywhere)
    const records: Buffer[] = []
    for (let offset = 0, size = 1; offset < file.length; offset += size, size = (size * 7) % 97 || 3) {
      for (const d of stream.push(file.subarray(offset, offset + size))) got.push([d.ts, d.payload.length, d.payload[0]])
      records.push(Buffer.from(stream.complete))
    }
    expect(expected).toHaveLength(50)
    expect(got).toEqual(expected)
    expect(Buffer.concat([stream.fileHeader as Buffer, ...records]).equals(file)).toBe(true)
    // any later push starts a valid file too
    const tail = Buffer.concat([stream.fileHeader as Buffer, ...records.slice(records.length >> 1)])
    expect([...readAlbionUdp(tail)].length).toBeGreaterThan(10)
  })
})

describe('gzipped capture journal', () => {
  it('reads a .pcap.gz like the .pcap, and a gzip cut short up to where it stops', async () => {
    const pcap = new PcapWriter()
    for (let i = 0; i < 400; i++) pcap.udp(1_700_000_000_000 + i, Buffer.alloc(200, i % 251))
    const file = pcap.toBuffer()
    const plain = [...readAlbionUdp(file)].map((d) => d.ts)
    expect([...readAlbionUdp(gzipSync(file, { level: 1 }))].map((d) => d.ts)).toEqual(plain)
    // what a stream flushed now and then leaves when the app dies: all but the unflushed tail
    const z = createGzip({ level: 1 })
    const chunks: Buffer[] = []
    z.on('data', (c: Buffer) => chunks.push(c))
    z.write(file.subarray(0, 50_000))
    await new Promise<void>((done) => z.flush(() => done()))
    const cut = [...readAlbionUdp(Buffer.concat(chunks))].map((d) => d.ts)
    expect(cut.length).toBe(Math.floor(((50_000 - 24) / (file.length - 24)) * 400))
    expect(cut).toEqual(plain.slice(0, cut.length))
  })
})

describe('ExitLag tunnel', () => {
  // the wrapper as captured on 2026-12-02: kind 9 = data / 10 = ack, direction 1 = server / 2 = client
  const wrap = (kind: number, dir: number, flow: number, seq: number, game?: Buffer) => {
    const fields = [
      Buffer.from([5, 1, 1, kind, 5, 2, 1, dir, 5, 3, 16]),
      Buffer.alloc(16, flow),
      Buffer.from([5, 0x22, 1, seq]),
      game ? Buffer.concat([Buffer.from([9, 0x23, game.length & 0xff, game.length >> 8]), game]) : Buffer.alloc(0),
    ]
    const body = Buffer.concat(fields)
    const head = Buffer.from([1, 0, 0, 0])
    head.writeUInt16LE(body.length, 1)
    return Buffer.concat([head, body])
  }

  it('forgets the oldest copies past its memory, not the recent ones', () => {
    const pcap = new PcapWriter()
    const game = (i: number) => Buffer.from(`game packet ${i}`)
    for (let i = 0; i < 5000; i++) pcap.udp(1000 + i, wrap(9, 1, 0xab, 1, game(i)), { ports: [29634, 61744] })
    // packet 0 left the memory (5000 > 4096 since): a copy of it counts again; packet 4999's copy does not
    pcap.udp(7000, wrap(9, 1, 0xab, 1, game(0)), { ports: [41494, 61745] })
    pcap.udp(7001, wrap(9, 1, 0xab, 1, game(4999)), { ports: [41494, 61745] })
    expect([...readAlbionUdp(pcap.toBuffer())].map((d) => d.ts).slice(-2)).toEqual([5999, 7000])
  })

  it('unwraps the game packets, one per pair of relay copies, with their direction; acks are skipped', () => {
    const pcap = new PcapWriter()
    const fromServer = Buffer.alloc(300, 7)
    const fromClient = Buffer.alloc(40, 9)
    for (const ports of [
      [29634, 61744],
      [41494, 61745],
    ] as [number, number][])
      pcap.udp(1000, wrap(9, 1, 0xab, 1, fromServer), { ports })
    pcap.udp(1001, wrap(9, 2, 0xab, 1, fromClient), { ports: [61744, 29634] })
    pcap.udp(1002, wrap(10, 2, 0xab, 2), { ports: [61744, 29634] })
    pcap.udp(1003, Buffer.alloc(80, 1), { ports: [61744, 29634] })
    const got = [...readAlbionUdp(pcap.toBuffer())]
    expect(got.map((d) => [d.srcPort, d.dstPort, d.payload.length, d.payload[0]])).toEqual([
      [5056, 0, 300, 7],
      [0, 5056, 40, 9],
    ])
    // the same connection key whatever route the copy took
    expect(got[0]?.src).toBe(got[1]?.dst)
  })

  it('reads the tunnel over IPv6 too, and drops the IPv4 copy of the same packet', () => {
    const game = Buffer.alloc(200, 5)
    const packet = wrap(9, 1, 0xcd, 7, game)
    const udp = Buffer.alloc(8)
    udp.writeUInt16BE(60831, 0)
    udp.writeUInt16BE(50000, 2)
    udp.writeUInt16BE(8 + packet.length, 4)
    const ip6 = Buffer.alloc(40)
    ip6[0] = 0x60
    ip6.writeUInt16BE(8 + packet.length, 4)
    ip6[6] = 17
    const eth = Buffer.alloc(14)
    eth.writeUInt16BE(0x86dd, 12)
    const frame = Buffer.concat([eth, ip6, udp, packet])
    const rec = Buffer.alloc(16)
    rec.writeUInt32LE(1, 0)
    rec.writeUInt32LE(frame.length, 8)
    rec.writeUInt32LE(frame.length, 12)
    const v4 = new PcapWriter()
    v4.udp(2000, packet, { ports: [29634, 61744] })
    const file = Buffer.concat([v4.toBuffer(), rec, frame])
    const only6 = Buffer.concat([new PcapWriter().toBuffer(), rec, frame])
    for (const pcap of [only6, file]) {
      const got = [...readAlbionUdp(pcap)]
      expect(got.map((d) => [d.srcPort, d.payload.length, d.payload[0]])).toEqual([[5056, 200, 5]])
    }
  })
})

describe('hostile datagrams cost bounded work', () => {
  it('element counts past the message are refused (zero-width dictionary)', () => {
    // Dictionary(20) with Null(8) keys and values, 2^32-1 elements: no byte read per element
    const bomb = new Reader(Buffer.from([20, 8, 8, 0xff, 0xff, 0xff, 0xff, 0x0f]))
    const started = Date.now()
    expect(() => deserialize(bomb)).toThrow(RangeError)
    expect(Date.now() - started).toBeLessThan(1000)
    // a small one of the same shape still reads
    expect(deserialize(new Reader(Buffer.from([20, 28, 29, 3])))).toEqual({ true: 0 })
  })

  it('fragment assemblies are capped in number and bytes', () => {
    // one packet of 8 SEND_FRAGMENT commands, each a 1-byte first fragment of a 16 MiB message
    const count = 8
    const packet = Buffer.alloc(12 + count * 33)
    packet[3] = count
    for (let i = 0; i < count; i++) {
      const at = 12 + i * 33
      packet[at] = 8 // SEND_FRAGMENT
      packet.writeInt32BE(33, at + 4)
      packet.writeInt32BE(i + 1, at + 8) // reliable sequence
      packet.writeInt32BE(i + 1, at + 12) // start sequence: a new assembly each
      packet.writeInt32BE(2, at + 16) // fragment count
      packet.writeInt32BE(0, at + 20) // fragment number
      packet.writeInt32BE(16 * 1024 * 1024, at + 24) // total length
      packet.writeInt32BE(0, at + 28) // offset
    }
    const parser = new PhotonParser()
    parser.handlePayload(packet, { ts: 0, connection: 'a:5056>b:1' })
    // 64 MiB of pending assemblies at most: 4 kept, the other 4 dropped
    expect(parser.stats.fragmentsDropped).toBe(4)
  })
})
