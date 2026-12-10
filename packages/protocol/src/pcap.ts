// Minimal pcap / pcapng reader that yields Albion UDP payloads.
// Handles Ethernet, raw IP, BSD loopback and Linux SLL link types and
// reassembles IPv4 fragments (large Photon datagrams get fragmented at IP level). Also unwraps the
// game packets that a ping booster carries in its own tunnel (see unwrapExitLag).

import { gunzipSync, constants as zlibConstants } from 'node:zlib'

export const ALBION_UDP_PORTS: ReadonlySet<number> = new Set([5055, 5056, 5058])

const LINKTYPE = {
  NULL: 0,
  ETHERNET: 1,
  RAW: 101,
  LINUX_SLL: 113,
  IPV4: 228,
  IPV6: 229,
} as const

export interface Frame {
  /** Milliseconds since epoch. */
  ts: number
  linkType: number
  data: Buffer
}

export interface UdpDatagram {
  ts: number
  src: string
  dst: string
  srcPort: number
  dstPort: number
  payload: Buffer
}

interface IpDatagram {
  version: 4 | 6
  protocol: number
  src: string
  dst: string
  payload: Buffer
}

export function* readAlbionUdp(capture: Buffer): Generator<UdpDatagram> {
  const reassembler = new Ipv4Reassembler()
  const tunnel = new TunnelDedupe()
  for (const frame of readFrames(capture)) {
    const udp = albionUdp(frame, reassembler, tunnel)
    if (udp) yield udp
  }
}

function albionUdp(frame: Frame, reassembler: Ipv4Reassembler, tunnel: TunnelDedupe): UdpDatagram | null {
  const ip = ipFromFrame(frame.linkType, frame.data)
  if (!ip) return null
  const datagram = 'raw' in ip ? reassembler.push(ip.raw, frame.ts) : ip
  if (datagram?.protocol !== 17) return null
  const udp = datagram.payload
  if (udp.length < 8) return null
  const srcPort = udp.readUInt16BE(0)
  const dstPort = udp.readUInt16BE(2)
  if (!ALBION_UDP_PORTS.has(srcPort) && !ALBION_UDP_PORTS.has(dstPort)) {
    const inner = unwrapExitLag(udp.subarray(8))
    if (!inner || tunnel.seen(inner)) return null
    // one endpoint per game connection and direction, whatever relay route the copy took
    const server = `exitlag-${inner.flow.slice(0, 8)}`
    return inner.fromServer
      ? { ts: frame.ts, src: server, dst: 'local', srcPort: 5056, dstPort: 0, payload: inner.payload }
      : { ts: frame.ts, src: 'local', dst: server, srcPort: 0, dstPort: 5056, payload: inner.payload }
  }
  return { ts: frame.ts, src: datagram.src, dst: datagram.dst, srcPort, dstPort, payload: udp.subarray(8) }
}

export interface TunnelPacket {
  /** The game connection inside the tunnel (hex id), stable across the tunnel's relay routes. */
  flow: string
  fromServer: boolean
  /** The game's own UDP payload (a Photon packet), untouched. */
  payload: Buffer
}

/**
 * ExitLag (a ping booster) diverts the game's UDP to its relays in its own packets, not encrypted:
 * `01 <len u16 LE> 00` then fields `<kind> <tag> <len> <value>` (kind 5: 1-byte length, kind 9: 2-byte
 * LE length). Tag 1: 9 data / 10 ack; tag 2: 1 from the server / 2 from the client; tag 3: the game
 * connection's 16-byte id; tag 0x23: the game's packet. Seen on ExitLag 2026-12 (Albion Americas);
 * the capture helper's filter matches the first three fields.
 */
