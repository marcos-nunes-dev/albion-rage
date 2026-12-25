// Several fights read as one report: the site's "read together" (several battles of a night). Each fight is
// already analyzed (its own report); here they are put one after the other on one timeline and added up:
// the players by name, their breakdowns, the drops, the events, the brawl. Nothing is analyzed again, except
// the comparisons between players and their notes (finishBreakdowns), which depend on the whole.
//
// The timeline: each fight keeps only its fighting (a little before and after: the recordings may hold a
// long quiet stay in the map), the fights 30 s apart. Times measured from a fight's start move with it;
// the wall-clock `at` of drops, deaths and events stay real (what the reader sees), and `parts` says where
// each fight sits, so a page can tell a moment's real time.

import type { Minimap } from '@ang/game-data'
import { addPresence, finishBreakdowns, type PlayerBreakdown, type SlotBreakdown } from './breakdown'
import type { PlayerMetrics } from './metrics'
import type { BattleReport, BattleSeries, BattleSummary, EngagementReport, FightPart, PlayerReport, SideStats } from './report'
import { battleSideNames } from './side-names'
import type { SingleFall } from './singles'
import type { BrawlData, FightStyle, PlayerStyle, StyleReport } from './styles'
import { battleCoverage, battleDrops, battleFightSpan, battleScore, battleUnseen, brawlPressure, fightSpanOf } from './totals'
import { maxOf, minOf } from './util'

/** Seconds kept before the first and after the last moment of fighting of each fight. */
const PAD_S = 20
/** Seconds between two fights on the timeline. */
const GAP_S = 30
/** Every slice of the report (2 s breakdowns, 5 s series and brawl) divides this: shifts stay whole slices. */
const ALIGN_S = 10
const KEY_ORDER = ['Q', 'W', 'E', 'R', 'D', 'F', '1', '2', 'C']

type Span = [number, number]

/** One fight's place on the timeline: maps its own times (seconds from its start) to the report's. */
class Place {
  constructor(
    readonly from: number,
    readonly length: number,
    readonly at: number,
    readonly startT: number,
  ) {}
  private inside = (s: number) => s >= this.from && s <= this.from + this.length
  /** Seconds from its start → the report's; null outside the stretch kept. */
  sec(s: number): number | null {
    return this.inside(s) ? round1(this.at + s - this.from) : null
  }
  /** The same, held to the stretch kept (a moment just outside it lands on its edge). */
  clamp(s: number): number {
    return round1(this.at + Math.min(this.from + this.length, Math.max(this.from, s)) - this.from)
  }
  span([a, b]: Span): Span | null {
    const x = Math.max(a, this.from)
    const y = Math.min(b, this.from + this.length)
    return y > x ? [round1(this.at + x - this.from), round1(this.at + y - this.from)] : null
  }
  spans(list: Span[] | undefined): Span[] {
    return (list ?? []).flatMap((s) => {
      const out = this.span(s)
      return out ? [out] : []
    })
  }
  /** A slice index of `sliceS` seconds → the report's; null outside the stretch kept. */
  slice(i: number, sliceS: number): number | null {
    const s = i * sliceS
    if (s < this.from || s >= this.from + this.length) return null
    return i + Math.round((this.at - this.from) / sliceS)
  }
  /** A server tick (ms) of the fight → the report's (ms from its start). */
  tick(t: number): number {
    return Math.round((this.at + (t - this.startT) / 1000 - this.from) * 1000)
  }
}

const round1 = (v: number) => Math.round(v * 10) / 10

/** Names (or kinds) to indices in the report's lists, from each fight's own indices. */
class Names {
  readonly list: string[] = []
  private readonly at = new Map<string, number>()
  of(name: string): number {
    let i = this.at.get(name)
    if (i == null) {
      i = this.list.length
      this.list.push(name)
      this.at.set(name, i)
    }
    return i
  }
  /** A fight's list → its index of each entry in the report's list. */
  remap(names: string[]): number[] {
    return names.map((n) => this.of(n))
  }
}

/**
 * Fights added one at a time (each report can be let go once added: a big fight's is tens of MB), in time
 * order, then read as one with `finish`.
 */
export class FightCombiner {
  private at = 0
  private first: { start: string; from: number } | null = null
  private readonly parts: FightPart[] = []
  private readonly minimaps: Minimap[] = []
  private readonly mapOf = new Map<string, number>()
  private readonly engagements: EngagementReport[] = []
  private phases = 0
  private readonly falls: NonNullable<BattleSummary['falls']> = []
  private readonly retreats: NonNullable<BattleSummary['retreats']> = []
  private readonly singles: SingleFall[] = []
  private readonly fight: Span[] = []
  private readonly timeline = { dealt: [] as number[], taken: [] as number[] }
  private readonly recorders = new Map<string, number>()
  private readonly stats = { inputEvents: 0, mergedEvents: 0, corroborated: 0 }
  private readonly sides = { ours: emptySide(), theirs: emptySide() }
  private dropGroup: { guilds: Set<string>; players: number } | null = null
  /** roleTime: each job's time over the fights (its alive time in each): the merged job is the one held longest. */
  private readonly players = new Map<string, { report: PlayerReport; coverage: number; weight: number; roleTime: Map<string, number> }>()
  private readonly breakdowns = new Map<string, Merged>()
  private readonly series = new SeriesMerge()
  private readonly style = new StyleMerge()
  private readonly spellNames: Record<string, string> = {}
  private readonly itemNames: Record<string, string> = {}
  private meta: Pick<BattleReport, 'format' | 'version' | 'gameDataVersion' | 'comp'> | null = null
  private server: string | null = null

