import { existsSync, mkdirSync, mkdtempSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { cleanRecordings, clearRecordings, pendingParts, RAW_FILE, recordingsUsage, storageUsage } from '../src/main/retention'
import { clearUpdaterCache, updaterCacheDir } from '../src/main/updates'

const NOW = Date.parse('2026-12-20T15:00:00Z')
const keep = (keepDays: number, o: { rawDays?: number; maxBytes?: number | null; open?: Set<string> } = {}) => ({
  keepDays,
  rawDays: o.rawDays ?? 2,
  maxBytes: o.maxBytes ?? null,
  open: o.open,
  now: NOW,
})

/** A recordings folder: day folders with a segment, a raw journal and session parts (sent or not). */
function fixture(): string {
  const base = mkdtempSync(join(tmpdir(), 'ang-retention-'))
  const day = (d: string, files: Record<string, string>) => {
    mkdirSync(join(base, d), { recursive: true })
    for (const [name, body] of Object.entries(files)) writeFileSync(join(base, d, name), body)
  }
  const part = (uploaded: boolean) =>
    JSON.stringify({ fileName: 'x', sessionId: 's1', savedAt: 100, uploadedAt: uploaded ? 200 : null, start: 0, end: 1 })
  // 30 days old: a sent part, one still waiting (offline for weeks), a segment, the raw journal
  day('2026-11-20', {
    'p-2026-11-20T10-00-00.1-0301.ndjson.gz': 'seg',
    'p-2026-11-20T10-00-00.1-0301.sessao-a.p0.ndjson.gz': 'sent',
    'p-2026-11-20T10-00-00.1-0301.sessao-a.p0.ndjson.gz.upload.json': part(true),
    'p-2026-11-20T10-00-00.1-0301.sessao-b.p0.ndjson.gz': 'waiting',
    'p-2026-11-20T10-00-00.1-0301.sessao-b.p0.ndjson.gz.upload.json': part(false),
    'captura-2026-11-20T10-00-00.pcap': 'raw'.repeat(100),
  })
  // 5 days old: the segments stay (7 days), the raw journal goes (2 days)
  day('2026-12-15', { 'p-2026-12-15T10-00-00.1-0301.ndjson.gz': 'seg', 'captura-2026-12-15T10-00-00.pcap.gz': 'raw' })
  // today: nothing goes
  day('2026-12-20', { 'p-2026-12-20T10-00-00.1-0301.ndjson.gz': 'seg', 'captura-2026-12-20T10-00-00.pcap.gz': 'raw' })
  writeFileSync(join(base, 'notes.txt'), 'not a day folder')
  return base
}

describe('cleaning the recordings folder', () => {
  it('keeps 7 days, the raw journals 2, and never what waits for its upload', async () => {
    const base = fixture()
    const r = await cleanRecordings(base, keep(7))
    expect(readdirSync(join(base, '2026-11-20')).sort()).toEqual([
      'p-2026-11-20T10-00-00.1-0301.sessao-b.p0.ndjson.gz',
      'p-2026-11-20T10-00-00.1-0301.sessao-b.p0.ndjson.gz.upload.json',
    ])
    expect(readdirSync(join(base, '2026-12-15'))).toEqual(['p-2026-12-15T10-00-00.1-0301.ndjson.gz'])
    expect(readdirSync(join(base, '2026-12-20'))).toHaveLength(2)
    expect(existsSync(join(base, 'notes.txt'))).toBe(true)
    expect(r.files).toBe(5)
    expect(r.bytes).toBeGreaterThan(300)
  })

  it('an emptied day folder goes, sub-folders too; the files being written are never touched; 0 = never by age (the journals by theirs)', async () => {
    const base = fixture()
    const open = join(base, '2026-12-15', 'captura-2026-12-15T10-00-00.pcap.gz')
    await cleanRecordings(base, keep(3, { open: new Set([open]) }))
    expect(readdirSync(join(base, '2026-12-15'))).toEqual(['captura-2026-12-15T10-00-00.pcap.gz'])
    const empty = mkdtempSync(join(tmpdir(), 'ang-retention-'))
    mkdirSync(join(empty, '2026-10-01', '_arquivo-ilegivel'), { recursive: true })
    writeFileSync(join(empty, '2026-10-01', 'a.ndjson.gz'), 'x')
    writeFileSync(join(empty, '2026-10-01', '_arquivo-ilegivel', 'b.ndjson.gz'), 'x')
    await cleanRecordings(empty, keep(7))
    expect(existsSync(join(empty, '2026-10-01'))).toBe(false)
    const never = fixture()
    expect(await cleanRecordings(never, keep(0, { rawDays: 7 }))).toEqual({ files: 1, bytes: 300, left: expect.any(Number) })
    expect(readdirSync(join(never, '2026-11-20'))).toHaveLength(5)
  })

  it('raw journals: 0 days = none kept (but the open one), 1 day = today and yesterday', async () => {
    const base = fixture()
    const open = join(base, '2026-12-20', 'captura-2026-12-20T10-00-00.pcap.gz')
    await cleanRecordings(base, keep(7, { rawDays: 0, open: new Set([open]) }))
    expect(readdirSync(base, { recursive: true, encoding: 'utf8' }).filter((f) => f.includes('captura-'))).toEqual([
      join('2026-12-20', 'captura-2026-12-20T10-00-00.pcap.gz'),
    ])
  })

  it('over the space limit: the oldest journals first, then the oldest recordings, never what waits nor what is open', async () => {
    const base = fixture()
    const big = (day: string, name: string, size: number) => writeFileSync(join(base, day, name), Buffer.alloc(size))
    big('2026-12-15', 'captura-2026-12-15T10-00-00.pcap.gz', 4000)
    big('2026-12-20', 'captura-2026-12-20T10-00-00.pcap.gz', 4000)
    big('2026-12-15', 'p-2026-12-15T10-00-00.1-0301.ndjson.gz', 2000)
    big('2026-12-20', 'p-2026-12-20T10-00-00.1-0301.ndjson.gz', 2000)
    const open = join(base, '2026-12-20', 'p-2026-12-20T10-00-00.1-0301.ndjson.gz')
    // 30 days kept by age; only the limit cleans: 12.5 kB of files under a 3 kB ceiling
    await cleanRecordings(base, keep(30, { rawDays: 7, maxBytes: 3000, open: new Set([open]) }))
    const left = readdirSync(base, { recursive: true, encoding: 'utf8' }).filter((f) => f.includes('.'))
    expect(left.sort()).toEqual(
      [
        'notes.txt',
        join('2026-11-20', 'p-2026-11-20T10-00-00.1-0301.sessao-b.p0.ndjson.gz'),
        join('2026-11-20', 'p-2026-11-20T10-00-00.1-0301.sessao-b.p0.ndjson.gz.upload.json'),
        join('2026-12-20', 'p-2026-12-20T10-00-00.1-0301.ndjson.gz'),
      ].sort(),
    )
  })

  it('counts the space used, by kind, and the days kept', async () => {
    const base = fixture()
    const before = await recordingsUsage(base)
    expect(before.days).toBe(3)
    const cache = mkdtempSync(join(tmpdir(), 'ang-updater-'))
    writeFileSync(join(cache, 'installer.exe'), Buffer.alloc(1000))
    const usage = await storageUsage(base, cache)
    expect(usage).toEqual({ raw: 306, fights: expect.any(Number), pending: expect.any(Number), updaterCache: 1000, days: 3 })
    expect(usage.raw + usage.fights + usage.pending).toBe(before.bytes)
    expect(usage.pending).toBeGreaterThan(7)
    const after = await cleanRecordings(base, keep(7))
    // what it left is the folder's size (the space limit's next mark, no second walk)
    expect(after.left).toBe((await recordingsUsage(base)).bytes)
    expect((await recordingsUsage(base)).bytes).toBeLessThan(before.bytes)
    expect(await cleanRecordings(join(base, 'missing'), keep(7))).toEqual({ files: 0, bytes: 0, left: 0 })
  })
})

describe("a sent fight's parts", () => {
  const HOUR = 3600_000
  /** A day folder with one part per case, each with its queue entry. */
  const parts = (cases: Record<string, { savedAt: number; uploadedAt: number | null; end: number; failed?: string }>) => {
    const base = mkdtempSync(join(tmpdir(), 'ang-retention-'))
    const dir = join(base, '2026-12-19')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'p-2026-12-19T10-00-00.1-0301.ndjson.gz'), 'the map')
    for (const [id, c] of Object.entries(cases)) {
      const name = `p-2026-12-19T10-00-00.1-0301.sessao-${id}-1797000000000.p0.ndjson.gz`
      writeFileSync(join(dir, name), 'copy')
      writeFileSync(join(dir, `${name}.upload.json`), JSON.stringify({ fileName: name, sessionId: `${id}-x`, start: 0, ...c }))
    }
    return dir
  }

  it('the copy goes once sent and its battle is past 24 h (frozen on the server); its queue entry stays', async () => {
    const dir = parts({
      // sent two days ago, the fight over two days ago: the copy goes
      aaaaaaaa: { savedAt: NOW - 49 * HOUR, uploadedAt: NOW - 48 * HOUR, end: NOW - 49 * HOUR },
      // sent an hour ago: the battle still takes it
      bbbbbbbb: { savedAt: NOW - 2 * HOUR, uploadedAt: NOW - HOUR, end: NOW - 2 * HOUR },
      // never went up (offline): it waits
      cccccccc: { savedAt: NOW - 49 * HOUR, uploadedAt: null, end: NOW - 49 * HOUR },
      // a newer version saved after its upload: it waits again
      dddddddd: { savedAt: NOW - 30 * HOUR, uploadedAt: NOW - 48 * HOUR, end: NOW - 30 * HOUR },
      // given up on: left as it is
      eeeeeeee: { savedAt: NOW - 49 * HOUR, uploadedAt: null, end: NOW - 49 * HOUR, failed: 'refused' },
    })
    const r = await cleanRecordings(join(dir, '..'), keep(7))
    expect(r.files).toBe(1)
    const left = readdirSync(dir)
    expect(left.filter((f) => f.includes('aaaaaaaa'))).toEqual([
      'p-2026-12-19T10-00-00.1-0301.sessao-aaaaaaaa-1797000000000.p0.ndjson.gz.upload.json',
    ])
    for (const id of ['bbbbbbbb', 'cccccccc', 'dddddddd', 'eeeeeeee']) expect(left.filter((f) => f.includes(id))).toHaveLength(2)
    // the map's own recording stays (a later send cuts its parts from it)
    expect(left).toContain('p-2026-12-19T10-00-00.1-0301.ndjson.gz')
  })
})