export function unwrapExitLag(b: Buffer): TunnelPacket | null {
  if (b.length < 31 || b[0] !== 1 || b[3] !== 0) return null
  if (b[4] !== 5 || b[5] !== 1 || b[8] !== 5 || b[9] !== 2 || b[12] !== 5 || b[13] !== 3 || b[14] !== 16) return null
  if (b[7] !== 9) return null
  const end = Math.min(b.length, 4 + b.readUInt16LE(1))
  let pos = 31
  while (pos + 3 <= end) {
    const kind = b[pos] as number
    const tag = b[pos + 1] as number
    let len: number
    if (kind === 5) {
      len = b[pos + 2] as number
      pos += 3
    } else if (kind === 9 && pos + 4 <= end) {
      len = b.readUInt16LE(pos + 2)
      pos += 4
    } else return null
    if (pos + len > end) return null
    if (tag === 0x23) return { flow: b.subarray(15, 31).toString('hex'), fromServer: b[11] === 1, payload: b.subarray(pos, pos + len) }
    pos += len
  }
  return null
}

/** How many recent tunnel packets are remembered to drop the second relay's copy. */
const TUNNEL_RECENT = 4096

/** A tunnel sends each packet over two routes at once: the second copy is dropped. */
class TunnelDedupe {
  private readonly recent = new Set<string>()
  /** The keys in arrival order, in a ring: the oldest leaves without shifting the whole list per packet. */
  private readonly order: (string | undefined)[] = new Array(TUNNEL_RECENT)
  private next = 0

  seen(p: TunnelPacket): boolean {
    let h = 0x811c9dc5
    for (const byte of p.payload) h = Math.imul(h ^ byte, 0x01000193)
    const key = `${p.flow}${p.fromServer ? 's' : 'c'}${p.payload.length}:${h >>> 0}`
    if (this.recent.has(key)) return true
    const oldest = this.order[this.next]
    if (oldest !== undefined) this.recent.delete(oldest)
    this.order[this.next] = key
    this.next = (this.next + 1) % TUNNEL_RECENT
    this.recent.add(key)
    return false
  }
}

/**
 * Classic pcap arriving in chunks (the live capture helper writes it to a pipe): feed chunks, get the
 * Albion datagrams of every complete record. The bytes fed are also a valid pcap file as they are.
 */
export class PcapStream {
  private pending: Buffer = Buffer.alloc(0)
  private header: { le: boolean; nanos: boolean; linkType: number } | null = null
  /** The stream's pcap file header (24 bytes), once read: what a file cut from the stream starts with. */
  fileHeader: Buffer | null = null
  /**
   * The whole records the last push completed, as bytes (without the file header): fileHeader plus these
   * from any push on is a valid pcap, so a journal of the stream can start a new file between pushes.
   */
  complete: Buffer = Buffer.alloc(0)
  private readonly reassembler = new Ipv4Reassembler()
  private readonly tunnel = new TunnelDedupe()

  push(chunk: Buffer): UdpDatagram[] {
    this.pending = this.pending.length ? Buffer.concat([this.pending, chunk]) : chunk
    const out: UdpDatagram[] = []
    let offset = 0
    this.complete = Buffer.alloc(0)
    if (!this.header) {
      if (this.pending.length < 24) return out
      const magic = this.pending.readUInt32LE(0)
      const le = magic === 0xa1b2c3d4 || magic === 0xa1b23c4d
      const be = this.pending.readUInt32BE(0)
      if (!le && be !== 0xa1b2c3d4 && be !== 0xa1b23c4d) throw new Error('not a pcap stream')
      const nanos = le ? magic === 0xa1b23c4d : be === 0xa1b23c4d
      const linkType = (le ? this.pending.readUInt32LE(20) : this.pending.readUInt32BE(20)) & 0x0fffffff
      this.header = { le, nanos, linkType }
      this.fileHeader = Buffer.from(this.pending.subarray(0, 24))
      offset = 24
    }
    const first = offset
    const { le, nanos, linkType } = this.header
    const buf = this.pending
    const u32 = (o: number) => (le ? buf.readUInt32LE(o) : buf.readUInt32BE(o))
    while (offset + 16 <= buf.length) {
      const capLen = u32(offset + 8)
      if (offset + 16 + capLen > buf.length) break
      const ts = u32(offset) * 1000 + (nanos ? u32(offset + 4) / 1e6 : u32(offset + 4) / 1e3)
      const udp = albionUdp({ ts, linkType, data: buf.subarray(offset + 16, offset + 16 + capLen) }, this.reassembler, this.tunnel)
      if (udp) out.push({ ...udp, payload: Buffer.from(udp.payload) })
      offset += 16 + capLen
    }
    this.complete = buf.subarray(first, offset)
    this.pending = buf.subarray(offset)
    return out
  }
}