  /** Adds a fight (its report's first: a battle's own report holds one). Fights must come oldest first. */
  add(id: string, report: BattleReport): boolean {
    const b = report.battles[0]
    if (!b) return false
    this.meta ??= { format: report.format, version: report.version, gameDataVersion: report.gameDataVersion, comp: report.comp }
    this.meta.gameDataVersion = report.gameDataVersion
    this.server ??= b.server
    Object.assign(this.spellNames, report.spellNames ?? {})
    Object.assign(this.itemNames, report.itemNames ?? {})

    const place = placeOf(b, this.at)
    this.first ??= { start: b.start, from: place.from }
    const real = (s: number) => new Date(Date.parse(b.start) + s * 1000).toISOString()
    this.parts.push({
      id,
      cluster: b.cluster,
      clusterName: b.clusterName ?? null,
      start: real(place.from),
      end: real(place.from + place.length),
      offsetS: place.at,
      seconds: place.length,
      fightSeconds: fightSpanOf(b).seconds,
    })
    this.at = place.at + place.length + GAP_S

    // the zone's map, once per zone
    let map: number | undefined
    if (b.minimap) {
      const key = b.cluster ?? `#${this.minimaps.length}`
      map = this.mapOf.get(key)
      if (map == null) {
        map = this.minimaps.length
        this.minimaps.push(b.minimap)
        this.mapOf.set(key, map)
      }
    }
    const fromStart = (iso: string) => (Date.parse(iso) - Date.parse(b.start)) / 1000
    for (const e of b.engagements)
      this.engagements.push({
        ...e,
        ...(map == null ? {} : { minimap: map }),
        index: this.engagements.length,
        start: this.iso(place.clamp(fromStart(e.start))),
        end: this.iso(place.clamp(fromStart(e.end))),
        phases: e.phases.map((p) => ({ ...p, t: place.tick(p.t) })),
      })
    const phaseBase = this.phases
    this.phases += b.engagements.reduce((n, e) => n + e.phases.length, 0)

    for (const f of b.falls ?? []) {
      const s = place.sec(f.offsetMs / 1000)
      if (s != null) this.falls.push({ ...f, offsetMs: Math.round(s * 1000) })
    }
    // the retreats on the combined timeline: kept with the deaths after them that stayed in it
    for (const r of b.retreats ?? []) {
      const s = place.sec(r.offsetMs / 1000)
      if (s == null) continue
      const left = r.left.flatMap((x) => {
        const d = place.sec(x.offsetMs / 1000)
        return d == null ? [] : [{ ...x, offsetMs: Math.round(d * 1000) }]
      })
      if (left.length) this.retreats.push({ ...r, offsetMs: Math.round(s * 1000), left })
    }
    for (const f of b.singles ?? []) {
      const s = place.sec(f.offsetMs / 1000)
      if (s == null) continue
      this.singles.push({
        ...f,
        id: `${this.parts.length - 1}-${f.id}`,
        offsetMs: Math.round(s * 1000),
        phase: f.phase == null ? null : f.phase + phaseBase,
      })
    }
    this.fight.push(...place.spans(b.fight))

    const tl = b.damageTimeline
    tl.dealt.forEach((v, i) => {
      addAt(this.timeline.dealt, place.slice(i, tl.bucketSeconds), v)
    })
    tl.taken.forEach((v, i) => {
      addAt(this.timeline.taken, place.slice(i, tl.bucketSeconds), v)
    })

    for (const r of b.recorders) this.recorders.set(r.name, (this.recorders.get(r.name) ?? 0) + r.segments)
    this.stats.inputEvents += b.stats.inputEvents
    this.stats.mergedEvents += b.stats.mergedEvents
    this.stats.corroborated += b.stats.corroborated
    if (b.sides) {
      addSide(this.sides.ours, b.sides.ours)
      addSide(this.sides.theirs, b.sides.theirs)
    }
    if (b.dropGroup) {
      this.dropGroup ??= { guilds: new Set(), players: 0 }
      for (const g of b.dropGroup.guilds) this.dropGroup.guilds.add(g)
      this.dropGroup.players = Math.max(this.dropGroup.players, b.dropGroup.players)
    }

    for (const p of b.players) this.addPlayer(p, place)
    const firstFight = this.parts.length === 1
    for (const [name, x] of Object.entries(b.breakdowns ?? {})) {
      const kept = this.breakdowns.get(name)
      this.breakdowns.set(name, mergeBreakdown(kept, x, place, firstFight))
    }
    if (b.series) this.series.add(b.series, place)
    if (b.style) this.style.add(b.style, place)
    return true
  }

  private iso(s: number): string {
    const first = this.first as { start: string; from: number }
    return new Date(Date.parse(first.start) + (first.from + s) * 1000).toISOString()
  }

