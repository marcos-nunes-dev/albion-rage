// Upload queue on disk: every saved segment gets `<file>.upload.json`; a segment is pending while it
// was saved after its last upload. Survives restarts and offline periods (retried on the next run).

import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { UploadInput } from '@ang/server'

export interface PendingUpload {
  fileName: string
  character: string
  guild: string
  sessionId: string
  server: string | null
  cluster: string | null
  start: number
  end: number
  meta: Record<string, unknown>
  savedAt: number
  uploadedAt: number | null
  /** The server refused this file for good (removed from the session, session deleted…): not retried. */
  failed?: string
}

const SUFFIX = '.upload.json'

export const readPending = (file: string): PendingUpload | null => {
  try {
    return JSON.parse(readFileSync(file + SUFFIX, 'utf8')) as PendingUpload
  } catch {
    return null
  }
}

export const writePending = (file: string, p: PendingUpload) => writeFileSync(file + SUFFIX, JSON.stringify(p, null, 1))

/** Segment files still to upload under `baseDir` (one level of day folders). */
export function pendingUploads(baseDir: string): string[] {
  if (!existsSync(baseDir)) return []
  const out: string[] = []
  for (const day of readdirSync(baseDir)) {
    const dir = join(baseDir, day)
    if (!statSync(dir).isDirectory()) continue
    for (const f of readdirSync(dir)) {
      if (!f.endsWith(SUFFIX)) continue
      const file = join(dir, f.slice(0, -SUFFIX.length))
      const p = readPending(file)
      if (p?.sessionId && !p.failed && existsSync(file) && (p.uploadedAt == null || p.uploadedAt < p.savedAt)) out.push(file)
    }
  }
  return out.sort()
}

export interface UploadStatus {
  pending: number
  uploading: boolean
  lastUploadAt: number | null
  error: string | null
}

export class Uploader {
  status: UploadStatus = { pending: 0, uploading: false, lastUploadAt: null, error: null }
  private running: Promise<void> | null = null

  constructor(
    private readonly baseDir: string,
    private readonly send: (u: Omit<UploadInput, 'userId'>) => Promise<unknown>,
    private readonly onChange: () => void,
  ) {
    this.refresh()
  }

  refresh(): void {
    this.status.pending = pendingUploads(this.baseDir).length
  }

  /** Uploads everything pending, one file at a time; concurrent calls share the same run. */
  run(): Promise<void> {
    this.running ??= this.loop().finally(() => {
      this.running = null
    })
    return this.running
  }

  private async loop(): Promise<void> {
    this.status.uploading = true
    this.onChange()
    let lastError: string | null = null
    try {
      for (const file of pendingUploads(this.baseDir)) {
        const p = readPending(file)
        if (!p) continue
        const startedAt = Date.now()
        try {
          await this.send({
            character: p.character,
            guild: p.guild,
            sessionId: p.sessionId,
            fileName: p.fileName,
            bytes: readFileSync(file),
            server: p.server,
            cluster: p.cluster,
            start: p.start,
            end: p.end,
            meta: p.meta,
          })
        } catch (error) {
          const code = (error as { code?: string }).code
          lastError = (error as Error).message
          // refused for good: skip this file, keep sending the others
          if (code && PERMANENT.has(code)) {
            writePending(file, { ...(readPending(file) ?? p), failed: lastError })
            continue
          }
          // offline / server down / signed out: stop, retry on the next run
          break
        }
        // The file may have been re-saved meanwhile: keep it pending then.
        const now = readPending(file) ?? p
        writePending(file, { ...now, uploadedAt: startedAt })
        this.status.lastUploadAt = Date.now()
      }
      this.status.error = lastError
    } finally {
      this.status.uploading = false
      this.refresh()
      this.onChange()
    }
  }
}

/** Server answers that will not change by retrying the same file. */
const PERMANENT = new Set(['forbidden', 'removed', 'closed', 'bad_code'])
