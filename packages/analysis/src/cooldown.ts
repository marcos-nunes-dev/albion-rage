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

/**
 * A time measured off the wire is good to about a tick and the packets' jitter: landing this close past a timing
 * window's edge is on time (2026-12-18 audit: "caiu 1.55s (janela até 1.50s)"); a cooldown the server pinned is back
 * this long after its end. The texts keep the game's window.
 */
export const EDGE_SLACK_MS = 100

/** An estimated cooldown is surely back only this long after its latest end: before it, a maybe. */
export const READY_SLACK_MS = 1000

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
  /** 'maybe' only because it came back this little ago (under the ready slack): "voltou da recarga há <1s". */
  backAgoMs?: number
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

  // a form skill is used from the transform's slot (the server's recalculations and resets are that slot's)
  const own = p.loadout.indexOf(last.spell ?? -1)
  const slot = own < 0 && last === lastForm && transform ? p.loadout.findIndex((i) => i > 0 && gd.spell(i).name === transform) : own
  const { earliest, latest, recastMs, pinned, boosts: used } = readyBounds(p, last, slot, t, world, gd, { role })

  // back by the clock, and a cast of theirs nobody saw since the last use: maybe, said as such, never "ready in -N s"
  // (2026-12-18 audit, 18 verdicts). Whether one older than a recast still counts is Marcos' call (held for the call)
  // Back less than a beat ago is a maybe too: our clock and the game's are a tick and the packets' jitter apart (the
  // server's own time, pinned: EDGE_SLACK_MS), and an estimate a second more (2026-12-19 review: "não usou" 0.2 s after)
  const back = t >= latest + (pinned ? EDGE_SLACK_MS : READY_SLACK_MS)
  const edge = !back && t >= latest
  const unseen = back && source !== 'app' ? unseenCast(world, p, last.t + 1, t) : null
  const state: CooldownState = back && unseen == null ? 'ready' : t < earliest ? 'cooldown' : 'maybe'
  return {
    state,
    source,
    spell: last.spellInfo.name,
    lastUseAgoMs: t - last.t,
    recastMs: source === 'app' ? latest - last.t : recastMs,
    readyInMs: back || edge ? null : latest - t,
    boosts: used,
    ...(unseen != null ? { unseenAgoMs: t - unseen } : {}),
    ...(edge ? { backAgoMs: t - latest } : {}),
  }
}

/** When a use of a skill was ready again, as known at `until`: somewhere in [earliest, latest]. */
export interface ReadyBounds {
  /** The soonest it may have been back (every buff that may have run, summed; the 15% reduction margin). */
  earliest: number
  /** When it was surely back (only what surely ran, the strongest buff at each moment; an enemy's slow in full). */
  latest: number
  /** The recast counted (the last stage's for a multi-stage skill). */
  recastMs: number
  /** The server's recalculation fixed it and nothing changed it after (the app's exact time). */
  pinned: boolean
  /** The resets and cooldown-rate changes that moved it, with how long before `until` (CooldownInfo.boosts). */
  boosts: CooldownInfo['boosts']
}

/** A rate the cooldown cannot run slower than (an enemy's -66% slow on top of nothing). */
const MIN_RATE = 0.05

/**
 * When a skill used at `use.t` was ready again: the one reading of "when was the skill ready" (the drop verdicts, the
 * player page's slots, the defense help's "pronta desde"). The recast (the last stage's for a multi-stage skill, from
 * when the stages end) runs forward in time at the rate the buffs give it, two ways at once:
 *  - `latest`, what is sure: only the time a buff surely ran (shown on the player), the strongest one at each moment
 *    (how buffs stack is not calibrated), the smaller gain (rate 1 + r), an enemy's slow in full;
 *  - `earliest`, what may be: every buff for all it may have run, summed, the bigger gain (rate 1 / (1 - r)), no
 *    slow, the 15% reduction margin for a player without the app.
 * Uncertainty only ever widens the gap (a "maybe"), never makes "ready" sooner (2026-12-19 review). In time order:
 *  - the server's recalculation (SpellCooldownUpdate, players with the app) sets both to its end, from then on;
 *  - a reset (<resetcooldowns>) of this slot used after the use.
 * Only what happened up to `until` counts. `slot`: the loadout slot it was used from (-1: unknown; resets then follow
 * `role`). `spell`: the skill whose recast counts, when the use is one of its children.
 */