  private addPlayer(p: PlayerReport, place: Place) {
    const swaps = (p.swaps ?? []).map((w) => ({ ...w, offsetMs: Math.round(place.clamp(w.offsetMs / 1000) * 1000) }))
    const kept = this.players.get(p.name)
    // "visto" weighed by the time alive in each fight's fighting (older reports: the stretch's length)
    const weight = p.metrics.aliveSeconds ?? place.length
    if (!kept) {
      this.players.set(p.name, {
        report: { ...p, swaps, metrics: structuredClone(p.metrics) },
        coverage: p.metrics.coverage * weight,
        weight,
        roleTime: new Map(p.weaponRole ? [[p.weaponRole, weight]] : []),
      })
      return
    }
    const r = kept.report
    // the time behind "visto" only when every fight has it (a sum of some would read as all of it)
    const timed = r.metrics.aliveSeconds != null && p.metrics.aliveSeconds != null
    addMetrics(r.metrics, p.metrics)
    if (timed) {
      r.metrics.aliveSeconds = round1(r.metrics.aliveSeconds ?? 0)
      r.metrics.seenSeconds = round1(r.metrics.seenSeconds ?? 0)
    } else {
      delete r.metrics.aliveSeconds
      delete r.metrics.seenSeconds
    }
    kept.coverage += p.metrics.coverage * weight
    kept.weight += weight
    if (p.weaponRole) kept.roleTime.set(p.weaponRole, (kept.roleTime.get(p.weaponRole) ?? 0) + weight)
    // who they were in the latest fight: guild, side, weapon and build
    Object.assign(r, {
      guild: p.guild,
      alliance: p.alliance,
      friendly: p.friendly,
      weapon: p.weapon,
      weaponId: p.weaponId,
      // the job held longest over the fights (a battle mount in one, the weapon in three: the weapon's)
      weaponRole: longest(kept.roleTime) ?? p.weaponRole,
      loadout: p.loadout ?? r.loadout,
      gear: p.gear ?? r.gear,
      hasApp: r.hasApp || p.hasApp,
      attackRole: p.attackRole ?? r.attackRole,
      defenseRole: p.defenseRole ?? r.defenseRole,
      swaps: [...(r.swaps ?? []), ...swaps],
      ...mergeBattleMount(r.battleMount, p.battleMount),
    })
  }

  /** The fights read as one; null when none was added. */
  finish(): BattleReport | null {
    const meta = this.meta
    const first = this.first
    const last = this.parts.at(-1)
    if (!meta || !first || !last) return null
    const total = last.offsetS + last.seconds
    const players = [...this.players.values()]
      .map(({ report, coverage, weight }) => {
        report.metrics.coverage = weight ? Math.round((coverage / weight) * 100) / 100 : 1
        return report
      })
      .sort((a, b) => Number(b.friendly) - Number(a.friendly) || b.metrics.damageToPlayers - a.metrics.damageToPlayers)
    const byName = new Map(players.map((p) => [p.name, p]))
    const breakdowns = Object.fromEntries([...this.breakdowns].map(([name, m]) => [name, finishMerged(m)]))
    const style = this.style.finish()
    const series = this.series.finish(total)
    // "Presença" over the fights together, from the combined series (the same reading as one fight's)
    addPresence(
      breakdowns,
      { series, fight: this.fight, style },
      players.filter((p) => p.friendly).map((p) => p.name),
    )
    finishBreakdowns(breakdowns, {
      playersInFight: players.length,
      weaponOf: (name) => weaponKind(byName.get(name)?.weaponId ?? null),
      weaponLabel: (name) => byName.get(name)?.weapon?.replace(/ \d\.\d$/, '') ?? null,
      mountLabel: (name) => {
        const mount = byName.get(name)?.battleMount?.mount
        return mount ? (this.itemNames[mount] ?? mount) : null
      },
      spellLabel: (spell) => this.spellNames[spell] ?? spell,
    })
    const clusters = new Set(this.parts.map((p) => p.cluster))
    const only = clusters.size === 1 ? this.parts[0] : null
    const summary: BattleSummary = {
      key: `multi|${this.parts.map((p) => p.id).join(',')}`,
      server: this.server,
      cluster: only?.cluster ?? null,
      clusterName: only?.clusterName ?? null,
      minimap: null,
      start: this.iso(0),
      end: this.iso(total),
      durationSeconds: Math.round(total),
      startT: 0,
      endT: Math.round(total * 1000),
      recorders: [...this.recorders].map(([name, segments]) => ({ name, segments })),
      stats: this.stats,
      damageTimeline: {
        bucketSeconds: 5,
        dealt: dense(this.timeline.dealt, Math.ceil(total / 5)),
        taken: dense(this.timeline.taken, Math.ceil(total / 5)),
      },
      falls: this.falls,
      ...(this.retreats.length ? { retreats: this.retreats.sort((a, b) => a.offsetMs - b.offsetMs) } : {}),
      score: battleScore({ falls: this.falls, players }),
      singles: this.singles,
      breakdowns,
      fight: this.fight,
      style,
      drops: battleDrops({ engagements: this.engagements, style }),
      pressure: brawlPressure({ style, fight: this.fight }),
      dropGroup: this.dropGroup ? { guilds: [...this.dropGroup.guilds].sort(), players: this.dropGroup.players } : null,
      series,
      sides: this.sides,
      players,
      engagements: this.engagements,
      parts: this.parts,
      minimaps: this.minimaps,
    }
    summary.fightSpan = battleFightSpan(summary)
    summary.coverage = battleCoverage(summary)
    summary.unseen = battleUnseen(summary)
    summary.sideNames = battleSideNames(summary)
    return { ...meta, battles: [summary], spellNames: this.spellNames, itemNames: this.itemNames }
  }
}

/** Several fights' reports read as one (oldest first); null when none has a fight. */
export function combineFights(fights: { id: string; report: BattleReport }[]): BattleReport | null {
  const c = new FightCombiner()
  for (const f of fights) c.add(f.id, f.report)
  return c.finish()
}

/** A weapon whatever its tier and enchantment: T8_MAIN_FIRESTAFF@2 and T7_MAIN_FIRESTAFF are one. */
export const weaponKind = (id: string | null | undefined): string | null => (id ? id.replace(/^T\d+_/, '').replace(/@\d+$/, '') : null)

