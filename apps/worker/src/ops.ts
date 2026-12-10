// Observability (docs/observability.md): every job of the worker becomes a row of ops_runs (what, how
// long, how much memory, files, events, bytes, the error), a heartbeat every few minutes says how the
// process is doing (memory, CPU, event-loop lag), and once an hour ops_snapshot() keeps a picture of the
// whole system. Reporting never fails a job: a lost row is better than a lost analysis.

import { monitorEventLoopDelay } from 'node:perf_hooks'
import type { SupabaseClient } from '@supabase/supabase-js'

/** Which deploy wrote a row (Railway's deployment id; 'local' elsewhere). */
export const WORKER_VERSION = (process.env.RAILWAY_DEPLOYMENT_ID ?? '').slice(0, 8) || 'local'

/** Counters of the file reads (analyze.ts), summed per job. */
export const io = { downloads: 0, downloadedBytes: 0, cacheHits: 0, files: 0, lightened: 0, events: 0, overBudget: 0 }

const rssMb = () => Math.round(process.memoryUsage().rss / 1e6)

export async function record(
  db: SupabaseClient,
  row: { kind: string; ref?: string | null; ok: boolean; durationMs?: number; detail?: Record<string, unknown> },
): Promise<void> {
  try {
    await db.from('ops_runs').insert({
      service: 'worker',
      kind: row.kind,
      ref: row.ref ?? null,
      ok: row.ok,
      duration_ms: row.durationMs == null ? null : Math.round(row.durationMs),
      detail: row.detail ?? {},
      version: WORKER_VERSION,
    })
  } catch {
    // reporting never breaks the work
  }
}

/** How long ops_runs keeps its rows; the hourly ops_snapshots keep the long view. */
const OPS_RUNS_DAYS = 30
/** Rows the apps sent without signing in (anyone with the public key can send them): kept a week. */
const ANON_RUNS_DAYS = 7

/**
 * Deletes the ops_runs rows older than OPS_RUNS_DAYS (the table had no retention), and the apps'
 * anonymous rows older than ANON_RUNS_DAYS; how many went.
 */
export async function pruneOpsRuns(db: SupabaseClient): Promise<number> {
  const before = new Date(Date.now() - OPS_RUNS_DAYS * 86_400_000).toISOString()
  const { count, error } = await db.from('ops_runs').delete({ count: 'exact' }).lt('at', before)
  if (error) throw new Error(error.message)
  const anonBefore = new Date(Date.now() - ANON_RUNS_DAYS * 86_400_000).toISOString()
  const { count: anon, error: anonError } = await db
    .from('ops_runs')
    .delete({ count: 'exact' })
    .eq('service', 'app')
    .is('user_id', null)
    .lt('at', anonBefore)
  if (anonError) throw new Error(anonError.message)
  return (count ?? 0) + (anon ?? 0)
}

/**
 * Runs a job and records it: its duration, the memory after it, the files and bytes it read, and what
 * `describe` says of its result (ok, error, counts).
 */
export async function tracked<T>(
  db: SupabaseClient,
  kind: string,
  ref: string | null,
  job: () => Promise<T>,
  describe: (result: T) => { ok: boolean; detail?: Record<string, unknown> },
): Promise<T> {
  const before = { ...io }
  const started = performance.now()
  let result: T
  try {
    result = await job()
  } catch (error) {
    await record(db, {
      kind,
      ref,
      ok: false,
      durationMs: performance.now() - started,
      detail: { error: (error as Error).message, rss_mb: rssMb() },
    })
    throw error
  }
  const { ok, detail } = describe(result)
  const read = Object.fromEntries(
    Object.entries(io)
      .map(([k, v]) => [k, v - before[k as keyof typeof io]])
      .filter(([, v]) => v !== 0),
  )
  await record(db, { kind, ref, ok, durationMs: performance.now() - started, detail: { ...read, ...detail, rss_mb: rssMb() } })
  return result
}

const lag = monitorEventLoopDelay({ resolution: 20 })
lag.enable()
let lastCpu = process.cpuUsage()
let lastBeat = performance.now()

/** How the process is doing since the last heartbeat (CPU as vCPUs used on average: the bill's unit). */
export async function heartbeat(db: SupabaseClient, extra: Record<string, unknown> = {}): Promise<void> {
  const cpu = process.cpuUsage(lastCpu)
  const elapsedMs = performance.now() - lastBeat
  lastCpu = process.cpuUsage()
  lastBeat = performance.now()
  const m = process.memoryUsage()
  await record(db, {
    kind: 'heartbeat',
    ok: true,
    detail: {
      rss_mb: Math.round(m.rss / 1e6),
      heap_mb: Math.round(m.heapUsed / 1e6),
      vcpu: Math.round(((cpu.user + cpu.system) / 1000 / elapsedMs) * 1000) / 1000,
      loop_lag_p99_ms: Math.round(lag.percentile(99) / 1e6),
      loop_lag_max_ms: Math.round(lag.max / 1e6),
      uptime_min: Math.round(process.uptime() / 60),
      ...extra,
    },
  })
  lag.reset()
}

/** The hourly picture of the whole system (database and storage sizes, uploads, queues: ops_snapshot). */
export async function snapshot(db: SupabaseClient): Promise<void> {
  const started = performance.now()
  const { error } = await db.rpc('ops_snapshot')
  await record(db, { kind: 'snapshot', ok: !error, durationMs: performance.now() - started, detail: error ? { error: error.message } : {} })
}
