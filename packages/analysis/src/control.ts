// When the enemy's crowd control kept a player from casting: stunned, silenced or turned into a critter. Roots and
// slows do not stop a skill, and knock-backs are short (and judged by the cast they cut: cutCast). A cleanse on the
// player (CLEANSE_EFFECT: the game puts it only when there was something to take off) ends it early.

import type { GameData } from '@ang/game-data'
import { cleansedSomething } from './cleanse'
import { between } from './util'
import type { Cast, Player, World } from './world'

/** The game's CC that stops casting (spells.xml; fear and sleep do not show up in its data). */
const NO_CAST_CC = new Set(['stun', 'silence', 'polymorph'])
/** The longest of these CCs (a long stun ~ 4 s, a Polymorph's critter ~ 5 s, and some slack): looked back this far. */
const LONGEST_CC_MS = 6000

export interface Control {
  t: number
  end: number
  /** The CC's spell (ARCANEORB2_EFFECT) and its kind (silence). */
  spell: string
  kind: string
  by: string
}

/** The enemy's CCs that kept `p` from casting at some time in [from, to], each cut short by a cleanse on them. */
export function controlOn(world: World, p: Player, from: number, to: number, gd: GameData): Control[] {
  const onP = (c: Cast) => c.kind === 'hit' && c.targetEntity?.kind === 'player' && c.targetEntity.player.name === p.name
  const near = between(world.casts, from - LONGEST_CC_MS, to)
  const cleanses = near.filter((c) => onP(c) && c.spellInfo != null && cleansedSomething(c.spellInfo.name)).map((c) => c.t)
  const out: Control[] = []
  for (const c of near) {
    if (!onP(c) || !c.spellInfo || c.casterEntity?.kind !== 'player' || c.casterEntity.player.friendly === p.friendly) continue
    const cc = gd.spellEffects(c.spellInfo.name).cc.filter(([kind]) => NO_CAST_CC.has(kind))
    if (!cc.length) continue
    // the shortest one: a spell lists its CC on players and on mobs together, the mobs' longer (an Arcane Orb's
    // silence: 1,68 s on players, 3,36 s on mobs)
    const [kind, seconds] = cc.reduce((a, b) => (b[1] < a[1] ? b : a))
    const cleansed = cleanses.find((t) => t > c.t && t < c.t + seconds * 1000)
    const end = cleansed ?? c.t + seconds * 1000
    if (end < from) continue
    out.push({ t: c.t, end, spell: c.spellInfo.name, kind, by: c.casterEntity.player.name })
  }
  return out
}

/** How long, in [from, to], none of `controls` held the player. */
export function freeMs(controls: readonly Control[], from: number, to: number): number {
  const spans = controls.map((c) => [Math.max(from, c.t), Math.min(to, c.end)] as const).filter(([a, b]) => b > a)
  spans.sort((a, b) => a[0] - b[0])
  let held = 0
  let until = from
  for (const [a, b] of spans) {
    if (b <= until) continue
    held += b - Math.max(a, until)
    until = b
  }
  return Math.max(0, to - from - held)
}