/** Where a fight goes: its fighting (padded), from the report's `at` seconds on. */
function placeOf(b: BattleSummary, at: number): Place {
  const fromStart = (iso: string) => (Date.parse(iso) - Date.parse(b.start)) / 1000
  const moments = [
    ...b.engagements.flatMap((e) => [fromStart(e.start), fromStart(e.end)]),
    ...(b.fight ?? []).flat(),
    ...(b.falls ?? []).map((f) => f.offsetMs / 1000),
  ].filter(Number.isFinite)
  const dur = Math.max(1, b.durationSeconds)
  const lo = moments.length ? Math.max(0, minOf(moments) - PAD_S) : 0
  const hi = moments.length ? Math.min(dur, maxOf(moments) + PAD_S) : dur
  const from = Math.floor(lo / ALIGN_S) * ALIGN_S
  const length = Math.max(ALIGN_S, Math.ceil((hi - from) / ALIGN_S) * ALIGN_S)
  return new Place(from, length, at, b.startT)
}

const addAt = (list: number[], i: number | null, v: number) => {
  if (i == null || !v) return
  list[i] = (list[i] ?? 0) + v
}
/** Every bucket of the report, the empty ones 0 (both sides' lists the same length). */
const dense = (list: number[], length: number) => Array.from({ length: Math.max(length, list.length) }, (_, i) => Math.round(list[i] ?? 0))

const emptySide = (): SideStats => ({ cc: 0, purges: 0, cleanses: 0 })
function addSide(to: SideStats, x: SideStats) {
  to.cc = round1(to.cc + x.cc)
  to.purges += x.purges
  to.cleanses += x.cleanses
}

/** Adds a player's numbers of one fight to their total (coverage is weighted by the caller). */
function addMetrics(to: PlayerMetrics, x: PlayerMetrics) {
  const out = to as unknown as Record<string, unknown>
  for (const [k, v] of Object.entries(x)) {
    if (k === 'coverage') continue
    if (typeof v === 'number') out[k] = ((out[k] as number) ?? 0) + v
    else if (v && typeof v === 'object') {
      const into = (out[k] ?? {}) as Record<string, number>
      for (const [kk, vv] of Object.entries(v as Record<string, number>)) into[kk] = (into[kk] ?? 0) + vv
      out[k] = into
    }
  }
}

// --- breakdowns ---------------------------------------------------------------------------------------

/** A player's breakdowns being added up, with what the averages need (weights). */
interface Merged {
  b: PlayerBreakdown
  /** Each job's time in combat over the fights: the merged job is the one held longest (not the last fight's). */
  roleTime: Map<string, number>
  slots: Map<string, SlotBreakdown & { rate: number }>
  seen: number
  /** The weight of `seen`: alive time in each fight (aliveS), else the time in combat. */
  weight: number
  aaRate: number
  healed: number
  dropDamage: number
  dropTargets: number
  supported: number
}

const slotKey = (s: SlotBreakdown) => `${s.key}|${s.spell ?? ''}`

/** How long a fight's job was held: its time alive in it (older reports: in combat), each fight at least a second. */
const heldFor = (x: PlayerBreakdown) => (x.aliveS ?? x.activeS) + 1

/** The key with the most time (a job, a mount), null when none. */
function longest(time: Map<string, number>): string | null {
  return [...time].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}

/**
 * A battle mount's work over the fights read as one: each mount's spells summed apart (a silver chariot in one fight
 * and a Juggernaut in another are two), the one cast most as `mount`, the others' uses naming theirs.
 */
function mergeBattleMount(a: PlayerReport['battleMount'], b: PlayerReport['battleMount']): Pick<PlayerReport, 'battleMount'> {
  if (!a || !b) return a || b ? { battleMount: (b ?? a) as NonNullable<PlayerReport['battleMount']> } : {}
  const n = new Map<string, { mount: string; spell: string; count: number }>()
  const perMount = new Map<string, number>()
  for (const x of [a, b])
    for (const u of x.uses) {
      const mount = u.mount ?? x.mount
      const kept = n.get(`${mount}|${u.spell}`) ?? { mount, spell: u.spell, count: 0 }
      kept.count += u.count
      n.set(`${mount}|${u.spell}`, kept)
      perMount.set(mount, (perMount.get(mount) ?? 0) + u.count)
    }
  const mount = longest(perMount) as string
  // each fight's order kept (the longest recharge first: world.ts battleMountWork), the main mount's first
  const uses = [...n.values()]
    .sort((x, y) => Number(x.mount !== mount) - Number(y.mount !== mount))
    .map((u) => ({ spell: u.spell, count: u.count, ...(u.mount === mount ? {} : { mount: u.mount }) }))
  return { battleMount: { mount, uses } }
}

