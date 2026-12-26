// Our mounted retreats (2026-12-24 audit A-24-10): the group got on its mounts together under their pressure and rode
// off, and who of ours stayed on foot and died after it. One source for the page, the /ia and several fights read as one.
// A fact, never a verdict (Marcos, 2026-12-24): a tank covering the exit or a healer healing those who stayed may have
// stayed on purpose; the caller reads it. Shown only when one of ours died on foot after it.

import type { GameData } from '@ang/game-data'
import { battleMountRides, mountSpans } from './battle-mounts'
import { controlOn, NO_MOUNT_CC } from './control'
import { covered, deadSpans, KILLING_BLOW_MS } from './presence'
import { anyBetween, between, lowerBound } from './util'
import type { Player, World } from './world'

/**
 * The mounts that make one retreat: started within this of the first (getting on takes 3 s; a staggered retreat spreads
 * over 15-20 s: albion-expert, 2026-12-25).
 */
export const RETREAT_WINDOW_MS = 20_000
/** This share of ours alive, seen and on foot then, and at least RETREAT_MIN of them (a small fight: half, 3). */
export const RETREAT_SHARE = 0.4
export const RETREAT_MIN = 4
export const SMALL_GROUP = 10
export const SMALL_SHARE = 0.5
export const SMALL_MIN = 3
/** Their damage on us this long before it: under pressure (without it, riding off is a reset, no retreat). */
const PRESSURE_MS = 15_000
/** Most of those who got on stayed on this long, or rode out of sight: they left (else a mounted rotation). */
const STAYED_MS = 15_000
/** Free of their damage and CC this long, seen all the while: a stretch said as free time (getting on takes 3 s). */
export const RETREAT_FREE_MS = 3000
/** A death of one who stayed on foot counts this long after it. */
export const RETREAT_AFTER_MS = 90_000
/** Past a retreat, the next one is looked for this much later. */
const NEXT_MS = 30_000
/** A retreat inside a stretch of fighting, or this soon after it. */
const FIGHT_AFTER_MS = 10_000
/** At most this many retreats per fight, this many names each (a forged recording is no flood). */
const MAX_RETREATS = 20
const MAX_LEFT = 40
/**
 * At most this many first mounts looked at per guild, and over all the guilds (a forged recording of endless mounting, or
 * of thousands of guilds, is no hang).
 */
const MAX_CANDIDATES = 2000
const MAX_CANDIDATES_ALL = 5000

/** Inside one of these spans (sorted, apart) at t: the last one starting by t. */
function inSpans(spans: readonly (readonly [number, number])[], t: number): boolean {
  const i = lowerBound(spans, t + 1, ([a]) => a) - 1
  const span = spans[i]
  return span != null && span[0] <= t && t < span[1]
}

/**
 * What the data shows of one of ours who stayed on foot, from the retreat to their death (facts, never why: albion-expert,
 * 2026-12-25, "had the time and did not mount" read as a verdict on a healer who followed on foot and was hunted 48 s):
 * `held`, under their damage or CC with no RETREAT_FREE_MS free (getting on is broken by damage); `chased`, free for
 * `freeS` (the longest stretch), then under their damage until they fell; `dismounted`, got on later and was on foot again
 * when they died (knocked off, or got off); `unseen`, out of the recorders' sight in it, or no hit of theirs seen: never
 * listed (kept in the type for reports made before 2026-12-25).
 */
export const RETREAT_FATES = ['held', 'chased', 'dismounted', 'unseen'] as const
export type RetreatFate = (typeof RETREAT_FATES)[number]

export interface MountedRetreat {
  offsetMs: number
  at: string
  guild: string
  /** Who got on in it, of those alive, seen and on foot when it began. */
  mounted: number
  of: number
  /** Ours alive, seen and on foot then, who did not get on and died on foot after it; `freeS`: chased's free stretch. */
  left: { name: string; offsetMs: number; fate: RetreatFate; freeS?: number }[]
}

/**
 * The retreats of our call group (`group`: the recorders' guilds and party, else all of ours), each of its guilds its own
 * (an alliance's guilds follow their own calls), starting inside the fight's `windows` (the retreat itself ends the last
 * one: only its first mount is asked to be in it). `at`: a tick's wall clock.
 */
