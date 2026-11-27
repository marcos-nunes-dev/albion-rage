// Detects coordinated "drops" (bursts of E skills from our side landing on enemies) and
// grades each player against the kite comp timeline: role order and the deadline before
// the anchor (Permafrost Prism explosion).

import type { GameData } from '@ang/game-data'
import type { CompConfig, Role } from './comp'
import type { Cast, Hit, Player, Session } from './session'

const DEFAULTS = {
  dropGapSeconds: 4,
  minDropPlayers: 3,
  deadlineBeforeAnchorMs: 500,
  orderToleranceMs: 150,
  presenceWindowSeconds: 20,
}

type DropSettings = CompConfig & typeof DEFAULTS

export type DropStatus = 'ok' | 'late' | 'early' | 'missing' | 'anchor'

/** A hit whose causer is a friendly player with a role. */
type RoleHit = Hit & { causerPlayer: Player & { role: Role } }

export interface Participant {
  player: Player
  role: Role
  firstHit: number
  firstSpell: string
  dropHits: RoleHit[]
  targets: Set<number | null>
  damage: number
  reflected: number
  status: DropStatus
  /** Milliseconds relative to the anchor (null when no anchor was detected). */
  delta: number | null
  issues: string[]
}

export interface MissingPlayer {
  player: Player
  role: Role
  status: 'missing'
  issues: string[]
}

export interface RoleGroupTiming {
  role: Role
  median: number
}

export interface Drop {
  number: number
  start: number
  end: number
  anchor: number | null
  /** Anchor, or the first hit when no anchor exists. */
  reference: number
  participants: Participant[]
  missing: MissingPlayer[]
  casts: Cast[]
  roleOrder: { actual: RoleGroupTiming[]; correct: boolean }
  enemiesHit: number
  totalDamage: number
  /** Share of graded players on time and in order; null when nobody is graded. */
  score: number | null
}

export interface PlayerDropSummary {
  player: Player
  drops: number
  ok: number
  late: number
  early: number
  missing: number
  deltas: number[]
  damage: number
  reflected: number
  medianDelta: number | null
}

export interface DropAnalysis {
  drops: Drop[]
  summary: PlayerDropSummary[]
  dropHitCount: number
}

export function analyzeDrops(session: Session, gd: GameData, config: CompConfig): DropAnalysis {
  const cfg: DropSettings = { ...DEFAULTS, ...config }
  const dropSpellCache = new Map<string, boolean>()

  const isDropSpell = (player: Player & { role: Role }, spellName: string) => {
    const key = `${player.weapon?.base}|${spellName}`
    let match = dropSpellCache.get(key)
    if (match === undefined) {
      match = matchesDropSpell(player, spellName, gd)
      dropSpellCache.set(key, match)
    }
    return match
  }

  const damageToEnemy = (h: Hit): boolean =>
    h.change < 0 && h.causerPlayer?.friendly === true && !h.targetPlayer?.friendly && h.origin !== 'reflect'

  const dropHits = session.hits.filter(
    (h): h is RoleHit =>
      damageToEnemy(h) &&
      h.causerPlayer?.role != null &&
      h.spellInfo.index > 0 &&
      isDropSpell(h.causerPlayer as RoleHit['causerPlayer'], h.spellInfo.name),
  )

  const clusters: RoleHit[][] = []
  for (const hit of dropHits) {
    const last = clusters.at(-1)
    const lastHit = last?.at(-1)
    if (last && lastHit && hit.ts - lastHit.ts <= cfg.dropGapSeconds * 1000) last.push(hit)
    else clusters.push([hit])
  }

  const drops = clusters
    .filter((c) => new Set(c.map((h) => h.causerPlayer.name)).size >= cfg.minDropPlayers)
    .map((cluster, i) => buildDrop(i + 1, cluster, session, cfg, damageToEnemy))

  return { drops, summary: summarize(drops), dropHitCount: dropHits.length }
}

function matchesDropSpell(player: Player & { role: Role }, spellName: string, gd: GameData): boolean {
  const role = player.role
  if (role.dropSpells === 'any') return true
  const prefixes = Array.isArray(role.dropSpells) && role.dropSpells.length ? role.dropSpells : gd.weaponESpells(player.weapon?.base)
  if (!prefixes.length) return true
  return prefixes.some((prefix) => spellName === prefix || spellName.startsWith(`${prefix}_`))
}

