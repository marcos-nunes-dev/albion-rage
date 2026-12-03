// How long this PC keeps its recordings. The app records all the time (recorder.ts): without cleaning,
// a player's folder grows by ~100 MB a day. Day folders older than the player's choice (Gravações page,
// default 7 days: the most the server accepts for a fight sent after the fact) are emptied, except for
// what still waits to go up (never lost before its upload). The raw capture journals (captura-*.pcap,
// most of the space) are only for debugging: kept RAW_DAYS at most. 0 days = never clean.

import { existsSync, readdirSync, rmdirSync, statSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { readPending } from './uploads'

/** Choices offered on the Gravações page (0 = never). */
export const KEEP_DAYS_OPTIONS = [1, 3, 7, 14, 30, 0] as const
export const DEFAULT_KEEP_DAYS = 7
/** The raw capture journal of a run: debugging only, the biggest file of a day. */
export const RAW_DAYS = 2

const DAY = /^\d{4}-\d{2}-\d{2}$/
const SUFFIX = '.upload.json'

/** A session part still to send (same rule as the upload queue: pendingUploads). */
function waitsForUpload(file: string): boolean {
  const p = readPending(file)
  return !!p?.sessionId && !p.failed && (p.uploadedAt == null || p.uploadedAt < p.savedAt)
}

/** Days between a day folder's date and now (folders are named by the run's UTC date). */
const ageDays = (day: string, now: number) => (now - Date.parse(`${day}T00:00:00Z`)) / 86_400_000

export interface CleanResult {
  files: number
  bytes: number
}

/**
 * Removes what is older than `keepDays` (and raw journals older than RAW_DAYS), never a file waiting
 * for its upload nor anything of the run being recorded (`currentFolder`).
 */
export function cleanRecordings(baseDir: string, keepDays: number, o: { now?: number; currentFolder?: string | null } = {}): CleanResult {
  const now = o.now ?? Date.now()
  const out: CleanResult = { files: 0, bytes: 0 }
  if (keepDays <= 0 || !existsSync(baseDir)) return out
  for (const day of readdirSync(baseDir)) {
    const dir = join(baseDir, day)
    if (!DAY.test(day) || dir === o.currentFolder || !statSync(dir).isDirectory()) continue
    const age = ageDays(day, now)
    // a folder is a day old once that day is over: "keep 7 days" keeps today and the 7 before
    const expired = age > keepDays + 1
    const rawExpired = age > Math.min(keepDays, RAW_DAYS) + 1
    if (!expired && !rawExpired) continue
    for (const f of readdirSync(dir)) {
      const file = join(dir, f)
      const raw = /^captura-.*\.pcap$/.test(f)
      if (!(expired || (raw && rawExpired))) continue
      // a session part waiting to go up stays, with its queue entry
      const part = f.endsWith(SUFFIX) ? file.slice(0, -SUFFIX.length) : file
      if (waitsForUpload(part) && existsSync(part)) continue
      try {
        const size = statSync(file).size
        unlinkSync(file)
        out.files++
        out.bytes += size
      } catch {
        // in use or gone: next time
      }
    }
    if (expired && readdirSync(dir).length === 0) {
      try {
        rmdirSync(dir)
      } catch {
        // not empty after all
      }
    }
  }
  return out
}

/** Space used by the recordings and how many day folders. */
export function recordingsUsage(baseDir: string): { bytes: number; days: number } {
  let bytes = 0
  let days = 0
  if (!existsSync(baseDir)) return { bytes, days }
  for (const day of readdirSync(baseDir)) {
    const dir = join(baseDir, day)
    if (!DAY.test(day) || !statSync(dir).isDirectory()) continue
    days++
    for (const f of readdirSync(dir)) {
      try {
        bytes += statSync(join(dir, f)).size
      } catch {
        // gone meanwhile
      }
    }
  }
  return { bytes, days }
}

/** Session parts still waiting for their upload under baseDir (the "clear everything" warning). */
export function pendingParts(baseDir: string): number {
  let n = 0
  if (!existsSync(baseDir)) return n
  for (const day of readdirSync(baseDir)) {
    const dir = join(baseDir, day)
    if (!DAY.test(day) || !statSync(dir).isDirectory()) continue
    for (const f of readdirSync(dir)) if (f.endsWith(SUFFIX) && waitsForUpload(join(dir, f.slice(0, -SUFFIX.length)))) n++
  }
  return n
}

/**
 * "Clear everything" (Gravações page, for a small disk): every recording of this PC, except the run being
 * recorded (its files are open: named with `currentRun`, its start stamp) and, with keepPending, the parts
 * still waiting for their upload.
 */
export function clearRecordings(baseDir: string, o: { keepPending: boolean; currentRun?: string | null }): CleanResult {
  const out: CleanResult = { files: 0, bytes: 0 }
  if (!existsSync(baseDir)) return out
  for (const day of readdirSync(baseDir)) {
    const dir = join(baseDir, day)
    if (!DAY.test(day) || !statSync(dir).isDirectory()) continue
    for (const f of readdirSync(dir)) {
      if (o.currentRun && f.includes(o.currentRun)) continue
      const file = join(dir, f)
      const part = f.endsWith(SUFFIX) ? file.slice(0, -SUFFIX.length) : file
      if (o.keepPending && waitsForUpload(part) && existsSync(part)) continue
      try {
        const size = statSync(file).size
        unlinkSync(file)
        out.files++
        out.bytes += size
      } catch {
        // in use or gone
      }
    }
    if (readdirSync(dir).length === 0) {
      try {
        rmdirSync(dir)
      } catch {
        // not empty after all
      }
    }
  }
  return out
}
