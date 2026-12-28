// Mount stretches, one source for every reader: riding (on a mount, no skill to cast: "montado") and fighting on a
// battle mount (a Tower Chariot, a Juggernaut: the mount's spells are the rider's skills, never "montado"). Read from
// the world's mount changes and casts (world.ts keeps the events).

import { type Span, subtract } from './presence'
import { between, firstAt } from './util'
import { BATTLE_MOUNT, type PlayerRole, playerRole } from './weapon-roles'
import { type BattleMountCast, type Cast, isPlayerCast, isSkillUse, MOUNT_CAST, type Player, type World } from './world'

const rideCache = new WeakMap<World, Map<string, [number, number][]>>()

/**
 * Every stretch on a mount, battle mount or not: from each mount change that put them on it until the next one took
 * them off, or a skill of theirs cast since (a dismount the recorders missed), else `world.battle.end`.
 */
function rideSpans(world: World, name: string): [number, number][] {
  let byName = rideCache.get(world)
  if (!byName) {
    byName = new Map()
    rideCache.set(world, byName)
  }
  const known = byName.get(name)
  if (known) return known
  const out: [number, number][] = []
  const list = world.mounts.get(name) ?? []
  const casts = world.spellsByPlayer.get(name) ?? []
  // backward passes (a scan per mount change was quadratic): the next dismount after each change, the next skill
  // (not a mount's) from each cast on
  const offAfter = new Array<number>(list.length)
  let off = world.battle.end
  for (let i = list.length - 1; i >= 0; i--) {
    offAfter[i] = off
    if (!(list[i] as { mounted: boolean }).mounted) off = (list[i] as { t: number }).t
  }
  const skillFrom = new Array<number>(casts.length + 1)
  skillFrom[casts.length] = casts.length
  for (let j = casts.length - 1; j >= 0; j--) {
    const c = casts[j] as Cast
    skillFrom[j] = isSkillUse(c) ? j : (skillFrom[j + 1] as number)
  }
  for (let i = 0; i < list.length; i++) {
    const m = list[i] as { t: number; mounted: boolean }
    if (!m.mounted || (i > 0 && list[i - 1]?.mounted && (out.at(-1)?.[1] ?? 0) > m.t)) continue
    const off = offAfter[i] as number
    const j = skillFrom[firstAt(casts, m.t + 1)] as number
    const end = j < casts.length && (casts[j] as Cast).t < off ? (casts[j] as Cast).t : off
    if (end > m.t) out.push([m.t, end])
  }
  byName.set(name, out)
  return out
}

/** A stretch fought on a battle mount: its spells are the rider's skills (battleMountRides). */
export interface BattleMountRide {
  from: number
  to: number
  /** The mount's unique name (UNIQUE_MOUNT_TOWER_CHARIOT_SILVER). */
  mount: string
  /** No mount change seen around it: its edges are its first and last cast, when they got on and off is unknown. */
  guessed?: true
}

const battleRideCache = new WeakMap<World, Map<string, BattleMountRide[]>>()

/** The mount most of these casts are the work of. */
function mountOf(casts: BattleMountCast[]): string {
  const n = new Map<string, number>()
  for (const c of casts) n.set(c.mount, (n.get(c.mount) ?? 0) + 1)
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] as string
}

/**
 * When the player fought on a battle mount (Tower Chariot, Juggernaut, Colossus Beetle…): each stretch on a mount in
 * which they cast its work. Such a rider is fighting, with the mount's spells and not the weapon's: never "montado"
 * (mountSpans leaves these out). Work seen with no mount change around it (on the mount before any recorder saw them
 * get on) makes its own stretch, from the first cast to the last of a run with gaps up to BATTLE_MOUNT_GAP_MS.
 */
