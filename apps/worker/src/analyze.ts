// One session -> one report: downloads that session's recordings, re-validates them (parseSegment),
// runs the same analysis as the CLI with the session's comp, callers and defense callers, stores the
// report and links its fights to the public battles. The session report finds the battle and stays the
// private view of a protected session; the public report is the battle's (battle-report.ts), built from
// every open session of the fight together.

import { gunzipSync } from 'node:zlib'
import { parseSegment, type RecordingSegment } from '@ang/albion'
import { ANALYSIS_VERSION, analyzeBattles, type CallerSetup, type Comp, type DefenseCallerSetup, parseComp } from '@ang/analysis'
import type { GameData } from '@ang/game-data'
import type { SupabaseClient } from '@supabase/supabase-js'
import { linkBattles } from './battles'
import { compFor } from './comps'

export interface SessionRow {
  id: string
  comp: string
  comp_config: unknown | null
  callers: CallerSetup[]
  defense_callers: DefenseCallerSetup[]
  /** Last change of callers/defense callers (database clock). */
  roles_at: string | null
}

export interface AnalyzeOutcome {
  sessionId: string
  recordings: number
  battles: number
  rejected: number
  /** Files that could not be read at all (corrupt, not a segment): skipped. */
  badFiles: number
  /** Public battles this session's fights were linked to. */
  publicBattles: number
  error: string | null
}

export async function analyzeSession(
  db: SupabaseClient,
  gd: GameData,
  comps: Map<string, Comp>,
  sessionId: string,
): Promise<AnalyzeOutcome> {
  const outcome: AnalyzeOutcome = { sessionId, recordings: 0, battles: 0, rejected: 0, badFiles: 0, publicBattles: 0, error: null }
  // counted before analyzing: a session that crashes the worker (memory, time) is not retried forever
  await db.rpc('begin_analysis', { p_session: sessionId })
  try {
    const { data: session, error } = await db
      .from('sessions')
      .select('id, comp, comp_config, callers, defense_callers, roles_at')
      .eq('id', sessionId)
      .single<SessionRow>()
    if (error || !session) throw new Error(error?.message ?? 'sessão não encontrada')
    const { segments, rejected, badFiles, lastUploadAt } = await loadSegments(db, gd, [sessionId])
    outcome.rejected = rejected
    outcome.badFiles = badFiles
    outcome.recordings = segments.length
    if (!segments.length) throw new Error(`nenhuma gravação legível (${outcome.badFiles} arquivo(s) inválido(s))`)

    // The caller's own comp travels with the session; the bundled ones are the fallback.
    const comp = compFor(comps, session.comp, sessionComp(session.comp_config))
    if (!comp) throw new Error('nenhuma comp configurada')
    const { report } = analyzeBattles(segments, gd, comp, {
      callers: session.callers ?? [],
      defenseCallers: session.defense_callers ?? [],
    })
    outcome.battles = report.battles.length

    const { error: saveError } = await db.from('reports').upsert({
      session_id: sessionId,
      report,
      recordings: segments.length,
      // "fresh up to this upload / role change": compared with uploaded_at and roles_at (database clock)
      generated_at: latest(lastUploadAt, session.roles_at) ?? new Date().toISOString(),
      analysis_version: ANALYSIS_VERSION,
      error: null,
      attempts: 0,
    })
    if (saveError) throw new Error(saveError.message)
    outcome.publicBattles = (await linkBattles(db, sessionId, report)).length
  } catch (error) {
    outcome.error = (error as Error).message
    // A download/network failure is retried on the next pass (generated_at untouched); a broken
    // session (no readable file, no comp) is marked so it is not re-analyzed until something changes.
    const transient = /^download |fetch failed|network|timeout|ECONN/i.test(outcome.error)
    if (!transient) {
      await db.from('reports').upsert({
        session_id: sessionId,
        error: outcome.error,
        generated_at: new Date().toISOString(),
        analysis_version: ANALYSIS_VERSION,
        attempts: 0,
      })
    }
  }
  return outcome
}