/**
 * The frames of a pcap or pcapng file, gzipped or not (the app writes its capture journal gzipped:
 * `captura-*.pcap.gz`). A gzip cut short (the app or the PC stopped mid-write) yields what it holds.
 */
export function* readFrames(buf: Buffer): Generator<Frame> {
  if (isGzip(buf)) buf = gunzipSync(buf, { finishFlush: zlibConstants.Z_SYNC_FLUSH })
  if (buf.length >= 4 && buf.readUInt32LE(0) === 0x0a0d0d0a) yield* readPcapng(buf)
  else yield* readPcap(buf)
}

/** Gzip's magic bytes. */
export const isGzip = (buf: Buffer): boolean => buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b

function* readPcap(buf: Buffer): Generator<Frame> {
  if (buf.length < 24) throw new Error('not a pcap/pcapng file')
  const magicLE = buf.readUInt32LE(0)
  const magicBE = buf.readUInt32BE(0)
  let le: boolean
  let nanos = false
  if (magicLE === 0xa1b2c3d4) le = true
  else if (magicLE === 0xa1b23c4d) {
    le = true
    nanos = true
  } else if (magicBE === 0xa1b2c3d4) le = false
  else if (magicBE === 0xa1b23c4d) {
    le = false
    nanos = true
  } else throw new Error('not a pcap/pcapng file')

  const u32 = (o: number) => (le ? buf.readUInt32LE(o) : buf.readUInt32BE(o))
  const linkType = u32(20) & 0x0fffffff
  let offset = 24
  while (offset + 16 <= buf.length) {
    const sec = u32(offset)
    const frac = u32(offset + 4)
    const capLen = u32(offset + 8)
    offset += 16
    if (offset + capLen > buf.length) break
    yield { ts: sec * 1000 + (nanos ? frac / 1e6 : frac / 1e3), linkType, data: buf.subarray(offset, offset + capLen) }
    offset += capLen
  }
}

interface PcapngInterface {
  linkType: number
  /** Timestamp units per millisecond. */
  tsDivisor: number
}

function* readPcapng(buf: Buffer): Generator<Frame> {
  let le = true
  const interfaces: PcapngInterface[] = []
  let offset = 0
  while (offset + 12 <= buf.length) {
    if (buf.readUInt32LE(offset) === 0x0a0d0d0a) {
      le = buf.readUInt32LE(offset + 8) === 0x1a2b3c4d
      interfaces.length = 0
    }
    const u32 = (o: number) => (le ? buf.readUInt32LE(o) : buf.readUInt32BE(o))
    const u16 = (o: number) => (le ? buf.readUInt16LE(o) : buf.readUInt16BE(o))
    const type = u32(offset)
    const blockLength = u32(offset + 4)
    if (blockLength < 12 || offset + blockLength > buf.length) break
    const body = offset + 8

    if (type === 0x00000001) {
      // Interface Description Block: look for if_tsresol (option 9)
      let tsDivisor = 1e3 // default microseconds -> ms
      let opt = body + 8
      const end = offset + blockLength - 4
      while (opt + 4 <= end) {
        const code = u16(opt)
        const len = u16(opt + 2)
        if (code === 0) break
        if (code === 9 && len >= 1) {
          const v = buf[opt + 4] as number
          const unitsPerSecond = v & 0x80 ? 2 ** (v & 0x7f) : 10 ** (v & 0x7f)
          tsDivisor = unitsPerSecond / 1000
        }
        opt += 4 + Math.ceil(len / 4) * 4
      }
      interfaces.push({ linkType: u16(body), tsDivisor })
    } else if (type === 0x00000006) {
      // Enhanced Packet Block
      const iface = interfaces[u32(body)] ?? { linkType: LINKTYPE.ETHERNET, tsDivisor: 1e3 }
      const ts = (u32(body + 4) * 2 ** 32 + u32(body + 8)) / iface.tsDivisor
      const capLen = u32(body + 12)
      yield { ts, linkType: iface.linkType, data: buf.subarray(body + 20, body + 20 + capLen) }
    } else if (type === 0x00000003) {
      // Simple Packet Block (no timestamp)
      const iface = interfaces[0] ?? { linkType: LINKTYPE.ETHERNET, tsDivisor: 1e3 }
      const len = Math.min(u32(body), blockLength - 16)
      yield { ts: 0, linkType: iface.linkType, data: buf.subarray(body + 4, body + 4 + len) }
    }
    offset += blockLength
  }
}

