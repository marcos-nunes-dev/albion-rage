// Grades each phase against the composition:
//  - attack/counter/trade (our burst): role order, timing against the anchor (Prism explosion),
//    and where/at whom each skill landed (spatial);
//  - defense/trade (their burst): did our defensive roles react inside their window, together?
// Every player of the relevant roles who was in the engagement gets a status, so nobody is
// silently missing: ok | late | early | missed (used, no effect) | notUsed | uncovered (no recorder
// saw them, so we cannot tell) | anchor.

import type { Vec2 } from '@ang/albion'
import type { GameData } from '@ang/game-data'
import type { AttackRole, Comp, DefenseRole } from './comp'
import type { Burst, Engagement, MajorAction, Phase } from './phases'
import { covered, dropSpells, isDropSpell, type Player, positionAt, type World } from './world'

export type AttackStatus = 'ok' | 'late' | 'early' | 'missed' | 'notUsed' | 'down' | 'uncovered' | 'anchor'
export type DefenseStatus = 'ok' | 'late' | 'early' | 'notUsed' | 'down' | 'uncovered'

export interface AttackResult {
  player: Player
  role: AttackRole
  status: AttackStatus
  castT: number | null
  effectT: number | null
  /** effectT - anchor (ms); negative = before the explosion. */
  deltaMs: number | null
  spell: string | null
  targets: number
  damage: number
  reflected: number
  issues: string[]
  /** Where the skill was aimed (world position), when the cast was seen. */
  aim: Vec2 | null
  distanceToReference: number | null
  outlier: boolean
  /** Angle between the aim and the reference as seen from the caster (directional skills only). */
  directionErrorDeg: number | null
  wrongDirection: boolean
  /** Share of this player's targets that the anchor (or the rest of the drop) also hit. */
  targetOverlap: number | null
}

export interface AttackEvaluation {
  anchor: number | null
  reference: Vec2 | null
  /** Radius (m) around the reference containing 80% of the aims. */
  spread80: number | null
  roleOrder: { actual: { role: string; label: string; median: number }[]; correct: boolean }
  results: AttackResult[]
  /** Share of graded players on time, in order and on target; null when nobody could be graded. */
  score: number | null
  enemiesHit: number
  damage: number
}

export interface DefenseResult {
  player: Player
  role: DefenseRole
  status: DefenseStatus
  castT: number | null
  /** castT - enemy burst start (ms). */
  offsetMs: number | null
  spell: string | null
  issues: string[]
}

export interface DefenseEvaluation {
  enemyStart: number
  enemies: { name: string; guild: string; spell: string; t: number }[]
  ourPlayersHit: number
  damageTaken: number
  results: DefenseResult[]
  groups: { role: string; label: string; required: number; together: number; ok: boolean }[]
}

export interface PhaseEvaluation {
  phase: Phase
  attack: AttackEvaluation | null
  defense: DefenseEvaluation | null
}

export function evaluateEngagement(engagement: Engagement, world: World, gd: GameData, comp: Comp): PhaseEvaluation[] {
  const present = playersIn(engagement, world)
  return engagement.phases.map((phase) => ({
    phase,
    attack: phase.ours ? evaluateAttack(phase.ours, present, world, gd, comp) : null,
    defense: phase.theirs ? evaluateDefense(phase.theirs, present, world, gd, comp) : null,
  }))
}

/** Friendly players seen at some point of the engagement. */
function playersIn(engagement: Engagement, world: World): Player[] {
  return [...world.players.values()].filter(
    (p) => p.friendly && p.seen.some((t) => t >= engagement.start - 10_000 && t <= engagement.end + 10_000),
  )
}

