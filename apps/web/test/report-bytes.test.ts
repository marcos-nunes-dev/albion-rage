import { gzipSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
/** The storage: gzipped files by path, and every download in order. */
const bucket = new Map<string, Buffer>()
const downloads: string[] = []
vi.mock('../src/lib/service-client', () => ({
  serviceClient: () => ({
    storage: {
      from: () => ({
        download: async (path: string) => {
          downloads.push(path)
          const bytes = bucket.get(path)
          return bytes
            ? { data: new Blob([new Uint8Array(bytes)]), error: null }
            : { data: null, error: { status: 404, message: 'not found' } }
        },
      }),
    },
  }),
}))
vi.mock('../src/lib/supabase', () => ({
  publicClient: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) }) }),
}))

const { battleReport, sessionReportFile } = await import('../src/lib/stored-reports')
const { storageReads } = await import('../src/lib/report-bytes')

const sides = [{ key: 'guild1', label: 'Guild1', accounts: 1, sessions: ['s1'], players: [] }]
const row = (reportAt: string) => ({ report_stored: true, sides, report_at: reportAt })
const put = (path: string, report: unknown) => {
  const bytes = gzipSync(Buffer.from(JSON.stringify(report)))
  bucket.set(path, bytes)
  return bytes.length
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  bucket.clear()
  downloads.length = 0
  storageReads.downloads = 0
  storageReads.bytes = 0
})
afterEach(() => {
  vi.useRealTimers()
})

describe("the reports' files, kept gzipped by version", () => {
  it('a version read again after the parsed copy is gone is parsed again, not downloaded again', async () => {
    const size = put('battles/k1.json.gz', { who: 'k1' })
    expect((await battleReport('k1', null, row('v1')))?.report).toEqual({ who: 'k1' })
    // past the parsed cache's while
    vi.setSystemTime(Date.now() + 10 * 60_000)
    expect((await battleReport('k1', null, row('v1')))?.report).toEqual({ who: 'k1' })
    expect(downloads).toEqual(['battles/k1.json.gz'])
    expect(storageReads).toMatchObject({ downloads: 1, bytes: size })
    // a new version (the battle rebuilt) is downloaded
    put('battles/k1.json.gz', { who: 'k1 again' })
    expect((await battleReport('k1', null, row('v2')))?.report).toEqual({ who: 'k1 again' })
    expect(downloads).toHaveLength(2)
  })

  it('counts every download and its bytes; a missing file is not kept', async () => {
    const a = put('battles/k2.json.gz', { who: 'k2' })
    const b = put('sessions/s9.json.gz', { who: 's9' })
    await battleReport('k2', null, row('v1'))
    expect(await sessionReportFile('s9', 'g1')).toEqual({ who: 's9' })
    expect(await sessionReportFile('missing', 'g1')).toBeNull()
    expect(await sessionReportFile('missing', 'g1')).toBeNull()
    expect(storageReads).toMatchObject({ downloads: 2, bytes: a + b })
    expect(downloads.filter((d) => d === 'sessions/missing.json.gz')).toHaveLength(2)
  })
})
