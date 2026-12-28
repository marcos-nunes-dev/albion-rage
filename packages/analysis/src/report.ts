// Entry point of the analysis: segments from any number of recorders -> BattleReport, a plain
// JSON-serializable object (the backend stores it, the site and the CLI render it).
// Times: `t` = server tick (ms); `at` = wall clock (ISO), derived from the recorders' clocks.
// Here: ANALYSIS_VERSION, the battles of the segments and each one's summary. Its parts: report/types.ts (the
// shapes), series.ts (numbers over time, per side, falls), players.ts (a player's row), phase-report.ts (a phase).

import type { RecordingSegment } from '@ang/albion'
import type { GameData } from '@ang/game-data'
import { fightWindows, inFightOf, playerBreakdowns } from './breakdown'
import { type CallerSetup, findCalls, matchCalls } from './calls'
import { type Comp, SLOTS } from './comp'
import { fightDamageCut } from './damage-down'
import { blameLateGroups, dropGroup, evaluateEngagement, judgeDrops, type PhaseEvaluation, trimHeldDrops } from './evaluate'
import { mergeSegments } from './merge'
import { computeMetrics } from './metrics'
import { type Engagement, findEngagements, inFront } from './phases'
import { phaseReport } from './report/phase-report'
import { inFight, playerReport } from './report/players'
import { damageTimeline, fallsOf, seriesOf, sidesOf, TIMELINE_BUCKET_SECONDS } from './report/series'
import type { AnalyzeOptions, BattleAnalysis, BattleSummary } from './report/types'
import { mountedRetreats } from './retreats'
import { featEvents, phaseFeats } from './side-feats'
import { battleSideNames } from './side-names'
import { singleFalls } from './singles'
import { type DeclaredMark, fightStyles, readDrops } from './styles'
import { battleCoverage, battleDrops, battleFightSpan, battleScore, battleUnseen, brawlPressure } from './totals'
import { acrossSides, buildWorld, markPlayers, type Player, sliceWorld, type World } from './world'

export { inFight } from './report/players'
export { SERIES_COLUMNS } from './report/series'
export type {
  AnalyzeOptions,
  AttackReport,
  BattleAnalysis,
  BattleReport,
  BattleSeries,
  BattleSummary,
  DefenseReport,
  EngagementReport,
  FightPart,
  GearSlot,
  GearSwap,
  Perspective,
  PerspectiveSide,
  PhaseReport,
  PlayerReport,
  SideStats,
} from './report/types'
export { GEAR_SLOTS } from './report/types'

/**
 * Version of the analysis. Bump it whenever grading or report fields change: the server rebuilds
 * every report analyzed with another version.
 */
export const ANALYSIS_VERSION = '2026-12-26.173'

export const REPORT_FORMAT = 'ang-battle-report'
export const REPORT_VERSION = 1

export function battleKey(server: string | null, cluster: string | null): string {
  return `${server ?? '?'}|${cluster ?? '?'}`
}

/**
 * The fights of one map stay: its engagements grouped where the sides did not fight for `splitMs`. A group
 * with no phase and under 2 deaths (a lone death, a stray hit minutes away) is not a fight of its own: it
 * joins the nearest group. Indices into `engagements`, in order.
 */
