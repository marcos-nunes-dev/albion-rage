// Marcos, 2026-12-16: two guilds of an alliance dropping on their own calls a second apart read as one drop (its 0 the
// other guild's first skill, its order mixed). Each guild that drops on its own is a front: its drop is its own.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  type Burst,
  type BurstEvidence,
  frontBursts,
  frontsOf,
  inFront,
  judgeDrops,
  type MajorAction,
  type Mark,
  type PhaseEvaluation,
  type Player,
  parseComp,
  splitFronts,
} from '../src'

const player = (name: string, guild: string) => ({ name, guild, friendly: true }) as Player
const cast = (p: Player, castT: number, targets: number[] = []) =>
  ({ player: p, side: 'ours', castT, effectT: castT + 300, follows: false, targets: new Set(targets) }) as unknown as MajorAction
const a = ['A1', 'A2', 'A3', 'A4'].map((n) => player(n, 'GuildA'))
const b = ['B1', 'B2', 'B3'].map((n) => player(n, 'GuildB'))
const small = player('C1', 'GuildC')
const burst = (actions: MajorAction[]): Burst => ({
  side: 'ours',
  start: Math.min(...actions.map((x) => x.castT)),
  end: Math.max(...actions.map((x) => x.castT + 300)),
  actions,
})

describe('our fronts in an alliance fight', () => {
  // 2026-12-21 audit: the recorder's guild of 9 dropped on its own call in a 250-player alliance; under the share of a
  // front, it was cut and cored with the big guild beside it, its Black Hole and Prism on 21 in no judged phase
  it('the group our calls are for is a front of its own, whatever its share', () => {
    const big = Array.from({ length: 30 }, (_, i) => player(`D${i}`, 'GuildD'))
    const other = Array.from({ length: 30 }, (_, i) => player(`E${i}`, 'GuildE'))
    const ours = ['G1', 'G2', 'G3', 'G4'].map((n) => player(n, 'GuildG'))
    const actions = [
      ...big.map((p, i) => cast(p, 1000 + i * 30)),
      ...other.map((p, i) => cast(p, 20_000 + i * 30)),
      ...ours.map((p, i) => cast(p, 2500 + i * 300)),
    ]
    expect(frontsOf(actions, 4000)?.of.get('G1')).toBe('GuildD')
    const fronts = frontsOf(actions, 4000, new Set(ours.map((p) => p.name)))
    expect(fronts?.of.get('G1')).toBe('GuildG')
    const parts = splitFronts(
      [burst([...big.map((p, i) => cast(p, 1000 + i * 30)), ...ours.map((p, i) => cast(p, 2500 + i * 300))])],
      fronts,
    )
    expect(parts.find((x) => x.front === 'GuildG')?.actions.map((x) => x.player.name)).toEqual(['G1', 'G2', 'G3', 'G4'])
  })

  it('one guild (guild × guild): no fronts, nothing split', () => {
    const actions = a.map((p, i) => cast(p, 1000 + i * 100))
    expect(frontsOf(actions, 4000)).toBeNull()
    expect(splitFronts([burst(actions)], null)).toHaveLength(1)
  })

  it('two guilds dropping a second apart: two drops, each from its own first skill', () => {
    const actions = [...a.map((p, i) => cast(p, 1000 + i * 100)), ...b.map((p, i) => cast(p, 2000 + i * 100)), cast(small, 2100)]
    const fronts = frontsOf(actions, 4000)
    // a small guild plays on the front it casts with
    expect(fronts?.of.get('C1')).toBe('GuildB')
    const parts = splitFronts([burst(actions)], fronts)
    expect(parts.map((x) => [x.front, x.start, new Set(x.actions.map((y) => y.player.name)).size])).toEqual([
      ['GuildA', 1000, 4],
      ['GuildB', 2000, 4],
    ])
  })

  it("another front's few in a drop: no drop of their own, and no part of this one (left out)", () => {
    const fronts = frontsOf([...a.map((p, i) => cast(p, 1000 + i * 100)), ...b.map((p, i) => cast(p, 9000 + i * 100))], 4000)
    const parts = splitFronts([burst([...a.map((p, i) => cast(p, 1000 + i * 100)), cast(b[0] as Player, 1200)])], fronts)
    expect(parts).toHaveLength(1)
    expect(parts[0]?.front).toBe('GuildA')
    expect(parts[0]?.actions.map((x) => x.player.name)).not.toContain('B1')
  })

  // Marcos, 2026-12-16: a solo bomb or a duo's massive damage is no drop of three, but it is theirs, never lost
  describe("another front's few who did damage of their own", () => {
    const fronts = () => frontsOf([...a.map((p, i) => cast(p, 1000 + i * 100)), ...b.map((p, i) => cast(p, 9000 + i * 100))], 4000)
    const drop = (bomb: MajorAction) => burst([...a.map((p, i) => cast(p, 1000 + i * 100, [1])), bomb])

    it('a solo bomb on 3+ enemies: a phase of its own, theirs, "few"', () => {
      const parts = splitFronts([drop(cast(b[0] as Player, 1150, [7, 8, 9]))], fronts())
      expect(parts.map((x) => [x.front, x.few ?? false])).toEqual([
        ['GuildA', false],
        ['GuildB', true],
      ])
    })

    it('a bomb that killed: its own phase too', () => {
      const kill = { t: 2000, type: 'death', by: { kind: 'player', player: b[0] } } as unknown as Mark
      const parts = splitFronts([drop(cast(b[0] as Player, 1150, [7]))], fronts(), [kill])
      expect(parts.find((x) => x.front === 'GuildB')?.few).toBe(true)
    })

    // 2026-12-22 audit: one healer's jump (damage on 3 enemies on landing) made a "drop" of its guild, with the 9 of the
    // guild next to it as its synced players
    it("a healer's jump alone is no phase, whatever it hit", () => {
      const healer = { name: 'B9', guild: 'GuildB', friendly: true, equipment: [{ base: 'T8_MAIN_HOLYSTAFF' }] } as unknown as Player
      const withB = frontsOf(
        [...a.map((p, i) => cast(p, 1000 + i * 100)), ...b.map((p, i) => cast(p, 9000 + i * 100)), cast(healer, 9500)],
        4000,
      )
      const parts = splitFronts([drop(cast(healer, 1150, [7, 8, 9]))], withB)
      expect(parts.map((x) => x.front)).toEqual(['GuildA'])
    })

    it('a few that hit one enemy and killed no one: left out', () => {
      expect(splitFronts([drop(cast(b[0] as Player, 1150, [7]))], fronts())).toHaveLength(1)
    })

    it('a "few" phase judges no one, called or not', () => {
      const ev = {
        phase: { ours: { few: true, actions: [] }, call: { kind: 'attack', source: 'key' } },
        attack: { results: [{}], good: 1, graded: 1, excused: 0 },
      } as unknown as PhaseEvaluation
      judgeDrops([ev], new Map(), null, false, 'cc')
      expect(ev.attack?.burst).toBe(true)
      expect(ev.attack?.results).toEqual([])
    })
  })
})