export function readyBounds(
  p: Player,
  use: Cast,
  slot: number,
  until: number,
  world: World,
  gd: GameData,
  { role, spell = use.spellInfo as Spell }: { role?: Parameters<typeof dropSpells>[1]; spell?: Spell } = {},
): ReadyBounds {
  const stages = stageRecast(gd, spell)
  const recastMs = stages.recast * 1000
  const app = p.recorder != null
  const updates = slot < 0 ? [] : (world.cooldownUpdates.get(p.name) ?? []).filter((u) => u.slot === slot && u.t >= use.t && u.t <= until)
  const lastUpdate = updates.at(-1)?.t ?? null
  // each buff's runs, merged per spell (two recorders show the same buff twice), cut to [use, until]
  const bySpell = new Map<string, { value: number; sure: [number, number][]; possible: [number, number][]; boost: CooldownBoost }>()
  const resets: { t: number; boost: CooldownBoost }[] = []
  for (const b of world.boosts.get(p.name) ?? []) {
    if (b.reset.length && b.t > use.t && b.t <= until && b.reset.some(([s]) => resetApplies(s, slot, role)))
      resets.push({ t: b.t, boost: b })
    for (const h of b.haste) {
      const x = bySpell.get(b.spell) ?? { value: h.value, sure: [], possible: [], boost: b }
      let ran = false
      for (const [start, sure, possible] of h.spans) {
        const a = Math.max(start, use.t)
        if (sure > a && a < until) x.sure.push([a, Math.min(sure, until)])
        if (possible > a && a < until) {
          x.possible.push([a, Math.min(possible, until)])
          ran = true
        }
      }
      if (!ran) continue
      // the latest boost of that spell that ran names it ("há Ns")
      if (b.t >= x.boost.t || !bySpell.has(b.spell)) x.boost = b
      bySpell.set(b.spell, x)
    }
  }
  const runs = [...bySpell.values()].map((x) => ({ ...x, sure: union(x.sure), possible: union(x.possible) }))
  const on = (spans: [number, number][], t: number, since = Number.NEGATIVE_INFINITY) =>
    spans.some(([a, z]) => a >= since && a <= t && t < z)
  // the rates from a moment to the next mark (constant in between). Sure: a buff already running when the server
  // recalculated may be in its reckoning (it recalculates when the cooldown reduction changes), so only one that
  // started after it speeds it up; maybe: it ran on top all the same.
  const rateLatest = (t: number) => {
    const since = updates.findLast((u) => u.t <= t)?.t ?? Number.NEGATIVE_INFINITY
    let up = 0
    let down = 0
    for (const r of runs) {
      if (r.value > 0 && on(r.sure, t, since)) up = Math.max(up, r.value)
      if (r.value < 0 && on(r.possible, t)) down = Math.min(down, r.value)
    }
    return Math.max(MIN_RATE, 1 + up + down)
  }
  const rateEarliest = (t: number) => {
    let up = 0
    for (const r of runs) if (r.value > 0 && on(r.possible, t)) up += r.value
    return 1 / Math.max(MIN_RATE, 1 - up)
  }
  const stageEnd = use.t + (stages.more ? STAGE_WINDOW_MS : 0)
  // the moments where something changes
  const marks = new Set<number>([until, stageEnd])
  for (const r of runs) for (const [a, z] of [...r.sure, ...r.possible]) marks.add(a).add(z)
  for (const u of updates) marks.add(u.t)
  for (const x of resets) marks.add(x.t)
  const points = [...marks].filter((t) => t > use.t && t <= until).sort((a, b) => a - b)

  // one bound: the recast left (nominal ms) runs at its rate from mark to mark, then at 1 after `until`
  const walk = (
    left0: number,
    startAt: number,
    rate: (t: number) => number,
    resetCut: (left: number, amount: number, relative: boolean) => number,
  ) => {
    let left = left0
    let at = use.t
    let done: number | null = null
    for (const t of points) {
      const from = Math.max(at, startAt)
      if (done == null && from < t) {
        const r = rate(from)
        if (left <= r * (t - from)) done = from + left / r
        else left -= r * (t - from)
      }
      at = t
      const update = updates.find((u) => u.t === t)
      if (update) {
        // the server's own reckoning: ready at its end, nothing before it counted again
        left = Math.max(0, update.end - t)
        done = left === 0 ? update.end : null
      }
      for (const x of resets) {
        if (x.t !== t || done != null) continue
        for (const [s, amount, relative] of x.boost.reset) if (resetApplies(s, slot, role)) left = resetCut(left, amount, relative)
        if (left <= 0) done = t
      }
    }
    return done ?? Math.max(at, startAt) + left
  }
  const latest = walk(recastMs, stageEnd, rateLatest, (left, amount, relative) =>
    Math.max(0, relative ? left * (1 - amount) : left - amount * 1000),
  )
  const early = walk(
    app && !stages.more ? recastMs : recastMs * (1 - MAX_COOLDOWN_REDUCTION),
    use.t,
    rateEarliest,
    (left, amount, relative) => Math.max(0, left - (relative ? amount * recastMs : amount * 1000)),
  )
  const earliest = Math.min(early, latest)
  // what moved it: each buff that ran while it may still have been on cooldown, each reset used
  const used: CooldownInfo['boosts'] = []
  const named = new Set<CooldownBoost>()
  const name = (b: CooldownBoost) => {
    if (named.has(b)) return
    named.add(b)
    used.push({ spell: b.spell, via: b.via, agoMs: until - lastShowing(b, until) })
  }
  for (const r of runs) if (r.possible.some(([a]) => a < latest)) name(r.boost)
  for (const x of resets) if (x.t < latest) name(x.boost)
  // pinned: nothing started after the server's last recalculation (one running across it is in it)
  const pinned = lastUpdate != null && !runs.some((r) => r.possible.some(([a]) => a > lastUpdate)) && !resets.some((x) => x.t > lastUpdate)
  return { earliest, latest, recastMs, pinned, boosts: used }
}

