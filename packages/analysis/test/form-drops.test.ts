import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseComp } from '../src/comp'
import { bursts, type MajorAction } from '../src/phases'
import type { Player } from '../src/world'

const comp = parseComp(JSON.parse(readFileSync(join(__dirname, '../../../configs/comps/zvz-generica.json'), 'utf8')))
const none = { calls: [], falls: [], damage: [], kills: [], enemyDamage: [] }
const player = (name: string) => ({ name, friendly: true }) as unknown as Player
const act = (name: string, t: number, spell: string, follows = false): MajorAction => ({
  player: player(name),
  side: 'ours',
  castT: t,
  effectT: t + 300,
  spell,
  cast: null,
  targets: new Set([1]),
  engage: false,
  ...(follows ? { follows: true } : {}),
})

// 2026-12-14: a Lightcaller's Judgment, as a drop opener, made our drops start on its free dives (the Perma "atrasado")
describe("a shapeshifter's form skill in our drops", () => {
  const drop = [act('Player1', 10_000, 'FROST_ULTIMATE'), act('Player2', 10_400, 'BLACKHOLE'), act('Player3', 10_800, 'ARCANEORB2')]

  it('joins the drop it lands in, without opening or stretching it', () => {
    const dive = act('Player4', 8_500, 'AVALON_EAGLE_AIR_STRIKE', true)
    const [burst, ...rest] = bursts([dive, ...drop], comp, none)
    expect(rest).toEqual([])
    expect(burst?.start).toBe(10_000)
    expect(burst?.actions).toContain(dive)
  })

  it('makes no drop of its own, alone or with another dive', () => {
    const alone = [act('Player4', 30_000, 'AVALON_EAGLE_AIR_STRIKE', true), act('Player5', 30_200, 'IMP_BEAM', true)]
    expect(bursts([...drop, ...alone], comp, none)).toHaveLength(1)
  })

  // 2026-12-14: a Judgment cast as a drop opened went to the drop that had ended 2 s before
  it('joins the nearest drop, one only', () => {
    const next = [act('Player1', 15_200, 'FROST_ULTIMATE'), act('Player2', 15_500, 'BLACKHOLE'), act('Player3', 15_800, 'ARCANEORB2')]
    const dive = act('Player4', 14_000, 'AVALON_EAGLE_AIR_STRIKE', true)
    const found = bursts([...drop, dive, ...next], comp, none)
    expect(found).toHaveLength(2)
    expect(found[0]?.actions).not.toContain(dive)
    expect(found[1]?.actions).toContain(dive)
  })
})

// 2026-12-18 audit: a missed E 1,8 s into a drop, inside the next burst's window, was judged "errou" in both and, with
// two more misses, made a "wave 2" of its own with 0 hits
describe('a cast is one drop’s use', () => {
  it('a miss of a drop never joins the next burst too', () => {
    const miss = { ...act('Player9', 5_000, 'CURSE_SKELETON_BARF_FDHR'), effectT: null }
    // the first burst runs 0-5,9 s (a burst spans at most twice its window from its first cast): the next opens at 6,1 s
    const first = [act('Player1', 0, 'GROUNDBREAKER2'), act('Player2', 2_500, 'BLACKHOLE'), act('Player3', 4_500, 'FROST_ULTIMATE'), miss]
    const next = [act('Player4', 6_100, 'ARCANEORB2'), act('Player5', 6_300, 'FIRE_METEOR'), act('Player6', 6_500, 'TAINTED_STEEL')]
    // (no stragglers' merge: the two stay two drops, as two fronts' do)
    const apart = { ...comp, detection: { ...comp.detection, enemyFollowUpSeconds: 0 } }
    const found = bursts([...first, ...next], apart, none)
    expect(found).toHaveLength(2)
    expect(found.filter((b) => b.actions.includes(miss))).toHaveLength(1)
    expect(found[0]?.actions).toContain(miss)
  })
})
