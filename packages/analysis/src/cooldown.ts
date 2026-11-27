// Was a player's drop skill ready when they did not use it?
//
//  - Players with the app: exact. The server recalculates cooldowns (SpellCooldownUpdate) whenever
//    cooldown reduction changes, so end = last cast + recast, corrected by the latest update for that slot.
//  - Everyone else: estimated from the last cast we saw + the spell's recast in spells.xml. Items and food
//    can cut recast by up to ~15%, so "cooldown" is only claimed when it holds even with that reduction;
//    between 85% and 100% of the recast it is "maybe".

import type { GameData } from '@ang/game-data'
import { type Cast, covered, dropSpells, isDropSpell, type Player, type World } from './world'

/** Largest cooldown reduction we assume a player can have (items + food). */
const MAX_COOLDOWN_REDUCTION = 0.15

export type CooldownState = 'ready' | 'cooldown' | 'maybe' | 'unknown'

export interface CooldownInfo {
  state: CooldownState
  source: 'app' | 'estimate'
  spell: string | null
  /** ms since the last use of the drop skill (null = no use seen). */
  lastUseAgoMs: number | null
  recastMs: number | null
  /** ms until the skill is ready again (when on cooldown). */
  readyInMs: number | null
}

export function cooldownAt(
  p: Player,
  role: Parameters<typeof dropSpells>[1],
  t: number,
  world: World,
  gd: GameData,
  coverageMs: number,
): CooldownInfo {
  const drop = dropSpells(p, role, gd)
  const casts = world.spellsByPlayer.get(p.name) ?? []
  let last: Cast | null = null
  for (const c of casts) {
    if (c.t >= t - 50) break
    if (c.spellInfo && c.spellInfo.recast > 0 && (c.seq == null || c.seq > 0) && isDropSpell(c.spellInfo, drop)) last = c
  }
  const source = p.recorder != null ? 'app' : 'estimate'

  if (!last?.spellInfo) {
    const recastMs = Math.max(0, ...[...drop.indices].map((i) => gd.spell(i).recast * 1000))
    // Ready if we watched the player for the whole recast window and saw no use.
    const watched = recastMs > 0 && watchedThroughout(p, t - recastMs, t, coverageMs)
    return { state: watched ? 'ready' : 'unknown', source, spell: null, lastUseAgoMs: null, recastMs: recastMs || null, readyInMs: null }
  }

  const recastMs = last.spellInfo.recast * 1000
  const ago = t - last.t
  if (source === 'app') {
    const slot = p.loadout.indexOf(last.spell ?? -1)
    let end = last.t + recastMs
    for (const u of world.cooldownUpdates.get(p.name) ?? []) {
      if (u.slot === slot && u.t >= last.t && u.t <= t) end = u.end
    }
    const onCooldown = end > t
    return {
      state: onCooldown ? 'cooldown' : 'ready',
      source,
      spell: last.spellInfo.name,
      lastUseAgoMs: ago,
      recastMs: end - last.t,
      readyInMs: onCooldown ? end - t : null,
    }
  }

  const certain = ago < recastMs * (1 - MAX_COOLDOWN_REDUCTION)
  const state: CooldownState = certain ? 'cooldown' : ago < recastMs ? 'maybe' : 'ready'
  return { state, source, spell: last.spellInfo.name, lastUseAgoMs: ago, recastMs, readyInMs: state === 'ready' ? null : recastMs - ago }
}

function watchedThroughout(p: Player, from: number, to: number, coverageMs: number): boolean {
  for (let t = from; t <= to; t += coverageMs) if (!covered(p, t, coverageMs)) return false
  return true
}

export function describeCooldown(c: CooldownInfo): string {
  const s = (ms: number) => `${Math.round(ms / 1000)}s`
  const how = c.source === 'app' ? '' : ' (estimado)'
  switch (c.state) {
    case 'cooldown':
      return `skill em recarga: usou há ${s(c.lastUseAgoMs ?? 0)}, volta em ${s(c.readyInMs ?? 0)}${how}`
    case 'maybe':
      return `talvez em recarga: usou há ${s(c.lastUseAgoMs ?? 0)}, recarga ~${s(c.recastMs ?? 0)}${how}`
    case 'ready':
      return c.lastUseAgoMs != null
        ? `skill estava pronta: último uso há ${s(c.lastUseAgoMs)} (recarga ${s(c.recastMs ?? 0)})${how}`
        : `skill estava pronta: nenhum uso nos ${s(c.recastMs ?? 0)} anteriores`
    default:
      return 'não dá para saber se estava em recarga (jogador fora de vista antes)'
  }
}
