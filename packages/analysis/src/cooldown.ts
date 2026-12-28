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
import { between, firstAt, formOwner, lowerBound } from './util'
import {
  type Cast,
  type CooldownBoost,
  dropSpells,
  type HasteSpan,
  isOwnDropCast,
  isPlayerCast,
  type Player,
  type World,
  wornGear,
} from './world'

/** Largest cooldown reduction we assume a player can have (items + food). */
export const MAX_COOLDOWN_REDUCTION = 0.15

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

/** A stage's suffix: _MULTI (the 2nd stage when no number: BLOOD_BLADE_MULTI, HOLYSHIELD_MULTI), _MULTI2, _MULTI_2. */
const STAGE = /_MULTI_?(\d*)$/

/** The first stage's name of a multi-stage skill (BLOOD_BLADE for BLOOD_BLADE_MULTI2), else the name itself. */
export function stageRoot(name: string): string {
  return name.replace(STAGE, '')
}

const stagesKnown = new WeakMap<GameData, Map<string, { recast: number; more: boolean }>>()

/**
 * A multi-stage skill (MACE_CRYSTAL_FRAGMENT_STORM, then _MULTI1, then _MULTI2): its cooldown is the one the game
 * data puts on any of its stages (the last one's for most: 1.5 s for the first stages, 20 s for the last; the first
 * one's for a few, HAMSTRINGSWORD's 6 s over its _MULTI's 0), and it starts only once the stages end. Read from any
 * stage, the first stage's own recast is often 0 (BLOOD_BLADE, HOLYSHIELD, THORNSAREA, RENDINGCOMBO: 2026-12-23
 * audit, a Bloodletter's E "pronta e parada" 35 s while on cooldown). The recast to count after a cast of `name`
 * (seconds), and whether stages could still follow it.
 */
export function stageRecast(gd: GameData, spell: Spell): { recast: number; more: boolean } {
  // read for every cast of a fight (cooldownAt, the slots): once per spell
  let known = stagesKnown.get(gd)
  if (!known) {
    known = new Map()
    stagesKnown.set(gd, known)
  }
  const key = `${spell.name}|${spell.recast}`
  let out = known.get(key)
  if (!out) {
    out = readStages(gd, spell)
    known.set(key, out)
  }
  return out
}

function readStages(gd: GameData, spell: Spell): { recast: number; more: boolean } {
  const name = spell.name
  const root = stageRoot(name)
  const match = STAGE.exec(name)
  const stage = match ? Number(match[1] || 1) : 0
  const recastOf = (n: string) => {
    const i = gd.spellIndex(n)
    return i >= 0 ? gd.spell(i).recast : null
  }
  let recast = spell.recast
  let staged = false
  let more = false
  for (let k = 0; k <= 9; k++) {
    const names = k === 0 ? [root] : [`${root}_MULTI${k}`, `${root}_MULTI_${k}`, ...(k === 1 ? [`${root}_MULTI`] : [])]
    for (const n of names) {
      if (n === name) continue
      const r = recastOf(n)
      if (r == null) continue
      if (k > 0) staged = true
      if (k > stage) more = true
      recast = Math.max(recast, r)
    }
  }
  return staged || stage > 0 ? { recast, more } : { recast: spell.recast, more: false }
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
  /**
   * With backAgoMs, an estimate: surely back only that little ago, but it may have been back since this long ago (the
   * soonest the game data allows): "pode ter voltado há até Ns", never a return time it does not know.
   */
  mayBackAgoMs?: number
  /**
   * 'maybe' by the game data, but back by the player's own recasts seen in the fight (readyBounds seen): the shortest
   * one. Still a maybe: never a charge on its own (albion-expert, 2026-12-28).
   */
  seenBack?: { recastMs: number }
  /** Resets / cooldown-rate buffs since the last use (e.g. Assassin Hood), with how long ago. */
  boosts: { spell: string; via: 'cast' | 'received'; agoMs: number }[]
}

/** Friendly names of the cooldown boosts the guild cares about. */
export const BOOST_LABELS: Record<string, string> = {
  SUMMONER_CD_REDUCTION: 'Capuz de Assassino',
  ROYAL_BANNER: 'Casaco Real',
  ROYAL_BANNER_EFFECT: 'Casaco Real de aliado',
}