export function battleMountRides(world: World, name: string): BattleMountRide[] {
  let byName = battleRideCache.get(world)
  if (!byName) {
    byName = new Map()
    battleRideCache.set(world, byName)
  }
  const known = byName.get(name)
  if (known) return known
  const work = world.battleMountCasts?.get(name) ?? []
  const out: BattleMountRide[] = []
  const placed = new Set<BattleMountCast>()
  // the work is in time order: each stretch's casts by binary search (a filter per stretch was quadratic)
  const sorted = work.every((c, i) => i === 0 || (work[i - 1] as BattleMountCast).t <= c.t)
  for (const [from, to] of rideSpans(world, name)) {
    const inside: BattleMountCast[] = []
    if (sorted)
      for (let i = firstAt(work, from); i < work.length && (work[i] as BattleMountCast).t <= to; i++)
        inside.push(work[i] as BattleMountCast)
    else for (const c of work) if (c.t >= from && c.t <= to) inside.push(c)
    if (!inside.length) continue
    for (const c of inside) placed.add(c)
    out.push({ from, to, mount: mountOf(inside) })
  }
  let run: BattleMountCast[] = []
  const close = () => {
    if (run.length)
      out.push({ from: (run[0] as BattleMountCast).t, to: (run.at(-1) as BattleMountCast).t, mount: mountOf(run), guessed: true })
    run = []
  }
  for (const c of work) {
    if (placed.has(c)) continue
    if (run.length && c.t - (run.at(-1) as BattleMountCast).t > BATTLE_MOUNT_GAP_MS) close()
    run.push(c)
  }
  close()
  out.sort((a, b) => a.from - b.from)
  byName.set(name, out)
  return out
}

/** Battle mount work this far apart with no mount change seen is two stretches (a chariot casts its buff every few s). */
const BATTLE_MOUNT_GAP_MS = 30_000

/** On a battle mount at t (battleMountRides): fighting with the mount's spells, the weapon's out of reach. */
export function battleMountAt(world: World, name: string, t: number): BattleMountRide | null {
  return battleMountRides(world, name).find((r) => r.from <= t && t <= r.to) ?? null
}

/**
 * Near a stretch on a battle mount whose edges nobody saw (guessed: no mount change around it): on it or already off
 * at t is unknown, so nothing they did not do there is theirs to answer for (whyAbsent: not seen).
 */
export function battleMountUnsure(world: World, name: string, t: number): boolean {
  return battleMountRides(world, name).some((r) => r.guessed && t >= r.from - BATTLE_MOUNT_GAP_MS && t <= r.to + BATTLE_MOUNT_GAP_MS)
}

/**
 * The battle mount that was the player's job in this fight: its work outnumbers every other skill they cast in it
 * (a Tower Chariot's 162 casts against 2 Rapier E's). Their role is the mount's, not the weapon's (fightingRole).
 * A player who rode one for a while and fought with the weapon keeps the weapon's job.
 */
export function battleMountOf(world: World, name: string): string | null {
  // read in per-drop loops (styles.ts): once per world and player
  let byName = jobCache.get(world)
  if (!byName) {
    byName = new Map()
    jobCache.set(world, byName)
  }
  if (byName.has(name)) return byName.get(name) ?? null
  const { start, end } = world.battle
  const work = (world.battleMountCasts?.get(name) ?? []).filter((c) => c.t >= start && c.t <= end)
  const other = (world.spellsByPlayer.get(name) ?? []).filter(
    (c) => c.t >= start && c.t <= end && isPlayerCast(c) && !NOT_A_SKILL.test(c.spellInfo?.name ?? ''),
  ).length
  const job = work.length >= BATTLE_MOUNT_MIN_WORK && work.length >= other ? mountOf(work) : null
  byName.set(name, job)
  return job
}

const jobCache = new WeakMap<World, Map<string, string | null>>()

/** A battle mount is the job from this many casts of its work (a lone cast beside a lone weapon skill is not). */
const BATTLE_MOUNT_MIN_WORK = 5