function mergeBreakdown(kept: Merged | undefined, x: PlayerBreakdown, place: Place, firstFight: boolean): Merged {
  const series = x.series.flatMap((r) => {
    const i = place.slice(r[0] as number, x.sliceSeconds)
    return i == null ? [] : [[i, ...r.slice(1)]]
  })
  const uses = (list: number[]) => list.flatMap((u) => place.sec(u) ?? [])
  // the rides through drops on the combined timeline (cut to the kept stretch; out of it they go)
  const rides = (list: NonNullable<PlayerBreakdown['rides']>) =>
    list.flatMap((r) => place.spans([r.at]).map((at) => ({ at, drops: r.drops })))
  // moments of the fight (a mount, a loot) on the combined timeline; out of its kept stretch they go
  const moments = <T extends { at: number }>(list: T[] | undefined) =>
    list?.flatMap((m) => {
      const at = place.sec(m.at)
      return at == null ? [] : [{ ...m, at }]
    })
  const slot = (s: SlotBreakdown): SlotBreakdown & { rate: number } => ({
    ...s,
    uses: uses(s.uses),
    idle: place.spans(s.idle),
    peers: null,
    rate: s.perMin * x.activeS,
  })
  // the stretches an enemy's damage cut took on the combined timeline (a stretch of the fights recuts by them)
  const cutLost = (list: [number, number, number][]) =>
    list.flatMap(([from, to, cut]): [number, number, number][] => {
      const at = place.span([from, to])
      return at ? [[at[0], at[1], cut]] : []
    })
  // "visto" weighed by the time alive in each fight (older reports: the time in combat)
  const weight = x.aliveS ?? x.activeS
  if (!kept) {
    const { arrived, ...rest } = x
    // came late: only in the first fight of the selection (on the combined timeline); in a later one the time
    // before it is the earlier fights', not "not there yet"
    const at = firstFight && arrived != null ? place.sec(arrived) : null
    const b: PlayerBreakdown = {
      ...rest,
      ...(at != null ? { arrived: Math.round(at) } : {}),
      active: place.spans(x.active),
      dead: place.spans(x.dead),
      unseen: place.spans(x.unseen),
      away: place.spans(x.away),
      mounted: place.spans(x.mounted),
      ...(x.rides?.length ? { rides: rides(x.rides) } : {}),
      ...(x.battleMount?.length ? { battleMount: place.spans(x.battleMount) } : {}),
      mountChanges: moments(x.mountChanges),
      loot: moments(x.loot),
      controlled: place.spans(x.controlled),
      ...(x.damageCut
        ? { damageCut: { s: x.damageCut.s, lostS: x.damageCut.lostS, ...(x.damageCut.lost ? { lost: cutLost(x.damageCut.lost) } : {}) } }
        : {}),
      slots: [],
      autoAttack: { ...x.autoAttack },
      other: { ...(x.other ?? { hits: 0, damage: 0, healing: 0 }) },
      series,
      totals: { ...x.totals },
      drops: x.drops ? { ...x.drops } : null,
      engages: { ...x.engages },
      healedEngages: x.healedEngages ? { ...x.healedEngages } : null,
      stops: x.stops ? { ...x.stops } : null,
      dropOutput: x.dropOutput ? { ...x.dropOutput } : null,
      setup: x.setup ? { ...x.setup } : null,
      supportedEngages: x.supportedEngages ? { ...x.supportedEngages } : null,
      kills: { took: x.kills.took, of: x.kills.of },
      deaths: x.deaths.flatMap((d) => {
        const t = place.sec(d.t)
        return t == null ? [] : [{ ...d, t }]
      }),
      lowHealth: x.lowHealth.flatMap((d) => {
        const t = place.sec(d.t)
        return t == null ? [] : [{ ...d, t }]
      }),
      quietPhases: { ...x.quietPhases },
      notes: [],
    }
    return {
      b,
      roleTime: new Map([[x.role, heldFor(x)]]),
      slots: new Map(x.slots.map((s) => [slotKey(s), slot(s)])),
      seen: x.seenShare * weight,
      weight,
      aaRate: (x.autoAttack.perMin ?? 0) * x.activeS,
      healed: (x.healedEngages?.average ?? 0) * (x.healedEngages?.healed ?? 0),
      dropDamage: (x.dropOutput?.damage ?? 0) * (x.dropOutput?.drops ?? 0),
      dropTargets: (x.dropOutput?.targets ?? 0) * (x.dropOutput?.drops ?? 0),
      supported: (x.supportedEngages?.allies ?? 0) * (x.supportedEngages?.helped ?? 0),
    }
  }
  const m = kept
  const b = m.b
  // who they were in the latest fight
  m.roleTime.set(x.role, (m.roleTime.get(x.role) ?? 0) + heldFor(x))
  b.role = (longest(m.roleTime) ?? x.role) as PlayerBreakdown['role']
  b.guild = x.guild
  if (x.source === 'app') b.source = 'app'
  b.active.push(...place.spans(x.active))
  b.dead.push(...place.spans(x.dead))
  b.unseen.push(...place.spans(x.unseen))
  b.away.push(...place.spans(x.away))
  b.mounted.push(...place.spans(x.mounted))
  if (x.rides?.length) b.rides = [...(b.rides ?? []), ...rides(x.rides)]
  if (x.battleMount?.length) b.battleMount = [...(b.battleMount ?? []), ...place.spans(x.battleMount)]
  b.controlled.push(...place.spans(x.controlled))
  // their silences and Demon reflect, summed over the fights as the tables do; how many enemies apart is no sum
  // (0: not said)
  if (x.feats || b.feats) {
    const a = b.feats ?? { silenced: 0, silencedEnemies: 0, reflected: 0, reflectedShared: 0 }
    const y = x.feats ?? { silenced: 0, silencedEnemies: 0, reflected: 0, reflectedShared: 0 }
    b.feats = {
      silenced: a.silenced + y.silenced,
      silencedEnemies: 0,
      reflected: a.reflected + y.reflected,
      reflectedShared: a.reflectedShared + y.reflectedShared,
    }
  }
  b.activeS += x.activeS
  // the time each fight's damage cut took, summed with the time it divides (damageSeconds)
  if (x.damageCut || b.damageCut) {
    // its stretches placed on the report's clock (a stretch of the fights recuts by them); one older fight without: none
    const lost =
      (!b.damageCut || b.damageCut.lost) && (!x.damageCut || x.damageCut.lost)
        ? [...(b.damageCut?.lost ?? []), ...cutLost(x.damageCut?.lost ?? [])]
        : undefined
    b.damageCut = {
      s: (b.damageCut?.s ?? 0) + (x.damageCut?.s ?? 0),
      lostS: (b.damageCut?.lostS ?? 0) + (x.damageCut?.lostS ?? 0),
      ...(lost ? { lost } : {}),
    }
  }
  m.seen += x.seenShare * weight
  m.weight += weight
  // seen in another fight from its start (or late again): "came late" no longer tells the unseen time
  delete b.arrived
  if (b.aliveS != null && b.seenS != null && x.aliveS != null && x.seenS != null) {
    b.aliveS = round1(b.aliveS + x.aliveS)
    b.seenS = round1(b.seenS + x.seenS)
  } else {
    delete b.aliveS
    delete b.seenS
  }
  for (const s of x.slots) {
    const k = slotKey(s)
    const a = m.slots.get(k)
    if (!a) {
      m.slots.set(k, slot(s))
      continue
    }
    const n = slot(s)
    a.uses.push(...n.uses)
    a.idle.push(...n.idle)
    a.idleS += s.idleS
    a.held ||= s.held
    a.recastS = s.recastS ?? a.recastS
    a.damage += s.damage
    a.healing += s.healing
    a.overheal += s.overheal
    a.ccS = round1(a.ccS + s.ccS)
    a.hits += s.hits
    a.targets = (a.targets ?? 0) + (s.targets ?? 0)
    a.maxHit = Math.max(a.maxHit ?? 0, s.maxHit ?? 0)
    a.rate += n.rate
  }
  const aa = b.autoAttack
  aa.hits += x.autoAttack.hits
  aa.damage += x.autoAttack.damage
  aa.targets = (aa.targets ?? 0) + (x.autoAttack.targets ?? 0)
  aa.maxHit = Math.max(aa.maxHit ?? 0, x.autoAttack.maxHit ?? 0)
  m.aaRate += (x.autoAttack.perMin ?? 0) * x.activeS
  if (x.other) {
    b.other ??= { hits: 0, damage: 0, healing: 0 }
    b.other.hits += x.other.hits
    b.other.damage += x.other.damage
    b.other.healing += x.other.healing
  }
  b.series.push(...series)
  for (const k of Object.keys(b.totals) as (keyof PlayerBreakdown['totals'])[]) b.totals[k] += x.totals[k] ?? 0
  b.totals.ccS = round1(b.totals.ccS)
  b.drops = addCounts(b.drops, x.drops)
  if (x.noData) b.noData = (b.noData ?? 0) + x.noData
  if (x.overhealFalls != null) b.overhealFalls = (b.overhealFalls ?? 0) + x.overhealFalls
  b.engages = addCounts(b.engages, x.engages) as PlayerBreakdown['engages']
  b.stops = addCounts(b.stops, x.stops)
  b.setup = addCounts(b.setup, x.setup)
  if (x.healedEngages) {
    b.healedEngages = {
      of: (b.healedEngages?.of ?? 0) + x.healedEngages.of,
      healed: (b.healedEngages?.healed ?? 0) + x.healedEngages.healed,
      average: 0,
    }
    m.healed += x.healedEngages.average * x.healedEngages.healed
  }
  if (x.dropOutput) {
    b.dropOutput = { drops: (b.dropOutput?.drops ?? 0) + x.dropOutput.drops, damage: 0, targets: 0, peer: null }
    m.dropDamage += x.dropOutput.damage * x.dropOutput.drops
    m.dropTargets += x.dropOutput.targets * x.dropOutput.drops
  }
  if (x.supportedEngages) {
    b.supportedEngages = {
      of: (b.supportedEngages?.of ?? 0) + x.supportedEngages.of,
      helped: (b.supportedEngages?.helped ?? 0) + x.supportedEngages.helped,
      allies: 0,
    }
    m.supported += x.supportedEngages.allies * x.supportedEngages.helped
  }
  b.kills.took += x.kills.took
  b.kills.of += x.kills.of
  if (x.mountChanges) b.mountChanges = [...(b.mountChanges ?? []), ...(moments(x.mountChanges) ?? [])]
  if (x.loot) b.loot = [...(b.loot ?? []), ...(moments(x.loot) ?? [])]
  for (const d of x.deaths) {
    const t = place.sec(d.t)
    if (t != null) b.deaths.push({ ...d, t })
  }
  for (const d of x.lowHealth) {
    const t = place.sec(d.t)
    if (t != null) b.lowHealth.push({ ...d, t })
  }
  b.quietPhases.quiet += x.quietPhases.quiet
  b.quietPhases.of += x.quietPhases.of
  return m
}

