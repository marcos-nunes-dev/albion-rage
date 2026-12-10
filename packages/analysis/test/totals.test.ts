import { describe, expect, it } from 'vitest'
import type { BattleSummary, PlayerReport } from '../src/report'
import { battleScore, scoreOf } from '../src/totals'

type Fall = NonNullable<BattleSummary['falls']>[number]
const fall = (
  victim: string,
  victimGuild: string,
  ours: boolean,
  by: string | null,
  byGuild: string,
  type: Fall['type'] = 'death',
): Fall => ({
  offsetMs: 0,
  at: '2026-12-10T00:00:00.000Z',
  type,
  ours,
  victim,
  victimGuild,
  by,
  byGuild,
})
const player = (name: string, guild: string, friendly: boolean, deaths: number) =>
  ({ name, guild, friendly, metrics: { deaths } }) as unknown as PlayerReport

describe("the fight's score", () => {
  // Player1 (ours) killed Player3; Player4 (theirs) killed Player2; Player5 died to an unseen killer; a
  // knockdown is not a death; Player6 (a third party on their side) died to another enemy: not in the falls
  const falls = [
    fall('Player3', 'Guild2', false, 'Player1', 'Guild1'),
    fall('Player2', 'Guild1', true, 'Player4', 'Guild2'),
    fall('Player5', '', true, null, ''),
    fall('Player3', 'Guild2', false, 'Player1', 'Guild1', 'knockdown'),
  ]
  const players = [
    player('Player1', 'Guild1', true, 0),
    player('Player2', 'Guild1', true, 1),
    player('Player5', '', true, 1),
    player('Player3', 'Guild2', false, 1),
    player('Player6', 'Guild3', false, 1),
  ]

  it('counts kills and deaths between the sides from the falls, and every death either side apart', () => {
    const s = battleScore({ falls, players })
    expect(s).toMatchObject({ kills: 1, deaths: 2, allDeaths: 4 })
    expect(s.byGuild).toEqual(
      expect.arrayContaining([
        { guild: 'Guild1', friendly: true, kills: 1, deaths: 1 },
        { guild: 'Guild2', friendly: false, kills: 1, deaths: 1 },
        { guild: '(sem guilda)', friendly: true, kills: 0, deaths: 1 },
      ]),
    )
    // the guilds' kills and deaths add up to the score
    expect(s.byGuild.filter((g) => g.friendly).reduce((n, g) => n + g.kills, 0)).toBe(s.kills)
    expect(s.byGuild.filter((g) => g.friendly).reduce((n, g) => n + g.deaths, 0)).toBe(s.deaths)
  })

  it('reads the recorded score, else the same from the falls (a report saved before it)', () => {
    const recorded = { kills: 9, deaths: 9, allDeaths: 9, byGuild: [] }
    expect(scoreOf({ falls, players, score: recorded })).toBe(recorded)
    expect(scoreOf({ falls, players })).toEqual(battleScore({ falls, players }))
  })
})
