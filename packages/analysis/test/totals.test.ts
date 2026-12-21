import { describe, expect, it } from 'vitest'
import type { BattleSummary, PlayerReport } from '../src/report'
import {
  battleDrops,
  battleFightSpan,
  battleScore,
  brawlPressure,
  dropAccuracy,
  dropsOf,
  fightSpanOf,
  pressureOf,
  scoreOf,
  unseenOf,
} from '../src/totals'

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

describe("the fight's drop accuracy", () => {
  type Row = { name: string; status: string; outlier?: boolean; wrongDirection?: boolean }
  const phase = (players: Row[], otherGroup = false) => ({
    attack: { players: players.map((p) => ({ outlier: false, wrongDirection: false, ...p })), ...(otherGroup ? { otherGroup } : {}) },
  })
  const engagements = [
    {
      phases: [
        // right, late, on time but off the point, on cooldown (not counted), the anchor (neither)
        phase([
          { name: 'Player1', status: 'ok' },
          { name: 'Player2', status: 'late' },
          { name: 'Player3', status: 'ok', outlier: true },
          { name: 'Player4', status: 'cooldown' },
          { name: 'Player5', status: 'anchor' },
        ]),
        // another group's drop: counted as ours, judged in none
        phase([{ name: 'Player1', status: 'notUsed' }], true),
        { attack: null },
      ],
    },
  ] as unknown as BattleSummary['engagements']

  it('sums each judged drop grade (tally): right on time and on the point, out of the graded', () => {
    const d = battleDrops({ engagements })
    expect(d).toEqual({ drops: 2, judged: 1, good: 1, graded: 3, excused: 1 })
    expect(dropAccuracy(d)).toBeCloseTo(1 / 3)
  })

  it('a burst that was no drop judges nobody; a brawl fight judges no drop', () => {
    const withBurst = [
      { phases: [...(engagements[0]?.phases ?? []), { attack: { burst: true, players: [{ name: 'Player1', status: 'notUsed' }] } }] },
    ] as unknown as BattleSummary['engagements']
    expect(battleDrops({ engagements: withBurst })).toEqual({ drops: 3, judged: 1, good: 1, graded: 3, excused: 1 })
    // 2026-12-21 (albion-expert, A-16-5): a fight read without a count judges no drop, a synced core of it included
    const brawl = { detected: 'brawl', players: {} } as unknown as BattleSummary['style']
    expect(battleDrops({ engagements, style: brawl })).toMatchObject({ judged: 0, graded: 0 })
  })

  it('leaves out who brawled in a mixed fight', () => {
    const style = { detected: 'mixed', players: { Player2: { style: 'brawl' } } } as unknown as BattleSummary['style']
    expect(battleDrops({ engagements, style })).toMatchObject({ good: 1, graded: 2 })
    expect(dropsOf({ engagements, style })).toEqual(battleDrops({ engagements, style }))
  })
})

describe('the pressure: our damage against their healing', () => {
  // two fight windows of 10 s (5 s slices); ally 0 = Player1, ally 1 = Player2; target 0 = Player3, 1 = Player4
  const style = {
    brawl: {
      sliceSeconds: 5,
      allies: ['Player1', 'Player2'],
      hits: [
        [0, 0, 0, 1000],
        [1, 1, -1, 200],
        [4, 1, 1, 500],
        // outside every window: not counted
        [8, 0, 0, 9000],
      ],
      healed: [
        // Player3 healed in the window we hit them
        [1, 0, 400],
        // Player4 healed in the first window, but we hit them only in the second
        [0, 1, 700],
        [4, 1, 100],
      ],
    },
  } as unknown as BattleSummary['style']
  const fight: [number, number][] = [
    [0, 10],
    [20, 30],
  ]

  it('counts, window by window, the healing only on the enemies we hit in it', () => {
    expect(brawlPressure({ style, fight })).toEqual({ dealt: 1700, healedBack: 500 })
  })

  it('narrows to a group of ours and to a stretch', () => {
    expect(brawlPressure({ style, fight }, new Set(['Player2']))).toEqual({ dealt: 700, healedBack: 100 })
    expect(brawlPressure({ style, fight }, null, [20, 30])).toEqual({ dealt: 500, healedBack: 100 })
  })

  it('reads the recorded number, else the same from the brawl data; none without it', () => {
    expect(pressureOf({ style, fight, pressure: { dealt: 1, healedBack: 2 } })).toEqual({ dealt: 1, healedBack: 2 })
    expect(pressureOf({ style, fight })).toEqual(brawlPressure({ style, fight }))
    expect(pressureOf({ fight })).toBeNull()
  })
})

describe("the fight's span", () => {
  const stay = { start: '2026-12-04T00:25:50.000Z', end: '2026-12-04T00:49:46.000Z', durationSeconds: 1436 }
  const engagement = (start: string, end: string) => ({ start, end }) as BattleSummary['engagements'][number]

  it('is the fighting, not the stay in the map (a recording began 20 min before its fight)', () => {
    const engagements = [
      engagement('2026-12-04T00:48:21.000Z', '2026-12-04T00:48:50.000Z'),
      engagement('2026-12-04T00:49:00.000Z', '2026-12-04T00:49:46.000Z'),
    ]
    expect(battleFightSpan({ ...stay, engagements })).toEqual({
      start: '2026-12-04T00:48:21.000Z',
      end: '2026-12-04T00:49:46.000Z',
      seconds: 85,
    })
    expect(battleFightSpan({ ...stay, engagements: [] })).toEqual({ start: stay.start, end: stay.end, seconds: 1436 })
    expect(fightSpanOf({ ...stay, engagements, fightSpan: { start: 'a', end: 'b', seconds: 1 } }).seconds).toBe(1)
  })

  it('several fights read as one: the first start to the last end, their fighting summed', () => {
    const parts = [
      { start: '2026-12-04T00:10:00.000Z', end: '2026-12-04T00:12:00.000Z', seconds: 120 },
      { start: '2026-12-04T01:00:00.000Z', end: '2026-12-04T01:05:00.000Z', seconds: 300 },
    ] as BattleSummary['parts']
    expect(battleFightSpan({ ...stay, engagements: [], parts })).toEqual({
      start: '2026-12-04T00:10:00.000Z',
      end: '2026-12-04T01:05:00.000Z',
      seconds: 420,
    })
  })
})

// the user's decision (2026-12-10): "not seen" shown, never hidden, to get more people recording
describe('what had no data on our side', () => {
  const pl = (name: string, friendly: boolean, coverage: number) => ({ name, friendly, metrics: { coverage } }) as unknown as PlayerReport
  const row = (name: string, status: string) => ({ name, status })
  const b = {
    players: [pl('A', true, 1), pl('B', true, 0.5), pl('C', true, 0.9), pl('X', false, 0.2)],
    style: null,
    engagements: [
      {
        phases: [
          { attack: { players: [row('A', 'ok'), row('B', 'uncovered'), row('C', 'unplaced')] }, defense: null },
          { attack: { burst: true, players: [row('B', 'uncovered')] }, defense: { players: [row('C', 'unseenHit'), row('A', 'late')] } },
          { attack: { players: [row('A', 'notUsed')] }, defense: null },
        ],
      },
    ],
  } as unknown as BattleSummary
  it('counts our players barely seen, the verdicts with no data and the judged drops with one', () => {
    expect(unseenOf(b)).toEqual({ players: 1, of: 3, verdicts: 3, drops: 1, viewM: 40 })
  })
})
