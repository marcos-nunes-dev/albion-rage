// The download cache never decides that a storage file is garbage: a cached copy cut short (a restart
// in the middle of its write) or damaged is dropped and the file downloaded again; only the downloaded
// bytes are judged, and only those are purged. Cache writes go through a temp name.

import { createHash, randomUUID } from 'node:crypto'
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { type AlbionEvent, serializeSegment } from '@ang/albion'
import { loadGameData, MINI_FIXTURE_DIR } from '@ang/game-data/node'
import { describe, expect, it } from 'vitest'

// the cache directory is read when the module loads: set before the import
const dir = mkdtempSync(join(tmpdir(), 'ang-cache-garbage-'))
process.env.ANG_CACHE_DIR = dir
const { readRows } = await import('../src/analyze')
const { io } = await import('../src/ops')
type RecordingRow = import('../src/analyze').RecordingRow

const gd = loadGameData(MINI_FIXTURE_DIR)
const meta = {
  format: 'ang-segment',
  version: 1,
  recorder: { name: 'Rec', guid: null, objectId: 1 },
  appVersion: '0.9.8',
  gameDataVersion: 't',
  server: 'live01-win-01.dc02.albiononline.com:5056',
  cluster: '4000',
  start: 1000,
  end: 2000,
  clock: { offset: 0, samples: 0, jitter: 0 },
  stats: { messages: 0, events: 0, anomalies: {}, retransmissions: 0, fragmentsDropped: 0, decodeErrors: 0 },
}
const presence = (ts: number, objectId: number): AlbionEvent => ({ ts, tick: ts, type: 'presence', objectId })
const good = gzipSync(serializeSegment({ meta, events: [presence(1000, 1), presence(1500, 2)], raw: [] } as never))

const S = randomUUID()
const U = randomUUID()
const row = (name: string): RecordingRow => ({
  storage_path: `${S}/${U}/${name}`,
  uploaded_at: new Date().toISOString(),
  session_id: S,
  user_id: U,
  cluster: '4000',
  start_at: '2026-12-10T00:00:00Z',
  end_at: '2026-12-10T00:10:00Z',
})
const cachedFile = (r: RecordingRow) => join(dir, createHash('sha1').update(`${r.storage_path}|${r.uploaded_at}`).digest('hex'))

function fakeDb(files: Record<string, Buffer>) {
  const removed: string[][] = []
  const db = {
    rpc: async () => ({ data: true, error: null }),
    storage: {
      from: () => ({
        download: async (path: string) => {
          const bytes = files[path.split('/')[2] ?? '']
          return bytes
            ? { data: new Blob([new Uint8Array(bytes)]), error: null }
            : { data: null, error: { message: 'not found', status: 404 } }
        },
        remove: async (paths: string[]) => {
          removed.push(paths)
          return { data: [], error: null }
        },
      }),
    },
  }
  return { db: db as never, removed }
}

describe('a cached copy that does not read', () => {
  it('is downloaded again and read, never purged from storage', async () => {
    const r = row('good.ndjson.gz')
    const { db, removed } = fakeDb({ 'good.ndjson.gz': good })
    expect((await readRows(db, gd, [r])).segments).toHaveLength(1)
    // written whole under its name, no temp file left
    expect(readFileSync(cachedFile(r))).toEqual(good)
    expect(readdirSync(dir).filter((n) => n.endsWith('.tmp'))).toEqual([])
    // the worker's copy cut short (as a restart midway through the old direct write left it)
    writeFileSync(cachedFile(r), good.subarray(0, good.length >> 1))
    const downloads = io.downloads
    const again = await readRows(db, gd, [r])
    expect(again.segments).toHaveLength(1)
    expect(again.badFiles).toBe(0)
    expect(again.purgedRejected).toBe(0)
    expect(removed).toEqual([])
    expect(io.downloads).toBe(downloads + 1)
    // the cache holds the good copy again
    expect(readFileSync(cachedFile(r))).toEqual(good)
  })

  it('is purged only when the downloaded bytes are garbage too, and the count comes back', async () => {
    const r = row('junk.ndjson.gz')
    const { db, removed } = fakeDb({ 'junk.ndjson.gz': gzipSync(Buffer.from('x'.repeat(100))) })
    const read = await readRows(db, gd, [r])
    expect(read.purgedRejected).toBe(1)
    expect(read.purgeError).toBeNull()
    expect(removed).toEqual([[r.storage_path]])
  })

  it('says why the purge failed, without failing the read', async () => {
    const r = row('junk2.ndjson.gz')
    const { db } = fakeDb({ 'junk2.ndjson.gz': Buffer.from('hello') })
    const failing = { ...(db as object), rpc: async () => ({ data: null, error: { message: 'rpc down' } }) } as never
    const read = await readRows(failing, gd, [r])
    expect(read.purgedRejected).toBe(0)
    expect(read.purgeError).toBe('rpc down')
    expect(read.badFiles).toBe(1)
  })
})