export function fightGroups(engagements: Engagement[], world: World, splitMs: number): number[][] {
  const groups: number[][] = []
  engagements.forEach((e, i) => {
    const last = groups.at(-1)
    const prev = last ? (engagements[last.at(-1) as number] as Engagement) : null
    if (last && prev && e.start - prev.end < splitMs) last.push(i)
    else groups.push([i])
  })
  // a death between enemies (a third party's fight) tells nothing of ours (a killer nobody saw still counts)
  const thisFight = (m: World['marks'][number]) => {
    const { victim, by } = markPlayers(world, m)
    return acrossSides(by, victim)
  }
  const deathsIn = (g: number[]) => {
    const a = (engagements[g[0] as number] as Engagement).start
    const b = (engagements[g.at(-1) as number] as Engagement).end
    return world.marks.filter((m) => m.type === 'death' && m.t >= a - 5000 && m.t <= b + 5000 && thisFight(m)).length
  }
  const real = (g: number[]) => g.some((i) => (engagements[i] as Engagement).phases.length > 0) || deathsIn(g) >= 2
  // fold the groups that are not fights into their nearest neighbor, until none is left (or one group)
  for (let k = groups.findIndex((g) => !real(g)); k >= 0 && groups.length > 1; k = groups.findIndex((g) => !real(g))) {
    const g = groups[k] as number[]
    const start = (engagements[g[0] as number] as Engagement).start
    const end = (engagements[g.at(-1) as number] as Engagement).end
    const before = k > 0 ? start - (engagements[(groups[k - 1] as number[]).at(-1) as number] as Engagement).end : Number.POSITIVE_INFINITY
    const after =
      k < groups.length - 1 ? (engagements[(groups[k + 1] as number[])[0] as number] as Engagement).start - end : Number.POSITIVE_INFINITY
    if (before <= after) (groups[k - 1] as number[]).push(...g)
    else (groups[k + 1] as number[]).unshift(...g)
    groups.splice(k, 1)
  }
  return groups
}

/**
 * The drop key each caller declared for themselves (own setups only: another sender's word never sets it), tied to the
 * skill that key held when the fight started (the first loadout seen, else the one they fought with): a declaration
 * of the W of one weapon is not one of the next weapon's W (albion-expert, 2026-12-20).
 */
export function declaredDrops(callers: readonly CallerSetup[], world: World, gd: GameData): Map<string, { slot: number; spell: string }> {
  const out = new Map<string, { slot: number; spell: string }>()
  for (const c of callers) {
    if (!c.own || !c.dropSlot) continue
    const slot = SLOTS[c.dropSlot]
    const p = world.players.get(c.name)
    if (!p) continue
    const first = p.gearLog.find((g) => (g.loadout?.[slot] ?? 0) > 0)?.loadout ?? p.loadout
    const index = first[slot] ?? 0
    if (index > 0) {
      out.set(c.name, { slot, spell: gd.spell(index).name })
      // the player's drop skill everywhere (world.ts dropSpells), not only in ccInDrop
      p.declaredDrop = { slot, spell: gd.spell(index).name }
    }
  }
  return out
}

