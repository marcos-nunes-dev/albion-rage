import { describe, expect, it } from 'vitest'
import { fightersOf, isRealBattle, recorderDiedAtEnd, recorderLeftAt } from '../src/public-battle'
import type { BattleSummary } from '../src/report'

const player = (friendly: boolean, dealt: number, taken: number, deaths = 0) =>
  ({ name: Math.random().toString(36), friendly, metrics: { damageToPlayers: dealt, damageFromOpponents: taken, deaths } }) as never
const battle = (players: unknown[]) => ({ players }) as unknown as BattleSummary

describe('real battles', () => {
  it('lists a 5x5 with deaths', () => {
    const b = battle([
      ...Array.from({ length: 5 }, (_, i) => player(true, 1000, 500, i < 1 ? 1 : 0)),
      ...Array.from({ length: 5 }, (_, i) => player(false, 800, 900, i < 2 ? 1 : 0)),
    ])
    expect(fightersOf(b)).toEqual({ ours: 5, theirs: 5 })
    expect(isRealBattle(b)).toBe(true)
  })

  it('never lists a gank, PvE or a fight with nobody dying', () => {
    // 6 gankers on 1 victim
    const gank = battle([...Array.from({ length: 6 }, () => player(true, 900, 0)), player(false, 0, 5000, 1), player(false, 0, 3000, 1)])
    expect(isRealBattle(gank)).toBe(false)
    // players around who never touched the enemy (PvE, passing by)
    const pve = battle([
      ...Array.from({ length: 10 }, () => player(true, 0, 0, 1)),
      ...Array.from({ length: 10 }, () => player(false, 0, 0, 1)),
    ])
    expect(isRealBattle(pve)).toBe(false)
    const skirmish = battle([
      ...Array.from({ length: 6 }, () => player(true, 900, 900)),
      ...Array.from({ length: 6 }, () => player(false, 900, 900)),
    ])
    expect(isRealBattle(skirmish)).toBe(false)
  })

  // one count of deaths: the score's (scoreOf allDeaths), recorded with the report
  it("reads the deaths from the fight's score", () => {
    const players = [
      ...Array.from({ length: 5 }, () => player(true, 900, 900)),
      ...Array.from({ length: 5 }, () => player(false, 900, 900)),
    ]
    const scored = { players, score: { kills: 2, deaths: 1, allDeaths: 3, byGuild: [] } } as unknown as BattleSummary
    expect(isRealBattle(scored)).toBe(true)
    expect(isRealBattle({ ...scored, score: { kills: 1, deaths: 0, allDeaths: 1, byGuild: [] } } as BattleSummary)).toBe(false)
  })
})

// 2026-12-16 audit: the only recorder died 3 s before the recording ended
describe('recorderDiedAtEnd', () => {
  const fall = (victim: string, offsetMs: number) =>
    ({ offsetMs, at: `t${offsetMs}`, type: 'death', ours: true, victim, victimGuild: 'OURS', by: 'Foe', byGuild: 'THEM' }) as const
  const b = (falls: ReturnType<typeof fall>[], recorders = ['Rec1']) => ({
    recorders: recorders.map((name) => ({ name, segments: 1 })),
    falls: [...falls],
    startT: 0,
    endT: 360_000,
  })
  it('every recorder dead in the last seconds: when the last one died', () => {
    expect(recorderDiedAtEnd(b([fall('Rec1', 357_000)]))).toBe('t357000')
    expect(recorderDiedAtEnd(b([fall('Rec1', 340_000), fall('Rec2', 350_000)], ['Rec1', 'Rec2']))).toBe('t350000')
  })
  // 2026-12-21 audit: the only recorder died 30.6 s before the end and kept recording as a ghost
  it('a recorder dead half a minute before the end, recording as a ghost: the recording ended there', () => {
    expect(recorderDiedAtEnd(b([fall('Rec1', 360_000 - 30_600)]))).toBe(`t${360_000 - 30_600}`)
    expect(recorderDiedAtEnd(b([fall('Rec1', 360_000 - 110_000)]))).toBe(`t${360_000 - 110_000}`)
  })
  it('not when one kept recording, or died long before the end', () => {
    expect(recorderDiedAtEnd(b([fall('Rec1', 357_000)], ['Rec1', 'Rec2']))).toBeNull()
    expect(recorderDiedAtEnd(b([fall('Rec1', 200_000)]))).toBeNull()
    expect(recorderDiedAtEnd(b([fall('Player1', 357_000)]))).toBeNull()
  })
})

// 2026-12-22 audit: the recorder rode 300+ m away at 6:41 and 18 deaths came by the kill feed only
describe('recorderLeftAt', () => {
  const fall = (victim: string, offsetMs: number, ours = false) => ({
    offsetMs,
    at: `t${offsetMs}`,
    type: 'death' as const,
    ours,
    victim,
    victimGuild: 'THEM',
    by: 'Player1',
    byGuild: 'OURS',
  })
  const b = (falls: ReturnType<typeof fall>[], fight: [number, number][] = [[225, 401]]) => ({
    recorders: [{ name: 'Rec1', segments: 1 }],
    falls: [...falls],
    startT: 0,
    endT: 581_000,
    start: '2026-12-22T00:00:00.000Z',
    fight,
  })
  const later = [450_000, 460_000, 470_000].map((t, i) => fall(`Foe${i}`, t))
  it('the end of the last fighting seen, with 3+ deaths well after it', () => {
    expect(recorderLeftAt(b(later))).toBe('2026-12-22T00:06:41.000Z')
  })
  it('not with fewer deaths after, deaths right after, no fighting, or a dead recorder (that one says it)', () => {
    expect(recorderLeftAt(b(later.slice(0, 2)))).toBeNull()
    expect(recorderLeftAt(b([410_000, 415_000, 420_000].map((t, i) => fall(`Foe${i}`, t))))).toBeNull()
    expect(recorderLeftAt(b(later, []))).toBeNull()
    expect(recorderLeftAt(b([...later, fall('Rec1', 570_000, true)]))).toBeNull()
  })
})
