// Upload queue on disk: every saved segment gets `<file>.upload.json`; a segment is pending while it
// was saved after its last upload. Survives restarts and offline periods (retried on the next run).

import { existsSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { gunzip, gzip } from 'node:zlib'
import { LIGHT_EVENT_TYPES } from '@ang/albion'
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
  /** Given up on: refused for good, or failed too many times. */
  failed?: string
  /** Refused for good by the server (not allowed): its later versions are not sent either. */
  refused?: boolean
  /** Failed sends of this version of the file for another reason (too big, quota, server error). */
  attempts?: number
  /** Sent whole or light (the server's call for this fight, kept for the file's later versions). */
  mode?: 'full' | 'light'
}

/** The queue file beside each recording part. */
export const SUFFIX = '.upload.json'

/**
 * A sent fight's part (writeSessionParts: `<base>.sessao-<id8>-<from>.p<k>.ndjson.gz`), its window start
 * captured. A fight's start may be fractional (its margin cut from an estimated time: `…-1796697953277.778.p0`).
 */
export const PART_FILE = /\.sessao-[0-9a-f]{8}-(\d+(?:\.\d+)?)\.p\d+\.ndjson\.gz$/

export const readPending = (file: string): PendingUpload | null => {
  try {
    return JSON.parse(readFileSync(file + SUFFIX, 'utf8')) as PendingUpload
  } catch {
    return null
  }
}

/** Replaces a file in one step (temp + rename): a reader never sees it half-written. */
export function writeAtomic(file: string, data: string | Buffer): void {
  const temp = `${file}.tmp`
  writeFileSync(temp, data)
  renameSync(temp, file)
}

export const writePending = (file: string, p: PendingUpload) => writeAtomic(file + SUFFIX, JSON.stringify(p, null, 1))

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

const gunzipAsync = promisify(gunzip)
const gzipAsync = promisify(gzip)

/**
 * The file as sent: without the raw game messages. They stay in the file on this PC (to re-decode it
 * if a decoder is fixed later); the server only reads the decoded events, and the raw lines were more
 * than half of every file, of its upload, of the storage and of the analysis' memory.
 */
export async function withoutRaw(bytes: Buffer): Promise<Buffer> {
  const zipped = bytes[0] === 0x1f && bytes[1] === 0x8b
  const text = (zipped ? await gunzipAsync(bytes) : bytes).toString('utf8')
  const kept = text
    .split('\n')
    .filter((line) => !line.startsWith('{"r":'))
    .join('\n')
  return gzipAsync(Buffer.from(kept, 'utf8'))
}

/** The light copy sent by a recorder past a fight's first few: what only it has (lightSegment's events). */
export async function lightCopy(bytes: Buffer): Promise<Buffer> {
  const zipped = bytes[0] === 0x1f && bytes[1] === 0x8b
  const text = (zipped ? await gunzipAsync(bytes) : bytes).toString('utf8')
  const kept = text.split('\n').filter((line) => {
    if (line.startsWith('{"meta":')) return true
    if (!line.startsWith('{"e":')) return false
    try {
      return LIGHT_EVENT_TYPES.has((JSON.parse(line) as { e: { type: string } }).e.type)
    } catch {
      return false
    }
  })
  return gzipAsync(Buffer.from(`${kept.join('\n')}\n`, 'utf8'))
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
    /** Whole or light for a file's stretch of a fight (the server decides); absent: whole. */
    private readonly modeOf?: (p: PendingUpload) => Promise<'full' | 'light'>,
    /** Told of every failed send but the offline ones (observability). */
    private readonly onError?: (error: unknown, p: PendingUpload) => void,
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
          // the server's call, once per file: the first recorders of a fight send it whole, the others
          // what only they have (the whole file stays here); unknown (offline, old server): whole
          // only the server's own answer is kept for the file: a guess made offline is not, or a recorder
          // that should have sent light would send every later version whole
          let mode: 'full' | 'light' = p.mode ?? 'full'
          if (!p.mode && this.modeOf) {
            const answer = await this.modeOf(p).catch(() => null)
            if (answer) {
              mode = answer
              writePending(file, { ...(readPending(file) ?? p), mode })
            }
          }
          const bytes = readFileSync(file)
          await this.send({
            character: p.character,
            guild: p.guild,
            sessionId: p.sessionId,
            fileName: p.fileName,
            bytes: mode === 'light' ? await lightCopy(bytes) : await withoutRaw(bytes),
            server: p.server,
            cluster: p.cluster,
            start: p.start,
            end: p.end,
            meta: mode === 'light' ? { ...p.meta, light: true } : p.meta,
          })
        } catch (error) {
          const code = (error as { code?: string }).code
          lastError = (error as Error).message
          // deleted meanwhile ("Limpar tudo"): no queue file left behind for it, and nothing to report
          if (!existsSync(file)) continue
          if (code !== 'network' && code !== 'not_signed_in') this.onError?.(error, p)
          // refused for good: skip this file, keep sending the others
          if (code && PERMANENT.has(code)) {
            writePending(file, { ...(readPending(file) ?? p), failed: lastError, refused: true })
            continue
          }
          // offline / signed out: stop, everything is retried on the next run
          if (code === 'network' || code === 'not_signed_in') break
          // anything else (file too big, storage full, a server error) is this file's problem: retried on
          // the next runs, given up after a few, and never holds back the other files
          const attempts = (p.attempts ?? 0) + 1
          writePending(file, { ...(readPending(file) ?? p), attempts, ...(attempts >= MAX_ATTEMPTS ? { failed: lastError } : {}) })
          continue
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
const PERMANENT = new Set(['forbidden'])
/** Sends of one file version that fail for another reason before it is given up. */
const MAX_ATTEMPTS = 5
