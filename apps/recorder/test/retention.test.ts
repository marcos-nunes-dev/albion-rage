import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { cleanRecordings, clearRecordings, pendingParts, recordingsUsage } from '../src/main/retention'

const NOW = Date.parse('2026-12-20T15:00:00Z')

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
  day('2026-12-15', { 'p-2026-12-15T10-00-00.1-0301.ndjson.gz': 'seg', 'captura-2026-12-15T10-00-00.pcap': 'raw' })
  // today: nothing goes
  day('2026-12-20', { 'p-2026-12-20T10-00-00.1-0301.ndjson.gz': 'seg', 'captura-2026-12-20T10-00-00.pcap': 'raw' })
  writeFileSync(join(base, 'notes.txt'), 'not a day folder')
  return base
}

describe('cleaning the recordings folder', () => {
  it('keeps 7 days, the raw journals 2, and never what waits for its upload', () => {
    const base = fixture()
    const r = cleanRecordings(base, 7, { now: NOW })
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

  it('an emptied day folder goes; the run being recorded is never touched; 0 = never clean', () => {
    const base = fixture()
    cleanRecordings(base, 3, { now: NOW, currentFolder: join(base, '2026-12-15') })
    expect(readdirSync(join(base, '2026-12-15'))).toHaveLength(2)
    const empty = mkdtempSync(join(tmpdir(), 'ang-retention-'))
    mkdirSync(join(empty, '2026-10-01'))
    writeFileSync(join(empty, '2026-10-01', 'a.ndjson.gz'), 'x')
    cleanRecordings(empty, 7, { now: NOW })
    expect(existsSync(join(empty, '2026-10-01'))).toBe(false)
    const never = fixture()
    expect(cleanRecordings(never, 0, { now: NOW })).toEqual({ files: 0, bytes: 0 })
    expect(readdirSync(join(never, '2026-11-20'))).toHaveLength(6)
  })

  it('counts the space used and the days kept', () => {
    const base = fixture()
    const before = recordingsUsage(base)
    expect(before.days).toBe(3)
    cleanRecordings(base, 7, { now: NOW })
    expect(recordingsUsage(base).bytes).toBeLessThan(before.bytes)
    expect(cleanRecordings(join(base, 'missing'), 7)).toEqual({ files: 0, bytes: 0 })
  })
})

describe('a small disk: 1 day, and clearing everything', () => {
  it('1 day keeps today and yesterday, never what waits for its upload', () => {
    const base = fixture()
    cleanRecordings(base, 1, { now: NOW })
    expect(existsSync(join(base, '2026-12-15'))).toBe(false)
    expect(readdirSync(join(base, '2026-12-20'))).toHaveLength(2)
    expect(readdirSync(join(base, '2026-11-20')).filter((f) => f.includes('sessao-b'))).toHaveLength(2)
  })

  it('clearing everything: the run being recorded stays; what waits for its upload stays only when asked', () => {
    const base = fixture()
    expect(pendingParts(base)).toBe(1)
    // today's run (its stamp in every file name) is being recorded: untouched
    clearRecordings(base, { keepPending: true, currentRun: '2026-12-20T10-00-00' })
    expect(readdirSync(join(base, '2026-12-20')).sort()).toEqual([
      'captura-2026-12-20T10-00-00.pcap',
      'p-2026-12-20T10-00-00.1-0301.ndjson.gz',
    ])
    expect(readdirSync(join(base, '2026-11-20')).sort()).toEqual([
      'p-2026-11-20T10-00-00.1-0301.sessao-b.p0.ndjson.gz',
      'p-2026-11-20T10-00-00.1-0301.sessao-b.p0.ndjson.gz.upload.json',
    ])
    expect(existsSync(join(base, '2026-12-15'))).toBe(false)
    // "até o que não subiu"
    const r = clearRecordings(base, { keepPending: false, currentRun: '2026-12-20T10-00-00' })
    expect(r.files).toBe(2)
    expect(existsSync(join(base, '2026-11-20'))).toBe(false)
    expect(pendingParts(base)).toBe(0)
  })
})
