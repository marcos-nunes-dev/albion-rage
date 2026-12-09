// Photon Protocol18 deserializer (the wire format Albion Online uses today).
// Ported from StatisticsAnalysisTool (Triky313/AlbionOnline-StatisticsAnalysis),
// Protocol18Deserializer.cs (Copyright (c) Triky313, GPL-3.0). Scalars are little-endian; lengths are varints.

export const T = {
  Unknown: 0,
  Boolean: 2,
  Byte: 3,
  Short: 4,
  Float: 5,
  Double: 6,
  String: 7,
  Null: 8,
  CompressedInt: 9,
  CompressedLong: 10,
  Int1: 11,
  Int1Negative: 12,
  Int2: 13,
  Int2Negative: 14,
  Long1: 15,
  Long1Negative: 16,
  Long2: 17,
  Long2Negative: 18,
  Custom: 19,
  Dictionary: 20,
  Hashtable: 21,
  ObjectArray: 23,
  OperationRequest: 24,
  OperationResponse: 25,
  EventData: 26,
  BooleanFalse: 27,
  BooleanTrue: 28,
  ShortZero: 29,
  IntZero: 30,
  LongZero: 31,
  FloatZero: 32,
  DoubleZero: 33,
  ByteZero: 34,
  Array: 64,
  BooleanArray: 66,
  ByteArray: 67,
  ShortArray: 68,
  FloatArray: 69,
  DoubleArray: 70,
  StringArray: 71,
  CompressedIntArray: 73,
  CompressedLongArray: 74,
  CustomTypeArray: 83,
  DictionaryArray: 84,
  HashtableArray: 85,
  CustomTypeSlim: 128,
} as const

const MAX_SLIM_CUSTOM_TYPE = 228

export interface CustomType {
  customType: number
  data: Buffer
}

/** Any value a Protocol18 stream can carry. Longs outside the safe integer range stay bigint. */
export type PhotonValue =
  | null
  | boolean
  | number
  | bigint
  | string
  | Buffer
  | CustomType
  | PhotonValue[]
  | { [key: string]: PhotonValue }
  | EventData
  | OperationRequest
  | OperationResponse

export type Parameters = Record<number, PhotonValue>

export interface EventData {
  code: number
  parameters: Parameters
}

export interface OperationRequest {
  operationCode: number
  parameters: Parameters
}

export interface OperationResponse {
  operationCode: number
  returnCode: number
  debugMessage: string
  parameters: Parameters
}

export class Reader {
  /** Elements the message has declared so far (arrays, dictionaries, hashtables), against count(). */
  private declared = 0

  constructor(
    readonly buf: Buffer,
    public pos = 0,
  ) {}

  /**
   * An element count from the wire. Every real element takes at least one bit of the message, so all the
   * counts of one message add up to a few times its size; past that the message is refused. A count alone
   * set the work before: a dictionary of zero-width types (Null, BooleanTrue, IntZero…) reads no byte per
   * element, so a tiny datagram could loop billions of times on the app's main thread.
   */
  count(): number {
    const n = this.varUint32()
    this.declared += n
    if (this.declared > this.buf.length * 16 + 1024) {
      throw new RangeError(`protocol18: element counts past the message (pos=${this.pos} count=${n} len=${this.buf.length})`)
    }
    return n
  }

  private ensure(n: number): void {
    if (this.pos + n > this.buf.length) {
      throw new RangeError(`protocol18: read past end (pos=${this.pos} need=${n} len=${this.buf.length})`)
    }
  }

  byte(): number {
    this.ensure(1)
    return this.buf[this.pos++] as number
  }

  bytes(n: number): Buffer {
    this.ensure(n)
    const out = this.buf.subarray(this.pos, this.pos + n)
    this.pos += n
    return out
  }

  int16(): number {
    this.ensure(2)
    const v = this.buf.readInt16LE(this.pos)
    this.pos += 2
    return v
  }

