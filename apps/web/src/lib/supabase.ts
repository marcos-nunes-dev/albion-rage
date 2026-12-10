// The site reads public data only (no login): battles, open sessions' reports. Protected reports are
// unlocked with the session's password, kept in an httpOnly cookie per session.

import type { BattleReport } from '@ang/analysis'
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

/**
 * What the site may know of a sent fight's session (session_public): when it was opened and whether it
 * has a password. Never who recorded it (the table is not readable by the public). null: no such session.
 */
export async function sessionPublic(sessionId: string): Promise<{ opened_at: string; protected: boolean } | null> {
  if (!isUuid(sessionId)) return null
  return must(
    await publicClient().rpc('session_public', { p_id: sessionId }).maybeSingle<{ opened_at: string; protected: boolean }>(),
    'Não foi possível ler a sessão',
  )
}

/** The report files are read on the server only (stored-reports.ts), loaded when needed. */
const storedReports = () => import('./stored-reports')

/** What a session's report row says without the report: whether there is one, and its version. */
interface ReportRow {
  report_stored: boolean | null
  generated_at: string | null
  analysis_version: string | null
  error: string | null
}

/**
 * Who may see a sent fight's report, decided before reading it: missing (no such session), locked
 * (protected, apps up to 0.8.x: no or wrong saved password), preparing (not analyzed yet), or open, with
 * the report's version (what a rendered page of it is kept by) and how to load it.
 */
export type SessionAccess =
  | { state: 'missing' | 'locked' | 'preparing' }
  | { state: 'open'; protected: boolean; version: string; load: () => Promise<BattleReport | null> }

/**
 * A public session's report row, by its id (session_report_row): the public never reads the reports table
 * itself, so no list of sessions comes out of it. null: none yet, or the session has a password.
 */
export async function sessionReportRowPublic(sessionId: string): Promise<ReportRow | null> {
  if (!isUuid(sessionId)) return null
  return must(
    await publicClient().rpc('session_report_row', { p_id: sessionId }).maybeSingle<ReportRow>(),
    'Não foi possível ler o relatório da sessão',
  )
}

const versionOf = (row: ReportRow) => `${row.generated_at}|${row.analysis_version ?? ''}`
/** A report there to show: in its file, or (older ones) analyzed without an error into the column. */
const hasReport = (row: ReportRow | null): row is ReportRow => !!row && (!!row.report_stored || (!!row.generated_at && !row.error))

export async function sessionAccess(sessionId: string): Promise<SessionAccess> {
  const session = await sessionPublic(sessionId)
  if (!session) return { state: 'missing' }
  const db = publicClient()
  if (!session.protected) {
    const row = await sessionReportRowPublic(sessionId)
    if (!hasReport(row)) return { state: 'preparing' }
    const version = versionOf(row)
    return {
      state: 'open',
      protected: false,
      version,
      load: async () =>
        row.report_stored
          ? (await storedReports()).sessionReportFile(sessionId, version)
          : ((must(
              await db.rpc('session_report_json', { p_id: sessionId }),
              'Não foi possível ler o relatório da sessão',
            ) as BattleReport | null) ?? null),
    }
  }
  const password = await savedPassword(sessionId)
  if (!password) return { state: 'locked' }
  const { data, error } = await db.rpc('unlock_report', { p_session: sessionId, p_password: password })
  const unlocked = (data as { report: unknown; ok: boolean }[] | null)?.[0]
  // too many wrong passwords: the form again (it says to wait); any other failure is the database's
  if (error && error.hint !== 'locked') throw new Error(`Não foi possível abrir o relatório da sessão: ${error.message}`)
  if (error || !unlocked?.ok) return { state: 'locked' }
  // right password: the row is read with the service key (the public can't read a protected session's);
  // analysis still running: "in preparation", not the password form again
  const stored = await storedReports()
  const row = await stored.sessionReportRow(sessionId)
  if (!hasReport(row) && !unlocked.report) return { state: 'preparing' }
  const version = row ? versionOf(row) : 'column'
  return {
    state: 'open',
    protected: true,
    version,
    load: async () => (unlocked.report as BattleReport | null) ?? (await stored.sessionReportFile(sessionId, version)),
  }
}
