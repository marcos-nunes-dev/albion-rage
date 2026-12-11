import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { inOwnFolder, RECORDING_PATH, recordingPathOk } from '../src/storage-paths'

const S = '6f1c2a9e-1b2c-4d3e-8f4a-5b6c7d8e9f00'
const U = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d'
const OTHER = 'ffffffff-ffff-4fff-8fff-ffffffffffff'
const row = (storage_path: string) => ({ storage_path, session_id: S, user_id: U })

describe('a recording row names only a file in its own folder', () => {
  it('the names the apps give their files', () => {
    expect(inOwnFolder(row(`${S}/${U}/1733700000000-1.ndjson.gz`))).toBe(true)
    expect(inOwnFolder(row(`${S}/${U}/Caller-2026-12-10T21-04-05.3-0309.sessao-6f1c2a9e-1765400000000.p0.ndjson.gz`))).toBe(true)
    // a window start with a fraction of a millisecond, a map with no name yet
    expect(inOwnFolder(row(`${S}/${U}/gravador-2026-12-10T21-04-05.12-sem-mapa.sessao-6f1c2a9e-1765400000000.5.p3.ndjson.gz`))).toBe(true)
    expect(inOwnFolder(row(`${S}/${U}/seg_1.ndjson.gz`))).toBe(true)
  })

  it('never another folder, by prefix, dot segments, encodings or backslashes', () => {
    expect(inOwnFolder(row(`${S}/${U}/../../${OTHER}/${U}/f.ndjson.gz`))).toBe(false)
    expect(inOwnFolder(row(`${S}/${U}/./f.gz`))).toBe(false)
    expect(inOwnFolder(row(`${S}/${U}//f.gz`))).toBe(false)
    expect(inOwnFolder(row(`${S}/${U}/`))).toBe(false)
    expect(inOwnFolder(row(`${S}/${U}/sub/f.gz`))).toBe(false)
    expect(inOwnFolder(row(`${S}/${OTHER}/f.gz`))).toBe(false)
    expect(inOwnFolder(row(`${OTHER}/${U}/f.gz`))).toBe(false)
    expect(inOwnFolder(row(`${S}/${U}/%2e%2e`))).toBe(false)
    expect(inOwnFolder(row(`${S}/${U}/%2e%2e%2f%2e%2e%2f${OTHER}`))).toBe(false)
    expect(inOwnFolder(row(`${S}/${U}/%2E.`))).toBe(false)
    expect(inOwnFolder(row(`${S}/${U}/..\\..\\${OTHER}`))).toBe(false)
    expect(inOwnFolder(row(`${S}/${U}/a%5c..%5cb`))).toBe(false)
    expect(inOwnFolder(row(`${S}/${U}/a\\b`))).toBe(false)
    expect(inOwnFolder(row(`${S}/${U}/..`))).toBe(false)
    expect(inOwnFolder(row(`${S}/${U}/.hidden`))).toBe(false)
    expect(inOwnFolder(row(`${S}/${U}/a..b.gz`))).toBe(false)
    expect(inOwnFolder(row(`${S}/${U}/f.gz?x=1`))).toBe(false)
    expect(inOwnFolder(row(`${S}/${U}/f.gz#x`))).toBe(false)
    expect(inOwnFolder(row(`${S}/${U}/f gz`))).toBe(false)
  })

  it('the folder names are the ids themselves', () => {
    expect(recordingPathOk(`${S.toUpperCase()}/${U}/f.gz`)).toBe(false)
    expect(recordingPathOk(`S/U/f.gz`)).toBe(false)
    expect(recordingPathOk(`${S}/${U}/${'a'.repeat(255)}`)).toBe(true)
    expect(recordingPathOk(`${S}/${U}/${'a'.repeat(256)}`)).toBe(false)
  })
})

describe("the database's rule is the worker's", () => {
  // the newest migration that defines recording_path_ok is the one in force
  const dir = join(__dirname, '../../../supabase/migrations')
  const latest = readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((f) => readFileSync(join(dir, f), 'utf8'))
    .filter((sql) => /create or replace function public\.recording_path_ok\(/i.test(sql))
    .at(-1)
  it('recording_path_ok matches RECORDING_PATH and refuses two dots in a row', () => {
    expect(latest).toBeDefined()
    const body = latest?.slice(latest.search(/function public\.recording_path_ok\(/i)) ?? ''
    const pattern = /p ~ '([^']+)'/.exec(body)?.[1]
    // the same pattern, the JS one with its slashes escaped
    expect(pattern).toBe(RECORDING_PATH.source.replaceAll('\\/', '/'))
    expect(body).toMatch(/strpos\(p, '\.\.'\) = 0/)
  })
})
