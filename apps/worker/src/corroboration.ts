// Which of a battle's recordings make its report. The recordings of its sessions may hold more than one
// map instance (another visit to the map, or files that never were in the fight at all), and the times a
// file declares come from the recorder's PC. So the fight is the instance seen by the most distinct
// accounts (the server's own record of who uploaded); the overlap with the battle's span only breaks ties.
// A session none of whose files are in that instance stays out of the battle's report.

import type { RecordingSegment } from '@ang/albion'
import { segmentInstances } from '@ang/analysis'

/**
 * The index of the instance seen by the most distinct accounts; ties: the larger `overlap`, then the
 * first. -1 when there is none.
 */
export function pickInstance<S>(instances: S[][], accountOf: (s: S) => string, overlap: (group: S[]) => number): number {
  let best = -1
  let bestAccounts = -1
  let bestOverlap = Number.NEGATIVE_INFINITY
  for (const [i, group] of instances.entries()) {
    const accounts = new Set(group.map(accountOf)).size
    const o = overlap(group)
    if (accounts > bestAccounts || (accounts === bestAccounts && o > bestOverlap)) {
      best = i
      bestAccounts = accounts
      bestOverlap = o
    }
  }
  return best
}

/** A battle as the database places it. */
export interface BattlePlace {
  cluster: string | null
  start_at: string
  end_at: string
}

/** A fight this far outside the battle's span (recorder clocks) is not the battle's. */
const OUTSIDE_MS = 120_000

/**
 * The battle's recordings: the instance (segmentInstances, the analysis' own grouping) on the battle's map
 * and time seen by the most accounts, and the sessions that recorded it. `sources[i]` is `segments[i]`'s row.
 */
export function corroborated(
  segments: RecordingSegment[],
  sources: { session_id: string; user_id: string }[],
  battle: BattlePlace,
): { segments: RecordingSegment[]; sessions: Set<string>; accounts: number } {
  const row = new Map(segments.map((s, i) => [s, sources[i] as { session_id: string; user_id: string }]))
  const start = Date.parse(battle.start_at)
  const end = Date.parse(battle.end_at)
  const overlap = (group: RecordingSegment[]) =>
    Math.min(end, Math.max(...group.map((s) => s.meta.end))) - Math.max(start, Math.min(...group.map((s) => s.meta.start)))
  const cluster = (group: RecordingSegment[]) => group.find((s) => s.meta.cluster != null)?.meta.cluster ?? null
  const all = segmentInstances(segments)
  // on the battle's map (or one of them unknown) and at its time; none: any of them, as before
  const placed = all.filter((g) => {
    const c = cluster(g)
    return (battle.cluster == null || c == null || c === battle.cluster) && overlap(g) > -OUTSIDE_MS
  })
  const instances = placed.length ? placed : all
  const i = pickInstance(instances, (s) => row.get(s)?.user_id ?? '', overlap)
  const chosen = instances[i] ?? []
  return {
    segments: chosen,
    sessions: new Set(chosen.flatMap((s) => row.get(s)?.session_id ?? [])),
    accounts: new Set(chosen.map((s) => row.get(s)?.user_id)).size,
  }
}
