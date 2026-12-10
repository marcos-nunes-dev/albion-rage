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

const { multiReport } = await import('../src/lib/multi-report')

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
  it("reads each battle's report once: the default reading serves when it is the side chosen, the side's own file otherwise", async () => {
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
    expect(reads).toEqual(['b1|', 'b2|', 'b3|', 'b3|guild1'])
    expect(combined).toEqual([
      { id: 'b1', side: 'only' },
      { id: 'b2', side: 'guild1' },
      { id: 'b3', side: 'guild1' },
    ])
    expect(built?.sides).toEqual({ b1: null, b2: 'guild1', b3: 'guild1' })
  })
})
