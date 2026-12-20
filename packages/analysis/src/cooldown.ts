// Was a player's drop skill ready when they did not use it?
//
//  - Players with the app: exact. The server recalculates cooldowns (SpellCooldownUpdate) whenever
//    cooldown reduction changes, so end = last cast + recast, corrected by the latest update for that slot.
//  - Everyone else: estimated from the last cast we saw + the spell's recast in spells.xml. Items and food
//    can cut recast by up to ~15%, so "cooldown" is only claimed when it holds even with that reduction;
//    between 85% and 100% of the recast it is "maybe".
//  - Both: resets (<resetcooldowns>) and short cooldown-rate buffs used after the last cast — the
//    Assassin Hood "reset" (80% for 3 s), the Royal Jacket banner — pull the ready time earlier.

import type { GameData, Spell } from '@ang/game-data'
import { SLOTS, type SlotName } from './comp'
import { covered } from './presence'
import { between, formOwner } from './util'
import { type Cast, type CooldownBoost, dropSpells, isOwnDropCast, type Player, type World } from './world'

/** Largest cooldown reduction we assume a player can have (items + food). */
const MAX_COOLDOWN_REDUCTION = 0.15

/** How long a multi-stage skill waits for its next stage before its cooldown starts (assumed: not in the game data). */
const STAGE_WINDOW_MS = 5000

const STAGE = /_MULTI_?(\d+)$/

/**
 * A multi-stage skill (MACE_CRYSTAL_FRAGMENT_STORM, then _MULTI1, then _MULTI2): its cooldown is its last
 * stage's (1.5 s for the first stages, 20 s for the last), and it starts only once the stages end. The
 * recast to count after a cast of `name` (seconds), and whether stages could still follow it.
 */
export function stageRecast(gd: GameData, spell: Spell): { recast: number; more: boolean } {
  const name = spell.name
  const root = name.replace(STAGE, '')
  const stage = Number(STAGE.exec(name)?.[1] ?? 0)
  const recastOf = (n: string) => {
    const i = gd.spellIndex(n)
    return i >= 0 ? gd.spell(i).recast : null
  }
  const own = spell.recast
  let last: number | null = null
  let lastStage = stage
  for (let k = 1; k <= 9; k++) {
    for (const n of [`${root}_MULTI${k}`, `${root}_MULTI_${k}`]) {
      const r = recastOf(n)
      if (r != null && k > lastStage) {
        lastStage = k
        last = r
      }
    }
  }
  return last == null ? { recast: own, more: false } : { recast: Math.max(own, last), more: true }
}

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
  /**
   * 'maybe' only because a cast of theirs nobody saw, this long ago, may have been the skill (unseenCast): by the
   * clock the skill was back (readyInMs null).
   */
  unseenAgoMs?: number
  /** Resets / cooldown-rate buffs since the last use (e.g. Assassin Hood), with how long ago. */
  boosts: { spell: string; via: 'cast' | 'received'; agoMs: number }[]
}

/** Friendly names of the cooldown boosts the guild cares about. */
export const BOOST_LABELS: Record<string, string> = {
  SUMMONER_CD_REDUCTION: 'Capuz de Assassino',
  ROYAL_BANNER: 'Casaco Real',
  ROYAL_BANNER_EFFECT: 'Casaco Real de aliado',
}

