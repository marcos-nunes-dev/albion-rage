// How much this PC keeps of its recordings. The app records all the time (recorder.ts): without
// cleaning, a player's folder grows every day. The player decides in Configs:
// - keepDays: recordings older than this go (default 7 days: the most the server accepts for a fight
//   sent after the fact); 0 = never by age;
// - rawDays: the capture journals (captura-*.pcap.gz, most of the space, for debugging) go sooner
//   (default 1 day; 0 = not recorded at all);
// - maxBytes: a ceiling for the whole folder (default 3 GB; null = none): over it, the oldest capture
//   journals go first, then the oldest recordings.
// - a sent fight's parts (copies of the map's own recording, cut for the send) go once the server has
//   them and the battle is past SENT_PART_MS (frozen there): their queue entry stays (the list's "sent").
// Never cleaned: what still waits to go up (never lost before its upload) and the files being written
// (the journal and the map being recorded).

import { existsSync } from 'node:fs'
import { lstat, readdir, rmdir, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { PART_FILE, readPending } from './uploads'

/** How long a recording stays on this PC unless the player chooses otherwise (Configs). */
export const DEFAULT_KEEP_DAYS = 7
/** How long a capture journal stays (Configs); 0 = none is recorded. */
export const RAW_DAYS_OPTIONS = [0, 1, 2, 7] as const
export const DEFAULT_RAW_DAYS = 1
/** The ceiling for the recordings folder (Configs); null = none. */
export const MAX_BYTES_OPTIONS = [1e9, 3e9, 10e9] as const
export const DEFAULT_MAX_BYTES = 3e9

const DAY = /^\d{4}-\d{2}-\d{2}$/
const SUFFIX = '.upload.json'
/** A capture journal (plain .pcap from apps up to 0.9.8, gzipped since). */
export const RAW_FILE = /^captura-.*\.pcap(\.gz)?$/

/** A session part still to send (same rule as the upload queue: pendingUploads). */
function waitsForUpload(file: string): boolean {
  const p = readPending(file)
  return !!p?.sessionId && !p.failed && (p.uploadedAt == null || p.uploadedAt < p.savedAt)
}

/**
 * A battle this old takes nothing more from a send (link_fight: frozen on the server after 24 h): a sent
 * part's copy has no use left. Sending the fight again cuts new parts (a new session) from the map's file.
 */
export const SENT_PART_MS = 24 * 3600_000

/** A sent fight's part, up on the server in this version, its battle past SENT_PART_MS. */
function sentAndFrozen(file: string, now: number): boolean {
  const p = readPending(file)
  return (
    !!p?.sessionId &&
    !p.failed &&
    p.uploadedAt != null &&
    p.uploadedAt >= p.savedAt &&
    now - p.uploadedAt > SENT_PART_MS &&
    now - p.end > SENT_PART_MS
  )
}

/**
 * A file being written (writeAtomic, writeSegmentFile: `<file>.tmp`, renamed when done): never cleaned
 * while it may still be in use, or a map written in pieces lost its file before the rename (its memory
 * already let go). One left behind by a crash goes once it is this old.
 */
const TEMP_FILE = /\.tmp$/
const TEMP_STALE_MS = 6 * 3600_000
const inUseTemp = (e: { name: string; mtime: number }, now: number) => TEMP_FILE.test(e.name) && now - e.mtime < TEMP_STALE_MS

/** Days between a day folder's date and now (folders are named by the UTC date). */
const ageDays = (day: string, now: number) => (now - Date.parse(`${day}T00:00:00Z`)) / 86_400_000

export interface CleanResult {
  files: number
  bytes: number
}

/** A clean, and the bytes of the app's files it left (the space limit's next mark, without a second walk). */
export interface CleanReport extends CleanResult {
  left: number
}

export interface CleanOptions {
  keepDays: number
  rawDays: number
  maxBytes: number | null
  /** Files being written (the journal, the map being recorded): never touched. */
  open?: Set<string>
  now?: number
}

interface Entry {
  path: string
  name: string
  day: string
  size: number
  mtime: number
  raw: boolean
}

/**
 * The files the app writes (capture journals, segments and session parts, their queue entries, files
 * being written): the only ones it ever deletes. The recordings folder is the player's choice (it may
 * hold anything, even day-named folders of photos).
 */
const APP_FILE = /^captura-.*\.pcap(\.gz)?$|\.ndjson\.gz(\.upload\.json)?(\.tmp)?$/
/** The only sub-folder the app made in a day folder (unreadable recordings put aside, 0.8.x). */
const APP_SUBFOLDER = '_arquivo-ilegivel'

/**
 * The app's files in the day folders (and their one app sub-folder), oldest day first. Links are never
 * followed. Asynchronous: a folder of weeks of fights is thousands of files, and the main thread also
 * takes the capture (a clean at the turn of the UTC day falls at 21h in Brazil, mid-ZvZ).
 */
async function walk(baseDir: string): Promise<{ days: string[]; files: Entry[] }> {
  const days: string[] = []
  for (const d of (await readdir(baseDir)).filter((d) => DAY.test(d)).sort()) if (await isDir(join(baseDir, d))) days.push(d)
  const files: Entry[] = []
  const visit = async (dir: string, day: string, top: boolean) => {
    let names: string[]
    try {
      names = await readdir(dir)
    } catch {
      return // gone meanwhile
    }
    for (const name of names) {
      const path = join(dir, name)
      try {
        const st = await lstat(path)
        if (st.isDirectory()) {
          if (top && name === APP_SUBFOLDER) await visit(path, day, false)
        } else if (st.isFile() && APP_FILE.test(name))
          files.push({ path, name, day, size: st.size, mtime: st.mtimeMs, raw: RAW_FILE.test(name) })
      } catch {
        // gone meanwhile
      }
    }
  }
  for (const day of days) await visit(join(baseDir, day), day, true)
  return { days, files }
}

/** A real folder (a link or junction is not: never followed). */
const isDir = async (path: string): Promise<boolean> => {
  try {
    return (await lstat(path)).isDirectory()
  } catch {
    return false
  }
}

/** Deletes one file; false when it is in use or gone (next time). */
const removeFile = async (path: string): Promise<boolean> => {
  try {
    await unlink(path)
    return true
  } catch {
    return false
  }
}

/**
 * Removes what the player's choices say (see the top of this file), never a file waiting for its upload
 * (nor its queue entry) nor a file being written. Emptied folders go.
 */
export async function cleanRecordings(baseDir: string, o: CleanOptions): Promise<CleanReport> {
  const now = o.now ?? Date.now()
  const out: CleanReport = { files: 0, bytes: 0, left: 0 }
  if (!existsSync(baseDir)) return out
  const { days, files } = await walk(baseDir)
  const kept = (e: Entry) => {
    if (o.open?.has(e.path) || inUseTemp(e, now)) return true
    // a session part waiting to go up stays, with its queue entry
    const part = e.name.endsWith(SUFFIX) ? e.path.slice(0, -SUFFIX.length) : e.path
    return waitsForUpload(part) && existsSync(part)
  }
  const remove = async (e: Entry): Promise<boolean> => {
    if (!(await removeFile(e.path))) return false
    out.files++
    out.bytes += e.size
    return true
  }
  let total = files.reduce((sum, e) => sum + e.size, 0)
  const left: Entry[] = []
  for (const e of files) {
    const age = ageDays(e.day, now)
    // a folder is a day old once that day is over: "keep 7 days" keeps today and the 7 before
    const expired = o.keepDays > 0 && age > o.keepDays + 1
    const rawExpired = e.raw && (o.rawDays <= 0 || age > o.rawDays + 1)
    // a sent part's copy (its queue entry stays: the fights list shows it sent)
    const sentCopy = PART_FILE.test(e.name) && sentAndFrozen(e.path, now)
    if ((expired || rawExpired || sentCopy) && !kept(e) && (await remove(e))) total -= e.size
    else left.push(e)
  }
  // over the ceiling: the oldest journals, then the oldest recordings (a part with its queue entry)
  if (o.maxBytes != null && total > o.maxBytes) {
    const byAge = (a: Entry, b: Entry) => a.day.localeCompare(b.day) || a.mtime - b.mtime
    const order = [...left.filter((e) => e.raw).sort(byAge), ...left.filter((e) => !e.raw && !e.name.endsWith(SUFFIX)).sort(byAge)]
    const queue = new Map(left.filter((e) => e.name.endsWith(SUFFIX)).map((e) => [e.path, e]))
    for (const e of order) {
      if (total <= o.maxBytes) break
      if (kept(e) || !(await remove(e))) continue
      total -= e.size
      const entry = queue.get(e.path + SUFFIX)
      if (entry && (await remove(entry))) total -= entry.size
    }
  }
  for (const day of days) await removeEmpty(join(baseDir, day))
  out.left = total
  return out
}

/** Removes a day folder's empty app sub-folder, and the folder itself when nothing is left. */
async function removeEmpty(dir: string): Promise<void> {
  try {
    const sub = join(dir, APP_SUBFOLDER)
    if ((await isDir(sub)) && (await readdir(sub)).length === 0) await rmdir(sub)
    if ((await readdir(dir)).length === 0) await rmdir(dir)
  } catch {
    // in use or gone
  }
}

export interface StorageUsage {
  /** Capture journals. */
  raw: number
  /** Recordings (segments, sent parts). */
  fights: number
  /** Parts still waiting for their upload. */
  pending: number
  /** The update downloaded by the updater (outside the recordings folder). */
  updaterCache: number
  /** Day folders. */
  days: number
}

/** The space used, by kind (walks the folders without holding the app). */
export async function storageUsage(baseDir: string, updaterCacheDir: string | null): Promise<StorageUsage> {
  const out: StorageUsage = { raw: 0, fights: 0, pending: 0, updaterCache: 0, days: 0 }
  const files = async (dir: string): Promise<{ path: string; name: string; size: number }[]> => {
    const list: { path: string; name: string; size: number }[] = []
    let names: string[]
    try {
      names = await readdir(dir)
    } catch {
      return list
    }
    for (const name of names) {
      const path = join(dir, name)
      try {
        const st = await lstat(path)
        if (st.isDirectory()) list.push(...(await files(path)))
        else if (st.isFile()) list.push({ path, name, size: st.size })
      } catch {
        // gone meanwhile
      }
    }
    return list
  }
  let days: string[] = []
  try {
    days = (await readdir(baseDir)).filter((d) => DAY.test(d))
  } catch {
    // no folder yet
  }
  for (const day of days) {
    const list = await files(join(baseDir, day))
    out.days++
    for (const f of list) {
      const part = f.name.endsWith(SUFFIX) ? f.path.slice(0, -SUFFIX.length) : f.path
      if (RAW_FILE.test(f.name)) out.raw += f.size
      else if (waitsForUpload(part)) out.pending += f.size
      else out.fights += f.size
    }
  }
  if (updaterCacheDir) for (const f of await files(updaterCacheDir)) out.updaterCache += f.size
  return out
}

/** Space used by the recordings and how many day folders. */
export async function recordingsUsage(baseDir: string): Promise<{ bytes: number; days: number }> {
  if (!existsSync(baseDir)) return { bytes: 0, days: 0 }
  const { days, files } = await walk(baseDir)
  return { bytes: files.reduce((sum, e) => sum + e.size, 0), days: days.length }
}

/** Session parts still waiting for their upload under baseDir (the "clear everything" warning). */
export async function pendingParts(baseDir: string): Promise<number> {
  if (!existsSync(baseDir)) return 0
  return (await walk(baseDir)).files.filter((e) => e.name.endsWith(SUFFIX) && waitsForUpload(e.path.slice(0, -SUFFIX.length))).length
}

/**
 * "Clear everything" (Configs, for a small disk): every recording of this PC, except the files being
 * written (`open`) and, with keepPending, the parts still waiting for their upload. `only` narrows it to
 * some files by name ("delete the capture journals now").
 */
export async function clearRecordings(
  baseDir: string,
  o: { keepPending: boolean; open?: Set<string>; only?: RegExp },
): Promise<CleanResult> {
  const out: CleanResult = { files: 0, bytes: 0 }
  if (!existsSync(baseDir)) return out
  const { days, files } = await walk(baseDir)
  const now = Date.now()
  for (const e of files) {
    if (o.open?.has(e.path) || inUseTemp(e, now) || (o.only && !o.only.test(e.name))) continue
    const part = e.name.endsWith(SUFFIX) ? e.path.slice(0, -SUFFIX.length) : e.path
    if (o.keepPending && waitsForUpload(part) && existsSync(part)) continue
    if (!(await removeFile(e.path))) continue // in use or gone
    out.files++
    out.bytes += e.size
  }
  for (const day of days) await removeEmpty(join(baseDir, day))
  return out
}
