// A file the analysis refuses as garbage (never a recording, whatever the worker) is removed at once: kept
// for the 7 days of the others it would hold the storage budget. One refused for what another worker
// might read (a newer segment version) stays.

import { randomUUID } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { type AlbionEvent, serializeSegment } from '@ang/albion'
import { loadGameData, MINI_FIXTURE_DIR } from '@ang/game-data/node'
import { describe, expect, it } from 'vitest'
import { inTime, MAX_END_AFTER_UPLOAD_MS, type RecordingRow, readRows, readSegmentFile } from '../src/analyze'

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
const file = (m: object = meta) => gzipSync(serializeSegment({ meta: m, events: [presence(1000, 1), presence(1500, 2)], raw: [] } as never))

describe('what a refused file is', () => {
  it('garbage: not gzip of a segment, not a segment, an impossible time', () => {
    expect(readSegmentFile(Buffer.from('hello'), gd)).toEqual({ read: null, garbage: true })
    expect(readSegmentFile(gzipSync(Buffer.from('{"meta":{"format":"other"}}\n')), gd).garbage).toBe(true)
    expect(readSegmentFile(Buffer.from([0x1f, 0x8b, 1, 2, 3]), gd).garbage).toBe(true)
    expect(readSegmentFile(file({ ...meta, start: 2000, end: 1000 }), gd).garbage).toBe(true)
  })

  it('not garbage: a segment version this worker does not read yet', () => {
    expect(readSegmentFile(file({ ...meta, version: 2 }), gd)).toEqual({ read: null, garbage: false })
  })

  it('a real file is read', () => {
    const r = readSegmentFile(file(), gd)
    expect(r.garbage).toBe(false)
    expect(r.read?.segment.events).toHaveLength(2)
  })
})

describe('a file that ends after its upload', () => {
  const uploaded = '2026-12-25T12:00:00.000Z'
  const at = Date.parse(uploaded)
  const ending = (end: number) => readSegmentFile(file({ ...meta, start: end - 1000, end }), gd)

  it('is garbage past an hour after the upload (a forged time)', () => {
    expect(inTime(ending(at + MAX_END_AFTER_UPLOAD_MS + 1), uploaded)).toEqual({ read: null, garbage: true })
  })

  it('is read within the hour (a PC clock ahead) and before the upload', () => {
    expect(inTime(ending(at + MAX_END_AFTER_UPLOAD_MS), uploaded).read).not.toBeNull()
    expect(inTime(ending(at - 60_000), uploaded).read).not.toBeNull()
  })

  it('an unreadable file stays what it was', () => {
    const skipped = readSegmentFile(file({ ...meta, version: 2 }), gd)
    expect(inTime(skipped, uploaded)).toBe(skipped)
  })
})

describe('reading a fight removes its garbage files', () => {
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
  const files: Record<string, Buffer> = {
    'good.ndjson.gz': file(),
    'junk.ndjson.gz': gzipSync(Buffer.from('x'.repeat(100))),
    'newer.ndjson.gz': file({ ...meta, version: 2 }),
    'future.ndjson.gz': file({ ...meta, start: Date.now() + 3 * 3600_000, end: Date.now() + 4 * 3600_000 }),
  }
  const fakeDb = () => {
    const marked: unknown[] = []
    const removed: string[][] = []
    const db = {
      rpc: async (name: string, args: unknown) => {
        marked.push([name, args])
        return { data: true, error: null }
      },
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
    return { db: db as never, marked, removed }
  }

  it('the garbage file goes (its row marked first), the others stay', async () => {
    const { db, marked, removed } = fakeDb()
    const rows = Object.keys(files).map(row)
    const read = await readRows(db, gd, rows)
    expect(read.segments).toHaveLength(1)
    expect(read.badFiles).toBe(3)
    const junk = rows[1] as RecordingRow
    const future = rows[3] as RecordingRow
    expect(marked).toEqual([
      ['recording_mark_rejected', { p_path: junk.storage_path, p_uploaded_at: junk.uploaded_at }],
      ['recording_mark_rejected', { p_path: future.storage_path, p_uploaded_at: future.uploaded_at }],
    ])
    expect(removed).toEqual([[junk.storage_path, future.storage_path]])
  })
})