/** The item behind a boost (Capuz de Assassino…), else the spell's display name, else its unique name. */
export function boostLabel(spell: string, label: (name: string) => string = (n) => n): string {
  return BOOST_LABELS[spell] ?? label(spell)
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
  // a transform E: the drop needs the transform and the form's big skill, so it is ready when the later of the two
  // is (the Golem's 25 s transform over its 15 s Tectonic Shift, the eagle's 30 s Judgment over its 15 s transform;
  // 2026-12-14: "não usou … Batida Tectônica · recarga 12s" for a 25 s Golem)
  const transform = [...drop.indices].map((i) => gd.spell(i).name).find((n) => gd.formSeconds(n) != null)
  const readyAfter = (c: Cast) => c.t + stageRecast(gd, c.spellInfo as Spell).recast * 1000
  let last: Cast | null = null
  let lastForm: Cast | null = null
  for (const c of casts) {
    if (c.t >= t - 50) break
    if (!c.spellInfo || c.spellInfo.recast <= 0 || (c.seq != null && c.seq <= 0) || !isOwnDropCast(c.spellInfo, drop, gd)) continue
    if (transform && formOwner(c.spellInfo.name) === transform) lastForm = c
    else last = c
  }
  if (lastForm && (!last || readyAfter(lastForm) > readyAfter(last))) last = lastForm
  const source = p.recorder != null ? 'app' : 'estimate'

  if (!last?.spellInfo) {
    const recastMs = Math.max(0, ...[...drop.indices].map((i) => stageRecast(gd, gd.spell(i)).recast * 1000))
    // Ready if we watched the player for the whole recast window and saw no use.
    const watched = recastMs > 0 && watchedThroughout(world, p, t - recastMs, t, coverageMs)
    const unseen = watched && source !== 'app' ? unseenCast(world, p, t - recastMs, t) : null
    return {
      state: !watched ? 'unknown' : unseen != null ? 'maybe' : 'ready',
      source,
      spell: null,
      lastUseAgoMs: null,
      recastMs: recastMs || null,
      readyInMs: null,
      boosts: [],
      ...(unseen != null ? { unseenAgoMs: t - unseen } : {}),
    }
  }

  // The skill is ready somewhere in [earliest, latest]; resets, cooldown-rate buffs and the server's
  // recalculations (app) move both bounds.
  // a stage of a multi-stage skill: the cooldown is the last stage's, from when the stages end (soon, or
  // STAGE_WINDOW_MS later when the player let the next stage go)
  const stages = stageRecast(gd, last.spellInfo)
  const recastMs = stages.recast * 1000
  // a form skill is used from the transform's slot (the server's recalculations and resets are that slot's)
  const own = p.loadout.indexOf(last.spell ?? -1)
  const slot = own < 0 && last === lastForm && transform ? p.loadout.findIndex((i) => i > 0 && gd.spell(i).name === transform) : own
  let latest = last.t + recastMs + (stages.more ? STAGE_WINDOW_MS : 0)
  let earliest = source === 'app' && !stages.more ? latest : last.t + recastMs * (1 - MAX_COOLDOWN_REDUCTION)
  const used: CooldownInfo['boosts'] = []
  const since = (x: { t: number }) => x.t >= last.t && x.t <= t
  const updates = (world.cooldownUpdates.get(p.name) ?? []).filter((u) => u.slot === slot && since(u))
  // a reset used after the last use, or a cooldown-rate buff running after it (one on since before the cast counts
  // from the cast), up to `t`
  const boosts = (world.boosts.get(p.name) ?? []).flatMap((b) => {
    const from = b.reset.length && b.t > last.t ? b.t : hasteStart(b, last.t, t)
    return from != null && from <= t ? [{ t: from, boost: b }] : []
  })
  const timeline = [...updates.map((u) => ({ t: u.t, update: u.end })), ...boosts].sort((a, b) => a.t - b.t)
  for (const ev of timeline) {
    if ('update' in ev) {
      earliest = ev.update
      latest = ev.update
      continue
    }
    const b = ev.boost
    const at = ev.t
    if (latest <= at) continue // already ready: nothing to speed up
    // cut(lo, hi): smallest and largest plausible cut of the remaining cooldown, in ms
    const cut = (min: number, max: number) => {
      latest = Math.max(at, latest - min)
      if (earliest > at) earliest = Math.max(at, earliest - max)
    }
    if (b.t > last.t)
      for (const [resetSlot, amount, relative] of b.reset) {
        if (!resetApplies(resetSlot, slot, role)) continue
        // relative: a fraction of the cooldown; whether of the remaining or of the whole one is not documented
        if (relative) cut(amount * (latest - at), amount * recastMs)
        else cut(amount * 1000, amount * 1000)
      }
    // Cooldown-rate buff: (1 + r) or 1 / (1 - r) times faster while it runs (formula still to be confirmed with the
    // app's SpellCooldownUpdate), so the gain is between d·r and d·r / (1 - r); d = only the time it ran after the
    // last use, up to `t` and while the skill was still on cooldown (never its whole seconds once per showing)
    for (const h of b.haste) {
      const ran = hasteRunMs(h.spans, last.t, Math.min(t, latest))
      if (ran > 0) cut(ran * h.value, (ran * h.value) / Math.max(0.05, 1 - h.value))
    }
    used.push({ spell: b.spell, via: b.via, agoMs: t - lastShowing(b, t) })
  }

  // back by the clock, and a cast of theirs nobody saw since the last use: maybe, said as such, never "ready in -N s"
  // (2026-12-18 audit, 18 verdicts). Whether one older than a recast still counts is Marcos' call (held for the call)
  const back = t >= latest
  const unseen = back && source !== 'app' ? unseenCast(world, p, last.t + 1, t) : null
  const state: CooldownState = back && unseen == null ? 'ready' : t < earliest ? 'cooldown' : 'maybe'
  return {
    state,
    source,
    spell: last.spellInfo.name,
    lastUseAgoMs: t - last.t,
    recastMs: source === 'app' ? latest - last.t : recastMs,
    readyInMs: back ? null : latest - t,
    boosts: used,
    ...(unseen != null ? { unseenAgoMs: t - unseen } : {}),
  }
}

/** The spans of one buff merged (two recorders can show the same buff on the player, overlapping). */
function union(spans: [number, number][]): [number, number][] {
  const out: [number, number][] = []
  for (const [a, b] of [...spans].sort((x, y) => x[0] - y[0])) {
    const prev = out.at(-1)
    if (prev && a <= prev[1]) prev[1] = Math.max(prev[1], b)
    else out.push([a, b])
  }
  return out
}

/** How long a cooldown-rate buff ran between from and to (ms): the one truth for every cooldown it speeds up. */
export function hasteRunMs(spans: [number, number][], from: number, to: number): number {
  let ms = 0
  for (const [a, b] of union(spans)) ms += Math.max(0, Math.min(b, to) - Math.max(a, from))
  return ms
}

