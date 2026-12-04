// The site reads public data only (no login): battles, open sessions' reports. Protected reports are
// unlocked with the session's password, kept in an httpOnly cookie per session.

import { createClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './env'

const newClient = () => createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } })
let client: ReturnType<typeof newClient> | null = null
/** One client for the whole server: it holds no user (anon key, no session), and each page built several. */
export function publicClient() {
  // a deploy without the key fails here with the reason, not later with an opaque auth error
  if (!SUPABASE_ANON_KEY && process.env.NODE_ENV === 'production') throw new Error('NEXT_PUBLIC_SUPABASE_ANON_KEY não configurada')
  client ??= newClient()
  return client
}

const cookieName = (sessionId: string) => `ang-pw-${sessionId}`

export async function savedPassword(sessionId: string): Promise<string | null> {
  return (await cookies()).get(cookieName(sessionId))?.value ?? null
}

export async function rememberPassword(sessionId: string, password: string): Promise<void> {
  ;(await cookies()).set(cookieName(sessionId), password, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  })
}

export async function forgetPassword(sessionId: string): Promise<void> {
  ;(await cookies()).delete(cookieName(sessionId))
}

/** The report of a session: public ones directly, protected ones with the saved password. */
/** The report files are read on the server only (stored-reports.ts), loaded when needed. */
const sessionReportFile = async (id: string) => (await import('./stored-reports')).sessionReportFile(id)

export async function sessionReport(sessionId: string): Promise<{ report: unknown; canDelete: boolean; locked: boolean } | null> {
  const db = publicClient()
  const { data: session } = await db.from('sessions').select('protected').eq('id', sessionId).maybeSingle()
  if (!session) return null
  if (!session.protected) {
    const { data } = await db.from('reports').select('report_stored').eq('session_id', sessionId).maybeSingle()
    if (!data) return null
    const report = data.report_stored
      ? await sessionReportFile(sessionId)
      : (await db.from('reports').select('report').eq('session_id', sessionId).maybeSingle()).data?.report
    return report ? { report, canDelete: false, locked: false } : null
  }
  const password = await savedPassword(sessionId)
  if (!password) return { report: null, canDelete: false, locked: true }
  const { data, error } = await db.rpc('unlock_report', { p_session: sessionId, p_password: password })
  const row = (data as { report: unknown; can_delete: boolean; ok: boolean }[] | null)?.[0]
  if (error || !row?.ok) return { report: null, canDelete: false, locked: true }
  // right password: the report (its file, for the newer ones); analysis still running: "in
  // preparation", not the password form again
  const report = row.report ?? (await sessionReportFile(sessionId))
  return report ? { report, canDelete: row.can_delete, locked: false } : null
}
