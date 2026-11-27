// Inverse of the decoder, for tests and the demo: builds Protocol18 messages, wraps them
// in Photon packets and writes a pcap file. Only the types we need are supported.

import { T } from '../photon/protocol18.js'

export const P = {
  byte: (v) => ({ t: T.Byte, v }),
  short: (v) => ({ t: T.Short, v }),
  int: (v) => ({ t: T.CompressedInt, v }),
  long: (v) => ({ t: T.CompressedLong, v }),
  float: (v) => ({ t: T.Float, v }),
  str: (v) => ({ t: T.String, v }),
  floats: (v) => ({ t: T.FloatArray, v }),
  ints: (v) => ({ t: T.CompressedIntArray, v }),
  shorts: (v) => ({ t: T.ShortArray, v }),
  strings: (v) => ({ t: T.StringArray, v }),
  bytes: (v) => ({ t: T.ByteArray, v }),
}

function varUint(n) {
  const out = []
  let v = n >>> 0
  do {
    let b = v & 0x7f
    v >>>= 7
    if (v) b |= 0x80
    out.push(b)
  } while (v)
  return Buffer.from(out)
}

const zz = (n) => ((n << 1) ^ (n >> 31)) >>> 0

function varLong(n) {
  let v = BigInt(n)
  v = (v << 1n) ^ (v >> 63n)
  v &= 0xffffffffffffffffn
  const out = []
  do {
    let b = Number(v & 0x7fn)
    v >>= 7n
    if (v) b |= 0x80
    out.push(b)
  } while (v)
  return Buffer.from(out)
}

function f32(v) {
  const b = Buffer.alloc(4)
  b.writeFloatLE(v)
  return b
}

function i16(v) {
  const b = Buffer.alloc(2)
  b.writeInt16LE(v)
  return b
}

function strBuf(s) {
  const bytes = Buffer.from(s, 'utf8')
  return Buffer.concat([varUint(bytes.length), bytes])
}

function encodeBody({ t, v }) {
  switch (t) {
    case T.Byte:
      return Buffer.from([v])
    case T.Short:
      return i16(v)
    case T.CompressedInt:
      return varUint(zz(v))
    case T.CompressedLong:
      return varLong(v)
    case T.Float:
      return f32(v)
    case T.String:
      return strBuf(v)
    case T.FloatArray:
      return Buffer.concat([varUint(v.length), ...v.map(f32)])
    case T.CompressedIntArray:
      return Buffer.concat([varUint(v.length), ...v.map((n) => varUint(zz(n)))])
    case T.ShortArray:
      return Buffer.concat([varUint(v.length), ...v.map(i16)])
    case T.StringArray:
      return Buffer.concat([varUint(v.length), ...v.map(strBuf)])
    case T.ByteArray:
      return Buffer.concat([varUint(v.length), Buffer.from(v)])
    default:
      throw new Error(`encoder: unsupported type ${t}`)
  }
}

function parameterTable(params) {
  const entries = Object.entries(params)
  const parts = [Buffer.from([entries.length])]
  for (const [key, value] of entries) {
    parts.push(Buffer.from([Number(key), value.t]), encodeBody(value))
  }
  return Buffer.concat(parts)
}

/** Albion event: photon event code 1, albion code in parameter 252 (omitted for Move). */
export function eventMessage(albionCode, params) {
  const all = albionCode === 3 ? params : { ...params, 252: P.short(albionCode) }
  return Buffer.concat([Buffer.from([0xf3, 4, albionCode === 3 ? 3 : 1]), parameterTable(all)])
}

export function responseMessage(albionOpCode, params) {
  return Buffer.concat([
    Buffer.from([0xf3, 3, 1]),
    i16(0),
    Buffer.from([T.Null]),
    parameterTable({ ...params, 253: P.short(albionOpCode) }),
  ])
}

let sequence = 1

/** One Photon packet with a single reliable command, or several fragment commands. */
export function photonPackets(message, { fragmentSize = 0 } = {}) {
  if (!fragmentSize || message.length <= fragmentSize) {
    return [photonPacket([command(6, message)])]
  }
  const start = sequence
  const count = Math.ceil(message.length / fragmentSize)
  const packets = []
  for (let i = 0; i < count; i++) {
    const chunk = message.subarray(i * fragmentSize, (i + 1) * fragmentSize)
    const header = Buffer.alloc(20)
    header.writeInt32BE(start, 0)
    header.writeInt32BE(count, 4)
    header.writeInt32BE(i, 8)
    header.writeInt32BE(message.length, 12)
    header.writeInt32BE(i * fragmentSize, 16)
    packets.push(photonPacket([command(8, Buffer.concat([header, chunk]))]))
  }
  return packets
}

function command(type, payload) {
  const header = Buffer.alloc(12)
  header[0] = type
  header[1] = 0
  header[2] = 1
  header.writeInt32BE(12 + payload.length, 4)
  header.writeInt32BE(sequence++, 8)
  return Buffer.concat([header, payload])
}

function photonPacket(commands) {
  const header = Buffer.alloc(12)
  header.writeUInt16BE(1, 0)
  header[2] = 0
  header[3] = commands.length
  header.writeUInt32BE(0, 4)
  header.writeInt32BE(0x1234, 8)
  return Buffer.concat([header, ...commands])
}

export class PcapWriter {
  constructor() {
    const header = Buffer.alloc(24)
    header.writeUInt32LE(0xa1b2c3d4, 0)
    header.writeUInt16LE(2, 4)
    header.writeUInt16LE(4, 6)
    header.writeUInt32LE(65535, 16)
    header.writeUInt32LE(1, 20)
    this.chunks = [header]
    this.ipId = 1
  }

  /** Server -> client UDP datagram; `ipMtu` > 0 splits it into IPv4 fragments. */
  udp(tsMs, payload, { ipMtu = 0 } = {}) {
    const udp = Buffer.alloc(8)
    udp.writeUInt16BE(5056, 0)
    udp.writeUInt16BE(50000, 2)
    udp.writeUInt16BE(8 + payload.length, 4)
    const datagram = Buffer.concat([udp, payload])
    const id = this.ipId++
    const step = ipMtu ? Math.floor(ipMtu / 8) * 8 : datagram.length
    for (let offset = 0; offset < datagram.length; offset += step) {
      const part = datagram.subarray(offset, offset + step)
      const more = offset + step < datagram.length
      this.frame(tsMs, ipv4(part, id, offset, more))
    }
  }

  frame(tsMs, ip) {
    const eth = Buffer.alloc(14)
    eth.writeUInt16BE(0x0800, 12)
    const data = Buffer.concat([eth, ip])
    const rec = Buffer.alloc(16)
    rec.writeUInt32LE(Math.floor(tsMs / 1000), 0)
    rec.writeUInt32LE(Math.round((tsMs % 1000) * 1000), 4)
    rec.writeUInt32LE(data.length, 8)
    rec.writeUInt32LE(data.length, 12)
    this.chunks.push(rec, data)
  }

  toBuffer() {
    return Buffer.concat(this.chunks)
  }
}

function ipv4(payload, id, offset, moreFragments) {
  const h = Buffer.alloc(20)
  h[0] = 0x45
  h.writeUInt16BE(20 + payload.length, 2)
  h.writeUInt16BE(id, 4)
  h.writeUInt16BE((moreFragments ? 0x2000 : 0) | (offset / 8), 6)
  h[8] = 64
  h[9] = 17
  Buffer.from([5, 188, 10, 10]).copy(h, 12)
  Buffer.from([192, 168, 0, 21]).copy(h, 16)
  return Buffer.concat([h, payload])
}