function addCounts<T extends Record<string, number>>(a: T | null, x: T | null): T | null {
  if (!x) return a
  if (!a) return { ...x }
  const out = { ...a }
  for (const k of Object.keys(x) as (keyof T)[]) out[k] = ((out[k] ?? 0) + (x[k] ?? 0)) as T[keyof T]
  return out
}

/** The averages of a player's merged breakdown, from their weights. */
function finishMerged(m: Merged): PlayerBreakdown {
  const b = m.b
  b.seenShare = m.weight > 0 ? Math.round((m.seen / m.weight) * 100) / 100 : 1
  b.slots = [...m.slots.values()]
    .map(({ rate, ...s }) => ({ ...s, perMin: b.activeS ? Math.round((rate / b.activeS) * 10) / 10 : s.perMin }))
    .sort((x, y) => KEY_ORDER.indexOf(x.key) - KEY_ORDER.indexOf(y.key))
  b.autoAttack.perMin = b.activeS ? Math.round((m.aaRate / b.activeS) * 10) / 10 : 0
  if (b.healedEngages) b.healedEngages.average = b.healedEngages.healed ? Math.round(m.healed / b.healedEngages.healed) : 0
  if (b.dropOutput?.drops) {
    b.dropOutput.damage = Math.round(m.dropDamage / b.dropOutput.drops)
    b.dropOutput.targets = Math.round((m.dropTargets / b.dropOutput.drops) * 10) / 10
  }
  if (b.supportedEngages)
    b.supportedEngages.allies = b.supportedEngages.helped ? Math.round((m.supported / b.supportedEngages.helped) * 10) / 10 : 0
  return b
}

