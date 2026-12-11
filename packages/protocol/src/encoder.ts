// Inverse of the decoder, for tests and synthetic captures: builds Protocol18 messages,
// wraps them in Photon packets and writes a pcap file. Only the types we need are supported.

import { T } from './protocol18'

export interface Typed {
  t: number
  v: unknown
}

export const P = {
  byte: (v: number): Typed => ({ t: T.Byte, v }),
  short: (v: number): Typed => ({ t: T.Short, v }),
  int: (v: number): Typed => ({ t: T.CompressedInt, v }),
  long: (v: number | bigint): Typed => ({ t: T.CompressedLong, v }),
  float: (v: number): Typed => ({ t: T.Float, v }),
  str: (v: string): Typed => ({ t: T.String, v }),
  floats: (v: number[]): Typed => ({ t: T.FloatArray, v }),
  ints: (v: number[]): Typed => ({ t: T.CompressedIntArray, v }),
  shorts: (v: number[]): Typed => ({ t: T.ShortArray, v }),
  strings: (v: string[]): Typed => ({ t: T.StringArray, v }),
  bytes: (v: number[]): Typed => ({ t: T.ByteArray, v }),
}

export type TypedParameters = Record<number, Typed>

function varUint(n: number): Buffer {
  const out: number[] = []
  let v = n >>> 0
  do {
    let b = v & 0x7f
    v >>>= 7
    if (v) b |= 0x80
    out.push(b)
  } while (v)
  return Buffer.from(out)
}

const zigzag = (n: number): number => ((n << 1) ^ (n >> 31)) >>> 0

function varLong(n: number | bigint): Buffer {
  let v = BigInt(n)
  v = (v << 1n) ^ (v >> 63n)
  v &= 0xffffffffffffffffn
  const out: number[] = []
  do {
    let b = Number(v & 0x7fn)
    v >>= 7n
    if (v) b |= 0x80
    out.push(b)
  } while (v)
  return Buffer.from(out)
}

function f32(v: number): Buffer {
  const b = Buffer.alloc(4)
  b.writeFloatLE(v)
  return b
}

function i16(v: number): Buffer {
  const b = Buffer.alloc(2)
  b.writeInt16LE(v)
  return b
}

function strBuf(s: string): Buffer {
  const bytes = Buffer.from(s, 'utf8')
  return Buffer.concat([varUint(bytes.length), bytes])
}

function encodeBody({ t, v }: Typed): Buffer {
  switch (t) {
    case T.Byte:
      return Buffer.from([v as number])
    case T.Short:
      return i16(v as number)
    case T.CompressedInt:
      return varUint(zigzag(v as number))
    case T.CompressedLong:
      return varLong(v as number | bigint)
    case T.Float:
      return f32(v as number)
    case T.String:
      return strBuf(v as string)
    case T.FloatArray:
      return Buffer.concat([varUint((v as number[]).length), ...(v as number[]).map(f32)])
    case T.CompressedIntArray:
      return Buffer.concat([varUint((v as number[]).length), ...(v as number[]).map((n) => varUint(zigzag(n)))])
    case T.ShortArray:
      return Buffer.concat([varUint((v as number[]).length), ...(v as number[]).map(i16)])
    case T.StringArray:
      return Buffer.concat([varUint((v as string[]).length), ...(v as string[]).map(strBuf)])
    case T.ByteArray:
      return Buffer.concat([varUint((v as number[]).length), Buffer.from(v as number[])])
    default:
      throw new Error(`encoder: unsupported type ${t}`)
  }
}

function parameterTable(params: TypedParameters): Buffer {
  const entries = Object.entries(params)
  const parts: Buffer[] = [Buffer.from([entries.length])]
  for (const [key, value] of entries) parts.push(Buffer.from([Number(key), value.t]), encodeBody(value))
  return Buffer.concat(parts)
}

/** Albion event: photon event code 1, albion code in parameter 252 (omitted for Move, photon code 3). */
export function eventMessage(albionCode: number, params: TypedParameters): Buffer {
  const all = albionCode === 3 ? params : { ...params, 252: P.short(albionCode) }
  return Buffer.concat([Buffer.from([0xf3, 4, albionCode === 3 ? 3 : 1]), parameterTable(all)])
}

export function requestMessage(albionOpCode: number, params: TypedParameters): Buffer {
  return Buffer.concat([Buffer.from([0xf3, 2, 1]), parameterTable({ ...params, 253: P.short(albionOpCode) })])
}