function evaluateAttack(burst: Burst, present: Player[], world: World, gd: GameData, comp: Comp): AttackEvaluation {
  const a = comp.attack
  const coverage = comp.detection.coverageWindowSeconds * 1000
  const firstAction = new Map<string, MajorAction>()
  for (const action of burst.actions) {
    const known = firstAction.get(action.player.name)
    // Prefer an action that landed; then the earliest.
    if (!known || (known.effectT == null && action.effectT != null)) firstAction.set(action.player.name, action)
  }

  const anchorTimes = burst.actions
    .filter((x) => x.player.attackRole?.id === a.anchorRole && x.effectT != null)
    .map((x) => x.effectT as number)
  const anchor = anchorTimes.length ? Math.min(...anchorTimes) : null

  const results: AttackResult[] = []
  for (const p of present) {
    const role = p.attackRole
    if (!role) continue
    const action = firstAction.get(p.name)
    if (!action) {
      const status = absence(p, burst.start, coverage, world)
      results.push(emptyResult(p, role, status, ABSENCE_ISSUE[status]))
      continue
    }
    results.push({
      player: p,
      role,
      status: action.effectT == null ? 'missed' : 'ok',
      castT: action.castT,
      effectT: action.effectT,
      deltaMs: anchor != null && action.effectT != null ? action.effectT - anchor : null,
      spell: action.spell,
      targets: action.targets.size,
      damage: 0,
      reflected: 0,
      issues: action.effectT == null ? ['usou a skill mas não acertou nenhum inimigo'] : [],
      aim: action.cast?.target ?? null,
      distanceToReference: null,
      outlier: false,
      directionErrorDeg: null,
      wrongDirection: false,
      targetOverlap: null,
    })
  }

  gradeTiming(results, anchor, comp)
  addDamage(results, burst, world)
  const spatial = addSpatial(results, burst, world, gd, comp)

  const graded = results.filter((r) => r.status !== 'anchor' && r.status !== 'uncovered' && r.status !== 'down')
  const good = graded.filter((r) => r.status === 'ok' && !r.outlier && !r.wrongDirection).length
  return {
    anchor,
    reference: spatial.reference,
    spread80: spatial.spread80,
    roleOrder: roleOrder(results),
    results: results.sort(
      (x, y) => (x.effectT ?? x.castT ?? Number.POSITIVE_INFINITY) - (y.effectT ?? y.castT ?? Number.POSITIVE_INFINITY),
    ),
    score: graded.length ? good / graded.length : null,
    enemiesHit: new Set(burst.actions.flatMap((x) => [...x.targets])).size,
    damage: results.reduce((sum, r) => sum + r.damage, 0),
  }
}

function emptyResult(p: Player, role: AttackRole, status: AttackStatus, issue: string): AttackResult {
  return {
    player: p,
    role,
    status,
    castT: null,
    effectT: null,
    deltaMs: null,
    spell: null,
    targets: 0,
    damage: 0,
    reflected: 0,
    issues: [issue],
    aim: null,
    distanceToReference: null,
    outlier: false,
    directionErrorDeg: null,
    wrongDirection: false,
    targetOverlap: null,
  }
}

function gradeTiming(results: AttackResult[], anchor: number | null, comp: Comp): void {
  const a = comp.attack
  const landed = results.filter((r) => r.effectT != null)
  for (const r of landed) {
    const t = r.effectT as number
    if (r.role.id === a.anchorRole) {
      r.status = 'anchor'
      continue
    }
    if (anchor != null && t > anchor) {
      r.status = 'late'
      r.issues.push(`caiu ${fmtMs(t - anchor)} DEPOIS da explosão do prisma`)
    } else if (anchor != null && t > anchor - a.deadlineBeforeAnchorMs) {
      r.status = 'late'
      r.issues.push(`caiu a ${fmtMs(anchor - t)} da explosão (meta: ≥ ${a.deadlineBeforeAnchorMs}ms antes)`)
    }
    // Must not land before the median of the previous role group (e.g. spiked before the clap).
    const previousOrder = Math.max(
      Number.NEGATIVE_INFINITY,
      ...landed.filter((o) => o.role.order < r.role.order && o.role.id !== a.anchorRole).map((o) => o.role.order),
    )
    if (Number.isFinite(previousOrder)) {
      const previous = landed.filter((o) => o.role.order === previousOrder)
      const reference = median(previous.map((o) => o.effectT as number))
      if (t < reference - a.orderToleranceMs) {
        if (r.status !== 'late') r.status = 'early'
        r.issues.push(`caiu ${fmtMs(reference - t)} antes do grupo ${previous[0]?.role.label}`)
      }
    }
  }
}

function addDamage(results: AttackResult[], burst: Burst, world: World): void {
  const byName = new Map(results.map((r) => [r.player.name, r]))
  for (const h of world.hits) {
    if (h.t < burst.start - 1000 || h.t > burst.end + 1500 || h.change >= 0) continue
    if (
      h.causerEntity?.kind === 'player' &&
      h.targetEntity?.kind === 'player' &&
      !h.targetEntity.player.friendly &&
      h.origin !== 'reflect'
    ) {
      const r = byName.get(h.causerEntity.player.name)
      if (r) r.damage += -h.change
    }
    if (h.origin === 'reflect' && h.targetEntity?.kind === 'player') {
      const r = byName.get(h.targetEntity.player.name)
      if (r) r.reflected += -h.change
    }
  }
}

