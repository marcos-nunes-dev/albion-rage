// Minimal pcap / pcapng reader that yields Albion UDP payloads.
// Handles Ethernet, raw IP, BSD loopback and Linux SLL link types and
// reassembles IPv4 fragments (large Photon datagrams get fragmented at IP level).

import { readFileSync } from 'node:fs'

export const ALBION_UDP_PORTS = new Set([5055, 5056, 5058])

const LINKTYPE = {
  NULL: 0,
  ETHERNET: 1,
  RAW: 101,
  LINUX_SLL: 113,
  IPV4: 228,
  IPV6: 229,
}

/**
 * @returns {Generator<{ ts: number, src: string, dst: string, srcPort: number, dstPort: number, payload: Buffer }>}
 *   ts in milliseconds since epoch.
 */
export function* readAlbionUdp(file) {
  const reassembler = new Ipv4Reassembler()
  for (const frame of readFrames(readFileSync(file))) {
    const ip = ipFromFrame(frame.linkType, frame.data)
    if (!ip) continue
    const datagram = ip.version === 4 ? reassembler.push(ip.data, frame.ts) : ip
    if (!datagram || datagram.protocol !== 17) continue
    const udp = datagram.payload
    if (udp.length < 8) continue
    const srcPort = udp.readUInt16BE(0)
    const dstPort = udp.readUInt16BE(2)
    if (!ALBION_UDP_PORTS.has(srcPort) && !ALBION_UDP_PORTS.has(dstPort)) continue
    yield { ts: frame.ts, src: datagram.src, dst: datagram.dst, srcPort, dstPort, payload: udp.subarray(8) }
  }
}

export function* readFrames(buf) {
  const magic = buf.readUInt32LE(0)
  if (magic === 0x0a0d0d0a) {
    yield* readPcapng(buf)
  } else {
    yield* readPcap(buf)
  }
}

function* readPcap(buf) {
  const magicLE = buf.readUInt32LE(0)
  let le
  let nanos = false
  if (magicLE === 0xa1b2c3d4) le = true
  else if (magicLE === 0xa1b23c4d) (le = true), (nanos = true)
  else if (buf.readUInt32BE(0) === 0xa1b2c3d4) le = false
  else if (buf.readUInt32BE(0) === 0xa1b23c4d) (le = false), (nanos = true)
  else throw new Error('not a pcap/pcapng file')

  const u32 = (o) => (le ? buf.readUInt32LE(o) : buf.readUInt32BE(o))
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

function* readPcapng(buf) {
  let le = true
  const interfaces = []
  let offset = 0
  while (offset + 12 <= buf.length) {
    let type = buf.readUInt32LE(offset)
    if (type === 0x0a0d0d0a) {
      le = buf.readUInt32LE(offset + 8) === 0x1a2b3c4d
      interfaces.length = 0
    }
    const u32 = (o) => (le ? buf.readUInt32LE(o) : buf.readUInt32BE(o))
    const u16 = (o) => (le ? buf.readUInt16LE(o) : buf.readUInt16BE(o))
    type = u32(offset)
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
          const v = buf[opt + 4]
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
      const iface = interfaces[0] ?? { linkType: LINKTYPE.ETHERNET }
      const len = Math.min(u32(body), blockLength - 16)
      yield { ts: 0, linkType: iface.linkType, data: buf.subarray(body + 4, body + 4 + len) }
    }
    offset += blockLength
  }
}

function ipFromFrame(linkType, data) {
  let offset
  switch (linkType) {
    case LINKTYPE.ETHERNET: {
      if (data.length < 14) return null
      let etherType = data.readUInt16BE(12)
      offset = 14
      while (etherType === 0x8100 || etherType === 0x88a8) {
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
  const version = data[offset] >> 4
  if (version === 4) return { version, data: data.subarray(offset) }
  if (version === 6) return parseIpv6(data.subarray(offset))
  return null
}

function parseIpv6(ip) {
  if (ip.length < 40) return null
  const payloadLength = ip.readUInt16BE(4)
  const hex = (o) => ip.subarray(o, o + 16).toString('hex').match(/.{4}/g).join(':')
  return {
    version: 6,
    protocol: ip[6],
    src: hex(8),
    dst: hex(24),
    payload: ip.subarray(40, 40 + payloadLength),
  }
}

class Ipv4Reassembler {
  constructor() {
    this.pending = new Map()
  }

  push(ip, ts) {
    if (ip.length < 20) return null
    const headerLength = (ip[0] & 0x0f) * 4
    const totalLength = Math.min(ip.readUInt16BE(2), ip.length)
    const id = ip.readUInt16BE(4)
    const flagsFrag = ip.readUInt16BE(6)
    const moreFragments = (flagsFrag & 0x2000) !== 0
    const fragOffset = (flagsFrag & 0x1fff) * 8
    const protocol = ip[9]
    const src = `${ip[12]}.${ip[13]}.${ip[14]}.${ip[15]}`
    const dst = `${ip[16]}.${ip[17]}.${ip[18]}.${ip[19]}`
    const data = ip.subarray(headerLength, totalLength)

    if (!moreFragments && fragOffset === 0) {
      return { version: 4, protocol, src, dst, payload: data }
    }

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

  gc(now) {
    for (const [key, entry] of this.pending) {
      if (now - entry.ts > 30_000) this.pending.delete(key)
    }
  }
}