export function responseMessage(albionOpCode: number, params: TypedParameters): Buffer {
  return Buffer.concat([
    Buffer.from([0xf3, 3, 1]),
    i16(0),
    Buffer.from([T.Null]),
    parameterTable({ ...params, 253: P.short(albionOpCode) }),
  ])
}

export interface PacketOptions {
  /** Split the message into Photon fragments of this size. */
  fragmentSize?: number
}

/** Builds Photon packets with a running reliable sequence number. */
export class PhotonPacketBuilder {
  private sequence = 1

  /** One Photon packet with a single reliable command, or several fragment commands. */
  packets(message: Buffer, { fragmentSize = 0 }: PacketOptions = {}): Buffer[] {
    if (!fragmentSize || message.length <= fragmentSize) return [photonPacket([this.command(6, message)])]

    const start = this.sequence
    const count = Math.ceil(message.length / fragmentSize)
    const packets: Buffer[] = []
    for (let i = 0; i < count; i++) {
      const chunk = message.subarray(i * fragmentSize, (i + 1) * fragmentSize)
      const header = Buffer.alloc(20)
      header.writeInt32BE(start, 0)
      header.writeInt32BE(count, 4)
      header.writeInt32BE(i, 8)
      header.writeInt32BE(message.length, 12)
      header.writeInt32BE(i * fragmentSize, 16)
      packets.push(photonPacket([this.command(8, Buffer.concat([header, chunk]))]))
    }
    return packets
  }

  private command(type: number, payload: Buffer): Buffer {
    const header = Buffer.alloc(12)
    header[0] = type
    header[1] = 0
    header[2] = 1
    header.writeInt32BE(12 + payload.length, 4)
    header.writeInt32BE(this.sequence++, 8)
    return Buffer.concat([header, payload])
  }
}

function photonPacket(commands: Buffer[]): Buffer {
  const header = Buffer.alloc(12)
  header.writeUInt16BE(1, 0)
  header[2] = 0
  header[3] = commands.length
  header.writeUInt32BE(0, 4)
  header.writeInt32BE(0x1234, 8)
  return Buffer.concat([header, ...commands])
}

export interface UdpOptions {
  /** Split the datagram into IPv4 fragments carrying at most this many payload bytes. */
  ipMtu?: number
  /** Ports other than the game's (5056 -> 50000), e.g. a tunnel's. */
  ports?: [number, number]
}

export class PcapWriter {
  private readonly chunks: Buffer[]
  private ipId = 1

  constructor() {
    const header = Buffer.alloc(24)
    header.writeUInt32LE(0xa1b2c3d4, 0)
    header.writeUInt16LE(2, 4)
    header.writeUInt16LE(4, 6)
    header.writeUInt32LE(65535, 16)
    header.writeUInt32LE(1, 20)
    this.chunks = [header]
  }

  /** Server -> client UDP datagram. */
  udp(tsMs: number, payload: Buffer, { ipMtu = 0, ports = [5056, 50000] }: UdpOptions = {}): void {
    const udp = Buffer.alloc(8)
    udp.writeUInt16BE(ports[0], 0)
    udp.writeUInt16BE(ports[1], 2)
    udp.writeUInt16BE(8 + payload.length, 4)
    const datagram = Buffer.concat([udp, payload])
    const id = this.ipId++
    const step = ipMtu ? Math.floor(ipMtu / 8) * 8 : datagram.length
    for (let offset = 0; offset < datagram.length; offset += step) {
      const part = datagram.subarray(offset, offset + step)
      this.frame(tsMs, ipv4(part, id, offset, offset + step < datagram.length))
    }
  }

  private frame(tsMs: number, ip: Buffer): void {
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

  toBuffer(): Buffer {
    return Buffer.concat(this.chunks)
  }
}

function ipv4(payload: Buffer, id: number, offset: number, moreFragments: boolean): Buffer {
  const h = Buffer.alloc(20)
  h[0] = 0x45
  h.writeUInt16BE(20 + payload.length, 2)
  // the IP id wraps as a real stack's does (a long capture sends more than 65535 datagrams)
  h.writeUInt16BE(id & 0xffff, 4)
  h.writeUInt16BE((moreFragments ? 0x2000 : 0) | (offset / 8), 6)
  h[8] = 64
  h[9] = 17
  Buffer.from([5, 188, 10, 10]).copy(h, 12)
  Buffer.from([192, 168, 0, 21]).copy(h, 16)
  return Buffer.concat([h, payload])
}