function ipFromFrame(linkType: number, data: Buffer): IpDatagram | { raw: Buffer } | null {
  let offset: number
  switch (linkType) {
    case LINKTYPE.ETHERNET: {
      if (data.length < 14) return null
      let etherType = data.readUInt16BE(12)
      offset = 14
      while ((etherType === 0x8100 || etherType === 0x88a8) && offset + 4 <= data.length) {
        etherType = data.readUInt16BE(offset + 2)
        offset += 4
      }
      if (etherType !== 0x0800 && etherType !== 0x86dd) return null
      break
    }
    case LINKTYPE.NULL:
      offset = 4
      break
    case LINKTYPE.LINUX_SLL:
      offset = 16
      break
    case LINKTYPE.RAW:
    case LINKTYPE.IPV4:
    case LINKTYPE.IPV6:
      offset = 0
      break
    default:
      return null
  }
  if (data.length <= offset) return null
  const version = (data[offset] as number) >> 4
  if (version === 4) return { raw: data.subarray(offset) }
  if (version === 6) return parseIpv6(data.subarray(offset))
  return null
}

function parseIpv6(ip: Buffer): IpDatagram | null {
  if (ip.length < 40) return null
  const payloadLength = ip.readUInt16BE(4)
  const hex = (o: number) =>
    ip
      .subarray(o, o + 16)
      .toString('hex')
      .match(/.{4}/g)
      ?.join(':') ?? ''
  return { version: 6, protocol: ip[6] as number, src: hex(8), dst: hex(24), payload: ip.subarray(40, 40 + payloadLength) }
}

interface PendingDatagram {
  parts: { offset: number; data: Buffer }[]
  total: number
  ts: number
}

class Ipv4Reassembler {
  private readonly pending = new Map<string, PendingDatagram>()

  push(ip: Buffer, ts: number): IpDatagram | null {
    if (ip.length < 20) return null
    const headerLength = ((ip[0] as number) & 0x0f) * 4
    const totalLength = Math.min(ip.readUInt16BE(2), ip.length)
    const id = ip.readUInt16BE(4)
    const flagsFrag = ip.readUInt16BE(6)
    const moreFragments = (flagsFrag & 0x2000) !== 0
    const fragOffset = (flagsFrag & 0x1fff) * 8
    const protocol = ip[9] as number
    const src = `${ip[12]}.${ip[13]}.${ip[14]}.${ip[15]}`
    const dst = `${ip[16]}.${ip[17]}.${ip[18]}.${ip[19]}`
    const data = ip.subarray(headerLength, totalLength)

    if (!moreFragments && fragOffset === 0) return { version: 4, protocol, src, dst, payload: data }

    const key = `${src}>${dst}:${id}:${protocol}`
    let entry = this.pending.get(key)
    if (!entry) {
      entry = { parts: [], total: -1, ts }
      this.pending.set(key, entry)
    }
    entry.parts.push({ offset: fragOffset, data: Buffer.from(data) })
    if (!moreFragments) entry.total = fragOffset + data.length

    this.gc(ts)

    if (entry.total < 0) return null
    const covered = entry.parts.reduce((sum, p) => sum + p.data.length, 0)
    if (covered < entry.total) return null

    const payload = Buffer.alloc(entry.total)
    for (const part of entry.parts) part.data.copy(payload, part.offset)
    this.pending.delete(key)
    return { version: 4, protocol, src, dst, payload }
  }

  private gc(now: number): void {
    for (const [key, entry] of this.pending) {
      if (now - entry.ts > 30_000) this.pending.delete(key)
    }
  }
}