function buildDrop(number: number, cluster: RoleHit[], session: Session, cfg: DropSettings, damageToEnemy: (h: Hit) => boolean): Drop {
  const start = (cluster[0] as RoleHit).ts
  const end = (cluster.at(-1) as RoleHit).ts

  const participants = new Map<string, Participant>()
  for (const hit of cluster) {
    const p = hit.causerPlayer
    let entry = participants.get(p.name)
    if (!entry) {
      entry = {
        player: p,
        role: p.role,
        firstHit: hit.ts,
        firstSpell: hit.spellInfo.name,
        dropHits: [],
        targets: new Set(),
        damage: 0,
        reflected: 0,
        status: 'ok',
        delta: null,
        issues: [],
      }
      participants.set(p.name, entry)
    }
    entry.dropHits.push(hit)
    entry.targets.add(hit.target)
  }

  const windowStart = start - 3000
  const windowEnd = end + 1500
  for (const h of session.hits) {
    if (h.ts < windowStart || h.ts > windowEnd) continue
    if (damageToEnemy(h) && h.causerPlayer) {
      const entry = participants.get(h.causerPlayer.name)
      if (entry) entry.damage += -h.change
    }
    if (h.origin === 'reflect' && h.change < 0 && h.targetPlayer?.friendly) {
      const entry = participants.get(h.targetPlayer.name)
      if (entry) entry.reflected += -h.change
    }
  }

  const entries = [...participants.values()]
  const anchorEntries = entries.filter((e) => e.role.id === cfg.anchorRole)
  const anchor = anchorEntries.length ? Math.min(...anchorEntries.map((e) => e.firstHit)) : null

  for (const entry of entries) grade(entry, entries, anchor, cfg)

  const presence = cfg.presenceWindowSeconds * 1000
  const missing: MissingPlayer[] = [...session.players.values()]
    .filter((p): p is Player & { role: Role } => p.friendly && p.role != null && !participants.has(p.name))
    .filter((p) => p.activity.some((t) => t >= start - presence && t <= end + presence))
    .map((p) => ({ player: p, role: p.role, status: 'missing', issues: ['sem dano com a skill de drop neste drop'] }))

  const casts = session.casts.filter((c) => c.ts >= windowStart && c.ts <= windowEnd && c.casterPlayer?.friendly && c.casterPlayer.role)

  const graded = entries.filter((e) => e.role.id !== cfg.anchorRole)
  const okCount = graded.filter((e) => e.status === 'ok').length
  const expected = graded.length + missing.filter((m) => m.role.id !== cfg.anchorRole).length

  return {
    number,
    start,
    end,
    anchor,
    reference: anchor ?? start,
    participants: entries.sort((a, b) => a.firstHit - b.firstHit),
    missing,
    casts,
    roleOrder: roleSequence(entries),
    enemiesHit: new Set(cluster.map((h) => h.target)).size,
    totalDamage: entries.reduce((sum, e) => sum + e.damage, 0),
    score: expected ? okCount / expected : null,
  }
}

function grade(entry: Participant, entries: Participant[], anchor: number | null, cfg: DropSettings): void {
  entry.delta = anchor != null ? entry.firstHit - anchor : null

  if (entry.role.id === cfg.anchorRole) {
    entry.status = 'anchor'
    return
  }

  if (anchor != null && entry.firstHit > anchor) {
    entry.status = 'late'
    entry.issues.push(`caiu ${fmtMs(entry.firstHit - anchor)} DEPOIS da explosão do prisma`)
  } else if (anchor != null && entry.firstHit > anchor - cfg.deadlineBeforeAnchorMs) {
    entry.status = 'late'
    entry.issues.push(`caiu a ${fmtMs(anchor - entry.firstHit)} da explosão (meta: ≥ ${cfg.deadlineBeforeAnchorMs}ms antes)`)
  }

  // Must not land before the median of the previous role group (e.g. cravada before the pierces).
  const previousOrder = Math.max(
    Number.NEGATIVE_INFINITY,
    ...entries.filter((e) => e.role.order < entry.role.order && e.role.id !== cfg.anchorRole).map((e) => e.role.order),
  )
  if (Number.isFinite(previousOrder)) {
    const previous = entries.filter((e) => e.role.order === previousOrder)
    const reference = median(previous.map((e) => e.firstHit))
    if (entry.firstHit < reference - cfg.orderToleranceMs) {
      if (entry.status !== 'late') entry.status = 'early'
      entry.issues.push(`caiu ${fmtMs(reference - entry.firstHit)} antes do grupo ${previous[0]?.role.label}`)
    }
  }
}

function roleSequence(entries: Participant[]): Drop['roleOrder'] {
  const groups = new Map<string, { role: Role; times: number[] }>()
  for (const e of entries) {
    let group = groups.get(e.role.id)
    if (!group) {
      group = { role: e.role, times: [] }
      groups.set(e.role.id, group)
    }
    group.times.push(e.firstHit)
  }
  const actual = [...groups.values()].map((g) => ({ role: g.role, median: median(g.times) })).sort((a, b) => a.median - b.median)
  const correct = actual.every((g, i) => i === 0 || g.role.order >= (actual[i - 1] as RoleGroupTiming).role.order)
  return { actual, correct }
}

function summarize(drops: Drop[]): PlayerDropSummary[] {
  const byPlayer = new Map<string, PlayerDropSummary>()
  const get = (p: Player): PlayerDropSummary => {
    let s = byPlayer.get(p.name)
    if (!s) {
      s = { player: p, drops: 0, ok: 0, late: 0, early: 0, missing: 0, deltas: [], damage: 0, reflected: 0, medianDelta: null }
      byPlayer.set(p.name, s)
    }
    return s
  }
  for (const drop of drops) {
    for (const e of drop.participants) {
      const s = get(e.player)
      s.drops++
      if (e.status !== 'anchor') s[e.status]++
      if (e.delta != null) s.deltas.push(e.delta)
      s.damage += e.damage
      s.reflected += e.reflected
    }
    for (const m of drop.missing) get(m.player).missing++
  }
  return [...byPlayer.values()]
    .map((s) => ({ ...s, medianDelta: s.deltas.length ? median(s.deltas) : null }))
    .sort((a, b) => (a.player.role?.order ?? 99) - (b.player.role?.order ?? 99) || a.player.name.localeCompare(b.player.name))
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? (sorted[mid] as number) : ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2
}

export function fmtMs(ms: number): string {
  return Math.abs(ms) >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${Math.round(ms)}ms`
}