/** Spans merged (two recorders can show the same buff on the player, overlapping), in time order. */
function union(spans: [number, number][]): [number, number][] {
  const out: [number, number][] = []
  for (const [a, b] of [...spans].sort((x, y) => x[0] - y[0])) {
    const prev = out.at(-1)
    if (prev && a <= prev[1]) prev[1] = Math.max(prev[1], b)
    else out.push([a, b])
  }
  return out
}

/** The boost's latest showing up to t (a received buff that came back: its last span), for "há Ns". */
function lastShowing(b: CooldownBoost, t: number): number {
  let at = b.t
  for (const h of b.haste) for (const [a] of h.spans) if (a <= t && a > at) at = a
  return at
}

function resetApplies(resetSlot: string, slot: number, role?: Parameters<typeof dropSpells>[1]): boolean {
  if (resetSlot === 'all') return true
  const index = SLOTS[resetSlot as SlotName]
  if (index == null) return false
  return slot >= 0 ? index === slot : role?.drop.slots.includes(resetSlot as SlotName) === true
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
      // back under a second before: our clock and the game's are that far apart
      if (c.backAgoMs != null) return `talvez em recarga: voltou da recarga há <1s (usou há ${s(c.lastUseAgoMs ?? 0)})${boosted}`
      return `talvez em recarga: usou há ${s(c.lastUseAgoMs ?? 0)}, pronta em até ${s(c.readyInMs ?? 0)}${how}${boosted}`
    case 'ready':
      return c.lastUseAgoMs != null
        ? `skill estava pronta: último uso há ${s(c.lastUseAgoMs)} (recarga ${s(c.recastMs ?? 0)})${how}${boosted}`
        : `skill estava pronta: nenhum uso nos ${s(c.recastMs ?? 0)} anteriores`
    default:
      return 'não dá para saber se estava em recarga (jogador fora de vista antes)'
  }
}
