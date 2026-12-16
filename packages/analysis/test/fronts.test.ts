// Marcos, 2026-12-16: two guilds of an alliance dropping on their own calls a second apart read as one drop (its 0 the
// other guild's first skill, its order mixed). Each guild that drops on its own is a front: its drop is its own.
import { describe, expect, it } from 'vitest'
import {
  type Burst,
  frontsOf,
  inFront,
  judgeDrops,
  type MajorAction,
  type Mark,
  type PhaseEvaluation,
  type Player,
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