// --- series -------------------------------------------------------------------------------------------

class SeriesMerge {
  private sliceSeconds = 5
  private readonly players: Record<string, number[][]> = {}
  private readonly seen: Record<string, number[]> = {}
  private readonly sides = { ours: [] as number[][], theirs: [] as number[][] }
  private readonly names = new Names()
  private readonly takenFrom: Record<string, number[][]> = {}
  private readonly active: Record<string, [number, number][]> = {}
  private activeAny = false
  private readonly damageCut: Record<string, { lostS: number; lost: [number, number, number][] }> = {}
  private damageCutAny = false
  private any = false
  private takenAny = false

  add(s: BattleSeries, place: Place) {
    this.any = true
    this.sliceSeconds = s.sliceSeconds
    const rows = (list: number[][]) =>
      list.flatMap((r) => {
        const i = place.slice(r[0] as number, s.sliceSeconds)
        return i == null ? [] : [[i, ...r.slice(1)]]
      })
    for (const [name, list] of Object.entries(s.players)) this.players[name] = [...(this.players[name] ?? []), ...rows(list)]
    for (const [name, list] of Object.entries(s.seen))
      this.seen[name] = [...(this.seen[name] ?? []), ...list.flatMap((i) => place.slice(i, s.sliceSeconds) ?? [])]
    if (s.active) {
      this.activeAny = true
      for (const [name, list] of Object.entries(s.active)) this.active[name] = [...(this.active[name] ?? []), ...place.spans(list)]
    }
    // each fight's damage cut, its seconds summed and its stretches placed on the report's clock (a stretch recuts them)
    if (s.damageCut) {
      this.damageCutAny = true
      for (const [name, x] of Object.entries(s.damageCut)) {
        const mine = this.damageCut[name] ?? { lostS: 0, lost: [] }
        mine.lostS += x.lostS
        for (const [from, to, cut] of x.lost) {
          const at = place.span([from, to])
          if (at) mine.lost.push([at[0], at[1], cut])
        }
        this.damageCut[name] = mine
      }
    }
    this.sides.ours.push(...rows(s.sides.ours))
    this.sides.theirs.push(...rows(s.sides.theirs))
    if (s.takenFrom) {
      this.takenAny = true
      const idx = this.names.remap(s.takenFrom.names)
      for (const [enemy, list] of Object.entries(s.takenFrom.rows))
        this.takenFrom[enemy] = [
          ...(this.takenFrom[enemy] ?? []),
          ...rows(list).map((r) => [r[0] as number, idx[r[1] as number] as number, ...r.slice(2)]),
        ]
    }
  }

  finish(total: number): BattleSeries | undefined {
    if (!this.any) return undefined
    return {
      sliceSeconds: this.sliceSeconds,
      slices: Math.ceil(total / this.sliceSeconds),
      players: this.players,
      seen: this.seen,
      sides: this.sides,
      ...(this.takenAny ? { takenFrom: { names: this.names.list, rows: this.takenFrom } } : {}),
      ...(this.activeAny ? { active: this.active } : {}),
      ...(this.damageCutAny ? { damageCut: this.damageCut } : {}),
    }
  }
}

// --- style and brawl ----------------------------------------------------------------------------------

class StyleMerge {
  private readonly detected = new Set<FightStyle>()
  /** Fights too small to read fall back to a count: they say nothing about the night's style unless all are. */
  private readonly weakDetected = new Set<FightStyle>()
  /** Each player's style in every fight read, to keep the one they played most (not the last fight's). */
  private readonly playerStyles = new Map<string, { read: PlayerStyle[]; weak: PlayerStyle[] }>()
  private weak = true
  private close = false
  private readonly reasons = new Set<string>()
  private drops = 0
  private syncedDrops = 0
  private readonly players: StyleReport['players'] = {}
  private readonly guilds: NonNullable<StyleReport['guilds']> = {}
  private readonly groups: NonNullable<StyleReport['groups']> = {}
  private sliceSeconds = 5
  private readonly allies = new Names()
  private readonly foes = new Names()
  private readonly ccTypes = new Names()
  private readonly targets = new Map<string, BrawlData['targets'][number]>()
  private readonly targetIdx = new Names()
  private readonly brawl = {
    hits: [] as number[][],
    healed: [] as number[][],
    near: [] as number[][],
    ccDealt: [] as number[][],
    ccTaken: [] as number[][],
    ccByFoe: [] as number[][],
    defensives: [] as number[][],
    cleans: [] as number[][],
  }
  /** The effective purges and cleanses: kept only when every fight read has them (an older one counts none). */
  private readonly cleansDone: number[][] = []
  private allDone = true
  /** Silences that took and the Demon Armors' reflect: kept only when every fight read has them (as cleansDone). */
  private readonly silenced: number[][] = []
  private allSilenced = true
  private readonly reflected: number[][] = []
  private allReflected = true
  private any = false