/**
 * A skill that only speeds up its user's (or allies') cooldowns (the Assassin Hood's Refresh, the Royal Jacket's
 * banner): a cooldown boost, read from its game data (cooldown-rate haste, no CC). It protects nobody, so it is never
 * a defensive left unused at a death (2026-12-23 audit: "morreu com cabeça disponível" for an Assassin Hood).
 */
export function onlyBoostsCooldowns(gd: Pick<GameData, 'spellEffects'>, spell: string): boolean {
  const e = gd.spellEffects(spell)
  return e.haste.some(([value]) => value > 0) && !e.cc.length && !e.pierce.length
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
    if (!isPlayerCast(c) || !c.spellInfo || !isOwnDropCast(c.spellInfo, drop, gd)) continue
    // a multi-stage skill's first stage often has no recast of its own: the skill's counts (stageRecast)
    if (stageRecast(gd, c.spellInfo).recast <= 0) continue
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
  const { earliest, latest, recastMs, pinned, boosts: used, seen } = readyBounds(p, last, slot, t, world, gd, { role, coverageMs })

  // back by the clock, and a cast of theirs nobody saw since the last use: maybe, said as such, never "ready in -N s"
  // (2026-12-18 audit, 18 verdicts); only one inside the last recast: an older one would be back by now anyway
  // (albion-expert, 2026-12-21)
  // Back less than a beat ago is a maybe too: our clock and the game's are a tick and the packets' jitter apart (the
  // server's own time, pinned: EDGE_SLACK_MS), and an estimate a second more (2026-12-19 review: "não usou" 0.2 s after)
  const back = t >= latest + (pinned ? EDGE_SLACK_MS : READY_SLACK_MS)
  const edge = !back && t >= latest
  const unseen = back && source !== 'app' ? unseenCast(world, p, Math.max(last.t + 1, t - recastMs), t) : null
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
    ...(edge && !pinned && t - earliest >= READY_SLACK_MS ? { mayBackAgoMs: t - earliest } : {}),
    // a maybe by the game data that their own recasts say was back: said so, still a maybe (never a charge: readyBounds)
    ...(state === 'maybe' && unseen == null && seen && t >= seen.at + READY_SLACK_MS ? { seenBack: { recastMs: seen.recastMs } } : {}),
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
  /**
   * Back sooner than `latest` by the player's own recasts seen in the fight (recastSeen; only with the coverage window):
   * when, and the recast seen. Never a charge: it only tells a maybe apart (cooldownAt seenBack).
   */
  seen?: { at: number; recastMs: number } | null
}