/** A recording inflated past this is refused (hours of ZvZ are well under it). */
const MAX_INFLATED_BYTES = 400 * 1024 * 1024
/** Rows per page when listing recordings (the API returns at most 1000 per request). */
const PAGE = 1000
/** Downloaded files kept in memory, by path + upload time: a session's files are read again for its battles. */
const CACHE_BYTES = 256 * 1024 * 1024
const cache = new Map<string, Buffer>()
let cachedBytes = 0
function remember(key: string, bytes: Buffer): void {
  cache.set(key, bytes)
  cachedBytes += bytes.length
  for (const [k, v] of cache) {
    if (cachedBytes <= CACHE_BYTES) break
    cache.delete(k)
    cachedBytes -= v.length
  }
}

/** A storage error that will not go away by retrying (the file is gone or refused). */
function permanent(error: { message?: string; status?: number; statusCode?: string | number } | null): boolean {
  const status = Number(error?.status ?? error?.statusCode)
  if (status >= 400 && status < 500 && status !== 408 && status !== 429) return true
  return /not.?found|does not exist|invalid/i.test(error?.message ?? '')
}

/** One file: from the cache, else downloaded (network errors retried with backoff); null = gone for good. */
async function download(db: SupabaseClient, path: string, uploadedAt: string): Promise<Buffer | null> {
  const key = `${path}|${uploadedAt}`
  const hit = cache.get(key)
  if (hit) {
    cache.delete(key)
    cache.set(key, hit)
    return hit
  }
  for (let attempt = 0; ; attempt++) {
    const { data: blob, error } = await db.storage.from('recordings').download(path)
    if (blob && !error) {
      const bytes = Buffer.from(await blob.arrayBuffer())
      remember(key, bytes)
      return bytes
    }
    if (permanent(error as never)) return null
    if (attempt >= 2) throw new Error(`download ${path}: ${error?.message}`)
    await new Promise((r) => setTimeout(r, 1000 * 3 ** attempt))
  }
}

/**
 * Downloads and re-validates the recordings of these sessions (a few files at a time). A file that is
 * gone or unreadable is counted and skipped; only a network failure that outlasts the retries fails
 * the run (retried on the next pass).
 */
export async function loadSegments(
  db: SupabaseClient,
  gd: GameData,
  sessionIds: string[],
  /** Only the recordings of one fight: its map (or none known) and time, with a margin. */
  fight?: { cluster: string | null; from: string; to: string },
): Promise<{ segments: RecordingSegment[]; rejected: number; badFiles: number; lastUploadAt: string | null }> {
  const rows: {
    storage_path: string
    uploaded_at: string
    session_id: string
    user_id: string
    cluster: string | null
    start_at: string
    end_at: string
  }[] = []
  for (let from = 0; ; from += PAGE) {
    let query = db
      .from('recordings')
      .select('storage_path, uploaded_at, session_id, user_id, cluster, start_at, end_at')
      .in('session_id', sessionIds)
    if (fight) {
      query = query.lte('start_at', fight.to).gte('end_at', fight.from)
      if (fight.cluster != null) query = query.or(`cluster.eq.${fight.cluster},cluster.is.null`)
    }
    const { data, error } = await query.order('storage_path').range(from, from + PAGE - 1)
    if (error) throw new Error(error.message)
    rows.push(...(data ?? []))
    if ((data ?? []).length < PAGE) break
  }
  // The same stretch uploaded twice by one account under another name (apps before 0.5.0 renamed and
  // re-sent every part when the player switched characters): the first upload is kept, it carries
  // the character that really recorded it.
  const byStretch = new Map<string, (typeof rows)[number]>()
  for (const r of [...rows].sort((a, b) => (a.uploaded_at < b.uploaded_at ? -1 : 1))) {
    const key = `${r.session_id}|${r.user_id}|${r.cluster}|${r.start_at}|${r.end_at}`
    if (!byStretch.has(key)) byStretch.set(key, r)
  }
  const unique = [...byStretch.values()]
  // a row points only into its own session/user folder (the database checks it too)
  const files = await mapLimit(unique, DOWNLOADS_AT_ONCE, ({ storage_path, uploaded_at, session_id, user_id }) =>
    storage_path.startsWith(`${session_id}/${user_id}/`) ? download(db, storage_path, uploaded_at) : Promise.resolve(null),
  )
  const segments: RecordingSegment[] = []
  let rejected = 0
  let badFiles = 0
  for (const bytes of files) {
    if (!bytes) {
      badFiles++
      continue
    }
    try {
      // a file that inflates past any real recording is refused (a "gzip bomb" would take the worker down)
      const text = (bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes, { maxOutputLength: MAX_INFLATED_BYTES }) : bytes).toString(
        'utf8',
      )
      const parsed = parseSegment(text, gd)
      rejected += parsed.rejected
      segments.push(parsed.segment)
    } catch {
      badFiles++
    }
  }
  // the newest upload analyzed, on the DATABASE clock (the worker's clock may differ by a few ms)
  const lastUploadAt = rows.reduce<string | null>((max, r) => (max == null || r.uploaded_at > max ? r.uploaded_at : max), null)
  fillServers(segments)
  return { segments, rejected, badFiles, lastUploadAt }
}