/** When a boost's cooldown-rate buff first ran after `from` (up to `to`); null: it did not. */
function hasteStart(b: CooldownBoost, from: number, to: number): number | null {
  let start: number | null = null
  for (const h of b.haste)
    for (const [a, z] of h.spans) if (z > from && a <= to) start = Math.min(start ?? Number.POSITIVE_INFINITY, Math.max(a, from))
  return start
}

/** The boost's latest showing up to t (a received buff that came back: its last span), for "há Ns". */
function lastShowing(b: CooldownBoost, t: number): number {
  let at = b.t
  for (const h of b.haste) for (const [a] of h.spans) if (a <= t && a > at) at = a
  return at
}

function resetApplies(resetSlot: string, slot: number, role: Parameters<typeof dropSpells>[1]): boolean {
  if (resetSlot === 'all') return true
  const index = SLOTS[resetSlot as SlotName]
  if (index == null) return false
  return slot >= 0 ? index === slot : role.drop.slots.includes(resetSlot as SlotName)
}

/**
 * When the latest cast of theirs nobody saw between from and to was (null: none): a hit (or area) carries the sequence
 * number of the cast it came from, and no cast with that number was seen. It may have been the drop skill, so "ready"
 * is no longer known (2026-12-13 audit: 47 casts unseen, only a Deadly Shot's hits in sight, read "não usou · pronta
 * há 453 s").
 */
function unseenCast(world: World, p: Player, from: number, to: number): number | null {
  const seen = new Set((world.spellsByPlayer.get(p.name) ?? []).flatMap((c) => (c.seq != null && c.seq > 0 ? [c.seq] : [])))
  return (
    between(world.casts ?? [], from, to).findLast(
      (c) =>
        c.kind !== 'spell' &&
        c.seq != null &&
        c.seq > 0 &&
        !seen.has(c.seq) &&
        c.casterEntity?.kind === 'player' &&
        c.casterEntity.player.name === p.name,
    )?.t ?? null
  )
}

function watchedThroughout(world: World, p: Player, from: number, to: number, coverageMs: number): boolean {
  // the step never drops below 500 ms: a tiny window from a hand-made comp must not stall the server
  for (let t = from; t <= to; t += Math.max(500, coverageMs)) if (!covered(world, p, t, coverageMs)) return false
  return true
}

/**
 * "Casaco Real de aliado há 9s (×2), Lampejo Feroz há 80s": one entry per source, the most recent, with how many
 * times it came (separate buffs: one that shows up again while it runs is the same one, world.ts).
 */
export function boostSummary(boosts: { spell: string; agoMs: number }[], label: (spell: string) => string): string {
  const by = new Map<string, { agoMs: number; n: number }>()
  for (const b of boosts) {
    const key = label(b.spell)
    const known = by.get(key)
    by.set(key, { agoMs: Math.min(known?.agoMs ?? Number.POSITIVE_INFINITY, b.agoMs), n: (known?.n ?? 0) + 1 })
  }
  return [...by]
    .sort((a, b) => a[1].agoMs - b[1].agoMs)
    .map(([name, x]) => `${name} há ${Math.round(x.agoMs / 1000)}s${x.n > 1 ? ` (×${x.n})` : ''}`)
    .join(', ')
}

export function describeCooldown(c: CooldownInfo, label?: (name: string) => string): string {
  const s = (ms: number) => `${Math.round(ms / 1000)}s`
  const how = c.source === 'app' ? '' : ' (estimado)'
  const boosted = c.boosts.length ? ` · acelerou com ${boostSummary(c.boosts, (spell) => boostLabel(spell, label))}` : ''
  switch (c.state) {
    case 'cooldown':
      return c.source === 'app'
        ? `skill em recarga: usou há ${s(c.lastUseAgoMs ?? 0)}, volta em ${s(c.readyInMs ?? 0)}${boosted}`
        : // estimated from the base recast: cooldown reduction can bring it back earlier
          `skill em recarga: usou há ${s(c.lastUseAgoMs ?? 0)}, volta em até ${s(c.readyInMs ?? 0)}${how} (antes, se tiver redução de recarga)${boosted}`
    case 'maybe':
      // back by the clock, but a cast of theirs nobody saw may have been it
      if (c.unseenAgoMs != null)
        return c.lastUseAgoMs != null
          ? `talvez em recarga: usou há ${s(c.lastUseAgoMs)}; depois disso, um cast dele há ${s(c.unseenAgoMs)} não foi visto`
          : `talvez em recarga: um cast dele há ${s(c.unseenAgoMs)} não foi visto`
      return `talvez em recarga: usou há ${s(c.lastUseAgoMs ?? 0)}, pronta em até ${s(c.readyInMs ?? 0)}${how}${boosted}`
    case 'ready':
      return c.lastUseAgoMs != null
        ? `skill estava pronta: último uso há ${s(c.lastUseAgoMs)} (recarga ${s(c.recastMs ?? 0)})${how}${boosted}`
        : `skill estava pronta: nenhum uso nos ${s(c.recastMs ?? 0)} anteriores`
    default:
      return 'não dá para saber se estava em recarga (jogador fora de vista antes)'
  }
}
