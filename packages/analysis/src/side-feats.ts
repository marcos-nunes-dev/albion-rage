// What each side did to the other that the overview, the role duel and each drop or defense show apart: the silences that
// took (control.ts silenceLands) and what the Demon Armors sent back (reflect.ts). One list, read by them all.

import type { GameData } from '@ang/game-data'
import { silenceLands } from './control'
import { demonReflects } from './reflect'
import { between } from './util'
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
  /** A silence's enemy. */
  target?: Player
  /** A reflect: how many Demons it was split among (their auras renew, never add: game-data maxstack). */
  demons?: number
}

/** The silences that took and the Demon Armors' reflect of the world, in time order. */
export function featEvents(world: World, gd: GameData): FeatEvent[] {
  const out: FeatEvent[] = []
  const silenced = silenceLands(world, gd)
  for (const c of world.casts) {
    if (c.kind !== 'hit' || c.casterEntity?.kind !== 'player' || c.targetEntity?.kind !== 'player') continue
    const caster = c.casterEntity.player
    if (silenced(c, caster, c.targetEntity.player))
      out.push({ t: c.t, kind: 'silenced', friendly: caster.friendly, who: caster, n: 1, target: c.targetEntity.player })
  }
  const reflects = demonReflects(world)
  for (const h of world.hits) {
    const r = reflects(h)
    if (!r) continue
    // several Demons channeling then: an even share each
    const demons = r.demon === 'unseen' ? ['unseen' as const] : r.demon
    for (const who of demons)
      out.push({ t: h.t, kind: 'reflected', friendly: r.reflector.friendly, who, n: r.damage / demons.length, demons: demons.length })
  }
  return out.sort((a, b) => a.t - b.t)
}

/** A drop's or a defense's share of them, from `from` to `to`: each side's total, who silenced whom and when, each Demon's reflect. */
export interface PhaseFeats {
  ours: { silenced: number; reflected: number }
  theirs: { silenced: number; reflected: number }
  /** Each enemy silenced: [side (0 ours, 1 theirs), who, the enemy, ms from the phase's start]. */
  silences: [number, string, string, number][]
  /**
   * Each Demon's reflect: [side, who ('?' = Demon not seen), damage, of it the part split with another Demon of the side
   * (their auras renew, never add: one was enough), hits]. Most first.
   */
  reflects: [number, string, number, number, number][]
}

export function phaseFeats(
  events: readonly FeatEvent[],
  from: number,
  to: number,
  /** An alliance front's drop: our side's own only (phases.ts inFront); theirs is never split. */
  ofOurs: ((p: Player) => boolean) | null = null,
): PhaseFeats | null {
  const out: PhaseFeats = { ours: { silenced: 0, reflected: 0 }, theirs: { silenced: 0, reflected: 0 }, silences: [], reflects: [] }
  const demons = new Map<string, [number, string, number, number, number]>()
  for (const e of between(events, from, to)) {
    if (ofOurs && e.friendly && e.who !== 'unseen' && !ofOurs(e.who)) continue
    const side = e.friendly ? 0 : 1
    out[e.friendly ? 'ours' : 'theirs'][e.kind] += e.n
    const name = e.who === 'unseen' ? '?' : e.who.name
    if (e.kind === 'silenced') {
      out.silences.push([side, name, e.target?.name ?? '', Math.round(e.t - from)])
      continue
    }
    const key = `${side}|${name}`
    const r = demons.get(key) ?? [side, name, 0, 0, 0]
    r[2] += e.n
    if ((e.demons ?? 1) > 1) r[3] += e.n
    r[4]++
    demons.set(key, r)
  }
  if (!out.silences.length && !demons.size) return null
  out.reflects = [...demons.values()]
    .map((r) => [r[0], r[1], Math.round(r[2]), Math.round(r[3]), r[4]] as [number, string, number, number, number])
    .sort((a, b) => b[2] - a[2])
  out.ours.reflected = Math.round(out.ours.reflected)
  out.theirs.reflected = Math.round(out.theirs.reflected)
  return out
}

/** A player's own over the fight (the player's page): enemies silenced (and how many different), the Demon's reflect and its part split with another Demon. */
export interface PlayerFeats {
  silenced: number
  silencedEnemies: number
  reflected: number
  reflectedShared: number
}

export function playerFeats(events: readonly FeatEvent[]): Map<string, PlayerFeats> {
  const out = new Map<string, PlayerFeats>()
  const enemies = new Map<string, Set<string>>()
  for (const e of events) {
    if (e.who === 'unseen') continue
    const f = out.get(e.who.name) ?? { silenced: 0, silencedEnemies: 0, reflected: 0, reflectedShared: 0 }
    if (e.kind === 'silenced') {
      f.silenced++
      const set = enemies.get(e.who.name) ?? new Set()
      if (e.target) set.add(e.target.name)
      enemies.set(e.who.name, set)
      f.silencedEnemies = set.size
    } else {
      f.reflected += e.n
      if ((e.demons ?? 1) > 1) f.reflectedShared += e.n
    }
    out.set(e.who.name, f)
  }
  for (const f of out.values()) {
    f.reflected = Math.round(f.reflected)
    f.reflectedShared = Math.round(f.reflectedShared)
  }
  return out
}
