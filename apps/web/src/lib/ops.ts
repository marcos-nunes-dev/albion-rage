// Observability of the site (docs/observability.md): its server errors, the reports it renders, and a
// heartbeat (memory, CPU, the report cache, storage downloads) go to ops_runs through ops_report, with the service key: the
// anonymous budget is shared by anyone holding the public key, and only the site may report as 'web'.
// Reporting never breaks a page: a lost row is better than a failed request.

import { monitorEventLoopDelay } from 'node:perf_hooks'
import { storageReads } from './report-bytes'
import { serviceClientOrNull } from './service-client'
import { publicClient } from './supabase'

const VERSION = (process.env.RAILWAY_DEPLOYMENT_ID ?? '').slice(0, 8) || 'local'

export async function report(
  kind: string,
  ok: boolean,
  ref: string | null,
  detail: Record<string, unknown> = {},
  durationMs?: number,
): Promise<void> {
  try {
    await (serviceClientOrNull() ?? publicClient()).rpc('ops_report', {
      p_service: 'web',
      p_kind: kind,
      p_ok: ok,
      p_ref: ref,
      p_duration_ms: durationMs == null ? null : Math.round(durationMs),
      p_detail: detail,
      p_version: VERSION,
    })
  } catch {
    // reporting never breaks a page
  }
}

/**
 * Report pages served from the cache and rendered, since the last heartbeat. One object per process:
 * Next bundles instrumentation.ts and the routes apart, each with its own copy of this module.
 */
const shared = globalThis as typeof globalThis & { __angReportCache?: { hits: number; renders: number; bytes: number } }
shared.__angReportCache ??= { hits: 0, renders: 0, bytes: 0 }
export const reportCache = shared.__angReportCache

let started = false
/** Every few minutes: memory, CPU (as vCPUs used: the bill's unit) and the report cache. */
export function startHeartbeat(everyMs = 5 * 60_000): void {
  if (started) return
  started = true
  let lastCpu = process.cpuUsage()
  let lastAt = performance.now()
  // how long the server's only thread was held (a page rendered on it holds every other request): the "site
  // is slow" the numbers above never showed (2026-12-23)
  const lag = monitorEventLoopDelay({ resolution: 20 })
  lag.enable()
  setInterval(() => {
    const cpu = process.cpuUsage(lastCpu)
    const elapsed = performance.now() - lastAt
    lastCpu = process.cpuUsage()
    lastAt = performance.now()
    const m = process.memoryUsage()
    const detail = {
      rss_mb: Math.round(m.rss / 1e6),
      heap_mb: Math.round(m.heapUsed / 1e6),
      vcpu: Math.round(((cpu.user + cpu.system) / 1000 / elapsed) * 1000) / 1000,
      uptime_min: Math.round(process.uptime() / 60),
      report_hits: reportCache.hits,
      report_renders: reportCache.renders,
      report_cache_mb: Math.round(reportCache.bytes / 1e6),
      // the reports' files downloaded from storage (the free plan's egress) and the gzipped bytes kept (report-bytes.ts)
      storage_downloads: storageReads.downloads,
      storage_download_bytes: storageReads.bytes,
      storage_kept_mb: Math.round(storageReads.keptBytes / 1e6),
      loop_lag_p99_ms: Math.round(lag.percentile(99) / 1e6),
      loop_lag_max_ms: Math.round(lag.max / 1e6),
      // renders waiting for a slot right now (report-response.ts RENDER_SLOTS)
      render_queue: (globalThis as { __angHtml?: { slots: { waiting: unknown[] } } }).__angHtml?.slots.waiting.length ?? 0,
    }
    lag.reset()
    reportCache.hits = 0
    reportCache.renders = 0
    storageReads.downloads = 0
    storageReads.bytes = 0
    void report('heartbeat', true, null, detail)
  }, everyMs).unref()
}