export function analyzeBattles(segments: RecordingSegment[], gd: GameData, comp: Comp, options: AnalyzeOptions = {}): BattleAnalysis {
  const battles = mergeSegments(segments, options.accountOf)
  const callers = options.callers ?? []
  const worlds: World[] = []
  const evaluations: PhaseEvaluation[][][] = []
  const summaries = battles.flatMap((battle) => {
    const world = buildWorld(battle, gd, comp)
    // the key a caller declared for their own drop is their drop skill (evaluate/attack.ts ccInDrop): one cast, call and use
    // (only a setup they declared for themselves: another sender's word on a caller's key never sets it)
    world.dropSlots = declaredDrops(callers, world, gd)
    const key = battleKey(battle.server, battle.cluster)
    const calls = findCalls(battle, callers, options.defenseCallers ?? [], options.enemyCallers ?? [], { world, gd })
    // who our calls are for (several guilds on our side): in an alliance fight their drops are a front of their own
    const group = dropGroup(
      world,
      callers.map((c) => c.name),
    )
    const engagements = findEngagements(world, gd, comp, calls, group)
    const phases = engagements.flatMap((e) => e.phases)
    // drop calls confirm our drops; defense marks confirm the enemy engages we defended
    // an alliance's front takes only its own guild's calls (phases.ts inFront): one guild's call never confirms another's
    // drop a second earlier (2026-12-16 review)
    const oursAt = new Map(phases.flatMap((p) => (p.ours ? [[p.ours.start, p.ours] as const] : [])))
    const attack = matchCalls(
      calls.filter((c) => c.kind === 'attack'),
      phases.flatMap((p) => (p.ours ? [p.ours.start] : [])),
      (start, call) => {
        const b = oursAt.get(start)
        const caller = world.players.get(call.by)
        return !b?.front || !caller || inFront(b, caller)
      },
    )
    const defense = matchCalls(
      calls.filter((c) => c.kind === 'defense'),
      phases.flatMap((p) => (p.theirs && !p.ours ? [p.theirs.start] : [])),
    )
    for (const p of phases) {
      p.call = p.ours ? (attack.byStart.get(p.ours.start) ?? null) : p.theirs ? (defense.byStart.get(p.theirs.start) ?? null) : null
    }
    const evaluated = engagements.map((e) => evaluateEngagement(e, world, gd, comp, group))
    // A "wave" without any reset is just the next drop.
    for (const ev of evaluated.flat()) {
      if (ev.phase.wave && ev.phase.wave > 1 && !ev.attack?.results.some((r) => r.boosts.length > 0)) ev.phase.wave = 1
    }
    // One map stay may hold several fights (no fighting between the sides for fightSplitSeconds): each
    // is its own battle, summarized on its slice of the stay's world (see sliceWorld).
    const fights = fightGroups(engagements, world, comp.detection.fightSplitSeconds * 1000)
    if (fights.length < 2) {
      worlds.push(world)
      evaluations.push(evaluated)
      return [summarize(world, engagements, evaluated, gd, comp, key, group, options.declared)]
    }
    return fights.map((indices, i) => {
      const first = engagements[indices[0] as number] as Engagement
      const last = engagements[indices.at(-1) as number] as Engagement
      const prev = i > 0 ? (engagements[(fights[i - 1] as number[]).at(-1) as number] as Engagement) : null
      const next = i < fights.length - 1 ? (engagements[(fights[i + 1] as number[])[0] as number] as Engagement) : null
      // cut halfway through each quiet stretch; the first and last fights keep the stay's ends
      const from = prev ? Math.round((prev.end + first.start) / 2) : battle.start
      // windows never share an instant: one ends a millisecond before the next starts
      const to = next ? Math.round((last.end + next.start) / 2) - 1 : battle.end
      const slice = sliceWorld(world, from, to)
      const mine = indices.map((x) => engagements[x] as Engagement)
      const evals = indices.map((x) => evaluated[x] as PhaseEvaluation[])
      worlds.push(slice)
      evaluations.push(evals)
      return summarize(slice, mine, evals, gd, comp, `${key}#${i + 1}`, group, options.declared)
    })
  })
  return {
    report: {
      format: REPORT_FORMAT,
      version: REPORT_VERSION,
      gameDataVersion: gd.version,
      comp: comp.name,
      battles: summaries,
      spellNames: spellNamesOf(summaries, gd),
      itemNames: itemNamesOf(summaries, gd),
    },
    worlds,
    evaluations,
  }
}

/** The display names of the items in the players' gear and swaps. */
function itemNamesOf(summaries: BattleSummary[], gd: GameData): Record<string, string> {
  const names: Record<string, string> = {}
  const add = (id: string | null | undefined) => {
    if (!id || id in names) return
    names[id] = gd.itemLabel({ index: -1, uniqueName: id, name: id, base: id.replace(/^T\d_/, '').replace(/@\d$/, '') })
  }
  for (const b of summaries)
    for (const p of b.players) {
      // the weapon read from the casts when no gear was seen (shown in the Comps tab's tooltip)
      add(p.weaponId)
      for (const id of Object.values(p.gear ?? {})) add(id)
      add(p.battleMount?.mount)
      for (const x of p.swaps ?? []) {
        add(x.from)
        add(x.to)
      }
      // what they took from the ground (the player's page lists it)
      for (const l of b.breakdowns?.[p.name]?.loot ?? []) add(l.item)
    }
  return names
}

/** The display names of the spells the report mentions (every `spell` field, at any depth). */
function spellNamesOf(value: unknown, gd: GameData): Record<string, string> {
  const names: Record<string, string> = {}
  const visit = (v: unknown): void => {
    if (Array.isArray(v)) for (const x of v) visit(x)
    else if (v && typeof v === 'object')
      for (const [k, x] of Object.entries(v)) {
        if (k === 'spell' && typeof x === 'string' && !(x in names)) {
          const label = gd.spellLabel(x)
          if (label !== x) names[x] = label
        } else if (k === 'loadout' && x && typeof x === 'object') {
          // the skills each player picked (the comps show them)
          for (const id of Object.values(x))
            if (typeof id === 'string' && !(id in names) && gd.spellLabel(id) !== id) names[id] = gd.spellLabel(id)
        } else visit(x)
      }
  }
  visit(value)
  return names
}

