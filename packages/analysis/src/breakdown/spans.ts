// The breakdown's time spans: when the two sides fought, when ours were under pressure, and when a player
// was in the fight ("em combate"), over each player's own hits and casts indexed once per world.

import { deadSpans, intersect, merge, type Span, sightSpans, subtract } from '../presence'
import { type Cast, type Entity, type Hit, isPlayerCast, type Player, type World } from '../world'

/** Fighting: a second with at least this many hits between the two sides (one stray hit is a poke). */
export const FIGHT_HITS = 3
/** Pauses up to this long stay in the window. */
export const FIGHT_GAP_MS = 6000
/** A window needs this many fighting seconds, and is padded by this much on each side. */
const FIGHT_MIN_SECONDS = 4
const FIGHT_PAD_MS = 2000
/** The player is in the fight this close to something of their own (a skill, a hit dealt, taken or healed). */
export const NEAR_MS = 12_000

/** When the two sides were actually fighting (ms on the battle clock). */
export function fightWindows(world: World): Span[] {
  const { start, end } = world.battle
  const hits = new Map<number, number>()
  for (const h of world.hits) {
    if (h.change >= 0) continue
    const a = asPlayer(h.causerEntity)
    const b = asPlayer(h.targetEntity)
    if (!a || !b || a.friendly === b.friendly) continue
    // whole seconds of the server clock, never counted from the stay's start: the same fight has the same windows
    // however early its recording began (2026-12-28 audit: a start 41 s earlier moved a window's edge 3 s)
    const s = Math.floor(h.t / 1000)
    hits.set(s, (hits.get(s) ?? 0) + 1)
  }
  const sorted = [...hits]
    .filter(([, n]) => n >= FIGHT_HITS)
    .map(([s]) => s)
    .sort((x, y) => x - y)
  const windows: { from: number; to: number; n: number }[] = []
  for (const s of sorted) {
    const t = s * 1000
    const last = windows[windows.length - 1]
    if (last && t - last.to <= FIGHT_GAP_MS) {
      last.to = t + 1000
      last.n++
    } else windows.push({ from: t, to: t + 1000, n: 1 })
  }
  return windows
    .filter((w) => w.n >= FIGHT_MIN_SECONDS)
    .map((w): Span => [Math.max(start, w.from - FIGHT_PAD_MS), Math.min(end, w.to + FIGHT_PAD_MS)])
}

/**
 * When our side was under heavy pressure: the seconds whose last-3-seconds damage taken was in the
 * upper half of the fight's. Healing skills are only "idle" here.
 */
export function pressureSpans(world: World, fight: Span[]): Span[] {
  const { start } = world.battle
  const taken = new Map<number, number>()
  for (const h of world.hits) {
    if (h.change >= 0) continue
    const target = asPlayer(h.targetEntity)
    if (!target?.friendly) continue
    // whole seconds of the server clock, as fightWindows
    const s = Math.floor(h.t / 1000)
    taken.set(s, (taken.get(s) ?? 0) - h.change)
  }
  const seconds: { s: number; v: number }[] = []
  for (const [a, b] of fight)
    for (let s = Math.floor(a / 1000); s < Math.ceil(b / 1000); s++)
      seconds.push({ s, v: (taken.get(s) ?? 0) + (taken.get(s - 1) ?? 0) + (taken.get(s - 2) ?? 0) })
  if (!seconds.length) return []
  const values = seconds.map((x) => x.v).sort((x, y) => x - y)
  const median = values[Math.floor(values.length / 2)] ?? 0
  return merge(seconds.filter((x) => x.v > 0 && x.v >= median).map((x): Span => [x.s * 1000, (x.s + 1) * 1000]))
}

/**
 * Each player's hits (dealt or taken, once each) and casts (made and received), in time order:
 * built in one pass per world. Every player's breakdown read the whole battle about eight times (18 s
 * of a 1M-hit fight, 2026-12-04 review); now each reads only its own lists.
 */
interface PlayerIndex {
  hits: Map<Player, Hit[]>
  castsBy: Map<Player, Cast[]>
  castsOn: Map<Player, Cast[]>
}
const indexes = new WeakMap<World, PlayerIndex>()
export function indexOf(world: World): PlayerIndex {
  const cached = indexes.get(world)
  if (cached) return cached
  const add = <T>(map: Map<Player, T[]>, p: Player | null, item: T) => {
    if (!p) return
    const list = map.get(p)
    if (list) list.push(item)
    else map.set(p, [item])
  }
  const index: PlayerIndex = { hits: new Map(), castsBy: new Map(), castsOn: new Map() }
  for (const h of world.hits) {
    const causer = asPlayer(h.causerEntity)
    const target = asPlayer(h.targetEntity)
    add(index.hits, causer, h)
    if (target !== causer) add(index.hits, target, h)
  }
  for (const c of world.casts) {
    add(index.castsBy, asPlayer(c.casterEntity), c)
    add(index.castsOn, asPlayer(c.targetEntity), c)
  }
  indexes.set(world, index)
  return index
}

/**
 * "Em combate": when a player could act in the fight, the one definition for every surface (the player's page,
 * the role duel's rates, the Brawl tab): alive (presence.ts deadSpans), seen by some recorder, inside the
 * fight windows, and within NEAR_MS of something of their own (a skill, a hit dealt, taken or healed). Any
 * player, either side. `actions`: what they did themselves, in time order.
 */
export function inFightOf(
  world: World,
  p: Player,
  fight: Span[],
  coverageMs: number,
): { actions: number[]; dead: Span[]; alive: Span[]; visible: Span[]; near: Span[]; active: Span[] } {
  const { start, end } = world.battle
  const actions: number[] = (world.spellsByPlayer.get(p.name) ?? [])
    .filter((c) => isPlayerCast(c) && c.t >= start && c.t <= end)
    .map((c) => c.t)
  const involved: number[] = [...actions]
  for (const h of indexOf(world).hits.get(p) ?? []) {
    if (asPlayer(h.causerEntity) === p) {
      actions.push(h.t)
      involved.push(h.t)
    } else if (asPlayer(h.targetEntity) === p) involved.push(h.t)
  }
  actions.sort((a, b) => a - b)
  // dead, alive and seen: one definition with the players' "visto" (presence.ts)
  const dead = deadSpans(world, p)
  const alive = subtract(fight, dead)
  const visible = intersect(alive, sightSpans(world, p, alive, coverageMs))
  const near = merge(involved.map((t): Span => [t - NEAR_MS, t + NEAR_MS]))
  return { actions, dead, alive, visible, near, active: intersect(visible, near) }
}

export const asPlayer = (e: Entity | null): Player | null => (e?.kind === 'player' ? e.player : null)
export const inside = (spans: Span[], t: number) => spans.some((s) => t >= s[0] && t < s[1])
