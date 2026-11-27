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
    for (let offset = 0, size = 1; offset < file.length; offset += size, size = (size * 7) % 97 || 3) {
      for (const d of stream.push(file.subarray(offset, offset + size))) got.push([d.ts, d.payload.length, d.payload[0]])
    }
    expect(expected).toHaveLength(50)
    expect(got).toEqual(expected)
  })
})
