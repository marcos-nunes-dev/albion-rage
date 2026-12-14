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
})