function addSpatial(results: AttackResult[], burst: Burst, world: World, gd: GameData, comp: Comp) {
  const s = comp.spatial
  const anchorAims = results.filter((r) => r.role.id === comp.attack.anchorRole && r.aim).map((r) => r.aim as Vec2)
  const aims = results.filter((r) => r.aim).map((r) => r.aim as Vec2)
  const reference = anchorAims[0] ?? (aims.length >= 2 ? geometricMedian(aims) : null)

  const actions = new Map(burst.actions.map((x) => [x.player.name, x]))
  const anchorTargets = new Set(
    burst.actions.filter((x) => x.player.attackRole?.id === comp.attack.anchorRole).flatMap((x) => [...x.targets]),
  )

  for (const r of results) {
    const action = actions.get(r.player.name)
    if (reference && r.aim) {
      r.distanceToReference = distance(r.aim, reference)
      r.outlier = r.distanceToReference > s.outlierMeters
      if (r.outlier) r.issues.push(`mirou a ${r.distanceToReference.toFixed(1)} m do ponto do drop`)

      // Direction only makes sense for directional skills, and needs the caster's own position (app installed).
      const targeting = r.spell ? gd.spellEffects(r.spell).targeting : 'other'
      const from = r.castT != null ? positionAt(world, r.player.name, r.castT) : null
      if (targeting === 'direction' && from && distance(from, reference) > 1) {
        r.directionErrorDeg = angle(from, r.aim, reference)
        r.wrongDirection = r.directionErrorDeg > s.directionToleranceDegrees
        if (r.wrongDirection) r.issues.push(`direção ${Math.round(r.directionErrorDeg)}° fora do ponto do drop`)
      }
    }
    if (action?.targets.size) {
      const others = anchorTargets.size
        ? anchorTargets
        : new Set(burst.actions.filter((x) => x.player !== r.player).flatMap((x) => [...x.targets]))
      if (others.size && r.role.id !== comp.attack.anchorRole) {
        const shared = [...action.targets].filter((t) => others.has(t)).length
        r.targetOverlap = shared / action.targets.size
      }
    }
  }

  const distances = results.flatMap((r) => (r.distanceToReference == null ? [] : [r.distanceToReference])).sort((x, y) => x - y)
  const spread80 = distances.length ? (distances[Math.min(distances.length - 1, Math.ceil(distances.length * 0.8) - 1)] as number) : null
  return { reference, spread80 }
}

function roleOrder(results: AttackResult[]): AttackEvaluation['roleOrder'] {
  const groups = new Map<string, { role: AttackRole; times: number[] }>()
  for (const r of results) {
    if (r.effectT == null) continue
    const group = groups.get(r.role.id) ?? { role: r.role, times: [] }
    group.times.push(r.effectT)
    groups.set(r.role.id, group)
  }
  const actual = [...groups.values()]
    .map((g) => ({ role: g.role.id, label: g.role.label, order: g.role.order, median: median(g.times) }))
    .sort((x, y) => x.median - y.median)
  const correct = actual.every((g, i) => i === 0 || g.order >= (actual[i - 1] as (typeof actual)[number]).order)
  return { actual: actual.map(({ role, label, median }) => ({ role, label, median })), correct }
}

