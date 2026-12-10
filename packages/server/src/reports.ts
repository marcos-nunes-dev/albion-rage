// Reports live in storage, gzipped (bucket `reports`, private): reports/sessions/<id>.json.gz and
// reports/battles/<id>.json.gz, ~8x smaller than as jsonb in the database. Who may read one is decided
// by the database first (open session, password, deleted); then the worker or the site's server reads
// the file with the service key. Older reports may still be in the database column (report_stored false).

import { promisify } from 'node:util'
import { gunzip, gzip } from 'node:zlib'
import type { SupabaseClient } from '@supabase/supabase-js'

const BUCKET = 'reports'
const gzipAsync = promisify(gzip)
const gunzipAsync = promisify(gunzip)

export type ReportKind = 'sessions' | 'battles'

export const reportPath = (kind: ReportKind, id: string) => `${kind}/${id}.json.gz`

/** Writes a report's file (replacing the previous one); throws when it could not be stored. */
export async function saveReportFile(db: SupabaseClient, kind: ReportKind, id: string, report: unknown): Promise<number> {
  const bytes = await gzipAsync(Buffer.from(JSON.stringify(report), 'utf8'))
  const { error } = await db.storage.from(BUCKET).upload(reportPath(kind, id), bytes, { contentType: 'application/gzip', upsert: true })
  // an upload that failed is tried again on the next pass (apps/worker/src/errors.ts)
  if (error) throw new Error(`falha ao gravar o relatório no armazenamento: ${error.message}`)
  return bytes.length
}

/** A report's file, read and parsed; null when there is none. Other failures throw (retried by the caller). */
export async function readReportFile<T>(db: SupabaseClient, kind: ReportKind, id: string): Promise<T | null> {
  const { data, error } = await db.storage.from(BUCKET).download(reportPath(kind, id))
  if (error || !data) {
    const status = Number(
      (error as { status?: number; statusCode?: string | number } | null)?.status ?? (error as { statusCode?: string } | null)?.statusCode,
    )
    if (status === 404 || status === 400 || /not.?found|does not exist/i.test(error?.message ?? '')) return null
    throw new Error(`relatório no armazenamento: ${error?.message ?? 'vazio'}`)
  }
  return JSON.parse((await gunzipAsync(Buffer.from(await data.arrayBuffer()))).toString('utf8')) as T
}

/** The report of a row: its file when stored there, else the database column (older reports). */
export async function rowReport<T>(
  db: SupabaseClient,
  kind: ReportKind,
  id: string,
  row: { report?: unknown; report_stored?: boolean | null } | null,
): Promise<T | null> {
  if (row?.report_stored) return (await readReportFile<T>(db, kind, id)) ?? (row.report as T | null) ?? null
  return (row?.report as T | null) ?? null
}