describe('a small disk: 1 day, and clearing everything', () => {
  it('1 day keeps today and yesterday, never what waits for its upload', async () => {
    const base = fixture()
    await cleanRecordings(base, keep(1))
    expect(existsSync(join(base, '2026-12-15'))).toBe(false)
    expect(readdirSync(join(base, '2026-12-20'))).toHaveLength(2)
    expect(readdirSync(join(base, '2026-11-20')).filter((f) => f.includes('sessao-b'))).toHaveLength(2)
  })

  it('clearing everything: the files being written stay; what waits for its upload stays only when asked', async () => {
    const base = fixture()
    expect(await pendingParts(base)).toBe(1)
    const open = new Set(
      ['captura-2026-12-20T10-00-00.pcap.gz', 'p-2026-12-20T10-00-00.1-0301.ndjson.gz'].map((f) => join(base, '2026-12-20', f)),
    )
    await clearRecordings(base, { keepPending: true, open })
    expect(readdirSync(join(base, '2026-12-20')).sort()).toEqual([
      'captura-2026-12-20T10-00-00.pcap.gz',
      'p-2026-12-20T10-00-00.1-0301.ndjson.gz',
    ])
    expect(readdirSync(join(base, '2026-11-20')).sort()).toEqual([
      'p-2026-11-20T10-00-00.1-0301.sessao-b.p0.ndjson.gz',
      'p-2026-11-20T10-00-00.1-0301.sessao-b.p0.ndjson.gz.upload.json',
    ])
    expect(existsSync(join(base, '2026-12-15'))).toBe(false)
    // "até o que não subiu"
    const r = await clearRecordings(base, { keepPending: false, open })
    expect(r.files).toBe(2)
    expect(existsSync(join(base, '2026-11-20'))).toBe(false)
    expect(await pendingParts(base)).toBe(0)
  })

  it('deleting the raw captures now: only the journals, never the open one', async () => {
    const base = fixture()
    const open = join(base, '2026-12-20', 'captura-2026-12-20T10-00-00.pcap.gz')
    const r = await clearRecordings(base, { keepPending: true, open: new Set([open]), only: RAW_FILE })
    expect(r.files).toBe(2)
    expect(readdirSync(join(base, '2026-12-20'))).toHaveLength(2)
    expect(readdirSync(join(base, '2026-11-20'))).toHaveLength(5)
  })
})

