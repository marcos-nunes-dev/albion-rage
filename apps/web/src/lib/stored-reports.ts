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
  const { data } = await publicClient().from('battles').select('report_stored, sides').eq('id', id).maybeSingle()
  if (!data) return null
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
