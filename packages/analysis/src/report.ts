// Entry point of the analysis: segments from any number of recorders -> BattleReport, a plain
// JSON-serializable object (the backend stores it, the site and the CLI render it).
// Times: `t` = server tick (ms); `at` = wall clock (ISO), derived from the recorders' clocks.

import type { RecordingSegment, Vec2 } from '@ang/albion'
import type { GameData } from '@ang/game-data'
import type { z } from 'zod'
import {
  alliesInView,
  type Call,
  type CallerSetup,
  type CallKind,
  type CallSource,
  callerSchema,
  type DefenseCallerSetup,
  findCalls,
  matchCalls,
} from './calls'
import type { Comp } from './comp'
import type { CooldownInfo } from './cooldown'
import { applyCorrections, battleKey, type Corrections } from './corrections'
import {
  type AttackStatus,
  blameLateGroups,
  type DefenseStatus,
  evaluateEngagement,
  type PhaseEvaluation,
  type ReferenceSource,
  type SurvivalKind,
} from './evaluate'
import { type Battle, mergeSegments } from './merge'
import { computeMetrics, type PlayerMetrics } from './metrics'
import { findEngagements, type PhaseKind } from './phases'
import { buildWorld, type Player, type World } from './world'

/**
 * Version of the analysis. Bump it whenever grading or report fields change: the server rebuilds
 * every report analyzed with another version.
 */
export const ANALYSIS_VERSION = '2026-11-29.2'

export const REPORT_FORMAT = 'ang-battle-report'
export const REPORT_VERSION = 1

export interface BattleReport {
  format: typeof REPORT_FORMAT
  version: typeof REPORT_VERSION
  gameDataVersion: string
  comp: string
  /** Callers of the session and how they call (re-used by corrections exported from the report). */
  callers: z.output<typeof callerSchema>[]
  battles: BattleSummary[]
}

export interface BattleSummary {
  /** Stable id of the battle for corrections (server|cluster). */
  key: string
  server: string | null
  cluster: string | null
  start: string
  end: string
  durationSeconds: number
  /** Server ticks of the battle bounds (phase `t` values are on the same clock). */
  startT: number
  endT: number
  recorders: { name: string; segments: number }[]
  stats: Battle['stats']
  /** Damage between our side and enemy players per bucket, from startT. */
  damageTimeline: { bucketSeconds: number; dealt: number[]; taken: number[] }
  players: PlayerReport[]
  engagements: EngagementReport[]
  /** Callers of the session (character names). */
  callers: string[]
  /** Drop calls during the fights; unmatched ones are "called, nobody dropped: check". */
  calls: CallReport[]
}

export interface CallReport {
  t: number
  at: string
  by: string
  source: CallSource
  /** attack = drop call; defense = defense mark. */
  kind: CallKind
  matched: boolean
  /** Allies some recorder could see at that moment (0 = the guild was out of view, not "nobody dropped"). */
  alliesInView: number
}

export interface PlayerReport {
  name: string
  guild: string
  alliance: string
  friendly: boolean
  hasApp: boolean
  weapon: string | null
  attackRole: string | null
  defenseRole: string | null
  isCaller: boolean
  metrics: PlayerMetrics
}

export interface EngagementReport {
  index: number
  start: string
  end: string
  durationSeconds: number
  opponents: string[]
  phases: PhaseReport[]
}

export interface PhaseReport {
  kind: PhaseKind
  labelSource: 'auto' | 'manual'
  /** How sure we are this was a drop of ours: the caller called it, or only automatic detection. */
  confidence: 'call' | 'auto'
  /** The caller's call matched to this drop; offsetMs relative to the phase start (negative = before). */
  call: { by: string; source: CallSource; kind: CallKind; offsetMs: number } | null
  t: number
  at: string
  durationMs: number
  /** 1 = fresh drop, 2+ = re-drop wave right after the previous one; null for enemy-only phases. */
  wave: number | null
  attack: AttackReport | null
  defense: DefenseReport | null
}