describe("the player's own files in the recordings folder", () => {
  it('only what the app writes is ever deleted: not a photo, a sub-folder of theirs, nor what a link points to', async () => {
    const base = fixture()
    const day = join(base, '2026-11-20')
    writeFileSync(join(day, 'foto.jpg'), Buffer.alloc(5000))
    mkdirSync(join(day, 'album'))
    writeFileSync(join(day, 'album', 'b.jpg'), 'x')
    const outside = mkdtempSync(join(tmpdir(), 'ang-outside-'))
    writeFileSync(join(outside, 'c.jpg'), 'x')
    symlinkSync(outside, join(base, '2026-11-21'), 'junction')
    await cleanRecordings(base, keep(1, { rawDays: 0, maxBytes: 1 }))
    await clearRecordings(base, { keepPending: false })
    expect(readdirSync(day).sort()).toEqual(['album', 'foto.jpg'])
    expect(readdirSync(join(day, 'album'))).toEqual(['b.jpg'])
    expect(readdirSync(outside)).toEqual(['c.jpg'])
  })

  it('a file being written is never deleted (one left by a crash goes later)', async () => {
    const base = fixture()
    const temp = join(base, '2026-11-20', 'p-2026-11-20T10-00-00.2-0301.ndjson.gz.tmp')
    writeFileSync(temp, 'writing')
    await clearRecordings(base, { keepPending: false })
    expect(existsSync(temp)).toBe(true)
  })

  it("the updater's cache folder is a name, never a way out of %LOCALAPPDATA%", () => {
    const res = mkdtempSync(join(tmpdir(), 'ang-res-'))
    writeFileSync(join(res, 'app-update.yml'), 'updaterCacheDirName: ..\n')
    expect(updaterCacheDir('C:\\x', res)).toBeNull()
    writeFileSync(join(res, 'app-update.yml'), "updaterCacheDirName: '@angrecorder-updater'\n")
    expect(updaterCacheDir('C:\\x', res)).toBe(join('C:\\x', '@angrecorder-updater'))
  })
})

