import { describe, expect, it } from 'vitest'
import { battleSummary, type FightLine } from '../src/battles'

const line = (players: [string, string, boolean, number, number][], extra: Partial<FightLine> = {}): FightLine => ({
  durationSeconds: 120,
  phases: 1,
  players: players.map(([name, guild, friendly, kills, deaths]) => ({ name, guild, alliance: '', friendly, kills, deaths })),
  deaths: [],
  ...extra,
})

describe("a battle's line on the list", () => {
  // two recorders, each saw part of the fight: one our kills on the left flank, the other on the right
  const left = line([
    ['A', 'OURS', true, 6, 0],
    ['X1', 'THEM', false, 0, 1],
  ])
  const right = line([
    ['B', 'OURS', true, 7, 1],
    ['X2', 'THEM', false, 1, 1],
  ])
  const both = line(
    [
      ['A', 'OURS', true, 6, 0],
      ['B', 'OURS', true, 7, 1],
      ['X1', 'THEM', false, 0, 1],
      ['X2', 'THEM', false, 1, 1],
    ],
    { durationSeconds: 200, phases: 3 },
  )
  const fights = [
    { protected: false, fight: left },
    { protected: false, fight: right },
  ]

  it('before the battle is read as a whole: the largest view of a session, deaths of both sides', () => {
    const { summary } = battleSummary(fights)
    expect(summary.kills).toBe(2)
    expect(summary.sessions).toBe(2)
  })

  it('once read as a whole: its own counts (what its page shows), not the largest view', () => {
    const { summary, players } = battleSummary(fights, both)
    expect(summary.kills).toBe(3)
    expect(summary.players).toBe(4)
    expect([...players].sort()).toEqual(['A', 'B', 'X1', 'X2'])
    expect(summary.guilds.find((g) => g.name === 'OURS')).toMatchObject({ players: 2, kills: 13, deaths: 1 })
    expect(summary).toMatchObject({ durationSeconds: 200, phases: 3, sessions: 2, protectedSessions: 0 })
  })

  it('only protected sessions: the battle has no public report, its line keeps no names', () => {
    const { summary, players } = battleSummary(
      fights.map((f) => ({ ...f, protected: true })),
      both,
    )
    expect(players.size).toBe(0)
    expect(summary).toMatchObject({ kills: 0, protectedSessions: 2 })
  })

  it("keeps each player's weapon by lowercase name, never a protected session's", () => {
    const armed = (f: FightLine, weapon: string): FightLine => ({ ...f, players: f.players.map((p) => ({ ...p, weapon })) })
    expect(battleSummary([{ protected: false, fight: armed(left, 'T8_MAIN_FIRESTAFF') }]).weapons).toEqual({
      a: 'T8_MAIN_FIRESTAFF',
      x1: 'T8_MAIN_FIRESTAFF',
    })
    // the battle's own reading wins over the sessions' lines
    expect(
      battleSummary(
        fights.map((f) => ({ ...f, fight: armed(f.fight, 'OLD') })),
        armed(both, 'NEW'),
      ).weapons.b,
    ).toBe('NEW')
    // lines saved before weapons: none
    expect(battleSummary(fights).weapons).toEqual({})
    expect(battleSummary([{ protected: true, fight: armed(left, 'X') }]).weapons).toEqual({})
  })
})
