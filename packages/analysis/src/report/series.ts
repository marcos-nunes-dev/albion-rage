// A battle's numbers over time and per side: the per-slice series (players, sightings, purges and cleanses, who
// hit each enemy), the damage timeline, the falls, and each side's CC, purges and cleanses.

import type { GameData } from '@ang/game-data'
import { isCleanse, isPurge, ownUses } from '../cleanse'
import { computeMetricSeries, type PlayerMetrics } from '../metrics'
import { sendsWhole } from '../presence'
import type { World } from '../world'

import type { BattleSeries, BattleSummary, SideStats } from './types'

export const TIMELINE_BUCKET_SECONDS = 5

/** Columns of a player's slice in `BattleSeries.players` (after the slice index). */
export const SERIES_COLUMNS = [
  'damageToPlayers',
  'healing',
  'overhealing',
  'damageTaken',
  'ccTotalSeconds',
  'potions',
  'foods',
  'kills',
  'deaths',
  'pierceApplications',
  'pushesCaused',
  'damageFromOpponents',
  'ccReceivedSeconds',
] as const

/**
 * Per side: CC applied, purges, cleanses. No "dismounted": DISMOUNTED_HOSTILE is a player getting off
 * their own mount in a PvP zone (none of 75 followed enemy damage in the 2026-11-29 session).
 */
export function sidesOf(world: World, metrics: Map<string, PlayerMetrics>): { ours: SideStats; theirs: SideStats } {
  const empty = (): SideStats => ({ cc: 0, purges: 0, cleanses: 0 })
  const ours = empty()
  const theirs = empty()
  for (const p of world.players.values()) (p.friendly ? ours : theirs).cc += metrics.get(p.name)?.ccTotalSeconds ?? 0
  const uses = ownUses(world)
  for (const c of world.casts) {
    if (!uses.has(c)) continue
    // one use per cast, as the players' numbers and the Brawl tab count them (a cast's seq 0 repeats it)
    if (c.kind !== 'spell' || c.casterEntity?.kind !== 'player' || !c.spellInfo || (c.seq != null && c.seq <= 0)) continue
    const side = c.casterEntity.player.friendly ? ours : theirs
    const name = c.spellInfo.name
    // one skill can do both (Purifying Smoke cleanses allies and purges enemies)
    if (isPurge(name)) side.purges++
    if (isCleanse(name)) side.cleanses++
  }
  ours.cc = Math.round(ours.cc)
  theirs.cc = Math.round(theirs.cc)
  return { ours, theirs }
}

export function seriesOf(world: World, gd: GameData, sliceMs: number): BattleSeries {
  const { start, end } = world.battle
  const slices = Math.max(1, Math.ceil((end - start + 1) / sliceMs))
  const slotOf = (t: number) => Math.min(slices - 1, Math.max(0, Math.floor((t - start) / sliceMs)))
  const players: Record<string, number[][]> = {}
  for (const [slot, byPlayer] of computeMetricSeries(world, gd, sliceMs)) {
    for (const [name, m] of byPlayer) {
      const row = SERIES_COLUMNS.map((c) =>
        c === 'ccTotalSeconds' || c === 'ccReceivedSeconds' ? Math.round(m[c] * 10) / 10 : Math.round(m[c]),
      )
      if (!row.some((v) => v !== 0)) continue
      const rows = players[name] ?? []
      rows.push([slot, ...row])
      players[name] = rows
    }
  }
  for (const rows of Object.values(players)) rows.sort((a, b) => (a[0] as number) - (b[0] as number))
  const seen: Record<string, number[]> = {}
  for (const p of world.players.values()) {
    // only the sightings of this battle (a fight cut from a longer stay: the others would clamp onto its edges)
    const mine = p.seen.filter((t) => t >= world.battle.start && t <= world.battle.end)
    seen[p.name] = sendsWhole(world, p) ? Array.from({ length: slices }, (_, i) => i) : [...new Set(mine.map(slotOf))].sort((a, b) => a - b)
  }
  const side = { ours: new Map<number, number[]>(), theirs: new Map<number, number[]>() }
  const uses = ownUses(world)
  for (const c of world.casts) {
    if (!uses.has(c)) continue
    if (c.kind !== 'spell' || c.casterEntity?.kind !== 'player' || !c.spellInfo || (c.seq != null && c.seq <= 0)) continue
    const name = c.spellInfo.name
    const purge = isPurge(name)
    const cleanse = isCleanse(name)
    if (!purge && !cleanse) continue
    const map = c.casterEntity.player.friendly ? side.ours : side.theirs
    const slot = slotOf(c.t)
    const row = map.get(slot) ?? [slot, 0, 0]
    if (purge) row[1] = (row[1] ?? 0) + 1
    if (cleanse) row[2] = (row[2] ?? 0) + 1
    map.set(slot, row)
  }
  const rows = (m: Map<number, number[]>) => [...m.values()].sort((a, b) => (a[0] as number) - (b[0] as number))
  return {
    sliceSeconds: sliceMs / 1000,
    slices,
    players,
    seen,
    sides: { ours: rows(side.ours), theirs: rows(side.theirs) },
    takenFrom: takenFromOf(world, slotOf),
  }
}

