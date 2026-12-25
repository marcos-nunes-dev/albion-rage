// Our mounted retreats (2026-12-24 audit A-24-10): the group got on its mounts together under their pressure and rode
// off, and who of ours stayed on foot and died after it. One source for the page, the /ia and several fights read as one.
// A fact, never a verdict (Marcos, 2026-12-24): a tank covering the exit or a healer healing those who stayed may have
// stayed on purpose; the caller reads it. Shown only when one of ours died on foot after it.

import type { GameData } from '@ang/game-data'
import { battleMountAt, mountedAt, mountSpans } from './battle-mounts'
import { unableOn } from './control'
import { covered, deadAt } from './presence'
import { between } from './util'
import type { Player, World } from './world'

/** The mounts that make one retreat: started within this of the first (getting on takes 3 s; a remount 0,5 s). */
export const RETREAT_WINDOW_MS = 10_000
/** This share of ours alive, seen and on foot then, and at least RETREAT_MIN of them (a small fight: half, 3). */
export const RETREAT_SHARE = 0.4
const RETREAT_MIN = 4
const SMALL_GROUP = 10
const SMALL_SHARE = 0.5
const SMALL_MIN = 3
/** Their damage on us this long before it: under pressure (without it, riding off is a reset, no retreat). */
const PRESSURE_MS = 15_000
/** Most of those who got on stayed on this long, or rode out of sight: they left (else a mounted rotation). */
const STAYED_MS = 15_000
/** Free of their damage and CC this long after it, seen all the while: they had the time to get on (3 s). */
const FREE_MS = 3000
/** A death of one who stayed on foot counts this long after it. */
const AFTER_MS = 90_000
/** Past a retreat, the next one is looked for this much later. */
const NEXT_MS = 30_000
/** A retreat inside a stretch of fighting, or this soon after it. */
const FIGHT_AFTER_MS = 10_000
/** At most this many retreats per fight, this many names each (a forged recording is no flood). */
const MAX_RETREATS = 20
const MAX_LEFT = 40

/**
 * Why one of ours who stayed on foot did: `free`, seen with FREE_MS free of their damage and CC and did not get on;
 * `held`, hit or held by their CC all the while (getting on is broken by damage); `dismounted`, got on later and was on
 * foot again when they died (knocked off, or got off); `unseen`, out of the recorders' sight in it: nothing said.
 */
export type RetreatFate = 'free' | 'held' | 'dismounted' | 'unseen'

export interface MountedRetreat {
  offsetMs: number
  at: string
  guild: string
  /** Who got on in it, of those alive, seen and on foot when it began. */
  mounted: number
  of: number
  /** Ours alive, seen and on foot then, who did not get on and died on foot after it. */
  left: { name: string; offsetMs: number; fate: RetreatFate }[]
}

/**
 * The retreats of our call group (`group`, else all of ours), each guild its own (an alliance's guilds follow their own
 * calls), inside the fight's `windows`. `at`: a tick's wall clock.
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
    if (!p.friendly || (group && !group.has(p.name))) continue
    const list = byGuild.get(p.guild) ?? []
    list.push(p)
    byGuild.set(p.guild, list)
  }
  const deaths = new Map<string, number[]>()
  for (const m of world.marks) {
    if (m.type !== 'death') continue
    const name = m.victim?.kind === 'player' ? m.victim.player.name : m.victimName
    if (!name) continue
    const list = deaths.get(name) ?? []
    list.push(m.t)
    deaths.set(name, list)
  }
  const inFight = (t: number) => windows.some(([a, b]) => t >= a && t <= b + FIGHT_AFTER_MS)
  const out: MountedRetreat[] = []
  for (const [guild, members] of byGuild) {
    if (members.length < SMALL_MIN) continue
    const names = new Set(members.map((p) => p.name))
    const starts = members
      .flatMap((p) => mountSpans(world, p.name).map(([from, to]) => ({ name: p.name, from, to })))
      .filter((s) => inFight(s.from))
      .sort((a, b) => a.from - b.from)
    let next = Number.NEGATIVE_INFINITY
    for (let i = 0; i < starts.length && out.length < MAX_RETREATS; i++) {
      const t0 = (starts[i] as (typeof starts)[number]).from
      if (t0 < next) continue
      // alive, seen, on foot (not on a mount, nor a battle mount) just before it
      const base = members.filter(
        (p) =>
          deadAt(world, p, t0) == null &&
          covered(world, p, t0, coverageMs) &&
          !mountedAt(world, p.name, t0 - 1) &&
          battleMountAt(world, p.name, t0) == null,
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
      const pressed = between(world.hits, t0 - PRESSURE_MS, t0).some(
        (h) =>
          h.change < 0 &&
          h.targetEntity?.kind === 'player' &&
          names.has(h.targetEntity.player.name) &&
          h.causerEntity?.kind === 'player' &&
          !h.causerEntity.player.friendly,
      )
      if (!pressed) continue
      const rode = [...rides.values()].filter((s) => {
        const p = world.players.get(s.name) as Player
        return s.to - s.from >= STAYED_MS || !covered(world, p, s.from + STAYED_MS, coverageMs)
      })
      if (rode.length * 2 <= rides.size) continue
      next = t0 + NEXT_MS
      const left: MountedRetreat['left'] = []
      for (const p of base) {
        if (rides.has(p.name)) continue
        const died = (deaths.get(p.name) ?? []).find((t) => t > t0 && t <= t0 + AFTER_MS)
        if (died == null || mountedAt(world, p.name, died)) continue
        left.push({ name: p.name, offsetMs: Math.round(died - world.battle.start), fate: fateOf(world, gd, p, t0, died, coverageMs) })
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
  return out.sort((a, b) => a.offsetMs - b.offsetMs)
}

function fateOf(world: World, gd: GameData, p: Player, t0: number, died: number, coverageMs: number): RetreatFate {
  if (mountSpans(world, p.name).some(([from]) => from > t0 && from < died)) return 'dismounted'
  const end = Math.min(died, t0 + RETREAT_WINDOW_MS)
  // seen all the while (each second): else nothing is said
  for (let t = t0; t <= end; t += 1000) if (!covered(world, p, t, coverageMs)) return 'unseen'
  // the moments their damage or CC held them, in time order; a stretch of FREE_MS between them is time to get on
  const busy: [number, number][] = between(world.hits, t0 - 1000, end)
    .filter(
      (h) =>
        h.change < 0 &&
        h.targetEntity?.kind === 'player' &&
        h.targetEntity.player.name === p.name &&
        h.causerEntity?.kind === 'player' &&
        !h.causerEntity.player.friendly,
    )
    .map((h): [number, number] => [h.t, h.t])
  for (const c of unableOn(world, p, t0, end, gd)) busy.push([c.t, c.end])
  busy.sort((a, b) => a[0] - b[0])
  let from = t0
  for (const [a, b] of busy) {
    if (a - from >= FREE_MS) return 'free'
    from = Math.max(from, b)
  }
  return end - from >= FREE_MS ? 'free' : 'held'
}