export interface AttackReport {
  anchorT: number | null
  /** Label of the comp's anchor role (what the timeline is measured against). */
  anchorLabel: string | null
  reference: Vec2 | null
  /** Several only for a split drop set manually. */
  references: Vec2[]
  referenceSource: ReferenceSource
  /** From the caller's call to the first skill of the drop (ms); null without a call. */
  reactionMs: number | null
  spread80: number | null
  score: number | null
  /** The score as counts: right executions out of the graded ones; excused = cooldown/down/out of view (not counted). */
  good: number
  graded: number
  excused: number
  /** How the drop is built around the anchor (the comp's anchorMode). */
  anchorMode: 'end' | 'start'
  /** Timeline zones relative to the anchor (ms): where landing is wrong, with a label. */
  bands: [from: number, to: number, label: string][]
  /** Enemy defensive skills around the drop: burned before it (bait worked) or up as it landed. */
  enemyDefenses: { name: string; guild: string; label: string; spell: string; offsetMs: number; timing: 'burned' | 'active' }[]
  /** Enemies hit by the anchor's skill (clap pulled / Perma froze). */
  anchorTargets: number
  /** Enemies knocked down / killed within 5 s of the drop landing. */
  followUp: { knockdowns: number; kills: number }
  enemiesHit: number
  damage: number
  roleOrder: { actual: { role: string; label: string; offsetMs: number }[]; correct: boolean }
  players: {
    name: string
    role: string
    roleLabel: string
    color: string
    status: AttackStatus
    /** ms relative to the phase start. */
    castMs: number | null
    effectMs: number | null
    deltaMs: number | null
    spell: string | null
    targets: number
    damage: number
    reflected: number
    aim: Vec2 | null
    distanceToReference: number | null
    outlier: boolean
    directionErrorDeg: number | null
    wrongDirection: boolean
    targetOverlap: number | null
    cooldown: CooldownInfo | null
    /** Cooldown resets / rate buffs since the previous use of the drop skill (Assassin Hood…). */
    boosts: CooldownInfo['boosts']
    issues: string[]
  }[]
}

export interface DefenseReport {
  enemies: { name: string; guild: string; spell: string; offsetMs: number }[]
  ourPlayersHit: number
  damageTaken: number
  groups: { role: string; label: string; required: number; together: number; ok: boolean }[]
  players: {
    name: string
    role: string
    roleLabel: string
    color: string
    status: DefenseStatus
    offsetMs: number | null
    spell: string | null
    cooldown: CooldownInfo | null
    issues: string[]
  }[]
  /** Allies hit by (or reacting to) the engage, and what they used to survive. offsetMs relative to the engage. */
  survival: {
    name: string
    hit: boolean
    damageTaken: number
    actions: { kind: SurvivalKind; spell: string; offsetMs: number }[]
    knockedDown: boolean
    died: boolean
  }[]
}

export interface BattleAnalysis {
  report: BattleReport
  /** In-memory model, for callers that want more than the report (CLI preview, tests). */
  worlds: World[]
  evaluations: PhaseEvaluation[][][]
}

export interface AnalyzeOptions {
  /** Session callers (from the app's session or `--caller`); overrides the ones in the corrections. */
  callers?: CallerSetup[]
  /** Players whose skill/key marks defenses (session roles). */
  defenseCallers?: DefenseCallerSetup[]
  /** The other side's callers, when they recorded the same fight: their drop calls mark the engages we defend. */
  enemyCallers?: CallerSetup[]
  corrections?: Corrections
}

/** Calls this far outside every engagement are ignored (farming, testing the key…). */
const CALL_ENGAGEMENT_MARGIN_MS = 10_000