  add(s: StyleReport, place: Place) {
    this.any = true
    ;(s.weak ? this.weakDetected : this.detected).add(s.detected)
    this.weak &&= s.weak
    this.close ||= s.close
    for (const r of s.reasons) this.reasons.add(r)
    this.drops += s.drops
    this.syncedDrops += s.syncedDrops
    for (const [name, p] of Object.entries(s.players)) {
      const kept = this.players[name]
      const styles = this.playerStyles.get(name) ?? { read: [], weak: [] }
      ;(s.weak ? styles.weak : styles.read).push(p.style)
      this.playerStyles.set(name, styles)
      this.players[name] = kept
        ? { style: p.style, inDrops: Math.round(((kept.inDrops + p.inDrops) / 2) * 100) / 100, synced: kept.synced + p.synced }
        : { ...p }
    }
    for (const [g, v] of Object.entries(s.guilds ?? {})) if (v != null || !(g in this.guilds)) this.guilds[g] = v
    Object.assign(this.groups, s.groups ?? {})

    const d = s.brawl
    this.sliceSeconds = d.sliceSeconds
    const ally = this.allies.remap(d.allies)
    const foe = this.foes.remap(d.foes)
    const kind = this.ccTypes.remap(d.ccTypes)
    const target = d.targets.map((t) => {
      const kept = this.targets.get(t.name)
      this.targets.set(
        t.name,
        kept
          ? { ...kept, guild: t.guild, armor: t.armor ?? kept.armor, healer: kept.healer || t.healer, died: kept.died || t.died }
          : { ...t },
      )
      return this.targetIdx.of(t.name)
    })
    const sl = (i: number) => place.slice(i, d.sliceSeconds)
    const map = (list: number[][], f: (r: number[], i: number) => number[] | null, into: number[][]) => {
      for (const r of list) {
        const i = sl(r[0] as number)
        if (i == null) continue
        const out = f(r, i)
        if (out) into.push(out)
      }
    }
    const who = (side: number, i: number) => (side === 0 ? ally[i] : foe[i]) as number
    map(
      d.hits,
      (r, i) => [i, ally[r[1] as number] as number, r[2] === -1 ? -1 : (target[r[2] as number] as number), r[3] as number],
      this.brawl.hits,
    )
    map(d.healed, (r, i) => [i, target[r[1] as number] as number, r[2] as number], this.brawl.healed)
    map(d.ccDealt, (r, i) => [i, ally[r[1] as number] as number, kind[r[2] as number] as number, r[3] as number], this.brawl.ccDealt)
    map(d.ccTaken, (r, i) => [i, ally[r[1] as number] as number, kind[r[2] as number] as number, r[3] as number], this.brawl.ccTaken)
    map(d.ccByFoe, (r, i) => [i, foe[r[1] as number] as number, kind[r[2] as number] as number, r[3] as number], this.brawl.ccByFoe)
    map(d.defensives, (r, i) => [i, r[1] as number, who(r[1] as number, r[2] as number), r[3] as number], this.brawl.defensives)
    map(d.cleans, (r, i) => [i, r[1] as number, who(r[1] as number, r[2] as number), ...r.slice(3)], this.brawl.cleans)
    if (d.cleansDone) map(d.cleansDone, (r, i) => [i, r[1] as number, who(r[1] as number, r[2] as number), ...r.slice(3)], this.cleansDone)
    else this.allDone = false
    if (d.silenced) map(d.silenced, (r, i) => [i, r[1] as number, who(r[1] as number, r[2] as number), r[3] as number], this.silenced)
    else this.allSilenced = false
    // the Demon's index (-2, not seen, stays as it is)
    const demon = (side: number, i: number) => (i < 0 ? i : who(side, i))
    if (d.reflected) map(d.reflected, (r, i) => [i, r[1] as number, demon(r[1] as number, r[2] as number), r[3] as number], this.reflected)
    else this.allReflected = false
    for (const r of d.near) {
      const t = place.sec(r[1] as number)
      if (t == null) continue
      this.brawl.near.push([
        target[r[0] as number] as number,
        t,
        r[2] as number,
        r[3] as number,
        ...r.slice(4).map((a) => ally[a] as number),
      ])
    }
  }

  finish(): StyleReport | undefined {
    if (!this.any) return undefined
    const read = this.detected.size ? this.detected : this.weakDetected
    for (const [name, both] of this.playerStyles) {
      const styles = both.read.length ? both.read : both.weak
      const most = styles.reduce((best, st) =>
        styles.filter((x) => x === st).length > styles.filter((x) => x === best).length ? st : best,
      )
      const p = this.players[name]
      if (p) p.style = most
    }
    return {
      detected: read.size === 1 ? ([...read][0] as FightStyle) : 'mixed',
      weak: this.weak,
      close: this.close,
      reasons: [...this.reasons],
      drops: this.drops,
      syncedDrops: this.syncedDrops,
      players: this.players,
      guilds: this.guilds,
      groups: this.groups,
      brawl: {
        sliceSeconds: this.sliceSeconds,
        allies: this.allies.list,
        targets: this.targetIdx.list.map((n) => this.targets.get(n) as BrawlData['targets'][number]),
        ccTypes: this.ccTypes.list,
        foes: this.foes.list,
        ...this.brawl,
        ...(this.allDone ? { cleansDone: this.cleansDone } : {}),
        ...(this.allSilenced ? { silenced: this.silenced } : {}),
        ...(this.allReflected ? { reflected: this.reflected } : {}),
      },
    }
  }
}
