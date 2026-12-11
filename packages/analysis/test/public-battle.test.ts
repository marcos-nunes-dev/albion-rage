import { describe, expect, it } from 'vitest'
import { fightersOf, isRealBattle, publicReading } from '../src/public-battle'
import type { BattleReport, BattleSummary } from '../src/report'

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

// R-01: a session's own reading copied as the battle's public report loses the faults only its side's lone recorder backed
describe("a session's reading made public", () => {
  it("drops the faults one recorder of the player's own side alone saw", () => {
    const b = {
      players: [],
      breakdowns: {
        Mate: {
          role: 'Dano',
          slots: [],
          totals: { casts: 0, healing: 0, overheal: 0, selfHealing: 0, taken: 0, damage: 0 },
          kills: { took: 0, of: 0 },
          engages: { hit: 0, reacted: 0, died: 0 },
          deaths: [{ t: 140, ready: ['R'], controlled: false, fallS: 8, ownSideOnly: true }],
          lowHealth: [],
          away: [],
          mounted: [],
          controlled: [],
          quietPhases: { quiet: 0, of: 0 },
          activeS: 300,
          seenShare: 1,
          source: 'app',
          notes: [{ tone: 'bad', text: 'x' }],
        },
      },
    }
    const report = publicReading({ battles: [b] } as unknown as BattleReport)
    const notes = report.battles[0]?.breakdowns?.Mate?.notes ?? []
    expect(notes.some((n) => n.tone === 'bad')).toBe(false)
    expect(notes.some((n) => n.text.includes('só uma conta gravou a queda'))).toBe(true)
  })
})
