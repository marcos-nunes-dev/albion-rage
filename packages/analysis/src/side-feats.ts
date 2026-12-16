// What each side did to the other that the overview, the role duel and each drop or defense show apart: the silences that
// took (control.ts silenceLands) and what the Demon Armors sent back (reflect.ts). One list, read by them all.

import type { GameData } from '@ang/game-data'
import { silenceLands } from './control'
import { demonReflects } from './reflect'
import type { Player, World } from './world'

export interface FeatEvent {
  t: number
  kind: 'silenced' | 'reflected'
  /** The side that did it (ours: our silence, our Demon's reflect). */
  friendly: boolean
  /** Who: the silencer, the Demon; 'unseen' (no Demon's cast seen). */
  who: Player | 'unseen'
  /** Enemies silenced (1), or the damage sent back (a Demon's even share when several channeled together). */
  n: number
}

/** The silences that took and the Demon Armors' reflect of the world, in time order. */
export function featEvents(world: World, gd: GameData): FeatEvent[] {
  const out: FeatEvent[] = []
  const silenced = silenceLands(world, gd)
  for (const c of world.casts) {
    if (c.kind !== 'hit' || c.casterEntity?.kind !== 'player' || c.targetEntity?.kind !== 'player') continue
    const caster = c.casterEntity.player
    if (silenced(c, caster, c.targetEntity.player)) out.push({ t: c.t, kind: 'silenced', friendly: caster.friendly, who: caster, n: 1 })
  }
  const reflects = demonReflects(world)
  for (const h of world.hits) {
    const r = reflects(h)
    if (!r) continue
    // several Demons channeling then: an even share each
    const demons = r.demon === 'unseen' ? ['unseen' as const] : r.demon
    for (const who of demons) out.push({ t: h.t, kind: 'reflected', friendly: r.reflector.friendly, who, n: r.damage / demons.length })
  }
  return out.sort((a, b) => a.t - b.t)
}

/** A drop's or a defense's share of them, from `from` to `to`: each side's total and who, most first. */
export interface PhaseFeats {
  ours: { silenced: number; reflected: number }
  theirs: { silenced: number; reflected: number }
  /** [side (0 ours, 1 theirs), who ('?' = Demon not seen), silenced, reflected]. */
  who: [number, string, number, number][]
}

export function phaseFeats(events: readonly FeatEvent[], from: number, to: number): PhaseFeats | null {
  const out: PhaseFeats = { ours: { silenced: 0, reflected: 0 }, theirs: { silenced: 0, reflected: 0 }, who: [] }
  const rows = new Map<string, [number, string, number, number]>()
  for (const e of events) {
    if (e.t < from || e.t > to) continue
    out[e.friendly ? 'ours' : 'theirs'][e.kind] += e.n
    const name = e.who === 'unseen' ? '?' : e.who.name
    const key = `${e.friendly ? 0 : 1}|${name}`
    const r = rows.get(key) ?? [e.friendly ? 0 : 1, name, 0, 0]
    r[e.kind === 'silenced' ? 2 : 3] += e.n
    rows.set(key, r)
  }
  if (!rows.size) return null
  out.who = [...rows.values()]
    .map((r) => [r[0], r[1], r[2], Math.round(r[3])] as [number, string, number, number])
    .sort((a, b) => b[3] - a[3] || b[2] - a[2])
  out.ours.reflected = Math.round(out.ours.reflected)
  out.theirs.reflected = Math.round(out.theirs.reflected)
  return out
}