/** Every damage an enemy took from a player (reflect included, as in damageTaken), per slice and causer. */
function takenFromOf(world: World, slotOf: (t: number) => number): NonNullable<BattleSeries['takenFrom']> {
  const names: string[] = []
  const index = new Map<string, number>()
  const cells = new Map<string, Map<string, number[]>>()
  for (const h of world.hits) {
    if (h.change >= 0 || h.targetEntity?.kind !== 'player' || h.targetEntity.player.friendly) continue
    if (h.causerEntity?.kind !== 'player') continue
    const causer = h.causerEntity.player.name
    let i = index.get(causer)
    if (i == null) {
      i = names.length
      index.set(causer, i)
      names.push(causer)
    }
    const victim = h.targetEntity.player.name
    const byCell = cells.get(victim) ?? new Map<string, number[]>()
    cells.set(victim, byCell)
    const slot = slotOf(h.t)
    const key = `${slot}|${i}`
    const cell = byCell.get(key) ?? [slot, i, 0]
    cell[2] = (cell[2] as number) - h.change
    byCell.set(key, cell)
  }
  const rows: Record<string, number[][]> = {}
  for (const [victim, byCell] of cells) {
    rows[victim] = [...byCell.values()]
      .map((c) => [c[0] as number, c[1] as number, Math.round(c[2] as number)])
      .filter((c) => c[2])
      .sort((a, b) => (a[0] as number) - (b[0] as number))
  }
  return { names, rows }
}

/** Our deaths/knockdowns and our kills/knockdowns of enemies, each with who did it. */
export function fallsOf(world: World, at: (t: number) => string): NonNullable<BattleSummary['falls']> {
  const out: NonNullable<BattleSummary['falls']> = []
  for (const m of world.marks) {
    if (m.type !== 'death' && m.type !== 'knockdown') continue
    const victim = m.victim?.kind === 'player' ? m.victim.player : m.victimName ? world.players.get(m.victimName) : undefined
    const by = m.by?.kind === 'player' ? m.by.player : m.byName ? world.players.get(m.byName) : undefined
    if (!victim) continue
    const ours = victim.friendly
    // enemies killing enemies (a third party) are not our fight
    if (!ours && !by?.friendly) continue
    out.push({
      offsetMs: Math.round(m.t - world.battle.start),
      at: at(m.t),
      type: m.type,
      ours,
      victim: victim.name,
      victimGuild: victim.guild,
      by: by?.name ?? (m.byName || null),
      byGuild: by?.guild ?? '',
    })
  }
  return out
}

export function damageTimeline(world: World, bucketSeconds: number): BattleSummary['damageTimeline'] {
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
