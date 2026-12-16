// Marcos, 2026-12-16: two guilds of an alliance dropping on their own calls a second apart read as one drop (its 0 the
// other guild's first skill, its order mixed). Each guild that drops on its own is a front: its drop is its own.
import { describe, expect, it } from 'vitest'
import { type Burst, frontsOf, type MajorAction, type Player, splitFronts } from '../src'

const player = (name: string, guild: string) => ({ name, guild, friendly: true }) as Player
const cast = (p: Player, castT: number) =>
  ({ player: p, side: 'ours', castT, effectT: castT + 300, follows: false }) as unknown as MajorAction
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
    expect(fronts?.get('C1')).toBe('GuildB')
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
})