export function analyzeBattles(segments: RecordingSegment[], gd: GameData, comp: Comp, options: AnalyzeOptions = {}): BattleAnalysis {
  const battles = mergeSegments(segments)
  const callers = options.callers?.length ? options.callers : (options.corrections?.callers ?? [])
  const worlds: World[] = []
  const evaluations: PhaseEvaluation[][][] = []
  const summaries = battles.map((battle) => {
    const world = buildWorld(battle, gd, comp)
    const key = battleKey(battle.server, battle.cluster)
    const calls = findCalls(battle, callers, options.defenseCallers ?? [], options.enemyCallers ?? [])
    const engagements = findEngagements(world, gd, comp, calls)
    for (const e of engagements) e.phases = applyCorrections(e.phases, key, options.corrections?.phases ?? [])
    const phases = engagements.flatMap((e) => e.phases)
    // drop calls confirm our drops; defense marks confirm the enemy engages we defended
    const attack = matchCalls(
      calls.filter((c) => c.kind === 'attack'),
      phases.flatMap((p) => (p.ours ? [p.ours.start] : [])),
    )
    const defense = matchCalls(
      calls.filter((c) => c.kind === 'defense'),
      phases.flatMap((p) => (p.theirs && !p.ours ? [p.theirs.start] : [])),
    )
    for (const p of phases) {
      p.call = p.ours ? (attack.byStart.get(p.ours.start) ?? null) : p.theirs ? (defense.byStart.get(p.theirs.start) ?? null) : null
    }
    const unmatched = [...attack.unmatched, ...defense.unmatched]
    const evaluated = engagements.map((e) => evaluateEngagement(e, world, gd, comp))
    blameLateGroups(
      evaluated.flat().flatMap((ev) => (ev.attack ? [ev.attack] : [])),
      comp,
    )
    // A "wave" without any reset is just the next drop.
    for (const ev of evaluated.flat()) {
      if (ev.phase.wave && ev.phase.wave > 1 && !ev.attack?.results.some((r) => r.boosts.length > 0)) ev.phase.wave = 1
    }
    worlds.push(world)
    evaluations.push(evaluated)
    const inFight = (c: Call) =>
      engagements.some((e) => c.t >= e.start - CALL_ENGAGEMENT_MARGIN_MS && c.t <= e.end + CALL_ENGAGEMENT_MARGIN_MS)
    const relevant = calls.filter((c) => !unmatched.includes(c) || inFight(c))
    return summarize(world, engagements, evaluated, gd, comp, {
      key,
      callers: callers.map((c) => c.name),
      calls: relevant,
      unmatched: new Set(unmatched),
    })
  })
  return {
    report: {
      format: REPORT_FORMAT,
      version: REPORT_VERSION,
      gameDataVersion: gd.version,
      comp: comp.name,
      callers: callers.map((c) => callerSchema.parse(c)),
      battles: summaries,
    },
    worlds,
    evaluations,
  }
}

interface CallContext {
  key: string
  callers: string[]
  calls: Call[]
  unmatched: Set<Call>
}

function summarize(
  world: World,
  engagements: ReturnType<typeof findEngagements>,
  evaluated: PhaseEvaluation[][],
  gd: GameData,
  comp: Comp,
  ctx: CallContext,
): BattleSummary {
  const { battle } = world
  const at = (t: number) => new Date(t + battle.clockOffset).toISOString()
  const metrics = computeMetrics(world, gd, comp.detection.coverageWindowSeconds * 1000)

  const players = [...world.players.values()]
    .filter((p) => p.seen.length > 0 || p.recorder != null)
    .map((p) => playerReport(p, metrics.get(p.name), ctx.callers.includes(p.name)))
    .sort((a, b) => Number(b.friendly) - Number(a.friendly) || b.metrics.damageToPlayers - a.metrics.damageToPlayers)

  const coverage = comp.detection.coverageWindowSeconds * 1000
  return {
    key: ctx.key,
    server: battle.server,
    cluster: battle.cluster,
    start: at(battle.start),
    end: at(battle.end),
    durationSeconds: Math.round((battle.end - battle.start) / 1000),
    startT: battle.start,
    endT: battle.end,
    recorders: battle.recorders.map((r) => ({ name: r.name, segments: r.segments })),
    stats: battle.stats,
    damageTimeline: damageTimeline(world, TIMELINE_BUCKET_SECONDS),
    players,
    engagements: engagements.map((e, i) => ({
      index: e.index,
      start: at(e.start),
      end: at(e.end),
      durationSeconds: Math.round((e.end - e.start) / 1000),
      opponents: e.opponents,
      phases: (evaluated[i] ?? []).map((ev) => phaseReport(ev, at, comp)),
    })),
    callers: ctx.callers,
    calls: ctx.calls.map((c) => ({
      t: c.t,
      at: at(c.t),
      by: c.by,
      source: c.source,
      kind: c.kind,
      matched: !ctx.unmatched.has(c),
      alliesInView: alliesInView(world, c.t, coverage),
    })),
  }
}

const TIMELINE_BUCKET_SECONDS = 5

function damageTimeline(world: World, bucketSeconds: number): BattleSummary['damageTimeline'] {
  const { start, end } = world.battle
  const size = Math.max(1, Math.ceil((end - start + 1) / (bucketSeconds * 1000)))
  const dealt = new Array<number>(size).fill(0)
  const taken = new Array<number>(size).fill(0)
  for (const h of world.hits) {
    if (h.change >= 0 || h.origin === 'reflect' || h.causerEntity?.kind !== 'player' || h.targetEntity?.kind !== 'player') continue
    const causer = h.causerEntity.player
    const target = h.targetEntity.player
    if (causer.friendly === target.friendly) continue
    const i = Math.min(size - 1, Math.floor((h.t - start) / (bucketSeconds * 1000)))
    if (causer.friendly) dealt[i] = (dealt[i] ?? 0) - h.change
    else taken[i] = (taken[i] ?? 0) - h.change
  }
  return { bucketSeconds, dealt: dealt.map(Math.round), taken: taken.map(Math.round) }
}