export function mountedRetreats(
  world: World,
  gd: GameData,
  group: ReadonlySet<string> | null,
  windows: readonly (readonly [number, number])[],
  coverageMs: number,
  at: (t: number) => string,
): MountedRetreat[] {
  const byGuild = new Map<string, Player[]>()
  for (const p of world.players.values()) {
    // a player with no guild follows no guild's call: never a group of their own (avulsos)
    if (!p.friendly || !p.guild || (group && !group.has(p.name))) continue
    const list = byGuild.get(p.guild) ?? []
    list.push(p)
    byGuild.set(p.guild, list)
  }
  const inFight = (t: number) => windows.some(([a, b]) => t >= a && t <= b + FIGHT_AFTER_MS)
  // when their damage hit each guild of ours, read once (each candidate's pressure is then a binary search)
  const pressedAt = new Map<string, number[]>()
  for (const h of world.hits) {
    if (h.change >= 0 || h.targetEntity?.kind !== 'player' || h.causerEntity?.kind !== 'player' || h.causerEntity.player.friendly) continue
    const target = h.targetEntity.player
    if (!target.friendly || !target.guild || !byGuild.has(target.guild) || (group && !group.has(target.name))) continue
    const list = pressedAt.get(target.guild) ?? []
    list.push(h.t)
    pressedAt.set(target.guild, list)
  }
  const out: MountedRetreat[] = []
  let lookedAll = 0
  for (const [guild, members] of byGuild) {
    if (members.length < SMALL_MIN || lookedAll >= MAX_CANDIDATES_ALL) continue
    const pressure = pressedAt.get(guild) ?? []
    // each member's rides, deaths and battle-mount rides, read once (a check per candidate is a binary search)
    const rideOf = new Map(members.map((p) => [p.name, mountSpans(world, p.name)]))
    const deadOf = new Map(members.map((p) => [p.name, deadSpans(world, world.players.get(p.name) ?? p)]))
    const battleOf = new Map(members.map((p) => [p.name, battleMountRides(world, p.name).map((r): [number, number] => [r.from, r.to + 1])]))
    const mountedAt = (name: string, t: number) => inSpans(rideOf.get(name) ?? [], t)
    const starts = members
      .flatMap((p) => (rideOf.get(p.name) ?? []).map(([from, to]) => ({ name: p.name, from, to })))
      .sort((a, b) => a.from - b.from)
    let next = Number.NEGATIVE_INFINITY
    let looked = 0
    for (let i = 0; i < starts.length && looked < MAX_CANDIDATES && lookedAll < MAX_CANDIDATES_ALL; i++) {
      const t0 = (starts[i] as (typeof starts)[number]).from
      if (t0 < next || !inFight(t0)) continue
      looked++
      lookedAll++
      // under their pressure (the cheap test first)
      if (!anyBetween(pressure, t0 - PRESSURE_MS, t0)) continue
      // alive, seen, on foot (not on a mount, nor a battle mount) just before it
      const base = members.filter(
        (p) =>
          !inSpans(deadOf.get(p.name) ?? [], t0) &&
          covered(world, p, t0, coverageMs) &&
          !mountedAt(p.name, t0 - 1) &&
          !inSpans(battleOf.get(p.name) ?? [], t0),
      )
      const inBase = new Set(base.map((p) => p.name))
      const rides = new Map<string, (typeof starts)[number]>()
      for (let j = i; j < starts.length; j++) {
        const s = starts[j] as (typeof starts)[number]
        if (s.from > t0 + RETREAT_WINDOW_MS) break
        if (inBase.has(s.name) && !rides.has(s.name)) rides.set(s.name, s)
      }
      const small = base.length <= SMALL_GROUP
      const need = Math.max(small ? SMALL_MIN : RETREAT_MIN, Math.ceil(base.length * (small ? SMALL_SHARE : RETREAT_SHARE)))
      if (rides.size < need) continue
      const rode = [...rides.values()].filter((s) => {
        const p = world.players.get(s.name) as Player
        return s.to - s.from >= STAYED_MS || !covered(world, p, s.from + STAYED_MS, coverageMs)
      })
      if (rode.length * 2 <= rides.size) continue
      next = t0 + NEXT_MS
      // the retreat lasts until the group got off (the middle of its riders' dismounts): a death after it is the next
      // fight's, and one who got on before it followed the group late (albion-expert, 2026-12-25: one who mounted 25 s
      // in and died in the re-engage read "ficou a pé")
      // (one who rode out of sight is on for STAYED_MS at least: their dismount is not seen)
      const offs = rode.map((s) => Math.max(s.to, s.from + STAYED_MS)).sort((a, b) => a - b)
      const end = Math.min(t0 + RETREAT_AFTER_MS, offs[Math.floor(offs.length / 2)] ?? Number.POSITIVE_INFINITY)
      const left: MountedRetreat['left'] = []
      for (const p of base) {
        if (rides.has(p.name)) continue
        const died = (deadOf.get(p.name) ?? []).map(([t]) => t).find((t) => t > t0 && t <= end)
        // got on before they died (riding back after it is no following): they followed the group late
        if (died != null && (rideOf.get(p.name) ?? []).some(([a]) => a > t0 && a < died)) continue
        if (died == null || mountedAt(p.name, died) || inSpans(battleOf.get(p.name) ?? [], died)) continue
        // "did not get on" only of one seen all the window long (out of sight, they may have got on away from us), and
        // never of one whose end the data does not show (judge on data: unseen is never said)
        if (!seenThrough(world, p, t0, Math.min(died, t0 + RETREAT_WINDOW_MS), coverageMs)) continue
        const fate = fateOf(world, gd, p, t0, died, coverageMs)
        if (fate.fate === 'unseen') continue
        left.push({ name: p.name, offsetMs: Math.round(died - world.battle.start), ...fate })
      }
      if (!left.length) continue
      out.push({
        offsetMs: Math.round(t0 - world.battle.start),
        at: at(t0),
        guild,
        mounted: rides.size,
        of: base.length,
        left: left.sort((a, b) => a.offsetMs - b.offsetMs).slice(0, MAX_LEFT),
      })
    }
  }
  // a death after two retreats of the guild is the last one's (the one they stayed in), never listed twice (a death is
  // always after the retreat it is listed in: the last retreat listing it is the latest before it)
  out.sort((a, b) => a.offsetMs - b.offsetMs)
  const deathKey = (r: MountedRetreat, x: MountedRetreat['left'][number]) => `${r.guild}|${x.name}|${x.offsetMs}`
  const lastOf = new Map<string, number>()
  out.forEach((r, i) => {
    for (const x of r.left) lastOf.set(deathKey(r, x), i)
  })
  out.forEach((r, i) => {
    r.left = r.left.filter((x) => lastOf.get(deathKey(r, x)) === i)
  })
  return out.filter((r) => r.left.length).slice(0, MAX_RETREATS)
}