// review 2026-12-16 (Marcos: one call, one drop)
describe('fronts: one call, one drop; one rule for who is of a front', () => {
  it('two guilds opening within 0,7 s dropped on one call: one drop, no front', () => {
    const actions = [...a.map((p, i) => cast(p, 1000 + i * 100)), ...b.map((p, i) => cast(p, 1300 + i * 100))]
    const parts = splitFronts([burst(actions)], frontsOf(actions, 4000))
    expect(parts).toHaveLength(1)
    expect(parts[0]?.front).toBeUndefined()
  })

  it('inFront: the one put on it, else their guild when it is a front, else the biggest', () => {
    const actions = [...a.map((p, i) => cast(p, 1000 + i * 100)), ...b.map((p, i) => cast(p, 9000 + i * 100)), cast(small, 9100)]
    const fronts = frontsOf(actions, 4000) as NonNullable<ReturnType<typeof frontsOf>>
    const ofB = { front: 'GuildB', fronts }
    expect(inFront(ofB, small)).toBe(true)
    // cast no drop skill: their guild's front
    expect(inFront(ofB, player('B9', 'GuildB'))).toBe(true)
    expect(inFront(ofB, player('A9', 'GuildA'))).toBe(false)
    // a guild with no front, no cast: the biggest (GuildA)
    expect(inFront(ofB, player('X1', 'GuildX'))).toBe(false)
    expect(inFront({ front: 'GuildA', fronts }, player('X1', 'GuildX'))).toBe(true)
    expect(inFront({}, player('X1', 'GuildX'))).toBe(true)
  })
})

// 2026-12-22 audit (albion-expert, raw): a guild of 9's drop, 4 E in 1,9 s, was lost when the other guild's drop opened
// 0,9 s into it: the bursts chained both guilds by time and gave the later casts to the other guild's phase
describe("each front's skills chain on their own", () => {
  const comp = parseComp(JSON.parse(readFileSync(join(__dirname, '../../../configs/comps/zvz-generica.json'), 'utf8')))
  const evidence: BurstEvidence = { calls: [], falls: [], damage: [], kills: [], enemyDamage: [] }
  const hit = (p: Player, castT: number) => cast(p, castT, [1, 2, 3])
  const big = Array.from({ length: 8 }, (_, i) => player(`D${i}`, 'GuildD'))
  const ours = ['G1', 'G2', 'G3', 'G4'].map((n) => player(n, 'GuildG'))

  it("another front opening in the same seconds keeps none of this front's casts", () => {
    const actions = [...ours.map((p, i) => hit(p, 10_000 + [0, 770, 1180, 1870][i]!)), ...big.map((p, i) => hit(p, 10_900 + i * 150))].sort(
      (x, y) => x.castT - y.castT,
    )
    const fronts = frontsOf(actions, 4000, new Set(ours.map((p) => p.name)))
    const parts = frontBursts(actions, fronts, comp, evidence)
    const g = parts.find((x) => x.front === 'GuildG')
    expect(g?.actions.map((x) => x.player.name)).toEqual(['G1', 'G2', 'G3', 'G4'])
    expect(parts.find((x) => x.front === 'GuildD')?.actions.every((x) => x.player.guild === 'GuildD')).toBe(true)
  })

  it('fronts opening within 0,7 s are one drop, no front (one call)', () => {
    const actions = [...ours.map((p, i) => hit(p, 10_000 + i * 200)), ...big.map((p, i) => hit(p, 10_300 + i * 100))].sort(
      (x, y) => x.castT - y.castT,
    )
    const parts = frontBursts(actions, frontsOf(actions, 4000, new Set(ours.map((p) => p.name))), comp, evidence)
    expect(parts).toHaveLength(1)
    expect(parts[0]?.front).toBeUndefined()
  })
})