  uint16(): number {
    this.ensure(2)
    const v = this.buf.readUInt16LE(this.pos)
    this.pos += 2
    return v
  }

  float(): number {
    this.ensure(4)
    const v = this.buf.readFloatLE(this.pos)
    this.pos += 4
    return v
  }

  double(): number {
    this.ensure(8)
    const v = this.buf.readDoubleLE(this.pos)
    this.pos += 8
    return v
  }

  varUint32(): number {
    let value = 0
    let shift = 0
    while (shift !== 35) {
      const b = this.byte()
      value |= (b & 0x7f) << shift
      shift += 7
      if ((b & 0x80) === 0) break
    }
    return value >>> 0
  }

  varUint64(): bigint {
    let value = 0n
    let shift = 0n
    while (shift !== 70n) {
      const b = this.byte()
      value |= BigInt(b & 0x7f) << shift
      shift += 7n
      if ((b & 0x80) === 0) break
    }
    return value & 0xffffffffffffffffn
  }
}

const zigzag32 = (v: number): number => (v >>> 1) ^ -(v & 1)

function zigzag64(v: bigint): number | bigint {
  const n = (v >> 1n) ^ -(v & 1n)
  return Number.isSafeInteger(Number(n)) ? Number(n) : n
}

export function deserialize(r: Reader, typeCode: number = r.byte()): PhotonValue {
  if (typeCode >= T.CustomTypeSlim && typeCode <= MAX_SLIM_CUSTOM_TYPE) {
    return customType(r, typeCode - T.CustomTypeSlim)
  }

  switch (typeCode) {
    case T.Unknown:
    case T.Null:
      return null
    case T.Boolean:
      return r.byte() !== 0
    case T.Byte:
      return r.byte()
    case T.Short:
      return r.int16()
    case T.Float:
      return r.float()
    case T.Double:
      return r.double()
    case T.String:
      return string(r)
    case T.CompressedInt:
      return zigzag32(r.varUint32())
    case T.CompressedLong:
      return zigzag64(r.varUint64())
    case T.Int1:
    case T.Long1:
      return r.byte()
    case T.Int1Negative:
    case T.Long1Negative:
      return -r.byte()
    case T.Int2:
    case T.Long2:
      return r.uint16()
    case T.Int2Negative:
    case T.Long2Negative:
      return -r.uint16()
    case T.Custom:
      return customType(r, r.byte())
    case T.Dictionary:
      return dictionary(r)
    case T.Hashtable:
      return hashtable(r)
    case T.ObjectArray:
    case T.Array:
      return repeat(r, () => deserialize(r))
    case T.OperationRequest:
      return operationRequest(r)
    case T.OperationResponse:
      return operationResponse(r)
    case T.EventData:
      return eventData(r)
    case T.BooleanFalse:
      return false
    case T.BooleanTrue:
      return true
    case T.ShortZero:
    case T.IntZero:
    case T.LongZero:
    case T.FloatZero:
    case T.DoubleZero:
    case T.ByteZero:
      return 0
    case T.BooleanArray:
      return booleanArray(r)
    case T.ByteArray:
      return Buffer.from(r.bytes(r.varUint32()))
    case T.ShortArray:
      return repeat(r, () => r.int16())
    case T.FloatArray:
      return repeat(r, () => r.float())
    case T.DoubleArray:
      return repeat(r, () => r.double())
    case T.StringArray:
      return repeat(r, () => string(r))
    case T.CompressedIntArray:
      return repeat(r, () => zigzag32(r.varUint32()))
    case T.CompressedLongArray:
      return repeat(r, () => zigzag64(r.varUint64()))
    case T.CustomTypeArray: {
      const len = r.count()
      const code = r.byte()
      const out: CustomType[] = []
      for (let i = 0; i < len; i++) out.push({ customType: code, data: Buffer.from(r.bytes(r.varUint32())) })
      return out
    }
    case T.DictionaryArray: {
      const header = dictionaryType(r)
      return repeat(r, () => dictionaryElements(r, header))
    }
    case T.HashtableArray:
      return repeat(r, () => hashtable(r))
    default:
      throw new TypeError(`protocol18: unsupported type code ${typeCode} at ${r.pos - 1}`)
  }
}