/** Seen by a recorder at every second of [from, to]. */
function seenThrough(world: World, p: Player, from: number, to: number, coverageMs: number): boolean {
  for (let t = from; t <= to; t += 1000) if (!covered(world, p, t, coverageMs)) return false
  return true
}

function fateOf(
  world: World,
  gd: GameData,
  p: Player,
  t0: number,
  died: number,
  coverageMs: number,
): { fate: RetreatFate; freeS?: number } {
  if (mountSpans(world, p.name).some(([from]) => from > t0 && from < died)) return { fate: 'dismounted' }
  // seen all the while to their death (each second): else nothing is said
  if (!seenThrough(world, p, t0, died, coverageMs)) return { fate: 'unseen' }
  // knocked down before it: on the ground, never free again (a knockdown ends it as the death does: unableOn reads both)
  const down = world.marks.find(
    (m) =>
      m.type === 'knockdown' &&
      m.t > t0 &&
      m.t <= died &&
      ((m.victim?.kind === 'player' && m.victim.player.name === p.name) || m.victimName === p.name),
  )
  const end = down ? down.t : died
  // the moments their damage or CC (the one that keeps from mounting) held them, in time order: the longest stretch free
  // (the blow that ends it lands just after the event: KILLING_BLOW_MS)
  const busy: [number, number][] = between(world.hits, t0 - 1000, end + KILLING_BLOW_MS)
    .filter(
      (h) =>
        h.change < 0 &&
        h.targetEntity?.kind === 'player' &&
        h.targetEntity.player.name === p.name &&
        h.causerEntity?.kind === 'player' &&
        !h.causerEntity.player.friendly,
    )
    .map((h): [number, number] => [h.t, h.t])
  for (const c of controlOn(world, p, t0, end, gd, NO_MOUNT_CC)) busy.push([c.t, Math.min(c.end, end)])
  busy.sort((a, b) => a[0] - b[0])
  // no hit of theirs seen on them before the death: what took them is not seen
  if (!busy.length) return { fate: 'unseen' }
  // the stretches between their hits (the last one up to the death or knockdown is no free time: it is their damage);
  // a blow landing just after the event closes its stretch at the event
  let from = t0
  let longest = 0
  for (const [a, b] of busy) {
    longest = Math.max(longest, Math.min(a, end) - from)
    from = Math.max(from, b)
  }
  return longest >= RETREAT_FREE_MS ? { fate: 'chased', freeS: Math.round(longest / 1000) } : { fate: 'held' }
}
