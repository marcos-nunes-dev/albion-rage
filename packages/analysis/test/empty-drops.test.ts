// 2026-12-23 audit: four Es of the called group (a Prism, a Black Hole, a Spirit Hunter, a spear) in 1,04 s at one spot,
// on a mob and a third party, 76 s between two phases: no phase at all, the caller never saw the drop he spent. A drop
// spent on nothing is a phase of its own, nobody judged in it (Marcos, 2026-12-23).
import { describe, expect, it } from 'vitest'
import type { MajorAction } from '../src'
import { emptyDrops, type Fronts } from '../src/phases'

const use = (name: string, castT: number, at: [number, number], guild = 'Guild1', role: string | null = 'dps'): MajorAction =>
  ({
    player: { name, guild, attackRole: role ? { id: role } : null },
    side: 'ours',
    castT,
    effectT: null,
    spell: 'E',
    cast: { t: castT, target: at },
    targets: new Set(),
    engage: false,
  }) as unknown as MajorAction

describe('empty drops', () => {
  const spot: [number, number] = [161, -227]
  const four = [
    use('Player1', 421_280, [166, -228]),
    use('Player2', 421_690, [160, -229]),
    use('Player3', 422_020, [161, -226]),
    use('Player4', 422_320, [163, -228]),
  ]

  it('four of the group at one spot within a second: one empty drop of them', () => {
    const [drop, ...more] = emptyDrops(four, null, null)
    expect(more).toHaveLength(0)
    expect(drop?.empty).toBe(true)
    expect(drop?.start).toBe(421_280)
    expect(drop?.actions.map((a) => a.player.name)).toEqual(['Player1', 'Player2', 'Player3', 'Player4'])
  })

  it('three, or four apart in time or place, or not of the group: none', () => {
    expect(emptyDrops(four.slice(0, 3), null, null)).toEqual([])
    expect(emptyDrops([...four.slice(0, 3), use('Player4', 424_000, spot)], null, null)).toEqual([])
    expect(emptyDrops([...four.slice(0, 3), use('Player4', 422_320, [190, -227])], null, null)).toEqual([])
    expect(emptyDrops(four, null, new Set(['Player1', 'Player2', 'Player3']))).toEqual([])
    // a player with no drop role (a healer's jump) is no part of it
    expect(emptyDrops([...four.slice(0, 3), use('Player4', 422_320, spot, 'Guild1', null)], null, null)).toEqual([])
  })

  it('one front of an alliance: never mixed with another guild on its own call', () => {
    const fronts: Fronts = { of: new Map(), guilds: new Set(['Guild1', 'Guild2']), biggest: 'Guild1' }
    const mixed = [...four.slice(0, 3), use('Player4', 422_320, spot, 'Guild2')]
    expect(emptyDrops(mixed, fronts, null)).toEqual([])
    expect(emptyDrops(four, fronts, null)[0]?.front).toBe('Guild1')
  })
})