/** How close a reset and the server's recalculation of the slot read when they came together (clock-estimated tick). */
const RESET_IN_UPDATE_MS = 300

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
  {
    role,
    spell = use.spellInfo as Spell,
    coverageMs,
  }: {
    role?: Parameters<typeof dropSpells>[1]
    spell?: Spell
    /** The coverage window: given, the player's own recasts seen in the fight bound the estimate (recastSeen). */
    coverageMs?: number
  } = {},
): ReadyBounds {
  const stages = stageRecast(gd, spell)
  const recastMs = stages.recast * 1000
  const app = p.recorder != null
  const updates = slot < 0 ? [] : updatesIn(world.cooldownUpdates.get(p.name) ?? [], slot, use.t, until)
  const lastUpdate = updates.at(-1)?.t ?? null
  // each buff's runs, merged per spell (two recorders show the same buff twice), cut to [use, until]
  const bySpell = new Map<string, { value: number; sure: [number, number][]; possible: [number, number][]; boost: CooldownBoost }>()
  const resets: { t: number; boost: CooldownBoost }[] = []
  for (const b of boostsIn(world.boosts.get(p.name) ?? [], use.t, until)) {
    if (b.reset.length && b.t > use.t && b.t <= until && b.reset.some(([s]) => resetApplies(s, slot, role)))
      resets.push({ t: b.t, boost: b })
    for (const h of b.haste) {
      const x = bySpell.get(b.spell) ?? { value: h.value, sure: [], possible: [], boost: b }
      let ran = false
      for (const [start, sure, possible] of spansIn(h.spans, use.t, until)) {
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
  // the spans are merged (union: in order, apart): only the last one starting by t can hold t
  const on = (spans: [number, number][], t: number, since = Number.NEGATIVE_INFINITY) => {
    const i = lowerBound(spans, t, ([a]) => a)
    const at = spans[i] && (spans[i] as [number, number])[0] === t ? i : i - 1
    const span = spans[at]
    return span != null && span[0] >= since && span[0] <= t && t < span[1]
  }
  // the server's recalculations by time (in time order; else read one by one, as they came)
  const inOrder = updates.every((u, i) => i === 0 || (updates[i - 1] as { t: number }).t <= u.t)
  const lastUpdateBy = (t: number) => {
    if (!inOrder) return updates.findLast((u) => u.t <= t)
    const i = lowerBound(updates, t, (u) => u.t)
    let k = i
    while (k < updates.length && (updates[k] as { t: number }).t <= t) k++
    return updates[k - 1]
  }
  const updateAt = new Map<number, (typeof updates)[number]>()
  for (const u of updates) if (!updateAt.has(u.t)) updateAt.set(u.t, u)
  const resetsAt = new Map<number, typeof resets>()
  // a reset that came with the server's recalculation of this slot (the same packet: the cast's tick is the server's,
  // the update's is the clock's, so either may read first) is already in it, never cut again (2026-12-24 audit: Holy
  // Fall's own reset cut 25% more off the server's end, "pronta" 4.5 s early)
  for (let i = resets.length - 1; i >= 0; i--) {
    const x = resets[i] as (typeof resets)[number]
    if (updates.some((u) => Math.abs(u.t - x.t) <= RESET_IN_UPDATE_MS)) resets.splice(i, 1)
  }
  for (const x of resets) {
    const list = resetsAt.get(x.t) ?? []
    list.push(x)
    resetsAt.set(x.t, list)
  }
  // the rates from a moment to the next mark (constant in between). Sure: a buff already running when the server
  // recalculated may be in its reckoning (it recalculates when the cooldown reduction changes), so only one that
  // started after it speeds it up; maybe: it ran on top all the same.
  const rateLatest = (t: number) => {
    const since = lastUpdateBy(t)?.t ?? Number.NEGATIVE_INFINITY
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
      const update = updateAt.get(t)
      if (update) {
        // the server's own reckoning: ready at its end, nothing before it counted again
        left = Math.max(0, update.end - t)
        done = left === 0 ? update.end : null
      }
      for (const x of resetsAt.get(t) ?? []) {
        if (done != null) continue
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
  // the player's own recast, seen: two uses of it this far apart, with no more help between them than this use got,
  // in the same gear: it was back after one more such stretch (2026-12-28 audit: a Holy Fall recast every 18 s by a
  // player without the app, read "talvez em recarga" against the game data's ~22 s). A weaker kind of evidence than the
  // game data or the server: a help we do not know of (the game data's ~22 s against the server's ~18 s shows there are
  // some) in a stretch seen would be a ceiling for a use without it. So it never moves `latest`, what a charge reads
  // ("não usou, pronta", "morreu com X disponível"); it only says what a maybe was (albion-expert, 2026-12-28). Not
  // when the server's own reckoning is there (exact), nor with a slow on this use (it ran slower than any seen).
  let seen: ReadyBounds['seen'] = null
  if (coverageMs != null && !updates.length && !runs.some((r) => r.value < 0)) {
    const got = new Map<string, number>()
    for (const x of resets) got.set(x.boost.spell, (got.get(x.boost.spell) ?? 0) + 1)
    const gear = gearKey(p, use.t)
    for (const stretch of recastSeen(p, use, spell, slot, world, gd, coverageMs)) {
      // no help this use lacked: its resets all in this one's (more help on this use only brings it back sooner); a
      // cooldown-rate buff's gain hangs on how long it ran, so a stretch with one is never kept (recastSeen)
      if (stretch.gear !== gear || [...stretch.resets].some(([name, n]) => (got.get(name) ?? 0) < n)) continue
      const back = use.t + stretch.ms
      if (back < latest && (!seen || back < seen.at)) seen = { at: back, recastMs: stretch.ms }
    }
  }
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
  return { earliest, latest, recastMs, pinned, boosts: used, seen }
}

/** The gear a player wore at t, as a key (the last worn snapshot by then; '' with none seen: the one kit known). */
function gearKey(p: Player, t: number): string {
  // a hand-made player may carry no log
  const log = p.gearLog ?? []
  for (let i = firstAt(log, t + 1) - 1; i >= 0; i--) {
    const g = log[i] as Player['gearLog'][number]
    if (wornGear(g.equipment)) return g.equipment.join(',')
  }
  return ''
}

/** One stretch between two of a player's uses of a skill, seen whole: how long, the gear, and the resets that helped it. */
interface RecastSeen {
  ms: number
  /** The gear worn all along it (gearKey). */
  gear: string
  /** The resets of its slot used in it, by spell, counted. */
  resets: Map<string, number>
}

const recastsSeen = new WeakMap<World, Map<string, RecastSeen[]>>()

/**
 * A player's recasts of `spell` seen in the fight, the shortest per kind of help: each two uses of it in a row (real
 * casts, seq > 0) with the player in sight all along (an ally's buff out of sight would be missed), no cooldown-rate
 * change on it (a buff's gain or a slow's loss hangs on how long it ran), and no sooner than the soonest the game data
 * allows (a doubled or cut cast is no recast). A use proves it was back, so the
 * skill's cooldown for that player, with that help, was this long at most. Anywhere in the fight: it is the player's
 * kit (its cooldown reduction), not a moment. Not for a multi-stage skill or a transform (their cooldown starts after
 * the stages or follows the form). Read once per player, skill and slot.
 */
function recastSeen(p: Player, use: Cast, spell: Spell, slot: number, world: World, gd: GameData, coverageMs: number): RecastSeen[] {
  // a slot unknown: its resets cannot be told apart, so what helped is not known
  if (use.spell == null || slot < 0 || use.spellInfo?.name !== spell.name) return []
  let known = recastsSeen.get(world)
  if (!known) {
    known = new Map()
    recastsSeen.set(world, known)
  }
  const key = `${p.name}|${use.spell}|${slot}|${coverageMs}`
  const cached = known.get(key)
  if (cached) return cached
  const out: RecastSeen[] = []
  known.set(key, out)
  const stages = stageRecast(gd, spell)
  if (stages.more || stages.recast !== spell.recast || stageRoot(spell.name) !== spell.name || gd.formSeconds(spell.name) != null)
    return out
  const app = p.recorder != null
  const recastMs = spell.recast * 1000
  const byKind = new Map<string, RecastSeen>()
  const uses = (world.spellsByPlayer.get(p.name) ?? []).filter((c) => c.spell === use.spell && isPlayerCast(c))
  for (let i = 1; i < uses.length; i++) {
    const a = uses[i - 1] as Cast
    const b = uses[i] as Cast
    if (b.t <= a.t || (a.seq != null && a.seq === b.seq) || !watchedThroughout(world, p, a.t, b.t, coverageMs)) continue
    // the same gear all along (its cooldown reduction): a swap inside it, and the stretch is no one kit's
    const gear = gearKey(p, a.t)
    if ((p.gearLog ?? []).some((g) => g.t > a.t && g.t <= b.t && wornGear(g.equipment) && gearKey(p, g.t) !== gear)) continue
    const resets = new Map<string, number>()
    let hasted = false
    let slowed = false
    for (const x of boostsIn(world.boosts.get(p.name) ?? [], a.t, b.t)) {
      if (x.reset.length && x.t > a.t && x.t <= b.t && x.reset.some(([s]) => resetApplies(s, slot)))
        resets.set(x.spell, (resets.get(x.spell) ?? 0) + 1)
      for (const h of x.haste)
        if (spansIn(h.spans, a.t, b.t).some(([start, , possible]) => start < b.t && possible > a.t)) {
          if (h.value > 0) hasted = true
          else if (h.value < 0) slowed = true
        }
    }
    if (slowed || hasted) continue
    // never sooner than the game data allows, all its resets counted in full (readyBounds' earliest, with no
    // cooldown-rate change in it): sooner is a doubled or cut cast, no recast. Read without a walk
    // per stretch (a crafted recording of 30k casts doubled the slots' time, perf-hardening.test.ts)
    let floor = app && !stages.more ? recastMs : recastMs * (1 - MAX_COOLDOWN_REDUCTION)
    for (const x of boostsIn(world.boosts.get(p.name) ?? [], a.t, b.t))
      if (x.t > a.t && x.t <= b.t)
        for (const [s, amount, relative] of x.reset) if (resetApplies(s, slot)) floor -= relative ? amount * recastMs : amount * 1000
    if (b.t - a.t < floor - EDGE_SLACK_MS) continue
    // the shortest per kind of help: a reading goes through the kinds, not every stretch
    const kind = `${gear}|${[...resets].sort(([x], [y]) => (x < y ? -1 : 1)).join(',')}`
    const known = byKind.get(kind)
    if (!known || b.t - a.t < known.ms) byKind.set(kind, { ms: b.t - a.t, gear, resets })
  }
  out.push(...byKind.values())
  return out
}

/**
 * Each list's boosts by start, with a tree of the latest end under each node: the ones overlapping a stretch come out
 * in O(log n + found), whatever their lengths (an aura shown for minutes, a reset that is a moment).
 */
const boostIndex = new WeakMap<readonly CooldownBoost[], { order: number[]; lo: number[]; size: number; reach: number[] }>()

/**
 * A player's boosts that can matter from `from` to `until` (a reset after `from`, a run reaching past it), in their
 * order: the ones that start by `until` and end after `from`. Indexed once per list (a scan of every boost per
 * reading was quadratic in a recording's casts, 2026-12-19 security review).
 */
function boostsIn(list: readonly CooldownBoost[], from: number, until: number): CooldownBoost[] {
  let index = boostIndex.get(list)
  if (!index) {
    const lo: number[] = []
    const hi: number[] = []
    for (const b of list) {
      let a = b.t
      let z = b.t
      for (const h of b.haste)
        for (const [start, , possible] of h.spans) {
          if (start < a) a = start
          if (possible > z) z = possible
        }
      lo.push(a)
      hi.push(z)
    }
    const order = list.map((_, i) => i).sort((x, y) => (lo[x] as number) - (lo[y] as number) || x - y)
    let size = 1
    while (size < order.length) size *= 2
    const reach = new Array<number>(2 * size).fill(Number.NEGATIVE_INFINITY)
    order.forEach((i, k) => {
      reach[size + k] = hi[i] as number
    })
    for (let k = size - 1; k >= 1; k--) reach[k] = Math.max(reach[2 * k] as number, reach[2 * k + 1] as number)
    index = { order, lo: order.map((i) => lo[i] as number), size, reach }
    boostIndex.set(list, index)
  }
  const { order, lo, size, reach } = index
  // the ones started by `until` are a prefix of the order; among them, the ones reaching past `from`
  const upTo = lowerBound(lo, until, (x) => x)
  let end = upTo
  while (end < lo.length && (lo[end] as number) <= until) end++
  const picked: number[] = []
  const visit = (node: number, a: number, b: number) => {
    if (a >= end || (reach[node] as number) <= from) return
    if (node >= size) {
      picked.push(order[node - size] as number)
      return
    }
    const mid = (a + b) >> 1
    visit(2 * node, a, mid)
    visit(2 * node + 1, mid, b)
  }
  if (end > 0) visit(1, 0, size)
  return picked.sort((x, y) => x - y).map((i) => list[i] as CooldownBoost)
}

/** A slot's recalculations from `from` to `until`, in their order (by binary search when the list is in time order). */
const timeOrdered = new WeakMap<readonly { t: number }[], boolean>()

function updatesIn<T extends { t: number; slot: number }>(list: readonly T[], slot: number, from: number, until: number): T[] {
  let inOrder = timeOrdered.get(list)
  if (inOrder == null) {
    inOrder = list.every((u, i) => i === 0 || (list[i - 1] as T).t <= u.t)
    timeOrdered.set(list, inOrder)
  }
  if (!inOrder) return list.filter((u) => u.slot === slot && u.t >= from && u.t <= until)
  const out: T[] = []
  for (let i = firstAt(list, from); i < list.length && (list[i] as T).t <= until; i++)
    if ((list[i] as T).slot === slot) out.push(list[i] as T)
  return out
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
  for (const h of b.haste) {
    const { sorted } = spanIndexOf(h.spans)
    if (sorted) {
      // the last one started by t
      const i = lowerBound(h.spans, t, ([a]) => a)
      let k = i
      while (k < h.spans.length && (h.spans[k] as HasteSpan)[0] <= t) k++
      const a = h.spans[k - 1]?.[0]
      if (a != null && a > at) at = a
    } else for (const [a] of h.spans) if (a <= t && a > at) at = a
  }
  return at
}

const spanIndex = new WeakMap<HasteSpan[], { sorted: boolean; reach: number[] }>()

/** A run's spans in start order, and how far each prefix reaches (the latest possible end up to it). */
function spanIndexOf(spans: HasteSpan[]): { sorted: boolean; reach: number[] } {
  let index = spanIndex.get(spans)
  if (!index) {
    const reach: number[] = []
    let sorted = true
    let far = Number.NEGATIVE_INFINITY
    spans.forEach(([a, , z], i) => {
      if (i > 0 && (spans[i - 1] as HasteSpan)[0] > a) sorted = false
      far = Math.max(far, z)
      reach.push(far)
    })
    index = { sorted, reach }
    spanIndex.set(spans, index)
  }
  return index
}

/**
 * The spans of a run that can reach into (from, until): started before `until`, from the first whose prefix reaches
 * past `from` (an aura shown thousands of times is not read whole on every reading). All of them when out of order.
 */
function spansIn(spans: HasteSpan[], from: number, until: number): HasteSpan[] {
  if (spans.length < 16) return spans
  const { sorted, reach } = spanIndexOf(spans)
  if (!sorted) return spans
  // before the first that reaches past `from`, every one ended by then; from `until` on, none started in time
  let i = lowerBound(reach, from, (x) => x)
  while (i < reach.length && (reach[i] as number) <= from) i++
  const end = lowerBound(spans, until, ([a]) => a)
  return spans.slice(i, Math.max(i, end))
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
      // their own recasts say it was back; the game data does not confirm it
      if (c.seenBack)
        return `talvez em recarga: pelas recargas dele vistas na luta (${s(c.seenBack.recastMs)}) já tinha voltado, mas o jogo não confirma (usou há ${s(c.lastUseAgoMs ?? 0)})${boosted}`
      // an estimate knows when it was surely back, not when it came back: said as a span
      if (c.backAgoMs != null && c.mayBackAgoMs != null)
        return `talvez em recarga: pode ter voltado há até ${s(c.mayBackAgoMs)}, com certeza só há <1s (usou há ${s(c.lastUseAgoMs ?? 0)})${boosted}`
      if (c.backAgoMs != null) return `talvez em recarga: voltou da recarga há <1s (usou há ${s(c.lastUseAgoMs ?? 0)})${boosted}`
      return `talvez em recarga: usou há ${s(c.lastUseAgoMs ?? 0)}, pronta em até ${s(c.readyInMs ?? 0)}${how}${boosted}`
    case 'ready':
      return c.lastUseAgoMs != null
        ? `skill estava pronta: último uso há ${s(c.lastUseAgoMs)} (recarga ${s(c.recastMs ?? 0)})${how}${boosted}`
        : `skill estava pronta: nenhum uso nos ${s(c.recastMs ?? 0)} anteriores`
    default:
      // no recast to measure (the skill never seen in their kit) is not the player being out of view
      return c.recastMs == null
        ? 'não dá para saber se estava em recarga (a skill não apareceu no equipamento dele)'
        : 'não dá para saber se estava em recarga (jogador fora de vista antes)'
  }
}
