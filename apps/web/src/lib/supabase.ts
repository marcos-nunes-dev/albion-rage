// The site reads public data only (no login): battles, open sessions' reports. Protected reports are
// unlocked with the session's password, kept in an httpOnly cookie per session.

import { createClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import { must } from './db'
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './env'
import { isUuid } from './links'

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

async function savedPassword(sessionId: string): Promise<string | null> {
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

/** The report files are read on the server only (stored-reports.ts), loaded when needed. */
const sessionReportFile = async (id: string) => (await import('./stored-reports')).sessionReportFile(id)

/** The report of a sent fight: public ones directly, protected ones (apps up to 0.8.x) with the saved password. */
export async function sessionReport(sessionId: string): Promise<{ report: unknown; locked: boolean } | null> {
  if (!isUuid(sessionId)) return null
  const db = publicClient()
  const session = must(await db.from('sessions').select('protected').eq('id', sessionId).maybeSingle(), 'Não foi possível ler a sessão')
  if (!session) return null
  if (!session.protected) {
    const data = must(
      await db.from('reports').select('report_stored').eq('session_id', sessionId).maybeSingle(),
      'Não foi possível ler o relatório da sessão',
    )
    if (!data) return null
    const report = data.report_stored
      ? await sessionReportFile(sessionId)
      : must(
          await db.from('reports').select('report').eq('session_id', sessionId).maybeSingle(),
          'Não foi possível ler o relatório da sessão',
        )?.report
    return report ? { report, locked: false } : null
  }
  const password = await savedPassword(sessionId)
  if (!password) return { report: null, locked: true }
  const { data, error } = await db.rpc('unlock_report', { p_session: sessionId, p_password: password })
  const row = (data as { report: unknown; ok: boolean }[] | null)?.[0]
  // too many wrong passwords: the form again (it says to wait); any other failure is the database's
  if (error && error.hint !== 'locked') throw new Error(`Não foi possível abrir o relatório da sessão: ${error.message}`)
  if (error || !row?.ok) return { report: null, locked: true }
  // right password: the report (its file, for the newer ones); analysis still running: "in
  // preparation", not the password form again
  const report = row.report ?? (await sessionReportFile(sessionId))
  return report ? { report, locked: false } : null
}