describe("the updater's download cache", () => {
  const cache = (pendingVersion: string | null) => {
    const dir = mkdtempSync(join(tmpdir(), 'ang-updater-'))
    writeFileSync(join(dir, 'installer.exe'), Buffer.alloc(100))
    if (pendingVersion) {
      mkdirSync(join(dir, 'pending'))
      writeFileSync(join(dir, 'pending', `Albion-Rage-Setup-${pendingVersion}.exe`), Buffer.alloc(1000))
      writeFileSync(join(dir, 'pending', 'update-info.json'), JSON.stringify({ fileName: `Albion-Rage-Setup-${pendingVersion}.exe` }))
    }
    return dir
  }

  it('a downloaded installer already installed goes; one still to install stays; "clear" empties it', () => {
    const stale = cache('0.9.7')
    expect(clearUpdaterCache(stale, { current: '0.9.8', all: false })).toBeGreaterThan(1000)
    expect(readdirSync(stale)).toEqual(['installer.exe'])
    const waiting = cache('0.9.9')
    expect(clearUpdaterCache(waiting, { current: '0.9.8', all: false })).toBe(0)
    expect(readdirSync(waiting).sort()).toEqual(['installer.exe', 'pending'])
    expect(clearUpdaterCache(waiting, { current: '0.9.8', all: true })).toBeGreaterThan(1100)
    expect(readdirSync(waiting)).toEqual([])
    expect(clearUpdaterCache(join(waiting, 'missing'), { current: '0.9.8', all: true })).toBe(0)
  })
})