/**
 * What the player's battle mount did in this fight, ours or theirs: the mount (the one most of it came from) and each
 * of its spells with how many times it was cast, the longest recharge first (a Tower Shield before a buff cast every
 * 3 s), then the most used. Null when they cast none.
 */
export function battleMountWork(world: World, name: string): { mount: string; uses: { spell: string; count: number }[] } | null {
  const { start, end } = world.battle
  const work = (world.battleMountCasts?.get(name) ?? []).filter((c) => c.t >= start && c.t <= end)
  if (!work.length) return null
  const n = new Map<string, { spell: string; count: number; recast: number }>()
  for (const c of work) {
    const u = n.get(c.spell) ?? { spell: c.spell, count: 0, recast: c.recast }
    u.count++
    n.set(c.spell, u)
  }
  const uses = [...n.values()].sort((a, b) => b.recast - a.recast || b.count - a.count)
  return { mount: mountOf(work), uses: uses.map(({ spell, count }) => ({ spell, count })) }
}

/** Casts that are no skill of the weapon or gear: mounting, passives, potions, food, stacks. */
const NOT_A_SKILL = new RegExp(`${MOUNT_CAST.source}|^PASSIVE_|^POTION_|^FOOD_|_STACKS?$`)

/**
 * The job a player did in this fight, one source for the page, the comps, the averages and the style: the battle
 * mount's when it was their job (battleMountOf), else their weapon's (weapon-roles.ts).
 */
export function fightingRole(world: World, p: Player): PlayerRole {
  return battleMountOf(world, p.name) ? BATTLE_MOUNT : playerRole(p.equipment[0]?.base)
}

/**
 * The weapon's share of `spans`: a part-time rider's minutes on a battle mount are no weapon minutes (damage per minute,
 * ranks, kill share, the damage cut's time); a rider whose job is the mount (fightingRole) keeps the whole time.
 */
export function weaponTime(world: World, p: Player, spans: Span[]): Span[] {
  if (fightingRole(world, p) === BATTLE_MOUNT) return spans
  const { start, end } = world.battle
  const rides = battleMountRides(world, p.name)
    .map((r): Span => [Math.max(r.from, start), Math.min(r.to, end)])
    .filter(([a, b]) => b > a)
  return rides.length ? subtract(spans, rides) : spans
}

/**
 * When the player was on a mount, one source for the verdicts ("montado"), the player's page and the metrics: riding,
 * no skill to cast (rideSpans). A stretch fought on a battle mount is not riding (battleMountRides): left out.
 */
export function mountSpans(world: World, name: string): [number, number][] {
  const battle = battleMountRides(world, name)
  if (!battle.length) return rideSpans(world, name)
  // read per player per drop: once per world and player
  let byName = mountCache.get(world)
  if (!byName) {
    byName = new Map()
    mountCache.set(world, byName)
  }
  const known = byName.get(name)
  if (known) return known
  const fought = new Set(battle.map((r) => `${r.from}|${r.to}`))
  const out = rideSpans(world, name).filter(([from, to]) => !fought.has(`${from}|${to}`))
  byName.set(name, out)
  return out
}

const mountCache = new WeakMap<World, Map<string, [number, number][]>>()

/** On a mount at t (mountSpans): riding, no skill to cast. */
export function mountedAt(world: World, name: string, t: number): boolean {
  return mountSpans(world, name).some(([from, to]) => from <= t && t < to)
}

/**
 * On the mount at t, or getting on it then: the mount came up to `graceMs` after t (its cast began before t; the game
 * sends no start of it) and they stayed on it until `until` (2026-12-16 audit: a player mounted 0,09 s after the drop
 * opened and riding 14 s read "não usou · dava para chegar").
 */
export function mountedThrough(world: World, name: string, t: number, graceMs: number, until: number): boolean {
  if (mountedAt(world, name, t)) return true
  const list = world.mounts.get(name) ?? []
  return between(list, t + 1, t + graceMs).some((m) => m.mounted) && mountedAt(world, name, until)
}
