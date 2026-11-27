// JSON encoding that round-trips the Photon values JSON cannot represent (Buffer, bigint).

const BUFFER_KEY = '$b'
const BIGINT_KEY = '$n'

export function toJson(value: unknown): string {
  return JSON.stringify(value, replacer)
}

export function fromJson<T>(text: string): T {
  return JSON.parse(text, reviver) as T
}

function replacer(_key: string, value: unknown): unknown {
  if (typeof value === 'bigint') return { [BIGINT_KEY]: value.toString() }
  if (isSerializedBuffer(value)) return { [BUFFER_KEY]: Buffer.from(value.data).toString('hex') }
  return value
}

function reviver(_key: string, value: unknown): unknown {
  if (typeof value === 'object' && value !== null) {
    const record = value as Record<string, unknown>
    if (typeof record[BUFFER_KEY] === 'string') return Buffer.from(record[BUFFER_KEY], 'hex')
    if (typeof record[BIGINT_KEY] === 'string') return BigInt(record[BIGINT_KEY])
  }
  return value
}

function isSerializedBuffer(value: unknown): value is { type: 'Buffer'; data: number[] } {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { type?: unknown }).type === 'Buffer' &&
    Array.isArray((value as { data?: unknown }).data)
  )
}
