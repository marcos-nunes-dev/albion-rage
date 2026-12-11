import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('../src/lib/battles', () => ({ battle: vi.fn(), resolveBattleId: vi.fn() }))
/** Each battle's readings: by side key (the first is the default one, the battle's own file). */
const readings: Record<string, Record<string, { name: string; guild: string; friendly: boolean }[]>> = {}
const reads: string[] = []
vi.mock('../src/lib/stored-reports', () => ({
  battleReport: async (id: string, lado?: string | null) => {
    reads.push(`${id}|${lado ?? ''}`)
    const sides = Object.keys(readings[id] ?? {})
    const side = lado && sides.includes(lado) ? lado : (sides[0] as string)
    return {
      report: { id, side, battles: [{ players: readings[id]?.[side] ?? [] }] },
      side: sides.length > 1 ? side : null,
      fallback: false,
    }
  },
}))
const combined: { id: string; side: string }[] = []
vi.mock('@ang/analysis', () => ({
  FightCombiner: class {
    add(id: string, report: { side: string }) {
      combined.push({ id, side: report.side })
      return true
    }
    finish() {
      return { combined: true }
    }
  },
}))

const { multiBattles, multiReport } = await import('../src/lib/multi-report')
const battles = await import('../src/lib/battles')

const ours = { name: 'Player1', guild: 'Guild1' }
const theirs = { name: 'Player2', guild: 'Guild3' }
const reading = (friend: typeof ours) => [
  { ...ours, friendly: friend === ours },
  { ...theirs, friendly: friend === theirs },
]
const side = (key: string, players: string[]) => ({ key, label: key, accounts: 1, sessions: [], players })
const row = (id: string, sides: ReturnType<typeof side>[]) => ({
  row: {
    id,
    cluster: null,
    startAt: '',
    endAt: '',
    summary: { guilds: [{ name: 'Guild1' }, { name: 'Guild3' }] } as never,
    confirmed: true,
    version: '1',
    sides,
  },
  ready: true,
})

describe('several battles read together', () => {
  // the first pass keeps only each battle's players (whose reading), never the reports (20 parsed reports at once
  // were hundreds of MB); the second reads the chosen side's report (stored-reports' short cache serves the
  // default one again: the same key as the side it names)
  it("reads each battle's default report to choose the side, then the chosen side's report to combine", async () => {
    // b1: one side recorded; b2: both, Guild1 the default; b3: both, Guild3 the default
    readings.b1 = { only: reading(ours) }
    readings.b2 = { guild1: reading(ours), guild3: reading(theirs) }
    readings.b3 = { guild3: reading(theirs), guild1: reading(ours) }
    const built = await multiReport(
      [
        row('b1', []),
        row('b2', [side('guild1', ['Player1']), side('guild3', ['Player2'])]),
        row('b3', [side('guild3', ['Player2']), side('guild1', ['Player1'])]),
      ],
      null,
      'visitor',
    )
    expect(built?.guild).toBe('Guild1')
    // the first pass newest first (what it leaves in the cache is what the second reads first)
    expect(reads).toEqual(['b3|', 'b2|', 'b1|', 'b1|', 'b2|guild1', 'b3|guild1'])
    expect(combined).toEqual([
      { id: 'b1', side: 'only' },
      { id: 'b2', side: 'guild1' },
      { id: 'b3', side: 'guild1' },
    ])
    expect(built?.sides).toEqual({ b1: null, b2: 'guild1', b3: 'guild1' })
  })
})

// stored-reports' cache: the last RECENT_MAX reads kept (insertion order; a hit does not move an entry)
function downloads(keys: string[], max = 4): number {
  const kept: string[] = []
  let n = 0
  for (const k of keys) {
    if (kept.includes(k)) continue
    n++
    kept.push(k)
    if (kept.length > max) kept.shift()
  }
  return n
}

describe('several battles read together, through the short report cache', () => {
  it('the second pass finds the last reports of the first in the cache, instead of missing every one', async () => {
    reads.length = 0
    const ids = Array.from({ length: 8 }, (_, i) => `c${i}`)
    for (const id of ids) readings[id] = { only: reading(ours) }
    await multiReport(
      ids.map((id) => row(id, [])),
      null,
      'visitor-2',
    )
    // each battle read twice (16 reads): 8 downloads, then 4 served by the cache; in the same order both
    // times all 16 were downloads
    expect(reads).toHaveLength(16)
    expect(downloads(reads)).toBe(12)
    expect(downloads([...reads.slice(0, 8)].reverse().concat(reads.slice(8)))).toBe(16)
  })
})

describe("an address's battles", () => {
  it('are read once for the page and every card it fetches next (a short cache, not two queries per battle each time)', async () => {
    const ids = ['aaaaaaa1-0000-0000-0000-000000000001', 'aaaaaaa2-0000-0000-0000-000000000002']
    vi.mocked(battles.resolveBattleId).mockImplementation(async (ref: string) => ref)
    vi.mocked(battles.battle).mockImplementation(
      async (id: string) => ({ battle: { id, startAt: '2026-12-01T00:00:00Z' }, listed: true, report: { ready: true } }) as never,
    )
    const first = await multiBattles(ids.join(','))
    const again = await multiBattles(ids.join(','))
    expect(first.map((b) => b.row.id)).toEqual(ids)
    expect(again).toBe(first)
    expect(vi.mocked(battles.battle)).toHaveBeenCalledTimes(2)
  })
})