function repeat<V extends PhotonValue>(r: Reader, fn: () => V): V[] {
  const len = r.count()
  const out = new Array<V>(len)
  for (let i = 0; i < len; i++) out[i] = fn()
  return out
}

function string(r: Reader): string {
  const len = r.varUint32()
  return len === 0 ? '' : r.bytes(len).toString('utf8')
}

function customType(r: Reader, code: number): CustomType {
  return { customType: code, data: Buffer.from(r.bytes(r.varUint32())) }
}

function booleanArray(r: Reader): boolean[] {
  const len = r.count()
  const out = new Array<boolean>(len)
  let i = 0
  while (i < len) {
    const b = r.byte()
    for (let bit = 0; bit < 8 && i < len; bit++) out[i++] = (b & (1 << bit)) !== 0
  }
  return out
}

function hashtable(r: Reader): Record<string, PhotonValue> {
  const size = r.count()
  const out: Record<string, PhotonValue> = {}
  for (let i = 0; i < size; i++) {
    const key = deserialize(r)
    const value = deserialize(r)
    if (key != null) out[String(key)] = value
  }
  return out
}

interface DictionaryHeader {
  keyType: number
  valueType: number
}

// Typed dictionaries carry a key/value type header. Nested dictionary/array value types
// add extra header bytes which must be consumed (mirrors DeserializeDictionaryType).
function dictionaryType(r: Reader): DictionaryHeader {
  const keyType = r.byte()
  let valueType = r.byte()
  if (valueType === T.Dictionary) {
    nestedDictionaryType(r)
  } else if (valueType === T.Array) {
    skipArrayType(r)
    valueType = T.Unknown
  }
  return { keyType, valueType }
}

function nestedDictionaryType(r: Reader): void {
  r.byte()
  const valueType = r.byte()
  if (valueType === T.Dictionary) nestedDictionaryType(r)
  else if (valueType === T.Array) skipArrayType(r)
}

function skipArrayType(r: Reader): void {
  let code = r.byte()
  while (code === T.Array) code = r.byte()
}

function dictionaryElements(r: Reader, { keyType, valueType }: DictionaryHeader): Record<string, PhotonValue> {
  const size = r.count()
  const out: Record<string, PhotonValue> = {}
  for (let i = 0; i < size; i++) {
    const key = keyType === T.Unknown ? deserialize(r) : deserialize(r, keyType)
    const value = valueType === T.Unknown ? deserialize(r) : deserialize(r, valueType)
    if (key != null) out[String(key)] = value
  }
  return out
}

function dictionary(r: Reader): Record<string, PhotonValue> {
  return dictionaryElements(r, dictionaryType(r))
}

export function parameterTable(r: Reader): Parameters {
  const size = r.byte()
  const params: Parameters = {}
  for (let i = 0; i < size; i++) {
    const key = r.byte()
    params[key] = deserialize(r, r.byte())
  }
  return params
}

export function operationRequest(r: Reader): OperationRequest {
  const operationCode = r.byte()
  return { operationCode, parameters: parameterTable(r) }
}

export function operationResponse(r: Reader): OperationResponse {
  const operationCode = r.byte()
  const returnCode = r.int16()
  const debugMessage = deserialize(r, r.byte())
  return {
    operationCode,
    returnCode,
    debugMessage: typeof debugMessage === 'string' ? debugMessage : '',
    parameters: parameterTable(r),
  }
}

export function eventData(r: Reader): EventData {
  const code = r.byte()
  return { code, parameters: parameterTable(r) }
}
