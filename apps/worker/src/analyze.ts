// One session -> one report: downloads its recordings, re-validates them (parseSegment), runs the same
// analysis as the CLI with the session's callers and the saved corrections, and stores the report.

import { gunzipSync } from 'node:zlib'
import { parseSegment, type RecordingSegment } from '@ang/albion'
import { analyzeBattles, type CallerSetup, type Comp, parseCorrections } from '@ang/analysis'
import type { GameData } from '@ang/game-data'
import type { SupabaseClient } from '@supabase/supabase-js'

export interface SessionRow {
  id: string
  comp: string
  callers: CallerSetup[]
}

export interface AnalyzeOutcome {
  sessionId: string
  recordings: number
  battles: number
  rejected: number
  /** Files that could not be read at all (corrupt, not a segment): skipped. */
  badFiles: number
  error: string | null
}

export async function analyzeSession(
  db: SupabaseClient,
  gd: GameData,
  comps: Map<string, Comp>,
  sessionId: string,
): Promise<AnalyzeOutcome> {
  const outcome: AnalyzeOutcome = { sessionId, recordings: 0, battles: 0, rejected: 0, badFiles: 0, error: null }
  try {
    const { data: session, error } = await db.from('sessions').select('id, comp, callers').eq('id', sessionId).single<SessionRow>()
    if (error || !session) throw new Error(error?.message ?? 'sessão não encontrada')
    const { data: rows, error: listError } = await db.from('recordings').select('storage_path').eq('session_id', sessionId)
    if (listError) throw new Error(listError.message)

    const segments: RecordingSegment[] = []
    for (const { storage_path } of rows ?? []) {
      const { data: blob, error: downloadError } = await db.storage.from('recordings').download(storage_path)
      if (downloadError || !blob) throw new Error(`download ${storage_path}: ${downloadError?.message}`)
      try {
        const bytes = Buffer.from(await blob.arrayBuffer())
        const text = (bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes).toString('utf8')
        const { segment, rejected } = parseSegment(text, gd)
        outcome.rejected += rejected
        segments.push(segment)
      } catch {
        outcome.badFiles++
      }
    }
    outcome.recordings = segments.length
    if (!segments.length) throw new Error(`nenhuma gravação legível (${outcome.badFiles} arquivo(s) inválido(s))`)

    const comp = comps.get(session.comp) ?? [...comps.values()][0]
    if (!comp) throw new Error('nenhuma comp configurada')
    const { data: saved } = await db.from('reports').select('corrections').eq('session_id', sessionId).maybeSingle()
    const corrections = saved?.corrections ? safeCorrections(saved.corrections) : undefined
    const { report } = analyzeBattles(segments, gd, comp, { callers: session.callers, ...(corrections ? { corrections } : {}) })
    outcome.battles = report.battles.length

    const { error: saveError } = await db
      .from('reports')
      .upsert({ session_id: sessionId, report, recordings: segments.length, generated_at: new Date().toISOString(), error: null })
    if (saveError) throw new Error(saveError.message)
  } catch (error) {
    outcome.error = (error as Error).message
    await db.from('reports').upsert({ session_id: sessionId, error: outcome.error, generated_at: new Date().toISOString() })
  }
  return outcome
}

function safeCorrections(value: unknown) {
  try {
    return parseCorrections(value)
  } catch {
    return undefined
  }
}

/** Attaches orphan recordings, then (re)analyzes every session whose report is stale. */
export async function runOnce(db: SupabaseClient, gd: GameData, comps: Map<string, Comp>): Promise<AnalyzeOutcome[]> {
  await db.rpc('attach_orphan_recordings')
  const { data, error } = await db.rpc('sessions_to_analyze')
  if (error) throw new Error(error.message)
  const out: AnalyzeOutcome[] = []
  for (const { session_id } of (data ?? []) as { session_id: string }[]) out.push(await analyzeSession(db, gd, comps, session_id))
  return out
}
