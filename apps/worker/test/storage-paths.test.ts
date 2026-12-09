import { describe, expect, it } from 'vitest'
import { inOwnFolder } from '../src/storage-paths'

const row = (storage_path: string) => ({ storage_path, session_id: 'S', user_id: 'U' })

describe('a recording row names only a file in its own folder', () => {
  it('its own session/user folder', () => {
    expect(inOwnFolder(row('S/U/1733700000000-1.ndjson.gz'))).toBe(true)
    expect(inOwnFolder(row('S/U/sub/f.gz'))).toBe(true)
  })

  it('never another folder, by prefix or by dot segments', () => {
    expect(inOwnFolder(row('S/U/../../B/V/f.ndjson.gz'))).toBe(false)
    expect(inOwnFolder(row('S/U/./f.gz'))).toBe(false)
    expect(inOwnFolder(row('S/U//f.gz'))).toBe(false)
    expect(inOwnFolder(row('S/U/'))).toBe(false)
    expect(inOwnFolder(row('S/V/f.gz'))).toBe(false)
    expect(inOwnFolder(row('SS/U/f.gz'))).toBe(false)
  })
})
