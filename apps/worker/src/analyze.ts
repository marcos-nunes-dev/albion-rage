// One session -> one report: downloads that session's recordings, re-validates them (parseSegment),
// runs the same analysis as the CLI with the session's comp, callers and defense callers, stores the
// report and links its fights to the public battles. The session report finds the battle and stays the
// private view of a protected session; the public report is the battle's (battle-report.ts), built from
// every open session of the fight together.

import { gunzipSync } from 'node:zlib'
import { parseSegment, type RecordingSegment } from '@ang/albion'
import {
  ANALYSIS_VERSION,
  analyzeBattles,
  type CallerSetup,
  type Comp,
  type DefenseCallerSetup,
  parseComp,
  parseCorrections,
} from '@ang/analysis'
import type { GameData } from '@ang/game-data'
import type { SupabaseClient } from '@supabase/supabase-js'
import { linkBattles } from './battles'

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
    const comp = sessionComp(session.comp_config) ?? comps.get(session.comp) ?? [...comps.values()][0]
    if (!comp) throw new Error('nenhuma comp configurada')
    const { data: saved } = await db.from('reports').select('corrections').eq('session_id', sessionId).maybeSingle()
    const corrections = saved?.corrections ? safeCorrections(saved.corrections) : undefined
    const { report } = analyzeBattles(segments, gd, comp, {
      callers: session.callers ?? [],
      defenseCallers: session.defense_callers ?? [],
      ...(corrections ? { corrections } : {}),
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
    })
    if (saveError) throw new Error(saveError.message)
    outcome.publicBattles = (await linkBattles(db, sessionId, report)).length
  } catch (error) {
    outcome.error = (error as Error).message
    // A download/network failure is retried on the next pass (generated_at untouched); a broken
    // session (no readable file, no comp) is marked so it is not re-analyzed until something changes.
    const transient = /^download |fetch failed|network|timeout|ECONN/i.test(outcome.error)
    if (!transient) {
      await db
        .from('reports')
        .upsert({ session_id: sessionId, error: outcome.error, generated_at: new Date().toISOString(), analysis_version: ANALYSIS_VERSION })
    }
  }
  return outcome
}

/** Downloads and re-validates the recordings of these sessions (a few files at a time; one bad file never sinks the rest). */
export async function loadSegments(
  db: SupabaseClient,
  gd: GameData,
  sessionIds: string[],
): Promise<{ segments: RecordingSegment[]; rejected: number; badFiles: number; lastUploadAt: string | null }> {
  const { data: rows, error } = await db.from('recordings').select('storage_path, uploaded_at').in('session_id', sessionIds)
  if (error) throw new Error(error.message)
  const files = await mapLimit(rows ?? [], DOWNLOADS_AT_ONCE, async ({ storage_path }) => {
    const { data: blob, error: downloadError } = await db.storage.from('recordings').download(storage_path)
    if (downloadError || !blob) throw new Error(`download ${storage_path}: ${downloadError?.message}`)
    return Buffer.from(await blob.arrayBuffer())
  })
  const segments: RecordingSegment[] = []
  let rejected = 0
  let badFiles = 0
  for (const bytes of files) {
    try {
      const text = (bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes).toString('utf8')
      const parsed = parseSegment(text, gd)
      rejected += parsed.rejected
      segments.push(parsed.segment)
    } catch {
      badFiles++
    }
  }
  // the newest upload analyzed, on the DATABASE clock (the worker's clock may differ by a few ms)
  const lastUploadAt = (rows ?? []).reduce<string | null>((max, r) => (max == null || r.uploaded_at > max ? r.uploaded_at : max), null)
  return { segments, rejected, badFiles, lastUploadAt }
}

export function sessionComp(value: unknown): Comp | null {
  if (!value) return null
  try {
    return parseComp(value)
  } catch {
    return null
  }
}

function safeCorrections(value: unknown) {
  try {
    return parseCorrections(value)
  } catch {
    return undefined
  }
}

/**
 * (Re)analyzes every session whose report is stale. Sessions go one at a time: two sessions of the same
 * fight analyzed together could both create its public battle.
 */
/** `only`: these sessions alone (tests share the local database with real sessions). */
export async function runOnce(db: SupabaseClient, gd: GameData, comps: Map<string, Comp>, only?: string[]): Promise<AnalyzeOutcome[]> {
  const { data, error } = await db.rpc('sessions_to_analyze', { p_version: ANALYSIS_VERSION })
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
