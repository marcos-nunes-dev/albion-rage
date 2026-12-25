import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('../src/lib/service-client', () => ({ serviceClient: () => ({}) }))
// the database column of older reports: none here
vi.mock('../src/lib/supabase', () => ({
  publicClient: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) }) }),
}))
/** The storage: files by id, and every read in order. */
const files = new Map<string, unknown>()
const reads: string[] = []
let failNext = false
vi.mock('@ang/server/reports', () => ({
  readReportFile: async (_db: unknown, _kind: string, id: string) => {
    reads.push(id)
    await Promise.resolve()
    if (failNext) {
      failNext = false
      throw new Error('storage down')
    }
    return files.get(id) ?? null
  },
}))

const { battleReport, knownShape, reportVersionKey } = await import('../src/lib/stored-reports')

const sides = [
  { key: 'guild1', label: 'Guild1', accounts: 2, sessions: ['s1'], players: [] },
  { key: 'guild3', label: 'Guild3', accounts: 1, sessions: ['s2'], players: [] },
]
const row = (reportAt: string) => ({ report_stored: true, sides, report_at: reportAt })

beforeEach(() => {
  files.clear()
  reads.length = 0
})

describe("a battle's report, read from storage", () => {
  it("a side whose file is not there yet reads the default side's, said so and never kept under the side asked", async () => {
    files.set('b1', { who: 'guild1' })
    const first = await battleReport('b1', 'guild3', row('v1'))
    expect(first).toEqual({ report: { who: 'guild1' }, side: 'guild1', fallback: true })
    // asked again: read again (the default side's reading is not the answer for guild3)
    await battleReport('b1', 'guild3', row('v1'))
    expect(reads).toEqual(['b1.side-guild3', 'b1', 'b1.side-guild3', 'b1'])
    // its file arrives: its own reading, kept
    files.set('b1.side-guild3', { who: 'guild3' })
    expect(await battleReport('b1', 'guild3', row('v1'))).toEqual({ report: { who: 'guild3' }, side: 'guild3', fallback: false })
    await battleReport('b1', 'guild3', row('v1'))
    expect(reads.filter((r) => r === 'b1.side-guild3')).toHaveLength(3)
  })

  it('the default side is read once for everyone asking at the same time, and again for a new report', async () => {
    files.set('b2', { who: 'guild1' })
    const asked = await Promise.all([battleReport('b2', null, row('v1')), battleReport('b2', 'unknown-side', row('v1'))])
    expect(asked.map((x) => x?.fallback)).toEqual([false, false])
    expect(reads).toEqual(['b2'])
    // the battle was analyzed again (another report_at): its new file is read
    await battleReport('b2', null, row('v2'))
    expect(reads).toEqual(['b2', 'b2'])
  })

  it('a failed read is not kept: the next one reads again', async () => {
    files.set('b3', { who: 'guild1' })
    failNext = true
    await expect(battleReport('b3', null, row('v1'))).rejects.toThrow('storage down')
    expect((await battleReport('b3', null, row('v1')))?.report).toEqual({ who: 'guild1' })
    expect(reads).toEqual(['b3', 'b3'])
  })

  it('the fight read last stays when a 5th one opens: the oldest read goes, not the first one read', async () => {
    for (const id of ['c1', 'c2', 'c3', 'c4', 'c5']) files.set(id, { who: id })
    for (const id of ['c1', 'c2', 'c3', 'c4']) await battleReport(id, null, row('v1'))
    // c1 read again (kept), then a 5th fight opens
    await battleReport('c1', null, row('v1'))
    await battleReport('c5', null, row('v1'))
    reads.length = 0
    await battleReport('c1', null, row('v1'))
    expect(reads).toEqual([])
    // c2 was the one read longest ago: it went
    await battleReport('c2', null, row('v1'))
    expect(reads).toEqual(['c2'])
  })

  it('keeps what each version read has (its panels), so an ask for what is not there is refused without reading again', async () => {
    files.set('b9', { battles: [{ engagements: [{ phases: [{}] }], singles: [], breakdowns: { Alice: {} } }] })
    await battleReport('b9', null, row('v1'))
    expect(knownShape(reportVersionKey('b9', 'guild1', 'v1'))).toEqual({ fights: [{ phases: 1, events: 0, players: ['Alice'] }] })
    // another version: unknown until read
    expect(knownShape(reportVersionKey('b9', 'guild1', 'v2'))).toBeUndefined()
  })
})
