// Reports live in storage, compressed (bucket `reports`, private): reports/sessions/<id>.json.gz and
// reports/battles/<id>.json.gz, ~8x smaller than as jsonb in the database. Who may read one is decided
// by the database first (open session, password, deleted); then the worker or the site's server reads
// the file with the service key. The old database columns are always empty since 2026-12-02 (kept, unread).
//
// A file's content is gzip or brotli, told apart by its first bytes (gzip starts 0x1f 0x8b; brotli has no
// magic, so anything else is read as brotli). The files written before brotli stay gzip for good (never
// migrated, never deleted), so the reader takes both; the name stays `.json.gz` so every path and row that
// names a file keeps working. Either way the inflated size is capped (MAX_REPORT_INFLATED_BYTES): a forged
// or broken file can not become a decompression bomb in the worker or the site.

import { promisify } from 'node:util'
import { brotliDecompress, gunzip, gzip } from 'node:zlib'
import type { SupabaseClient } from '@supabase/supabase-js'

const BUCKET = 'reports'
const gzipAsync = promisify(gzip)
const gunzipAsync = promisify(gunzip)
const brotliDecompressAsync = promisify(brotliDecompress)

/**
 * A report's file inflated past this is refused (reports are tens of MB as JSON at most; a string this
 * size still fits V8's limit, ~512 MB). Same cap for gzip and brotli.
 */
export const MAX_REPORT_INFLATED_BYTES = 256 * 1024 * 1024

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

/** A stored report's bytes inflated (gzip or brotli, by content), at most MAX_REPORT_INFLATED_BYTES. */
export async function inflateReportBytes(bytes: Uint8Array, maxOutputLength = MAX_REPORT_INFLATED_BYTES): Promise<Buffer> {
  const gzipped = bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b
  return gzipped ? gunzipAsync(bytes, { maxOutputLength }) : brotliDecompressAsync(bytes, { maxOutputLength })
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
  return JSON.parse((await inflateReportBytes(new Uint8Array(await data.arrayBuffer()))).toString('utf8')) as T
}