function playerReport(p: Player, metrics: PlayerMetrics | undefined, isCaller: boolean): PlayerReport {
  return {
    name: p.name,
    guild: p.guild,
    alliance: p.alliance,
    friendly: p.friendly,
    hasApp: p.recorder != null,
    weapon: p.equipment[0]?.name || p.equipment[0]?.uniqueName || null,
    attackRole: p.attackRole?.label ?? null,
    defenseRole: p.defenseRole?.label ?? null,
    isCaller,
    metrics: metrics as PlayerMetrics,
  }
}

function phaseReport({ phase, attack, defense }: PhaseEvaluation, at: (t: number) => string, comp: Comp): PhaseReport {
  const rel = (t: number | null) => (t == null ? null : Math.round(t - phase.start))
  return {
    kind: phase.kind,
    labelSource: phase.labelSource,
    confidence: phase.call ? 'call' : 'auto',
    call: phase.call && {
      by: phase.call.by,
      source: phase.call.source,
      kind: phase.call.kind,
      offsetMs: Math.round(phase.call.t - phase.start),
    },
    t: phase.start,
    at: at(phase.start),
    durationMs: Math.round(phase.end - phase.start),
    wave: phase.wave,
    attack: attack && {
      anchorT: attack.anchor,
      anchorLabel: attack.anchorLabel,
      reference: attack.reference,
      references: attack.references,
      referenceSource: attack.referenceSource,
      reactionMs: phase.call && phase.ours ? Math.round(phase.ours.start - phase.call.t) : null,
      spread80: attack.spread80,
      score: attack.score,
      good: attack.good,
      graded: attack.graded,
      excused: attack.excused,
      anchorMode: comp.attack.anchorMode,
      bands:
        comp.attack.anchorMode === 'start'
          ? [
              [-2500, -comp.attack.orderToleranceMs, 'antes da âncora'],
              [comp.attack.followWindowMs, comp.attack.followWindowMs + 2500, 'tarde demais'],
            ]
          : [[-comp.attack.deadlineBeforeAnchorMs, 0, 'tarde demais']],
      enemyDefenses: attack.enemyDefenses.map((d) => ({ ...d, offsetMs: Math.round(d.offsetMs) })),
      anchorTargets: attack.anchorTargets,
      followUp: attack.followUp,
      enemiesHit: attack.enemiesHit,
      damage: Math.round(attack.damage),
      roleOrder: {
        actual: attack.roleOrder.actual.map((g) => ({ role: g.role, label: g.label, offsetMs: Math.round(g.median - phase.start) })),
        correct: attack.roleOrder.correct,
      },
      players: attack.results.map((r) => ({
        name: r.player.name,
        role: r.role.id,
        roleLabel: r.role.label,
        color: r.role.color,
        status: r.status,
        castMs: rel(r.castT),
        effectMs: rel(r.effectT),
        deltaMs: r.deltaMs,
        spell: r.spell,
        targets: r.targets,
        damage: Math.round(r.damage),
        reflected: Math.round(r.reflected),
        aim: r.aim,
        distanceToReference: r.distanceToReference,
        outlier: r.outlier,
        directionErrorDeg: r.directionErrorDeg,
        wrongDirection: r.wrongDirection,
        targetOverlap: r.targetOverlap,
        cooldown: r.cooldown,
        boosts: r.boosts,
        issues: r.issues,
      })),
    },
    defense: defense && {
      enemies: defense.enemies.map((e) => ({
        name: e.name,
        guild: e.guild,
        spell: e.spell,
        offsetMs: Math.round(e.t - defense.enemyStart),
      })),
      ourPlayersHit: defense.ourPlayersHit,
      damageTaken: Math.round(defense.damageTaken),
      groups: defense.groups,
      players: defense.results.map((r) => ({
        name: r.player.name,
        role: r.role.id,
        roleLabel: r.role.label,
        color: r.role.color,
        status: r.status,
        offsetMs: r.offsetMs,
        spell: r.spell,
        cooldown: r.cooldown,
        issues: r.issues,
      })),
      survival: defense.survival.map((s) => ({
        name: s.player.name,
        hit: s.hit,
        damageTaken: Math.round(s.damageTaken),
        actions: s.actions.map((a) => ({ kind: a.kind, spell: a.spell, offsetMs: Math.round(a.t - defense.enemyStart) })),
        knockedDown: s.knockedDown,
        died: s.died,
      })),
    },
  }
}