function evaluateDefense(burst: Burst, present: Player[], world: World, gd: GameData, comp: Comp): DefenseEvaluation {
  const coverage = comp.detection.coverageWindowSeconds * 1000
  const start = burst.start
  const results: DefenseResult[] = []

  for (const p of present) {
    const role = p.defenseRole
    if (!role) continue
    const drop = dropSpells(p, role, gd)
    const [from, to] = role.windowMs
    const candidates = world.casts.filter(
      (c) =>
        c.kind === 'spell' &&
        c.casterEntity?.kind === 'player' &&
        c.casterEntity.player === p &&
        c.spellInfo != null &&
        isDropSpell(c.spellInfo, drop) &&
        c.t >= start + from - 5000 &&
        c.t <= start + to + 5000,
    )
    const cast = candidates.find((c) => c.t >= start + from && c.t <= start + to) ?? candidates[0]
    if (!cast) {
      const status = absence(p, start, coverage, world)
      results.push({
        player: p,
        role,
        status,
        castT: null,
        offsetMs: null,
        spell: null,
        issues: [status === 'notUsed' ? 'não reagiu ao engage inimigo' : ABSENCE_ISSUE[status]],
      })
      continue
    }
    const offset = cast.t - start
    const status: DefenseStatus = offset < from ? 'early' : offset > to ? 'late' : 'ok'
    const issues =
      status === 'ok' ? [] : [`reagiu ${fmtMs(Math.abs(offset))} ${offset < 0 ? 'antes' : 'depois'} do engage (janela ${from}…${to}ms)`]
    results.push({ player: p, role, status, castT: cast.t, offsetMs: offset, spell: cast.spellInfo?.name ?? null, issues })
  }

  const groups = comp.defense.roles.map((role) => {
    const times = results
      .filter((r) => r.role.id === role.id && r.status === 'ok')
      .map((r) => r.castT as number)
      .sort((x, y) => x - y)
    let together = times.length ? 1 : 0
    for (let i = 0; i < times.length; i++) {
      let j = i
      while (j + 1 < times.length && (times[j + 1] as number) - (times[i] as number) <= role.togetherMs) j++
      together = Math.max(together, j - i + 1)
    }
    return { role: role.id, label: role.label, required: role.minTogether, together, ok: together >= role.minTogether }
  })

  const hitOurs = new Set<string>()
  let damageTaken = 0
  for (const h of world.hits) {
    if (h.t < start - 500 || h.t > burst.end + 1500 || h.change >= 0) continue
    if (
      h.targetEntity?.kind === 'player' &&
      h.targetEntity.player.friendly &&
      h.causerEntity?.kind === 'player' &&
      !h.causerEntity.player.friendly
    ) {
      hitOurs.add(h.targetEntity.player.name)
      damageTaken += -h.change
    }
  }

  return {
    enemyStart: start,
    enemies: burst.actions.map((x) => ({ name: x.player.name, guild: x.player.guild, spell: x.spell, t: x.castT })),
    ourPlayersHit: hitOurs.size,
    damageTaken,
    results,
    groups,
  }
}

/** A knocked-down player stays down for a while; do not blame them for not dropping. */
const DOWN_WINDOW_MS = 15_000

const ABSENCE_ISSUE = {
  notUsed: 'não usou a skill de drop',
  down: 'estava derrubado (knockdown) no momento',
  uncovered: 'nenhum gravador viu este jogador neste momento',
} as const

/** Why a player of the role has no action: down, out of every recorder's view, or simply did not use it. */
function absence(p: Player, t: number, coverage: number, world: World): keyof typeof ABSENCE_ISSUE {
  const down = world.marks.some(
    (m) => m.type === 'knockdown' && m.victim?.kind === 'player' && m.victim.player === p && m.t <= t && t - m.t <= DOWN_WINDOW_MS,
  )
  if (down) return 'down'
  return covered(p, t, coverage) ? 'notUsed' : 'uncovered'
}

function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1])
}

/** Angle (degrees) at `from` between the directions to `a` and to `b`. */
function angle(from: Vec2, a: Vec2, b: Vec2): number {
  const a1 = Math.atan2(a[1] - from[1], a[0] - from[0])
  const b1 = Math.atan2(b[1] - from[1], b[0] - from[0])
  const diff = Math.abs(a1 - b1) % (2 * Math.PI)
  return (Math.min(diff, 2 * Math.PI - diff) * 180) / Math.PI
}

/** Weiszfeld's algorithm: point minimizing the sum of distances (robust to one far-off aim). */
function geometricMedian(points: Vec2[]): Vec2 {
  let x = points.reduce((s, p) => s + p[0], 0) / points.length
  let y = points.reduce((s, p) => s + p[1], 0) / points.length
  for (let i = 0; i < 50; i++) {
    let nx = 0
    let ny = 0
    let w = 0
    for (const p of points) {
      const d = Math.max(Math.hypot(p[0] - x, p[1] - y), 1e-6)
      nx += p[0] / d
      ny += p[1] / d
      w += 1 / d
    }
    x = nx / w
    y = ny / w
  }
  return [x, y]
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? (sorted[mid] as number) : ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2
}

export function fmtMs(ms: number): string {
  return Math.abs(ms) >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${Math.round(ms)}ms`
}
