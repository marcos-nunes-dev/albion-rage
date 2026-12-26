// When a player was there to be judged: alive, and seen by some recorder. One definition for every surface
// ("visto" on the players' table, the /ia, the player's page and its notes): the part of the fighting in
// which the player was ALIVE and some recorder saw them. A dead player is not "unseen", and a recorder sees
// itself whole only when it sent its whole recording (a light copy has none of the others' events about it).

import type { GameData } from '@ang/game-data'
import { lowerBound } from './util'
import { backAfterDeath, type Cast, isBackToHuman, type Player, RESPAWN_CAST, type World } from './world'

/** The killing blow's hit arrives just after the death event (~0.1 s): hits up to this long after it count. */
export const KILLING_BLOW_MS = 1000

/** A stretch of time (ms on the battle clock, or seconds on a report's). */
export type Span = [number, number]

/** After a death the player is out until they act again, at least this long. */
export const DEAD_MIN_MS = 5000

/**
 * How much of the fight a player has to be seen in for what the page says about them to hold, one set for
 * every surface (the analysis' notes, the players' table, the player's page):
 *  - under SEEN_BARELY: barely seen, nothing about them counts against them (notes are facts, never faults);
 *  - under SEEN_PARTIAL: partly seen, their numbers are not toned good or bad (comparisons say little);
 *  - SEEN_WELL and above: seen enough that nothing needs saying.
 */
export const SEEN_BARELY = 0.4
export const SEEN_PARTIAL = 0.7
export const SEEN_WELL = 0.9

export function merge(spans: Span[]): Span[] {
  const sorted = [...spans].filter((s) => s[1] > s[0]).sort((a, b) => a[0] - b[0])
  const out: Span[] = []
  for (const s of sorted) {
    const last = out[out.length - 1]
    if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1])
    else out.push([s[0], s[1]])
  }
  return out
}

export function intersect(a: Span[], b: Span[]): Span[] {
  const out: Span[] = []
  for (const x of merge(a))
    for (const y of merge(b)) {
      const from = Math.max(x[0], y[0])
      const to = Math.min(x[1], y[1])
      if (to > from) out.push([from, to])
    }
  return merge(out)
}

export function subtract(a: Span[], b: Span[]): Span[] {
  let out = merge(a)
  for (const [from, to] of merge(b)) {
    const next: Span[] = []
    for (const [x, y] of out) {
      if (to <= x || from >= y) next.push([x, y])
      else {
        if (from > x) next.push([x, from])
        if (to < y) next.push([to, y])
      }
    }
    out = next
  }
  return out
}

export const total = (spans: Span[]) => spans.reduce((n, s) => n + s[1] - s[0], 0)

/** A recorder that sent its whole recording: it sees itself all along. A light copy does not (merge.ts). */
export const sendsWhole = (world: World, p: Player): boolean => p.recorder != null && world.battle.recorders[p.recorder]?.light !== true

/** Each player's own actions (casts and anything they dealt or healed) and deaths, in time order, per world. */
const indexes = new WeakMap<World, { actions: Map<Player, number[]>; deaths: Map<Player, number[]> }>()
function indexOf(world: World) {
  let index = indexes.get(world)
  if (index) return index
  const actions = new Map<Player, number[]>()
  const deaths = new Map<Player, number[]>()
  const add = (map: Map<Player, number[]>, p: Player | null | undefined, t: number) => {
    if (!p) return
    const list = map.get(p)
    if (list) list.push(t)
    else map.set(p, [t])
  }
  const { start, end } = world.battle
  // (the respawn's own casts are the game's, no act of theirs: backAfterDeath)
  for (const p of world.players.values())
    for (const c of world.spellsByPlayer.get(p.name) ?? [])
      if (c.spellInfo && (c.seq == null || c.seq > 0) && !RESPAWN_CAST.test(c.spellInfo.name) && c.t >= start && c.t <= end)
        add(actions, p, c.t)
  for (const h of world.hits) if (h.causerEntity?.kind === 'player') add(actions, h.causerEntity.player, h.t)
  for (const m of world.marks)
    if (m.type === 'death') add(deaths, m.victim?.kind === 'player' ? m.victim.player : world.players.get(m.victimName), m.t)
  for (const list of actions.values()) list.sort((a, b) => a - b)
  index = { actions, deaths }
  indexes.set(world, index)
  return index
}

/**
 * When the player was dead: from each death until they acted again (at least DEAD_MIN_MS later) or their
 * character was seen again (world.ts backAfterDeath: respawned, back in view), else the battle's end.
 */
