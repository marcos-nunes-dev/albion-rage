// An enemy debuff that cuts the damage a player deals (a Tower Chariot's barrel -40% for 6 s, a Venom Basilisk's bolt
// -20% for 10 s, a Shrieking Mace -40%…), seen on them (ActiveSpellEffectsUpdate). Their damage while it was on is not
// comparable with the others' (2026-12-19 review: "abaixo da mediana" for a DPS hitting under a barrel).

import type { GameData } from '@ang/game-data'
import { firstAt } from './util'
import type { EffectGain, Player, World } from './world'

/** Smaller cuts (a sword's passive 2%) leave the damage comparable. */
const MIN_CUT = 0.1
/** The longest such debuff in the game data (a Bastion beam's 10 s), and some slack: looked back this far. */
const LOOK_BACK_MS = 12_000

/** One player's showings of one damage cut, in time order, with their place among all that player's cuts. */
interface CutShowings {
  spell: string
  cut: number
  ms: number
  at: { t: number; order: number }[]
}

/**
 * Each player's damage cuts among a world's gains, by spell: read once per world (every gain per drop was quadratic in
 * a recording's buff snapshots, 2026-12-19 security review).
 */
const byTarget = new WeakMap<readonly EffectGain[], Map<Player, CutShowings[]>>()

function cutsOf(gains: readonly EffectGain[], gd: GameData): Map<Player, CutShowings[]> {
  let index = byTarget.get(gains)
  if (!index) {
    index = new Map()
    const order = new Map<Player, number>()
    for (const g of gains) {
      const d = gd.damageDown(g.spell.name)
      if (!d || d.cut < MIN_CUT) continue
      const n = order.get(g.target) ?? 0
      order.set(g.target, n + 1)
      const list = index.get(g.target) ?? []
      let mine = list.find((x) => x.spell === g.spell.name)
      if (!mine) {
        mine = { spell: g.spell.name, cut: d.cut, ms: d.seconds * 1000, at: [] }
        list.push(mine)
      }
      mine.at.push({ t: g.t, order: n })
      index.set(g.target, list)
    }
    byTarget.set(gains, index)
  }
  return index
}

/** The damage cut on `p` at `t` (the largest, when several), or null. Runs its game seconds from when it showed up. */
export function damageDownAt(world: World, p: Player, t: number, gd: GameData): { spell: string; cut: number } | null {
  // per spell, its first showing still running at t; the largest cut wins, the earliest showing among equals
  let best: { spell: string; cut: number; order: number } | null = null
  for (const x of cutsOf(world.gains ?? [], gd).get(p) ?? []) {
    const first = x.at[firstAt(x.at, Math.max(t - LOOK_BACK_MS, t - x.ms))]
    if (!first || first.t >= t + 1) continue
    if (!best || x.cut > best.cut || (x.cut === best.cut && first.order < best.order))
      best = { spell: x.spell, cut: x.cut, order: first.order }
  }
  return best && { spell: best.spell, cut: best.cut }
}