/**
 * The game server comes once, when the recorder enters a map: a part saved later in the same map has
 * none. It is the same server as the recorder's other parts in that map (the closest in time), and
 * without it the fight could not be matched with the battle it already is (nor the killboard region).
 */
export function fillServers(segments: RecordingSegment[]): void {
  for (const s of segments) {
    if (s.meta.server != null || s.meta.cluster == null) continue
    const who = s.meta.recorder?.name
    const same = segments.filter(
      (o) => o !== s && o.meta.server != null && o.meta.cluster === s.meta.cluster && o.meta.recorder?.name === who,
    )
    const gap = (o: RecordingSegment) => Math.min(Math.abs(o.meta.end - s.meta.start), Math.abs(s.meta.end - o.meta.start))
    const near = same.sort((a, b) => gap(a) - gap(b))[0]
    if (near && gap(near) <= SAME_MAP_GAP_MS) s.meta.server = near.meta.server
  }
}

/** Parts of the same map this close in time are the same visit (the recorder never left). */
const SAME_MAP_GAP_MS = 60 * 60_000

export function sessionComp(value: unknown): Comp | null {
  if (!value) return null
  try {
    return parseComp(value)
  } catch {
    return null
  }
}

/**
 * (Re)analyzes every session whose report is stale. Sessions go one at a time: two sessions of the same
 * fight analyzed together could both create its public battle.
 */
/** `only`: these sessions alone (tests share the local database with real sessions). */
export async function runOnce(db: SupabaseClient, gd: GameData, comps: Map<string, Comp>, only?: string[]): Promise<AnalyzeOutcome[]> {
  // uploads still landing wait 30 s (one analysis per burst); `only` (tests) analyzes at once
  const { data, error } = await db.rpc('sessions_to_analyze', { p_version: ANALYSIS_VERSION, p_quiet: only ? '0 seconds' : '30 seconds' })
  if (error) throw new Error(error.message)
  const out: AnalyzeOutcome[] = []
  for (const { session_id } of (data ?? []) as { session_id: string }[]) {
    if (!only || only.includes(session_id)) out.push(await analyzeSession(db, gd, comps, session_id))
  }
  return out
}

/**
 * The later of two database timestamps, returned verbatim: re-formatting would drop the microseconds
 * and leave generated_at a hair before roles_at, re-analyzing forever.
 */
export function latest(a: string | null, b: string | null): string | null {
  if (a == null || b == null) return a ?? b
  const [ta, tb] = [Date.parse(a), Date.parse(b)]
  if (ta !== tb) return ta > tb ? a : b
  return a > b ? a : b
}

const DOWNLOADS_AT_ONCE = 6

/** Like Promise.all over items, with at most `limit` tasks running (results keep the input order). */
export async function mapLimit<T, R>(items: T[], limit: number, task: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length)
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const i = next++
      out[i] = await task(items[i] as T)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return out
}