export function deadSpans(world: World, p: Player): Span[] {
  const { actions, deaths } = indexOf(world)
  const mine = actions.get(p) ?? []
  const end = world.battle.end
  return (deaths.get(p) ?? []).map(
    (t): Span => [t, Math.min(mine.find((x) => x > t + DEAD_MIN_MS) ?? end, backAfterDeath(world, p, t) ?? end)],
  )
}

/** The player's own actions (casts, and anything they dealt or healed) in [from, to): what "they were fighting" means. */
export function actedBetween(world: World, p: Player, from: number, to: number): boolean {
  const list = indexOf(world).actions.get(world.players.get(p.name) ?? p) ?? []
  const i = lowerBound(list, from, (x) => x)
  return i < list.length && (list[i] as number) < to
}

/**
 * The death the player had not come back from at t (its time; deadSpans, the same dead as "Visto"), null when alive
 * at t: out of the fight in every job they hold.
 */
export function deadAt(world: World, p: Player, t: number): number | null {
  // the world's own player (armedAt hands out copies)
  return deadSpans(world, world.players.get(p.name) ?? p).find(([from, to]) => from <= t && t < to)?.[0] ?? null
}

/**
 * The parts of `within` in which some recorder saw the player: each sighting ± the coverage window. A recorder
 * that sent its whole recording sees itself while recording (world.ts covered: after it stopped, only what
 * the others saw of it); a light copy sees nothing of itself.
 */
export function sightSpans(world: World, p: Player, within: Span[], coverageMs: number): Span[] {
  if (sendsWhole(world, p) && !p.recording) return merge(within)
  const own = sendsWhole(world, p) ? (p.recording ?? []).map(([a, b]): Span => [a - coverageMs, b + coverageMs]) : []
  return intersect(within, [...own, ...p.seen.map((t): Span => [t - coverageMs, t + coverageMs])])
}

/**
 * Some recorder saw the player within `windowMs` of t: the same sight as sightSpans, at one moment (the drops'
 * "Fora da visão", a cooldown watched, a phase in sight). A recorder that sent its whole recording sees itself
 * while recording (after it stopped, only what the others saw of it); a light copy sees nothing of itself.
 */
export function covered(world: World, p: Player, t: number, windowMs: number): boolean {
  if (sendsWhole(world, p) && (!p.recording || p.recording.some(([from, to]) => t >= from - windowMs && t <= to + windowMs))) return true
  const seen = p.seen
  const lo = lowerBound(seen, t - windowMs, (x) => x)
  return lo < seen.length && (seen[lo] as number) <= t + windowMs
}

/**
 * "Visto": the share of the fight (`within`) in which the player was alive and some recorder saw them,
 * rounded to the hundredth (1 when they were never alive in it: nothing to see).
 */
export function seenShare(world: World, p: Player, within: Span[], coverageMs: number, dead: Span[] = deadSpans(world, p)): number {
  return shareOf(seenTime(world, p, within, coverageMs, dead))
}

/**
 * The time behind "visto" (seconds, to the tenth): alive in `within`, and of it seen. Several fights read as one
 * weigh each fight's "visto" by its alive time (combine.ts), the one weight for the table and the player's page.
 */
export function seenTime(
  world: World,
  p: Player,
  within: Span[],
  coverageMs: number,
  dead: Span[] = deadSpans(world, p),
): { aliveS: number; seenS: number } {
  const alive = subtract(within, dead)
  const tenth = (ms: number) => Math.round(ms / 100) / 10
  return { aliveS: tenth(total(alive)), seenS: tenth(total(intersect(alive, sightSpans(world, p, alive, coverageMs)))) }
}

/** "Visto" from its time, to the hundredth: 1 when never alive in it (nothing to see). */
export const shareOf = ({ aliveS, seenS }: { aliveS: number; seenS: number }): number =>
  aliveS <= 0 ? 1 : Math.round((seenS / aliveS) * 100) / 100

/**
 * When a player was in a shapeshifter's form: from each transform until the way back, the form's end (its length
 * in the game data) or their death. Their human skills (Q, W, and the E that transformed) cannot be used there.
 */
export function formSpans(casts: readonly Cast[], gd: Pick<GameData, 'formSeconds'>, dead: readonly Span[]): Span[] {
  const out: Span[] = []
  for (const c of casts) {
    const seconds = c.kind === 'spell' && c.spellInfo ? gd.formSeconds(c.spellInfo.name) : null
    if (!seconds) continue
    let to = c.t + seconds * 1000
    for (const back of casts) if (back.t > c.t && back.t < to && back.spellInfo && isBackToHuman(back.spellInfo.name)) to = back.t
    for (const d of dead) if (d[0] > c.t && d[0] < to) to = d[0]
    out.push([c.t, to])
  }
  return merge(out)
}
