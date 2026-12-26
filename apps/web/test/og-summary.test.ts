import type { BattleReport } from '@ang/analysis'
import { describe, expect, it } from 'vitest'
import { dropKills, ogSummary } from '../src/lib/og-summary'

type Fight = BattleReport['battles'][number]

const metrics = { damageToPlayers: 1000, healing: 200, damageFromOpponents: 300, kills: 1, deaths: 0, ccTotalSeconds: 4, castsTotal: 99 }
const player = (name: string, guild: string, friendly: boolean) => ({
  name,
  guild,
  alliance: '',
  friendly,
  weapon: 'Arma',
  weaponId: 'T8_MAIN_X',
  weaponRole: 'Dano',
  loadout: { Q: 'big' },
  metrics,
})
const death = (victim: string, victimGuild: string, ours: boolean, offsetMs: number) => ({
  offsetMs,
  type: 'death',
  ours,
  victim,
  victimGuild,
  by: 'Player9',
  byGuild: ours ? 'Guild2' : 'Guild1',
})
const fight = {
  players: [player('Player1', 'Guild1', true), player('Player2', 'Guild1', true), player('Player3', 'Guild2', false)],
  falls: [
    death('Player3', 'Guild2', false, 1000),
    { ...death('Player1', 'Guild1', true, 2000), type: 'knockdown' },
    death('Player1', 'Guild1', true, 3000),
    ...Array.from({ length: 6 }, (_, i) => death(`Enemy${i}`, 'Guild2', false, 4000 + i)),
  ],
  // the drops' accuracy as the analysis recorded it (totals.ts), what the picture reads
  drops: { drops: 2, judged: 2, good: 4, graded: 8, excused: 0 },
  engagements: [
    {
      phases: [
        { kind: 'attack', attack: { good: 3, graded: 4, followUp: { kills: 2 } } },
        { kind: 'attack', attack: { good: 1, graded: 4, followUp: { kills: 1 } } },
        { kind: 'attack', attack: null },
        { kind: 'defense', attack: null },
        { kind: 'counter', attack: null },
        { kind: 'trade', attack: null },
        { kind: 'trade', attack: null },
      ],
    },
  ],
} as unknown as Fight

describe("a battle link's preview: what it keeps of the report", () => {
  const og = ogSummary(fight)

  it('each player with only what the picture shows', () => {
    expect(og.players).toHaveLength(3)
    expect(og.players[0]).toEqual({
      name: 'Player1',
      guild: 'Guild1',
      alliance: '',
      friendly: true,
      weapon: 'Arma',
      weaponId: 'T8_MAIN_X',
      weaponRole: 'Dano',
      metrics: { damageToPlayers: 1000, healing: 200, damageFromOpponents: 300, kills: 1, deaths: 0, ccTotalSeconds: 4 },
    })
  })

  it('the deaths (knockdowns out): ours, theirs, the side that recorded, the first five', () => {
    expect(og.falls).toMatchObject({ ourKills: 7, ourDeaths: 1, side: 'Guild1', any: true })
    expect(og.falls?.first.map((d) => d.victim)).toEqual(['Player3', 'Player1', 'Enemy0', 'Enemy1', 'Enemy2'])
  })

  it("the recording side's drops, as the report counts them", () => {
    expect(og.drops).toEqual({ side: 'Guild1', attacks: 2, good: 4, graded: 8, kills: 3, defenses: 1, counters: 1, trades: 2 })
  })

  it("a brawl's drops carry the pressure the page shows instead of an accuracy", () => {
    const pressure = { dealt: 9000, healedBack: 6000 }
    const brawl = ogSummary({ ...fight, style: { detected: 'brawl' }, pressure } as unknown as Fight)
    expect(brawl.drops?.brawl).toEqual(pressure)
    expect(og.drops && 'brawl' in og.drops).toBe(false)
  })

  it("the recording side is named by the side's name (its alliance, else its guilds), not its most common guild", () => {
    const allied = ogSummary({
      ...fight,
      players: [
        { ...player('Player1', 'Guild1', true), alliance: 'ALLY' },
        { ...player('Player2', 'Guild9', true), alliance: 'ALLY' },
        player('Player3', 'Guild2', false),
      ],
    } as unknown as Fight)
    expect(allied.falls?.side).toBe('ALLY')
    expect(allied.drops?.side).toBe('ALLY')
  })

  it('an older report without deaths or engagements draws neither', () => {
    const bare = ogSummary({ players: [] } as unknown as Fight)
    expect(bare).toEqual({ players: [], falls: null, drops: null })
  })
})

// 2026-12-25 review: two drops' 5 s windows overlap and the same death was counted in both, another group's drop
// too: 52 "abates até 5 s depois" in a fight of 38 kills
describe('the kills after our drops on the preview', () => {
  const drop = (t: number, falls: [string, number][], extra: Record<string, unknown> = {}) =>
    ({
      kind: 'attack' as const,
      t,
      attack: {
        followUp: { kills: falls.length, falls: falls.map(([name, offsetMs]) => ({ name, type: 'death' as const, offsetMs })) },
        ...extra,
      },
    }) as never
  it('each death once, the drops the card counts (never a few), never past our kills', () => {
    const phases = [
      drop(10_000, [
        ['Foe1', 2000],
        ['Foe2', 3000],
      ]),
      // overlapping: Foe2 again (the same moment), Foe3
      drop(12_000, [
        ['Foe2', 1000],
        ['Foe3', 2000],
      ]),
      drop(30_000, [['Foe4', 1000]], { otherGroup: true }),
      // a few (a solo bomb of another front): no drop, its kill not counted
      { ...(drop(40_000, [['Foe5', 1000]]) as object), few: true } as never,
    ]
    expect(dropKills(phases, 99)).toBe(4)
    expect(dropKills(phases, 2)).toBe(2)
  })
})
