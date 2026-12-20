// An enemy debuff that cuts the damage a player deals (a Tower Chariot's barrel -40% for 6 s, a Venom Basilisk's bolt
// -20% for 10 s, a Shrieking Mace -40%…), seen on them (ActiveSpellEffectsUpdate). Their damage while it was on is not
// comparable with the others' (2026-12-19 review: "abaixo da mediana" for a DPS hitting under a barrel).

import type { GameData } from '@ang/game-data'
import { between } from './util'
import type { Player, World } from './world'

/** Smaller cuts (a sword's passive 2%) leave the damage comparable. */
const MIN_CUT = 0.1
/** The longest such debuff in the game data (a Bastion beam's 10 s), and some slack: looked back this far. */
const LOOK_BACK_MS = 12_000

/** The damage cut on `p` at `t` (the largest, when several), or null. Runs its game seconds from when it showed up. */
export function damageDownAt(world: World, p: Player, t: number, gd: GameData): { spell: string; cut: number } | null {
  let out: { spell: string; cut: number } | null = null
  for (const g of between(world.gains ?? [], t - LOOK_BACK_MS, t)) {
    if (g.target !== p) continue
    const d = gd.damageDown(g.spell.name)
    if (d && d.cut >= MIN_CUT && t <= g.t + d.seconds * 1000 && (!out || d.cut > out.cut)) out = { spell: g.spell.name, cut: d.cut }
  }
  return out
}
