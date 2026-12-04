// The reports' files (storage, private bucket): read only on the server, with the service key, and
// only after the database said the reader may see them (battles are public; a session's report is
// public when the session is open, else unlocked by its password). Never imported by a client file.

import 'server-only'
import type { BattleReport } from '@ang/analysis'
import { readReportFile } from '@ang/server/reports'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { SUPABASE_URL } from './env'
import { pickSide, sideFileId, sidesOf } from './sides'
import { publicClient } from './supabase'

let service: SupabaseClient | null = null
function serviceClient(): SupabaseClient {
  const key = process.env.ANG_SUPABASE_SERVICE_KEY
  if (!key) throw new Error('ANG_SUPABASE_SERVICE_KEY não configurada no servidor do site')
  service ??= createClient(SUPABASE_URL, key, { auth: { persistSession: false } })
  return service
}

/**
 * A battle's report: its file when stored there, else the database column (older reports). Several
 * sides recorded: the reading of the side ?lado names (sides.ts), the default side's otherwise.
 */
export async function battleReport(id: string, lado?: string | null): Promise<BattleReport | null> {
  const { data } = await publicClient().from('battles').select('report_stored, sides, report_at').eq('id', id).maybeSingle()
  if (!data) return null
  const key = `${id}|${lado ?? ''}|${data.report_at}`
  const kept = recent.get(key)
  if (kept && Date.now() - kept.at < RECENT_MS) return kept.report
  const report = readBattleReport(id, lado, data)
  recent.set(key, { at: Date.now(), report })
  for (const [k, v] of recent) if (recent.size > RECENT_MAX || Date.now() - v.at >= RECENT_MS) recent.delete(k)
  // a failed read is not kept
  report.then((r) => r ?? recent.delete(key)).catch(() => recent.delete(key))
  return report
}

/**
 * The last reports read, parsed, for a short while: a report's page asks for its panels (each fight's
 * phases and events) right after the page, and each of those downloaded and parsed the whole file again.
 * A few only: a big fight's report is tens of MB once parsed. Includes reads in progress.
 */
const recent = new Map<string, { at: number; report: Promise<BattleReport | null> }>()
const RECENT_MAX = 4
const RECENT_MS = 2 * 60_000

async function readBattleReport(
  id: string,
  lado: string | null | undefined,
  data: { report_stored: boolean | null; sides: unknown },
): Promise<BattleReport | null> {
  if (data.report_stored) {
    const sides = sidesOf(data.sides)
    const file = sideFileId(id, sides, pickSide(sides, lado))
    // a side's file not there (a rebuild in progress): the default side's, which names its side
    const report =
      (await readReportFile<BattleReport>(serviceClient(), 'battles', file)) ??
      (file !== id ? await readReportFile<BattleReport>(serviceClient(), 'battles', id) : null)
    if (report) return report
  }
  const { data: old } = await publicClient().from('battles').select('report').eq('id', id).maybeSingle()
  return (old?.report as BattleReport | null) ?? null
}

/** A session's report file, for a reader the database already let in (open session, or unlocked). */
export async function sessionReportFile(id: string): Promise<BattleReport | null> {
  return readReportFile<BattleReport>(serviceClient(), 'sessions', id)
}