/** A guild with this many players in the fight fought: its idle players stay in the report. */
const FIGHTING_GUILD = 2

/** A group of the other side with this many players is a real part of it, even if it fought little. */
export const REAL_GROUP = 5

function summarize(
  world: World,
  engagements: ReturnType<typeof findEngagements>,
  evaluated: PhaseEvaluation[][],
  gd: GameData,
  comp: Comp,
  key: string,
  group: Set<string> | null = null,
  declared: DeclaredMark[] = [],
): BattleSummary {
  const { battle } = world
  const at = (t: number) => new Date(t + battle.clockOffset).toISOString()
  // "visto" over the fighting (presence.ts), not the recordings' whole stay in the map
  const windows = fightWindows(world)
  const fight = [windows[0]?.[0] ?? battle.start, windows.at(-1)?.[1] ?? battle.end] as const
  const metrics = computeMetrics(world, gd, comp.detection.coverageWindowSeconds * 1000, windows)

  // who fought, and the guilds that fought (FIGHTING_GUILD of their players did something): an idle
  // player of such a guild stays (AFK in the middle of the fight is worth seeing); an idle one of a guild
  // that only passed by, or with no guild, is noise
  const active = new Set([...world.players.values()].filter((p) => inFight(metrics.get(p.name))).map((p) => p.name))
  const activeByGuild = new Map<string, number>()
  for (const p of world.players.values())
    if (p.guild && active.has(p.name)) activeByGuild.set(p.guild, (activeByGuild.get(p.guild) ?? 0) + 1)
  // in the score (falls): a death of ours known only from its message (never seen, no hit) was in the
  // header and not in the players' table
  const inScore = (p: Player) => (metrics.get(p.name)?.deaths ?? 0) + (metrics.get(p.name)?.kills ?? 0) > 0
  const stays = (p: Player) =>
    p.recorder != null ||
    active.has(p.name) ||
    inScore(p) ||
    (p.guild !== '' && (activeByGuild.get(p.guild) ?? 0) >= FIGHTING_GUILD) ||
    (p.friendly && group?.has(p.name) === true)
  const players = [...world.players.values()]
    .filter((p) => (p.seen.length > 0 || p.recorder != null || inScore(p)) && stays(p))
    .map((p) => playerReport(p, metrics.get(p.name), gd, world, comp, fight))
    .sort((a, b) => Number(b.friendly) - Number(a.friendly) || b.metrics.damageToPlayers - a.metrics.damageToPlayers)

  // which bursts were drops (the same reading as the fight's style), and only those judged; then the
  // fight's own timing settles who broke the order
  const reading = readDrops(world, gd, evaluated.flat(), comp.attack.anchorRole)
  judgeDrops(evaluated.flat(), new Map(reading.synced.map((d) => [d.ev, d.users])), group, reading.weak, comp.attack.anchorRole)
  // a front's drop asks the drop skill only of its drop members; no drop asks it under an enemy Demon's reflect
  trimHeldDrops(reading.synced, world)
  blameLateGroups(
    evaluated.flat().flatMap((ev) => (ev.attack && !ev.attack.burst && !ev.attack.otherGroup ? [ev.attack] : [])),
    comp,
  )

  const falls = fallsOf(world, at)
  // silences that took and the Demon Armors' reflect, each drop's and defense's share (side-feats.ts)
  const feats = featEvents(world, gd)
  const phaseReports = engagements.map((e, i) => ({
    // numbered within the fight (a fight cut from a longer stay starts at its own first)
    index: i,
    start: at(e.start),
    end: at(e.end),
    durationSeconds: Math.round((e.end - e.start) / 1000),
    opponents: e.opponents,
    phases: (evaluated[i] ?? []).map((ev) => {
      // our side's silences and reflect of this front only (the enemy's side is never split)
      const ours = ev.phase.ours
      const f = phaseFeats(feats, ev.phase.start, ev.phase.end, ours?.front ? (p) => inFront(ours, p) : null)
      return { ...phaseReport(ev, at, gd), ...(f ? { feats: f } : {}) }
    }),
  }))
  const style = fightStyles(world, gd, evaluated.flat(), reading, declared, feats)
  const fightSecs = windows.map(([a, b]): [number, number] => [
    Math.round((a - battle.start) / 100) / 10,
    Math.round((b - battle.start) / 100) / 10,
  ])
  const series = seriesOf(world, gd, TIMELINE_BUCKET_SECONDS * 1000)
  return {
    key,
    server: battle.server,
    cluster: battle.cluster,
    clusterName: gd.clusterName(battle.cluster),
    minimap: gd.minimap(battle.cluster),
    start: at(battle.start),
    end: at(battle.end),
    durationSeconds: Math.round((battle.end - battle.start) / 1000),
    startT: battle.start,
    endT: battle.end,
    // a fight cut from a longer stay: only the recorders that were there (sliceWorld)
    recorders: battle.recorders
      .filter((r) => r.segments > 0)
      .map((r) => ({ name: r.name, segments: r.segments, ...(r.light ? { light: true as const } : {}) })),
    stats: battle.stats,
    damageTimeline: damageTimeline(world, TIMELINE_BUCKET_SECONDS),
    falls,
    ...(() => {
      const retreats = mountedRetreats(world, gd, group, windows, comp.detection.coverageWindowSeconds * 1000, at)
      return retreats.length ? { retreats } : {}
    })(),
    score: battleScore({ falls, players }),
    singles: singleFalls(
      world,
      gd,
      engagements.flatMap((e) => e.phases),
      at,
    ),
    sides: sidesOf(world, metrics),
    breakdowns: playerBreakdowns(
      world,
      gd,
      comp.detection.coverageWindowSeconds * 1000,
      evaluated.flat(),
      metrics,
      {
        series,
        fight: fightSecs,
        style,
        ours: players.filter((p) => p.friendly).map((p) => p.name),
      },
      feats,
    ),
    fight: fightSecs,
    style,
    drops: battleDrops({ engagements: phaseReports, style }),
    pressure: brawlPressure({ style, fight: fightSecs }),
    // the call group's players in this fight (a fight cut from a longer stay may miss some)
    dropGroup: group
      ? {
          guilds: [
            ...new Set([...group].filter((n) => world.players.has(n)).map((n) => world.players.get(n)?.guild || '(sem guilda)')),
          ].sort(),
          players: [...group].filter((n) => world.players.has(n)).length,
        }
      : null,
    series: (() => {
      const sec = (t: number) => Math.round((t - battle.start) / 100) / 10
      const active: Record<string, [number, number][]> = {}
      // both sides' time under an enemy's damage cut (damage-down.ts fightDamageCut, our breakdown's own reading):
      // the role duel divides each side's damage per minute by it, never only ours
      const damageCut: Record<string, { lostS: number; lost: [number, number, number][] }> = {}
      for (const p of players) {
        const player = world.players.get(p.name) as Player
        const spans = inFightOf(world, player, windows, comp.detection.coverageWindowSeconds * 1000).active
        active[p.name] = spans.map(([a, b]): [number, number] => [sec(a), sec(b)])
        const cut = fightDamageCut(world, player, gd, spans)
        if (cut.lostS >= 1)
          damageCut[p.name] = { lostS: cut.lostS, lost: cut.lost.map(([a, b, c]): [number, number, number] => [sec(a), sec(b), c]) }
      }
      return { ...series, active, damageCut }
    })(),
    players,
    engagements: phaseReports,
    coverage: battleCoverage({ players }),
    unseen: battleUnseen({ players, engagements: phaseReports, style }),
    sideNames: battleSideNames({ players }),
    fightSpan: battleFightSpan({
      engagements: phaseReports,
      start: at(battle.start),
      end: at(battle.end),
      durationSeconds: Math.round((battle.end - battle.start) / 1000),
    }),
  }
}
