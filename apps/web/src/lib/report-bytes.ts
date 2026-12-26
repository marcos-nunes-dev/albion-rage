// The reports' files as downloaded (compressed bytes, gzip or brotli: @ang/server/reports), kept by their
// version: the parsed reports are kept a short while only (stored-reports.ts, tens of MB each), and every
// miss there downloaded the whole file again (the free plan's egress: a big fight's report is MBs
// compressed, read by every panel and by each multi-fight page twice). A version's file never changes once
// its row names it (report_at, the session's generated_at), so these bytes are good for as long as they
// are kept: a miss costs an inflate and a parse.

import type { SupabaseClient } from '@supabase/supabase-js'

/** Storage downloads and their bytes since the last heartbeat (lib/ops.ts), and the bytes kept now. */
export interface StorageReads {
  downloads: number
  bytes: number
  keptBytes: number
}

// one per process: Next bundles each route apart, each with its own copy of this module (lib/ops.ts)
const shared = globalThis as typeof globalThis & {
  __angReportBytes?: { files: Map<string, Uint8Array<ArrayBuffer>>; reads: StorageReads }
}
shared.__angReportBytes ??= { files: new Map(), reads: { downloads: 0, bytes: 0, keptBytes: 0 } }
const files = shared.__angReportBytes.files
export const storageReads = shared.__angReportBytes.reads

/** The most kept at once: a big fight's file is a few MB gzipped, so this is a lot of fights. */
export const KEPT_MAX_BYTES = 256 * 1024 * 1024

function keep(key: string, bytes: Uint8Array<ArrayBuffer>): void {
  if (bytes.byteLength > KEPT_MAX_BYTES) return
  forget(key)
  files.set(key, bytes)
  storageReads.keptBytes += bytes.byteLength
  // least recently read first (a read moves its file to the end)
  for (const [k] of files) {
    if (storageReads.keptBytes <= KEPT_MAX_BYTES) break
    forget(k)
  }
}

function forget(key: string): void {
  const old = files.get(key)
  if (!old) return
  files.delete(key)
  storageReads.keptBytes -= old.byteLength
}

/**
 * `db` whose report downloads go through the kept bytes of `version` (the row's version of the report):
 * for readReportFile (@ang/server/reports), which still decides what a missing file or a failure is.
 * Only what downloaded is kept; a missing file or an error is asked again next time.
 */
export function versionedStorage(db: SupabaseClient, version: string): SupabaseClient {
  return {
    storage: {
      from: (bucket: string) => ({
        download: async (path: string) => {
          const key = `${bucket}/${path}|${version}`
          const kept = files.get(key)
          if (kept) {
            files.delete(key)
            files.set(key, kept)
            return { data: new Blob([kept]), error: null }
          }
          const got = await db.storage.from(bucket).download(path)
          if (got.error || !got.data) return got
          const bytes = new Uint8Array(await got.data.arrayBuffer())
          storageReads.downloads += 1
          storageReads.bytes += bytes.byteLength
          keep(key, bytes)
          return { data: new Blob([bytes]), error: null }
        },
      }),
    },
  } as unknown as SupabaseClient
}
