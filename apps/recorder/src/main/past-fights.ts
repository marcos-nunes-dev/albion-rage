// The fights in this PC's recordings. The app records all the time (recorder.ts) and uploads nothing by
// itself: this finds the fights (player-vs-player damage between sides that are not allied, and player
// deaths, close in time) so the player can pick one and send it, in a session the server opens for its
// window (controller.ts sendPastFight).
//
// The same rule as the site's (public-battle.ts: 4+ fighters on EACH side, 2+ deaths): a gank, a lone
// death in the open world or a mist duel is not listed. The server still decides what becomes public.
//
// A search never holds the app: each file's digest (digest.ts) is read once, streamed (in a worker thread
// in the app), and kept by size and date, in memory and on disk (the next start reads no recording
// again); the map being recorded comes from the recorder's memory, never saved nor read for a search.

import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { mkdir, readdir, readFile, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { gunzip } from 'node:zlib'
import { parseSegment, type RecordingSegment } from '@ang/albion'
import { MIN_DEATHS, MIN_FIGHTERS_PER_SIDE } from '@ang/analysis'
import type { GameData } from '@ang/game-data'
import type { PastFight } from '../shared/api'
import { allied, DigestBuilder, type DigestRead, type Player, type Point, readDigests, type SegmentDigest, UNREAD } from './digest'
import { type PendingUpload, readPending, writeAtomic } from './uploads'

export type { SegmentDigest } from './digest'

const gunzipAsync = promisify(gunzip)

/** Fighting this far apart (ms) is one fight. */
const FIGHT_GAP_MS = 60_000
/** Margin kept before the first and after the last hit, so the drop's setup and the last deaths are in. */
const MARGIN_MS = 20_000
/** How far back recordings are looked at (the server accepts fights up to 7 days old). */
export const PAST_DAYS = 7

/** A fight as this PC knows it: its files and folder (to send it). */
export interface FoundFight extends PastFight {
  files: string[]
  folder: string
}

/** A whole segment's digest (digest.ts). */
export function digest(seg: RecordingSegment): SegmentDigest {
  const b = new DigestBuilder()
  for (const e of seg.events) b.add(e)
  return b.result(seg.meta)
}

/** The fights in one run's segments (in time order). */
export function findFights(
  segments: RecordingSegment[],
  files: string[] = [],
): Omit<FoundFight, 'folder' | 'state' | 'session' | 'clusterName'>[] {
  return fightsIn(segments.map(digest), files)
}

/** findFights over the segments' digests. */
export function fightsIn(
  segments: SegmentDigest[],
  files: string[] = [],
): Omit<FoundFight, 'folder' | 'state' | 'session' | 'clusterName'>[] {
  const recorder = segments.find((s) => s.recorder)?.recorder ?? null
  // who each name is: the last seen of the run, else what a death said of a name never seen
  const byName = new Map<string, Player>()
  for (const seg of segments) for (const p of seg.players) byName.set(p.name, p)
  const points = segments.flatMap((s) => s.points).sort((a, b) => a.t - b.t)
  for (const p of points)
    if (p.death)
      for (const [name, guild] of [
        [p.death.victim, p.death.victimGuild],
        [p.death.killer, p.death.killerGuild],
      ] as const)
        if (name && !byName.has(name)) byName.set(name, { name, guild, alliance: '' })
  const me = recorder ? byName.get(recorder) : undefined
  const ours = (p: Player | undefined) => !!p && !!me && (p.name === me.name || allied(p, me))

  // a fight never crosses maps: a zone change starts a new group even when the fighting goes on
  const indexOf = (t: number) =>
    Math.max(
      0,
      segments.findIndex((s) => t >= s.start && t <= s.end),
    )
  const segOf = (t: number) => segments[indexOf(t)]
  // a map recorded in pieces (digest.piece) is one map: its first piece's start, its last piece's end
  const mapStart = (i: number) => {
    while (i > 0 && segments[i]?.piece) i--
    return segments[i]?.start ?? 0
  }
  const mapEnd = (i: number) => {
    while (segments[i + 1]?.piece) i++
    return segments[i]?.end ?? Number.POSITIVE_INFINITY
  }
  const groups: { points: Point[]; last: number }[] = []
  for (const p of points) {
    const g = groups.at(-1)
    if (g && p.t - g.last <= FIGHT_GAP_MS && segOf(p.t)?.cluster === segOf(g.last)?.cluster) g.points.push(p)
    else groups.push({ points: [p], last: p.t })
    const current = groups.at(-1) as (typeof groups)[number]
    current.last = Math.max(current.last, p.until ?? p.t)
  }
  const out: Omit<FoundFight, 'folder' | 'state' | 'session' | 'clusterName'>[] = []
  for (const { points: g, last } of groups) {
    const deaths = g.filter((p) => p.death)
    const names = new Set(g.flatMap((p) => p.names))
    // fighters: players who dealt or took damage from the other side, counted per side
    const fighters = new Set(g.filter((p) => p.hit).flatMap((p) => p.names))
    let mine = 0
    for (const n of fighters) if (ours(byName.get(n))) mine++
    const theirs = fighters.size - mine
    const sidesOk = me ? mine >= MIN_FIGHTERS_PER_SIDE && theirs >= MIN_FIGHTERS_PER_SIDE : fighters.size >= 2 * MIN_FIGHTERS_PER_SIDE
    if (!sidesOk || deaths.length < MIN_DEATHS) continue
    // the margins stay inside the fight's own map (all its pieces)
    const first = (g[0] as Point).t
    const seg = segOf(first)
    const from = Math.max(mapStart(indexOf(first)), first - MARGIN_MS)
    const to = Math.min(mapEnd(indexOf(last)), last + MARGIN_MS)
    const players = [...names]
      .map((name) => {
        const p = byName.get(name)
        return { name, guild: p?.guild ?? '', ours: ours(p) }
      })
      .sort((a, b) => Number(b.ours) - Number(a.ours) || a.name.localeCompare(b.name))
    const guildCount = new Map<string, { players: number; ours: boolean }>()
    for (const p of players) {
      const key = p.guild || '(sem guilda)'
      const c = guildCount.get(key) ?? { players: 0, ours: p.ours }
      c.players++
      guildCount.set(key, c)
    }
    out.push({
      id: `${files[0] ?? recorder ?? 'gravacao'}@${Math.round(from)}`,
      files: files.filter((_, i) => {
        const s = segments[i]
        return !!s && s.end > from && s.start < to
      }),
      from,
      to,
      cluster: seg?.cluster ?? null,
      recorder,
      deaths: deaths.length,
      players,
      guilds: [...guildCount]
        .map(([name, c]) => ({ name, ...c }))
        .sort((a, b) => b.players - a.players)
        .slice(0, 6),
    })
  }
  return out
}

/** A run's whole segments: `<who>-<stamp>.<n>-<cluster>.ndjson.gz`, never the session parts. */
const RUN_FILE = /^(.+-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2})\.(\d+)-[\w-]+\.ndjson\.gz$/
const DAY = /^\d{4}-\d{2}-\d{2}$/

/** A file's digest the scan need not read: the recorder's own (its maps, the one being recorded unsaved). */
export interface KnownDigest {
  /** Its version: the file's size and date once written, the events so far for the map being recorded. */
  key: string
  digest: SegmentDigest
}

export interface ScanOptions {
  /** Digests the recorder has, by file (the map being recorded may have no file yet). */
  known?: Map<string, KnownDigest>
  /** Reads files' digests (a worker thread in the app); default: here, one file at a time. */
  read?: (files: string[]) => Promise<DigestRead[]>
}

/** A file's version: its size and date (null: gone). */
const statKey = (file: string): string | null => {
  try {
    const st = statSync(file)
    return `${st.size}:${st.mtimeMs}`
  } catch {
    return null
  }
}

export { statKey as fileVersion }

/**
 * The fights in this PC's recordings of the last PAST_DAYS days, newest first. A file is read once
 * (`cache` keeps its digest by size and date): a later scan reads only what changed.
 */
export async function scanPastFights(
  baseDir: string,
  gd: GameData,
  cache = SCAN_CACHE,
  now = Date.now(),
  o: ScanOptions = {},
): Promise<FoundFight[]> {
  const known = o.known ?? new Map<string, KnownDigest>()
  // the day folders, and the folder of a map not written yet
  const folders = new Set<string>()
  if (existsSync(baseDir)) for (const day of readdirSync(baseDir)) if (DAY.test(day)) folders.add(join(baseDir, day))
  for (const file of known.keys()) folders.add(join(file, '..'))
  type Run = { folder: string; run: string; files: string[]; keys: (string | null)[] }
  const runs: Run[] = []
  const parts = new Map<string, PendingUpload[]>()
  for (const folder of [...folders].sort().reverse()) {
    const day = folder.slice(-10)
    if (!DAY.test(day) || Date.parse(day) < now - (PAST_DAYS + 1) * 86_400_000) continue
    const names = new Set(existsSync(folder) && statSync(folder).isDirectory() ? readdirSync(folder) : [])
    for (const file of known.keys()) if (join(file, '..') === folder) names.add(file.slice(folder.length + 1))
    const byRun = new Map<string, string[]>()
    for (const f of names) {
      const m = RUN_FILE.exec(f)
      if (!m || f.includes('.sessao-')) continue
      byRun.set(m[1] as string, [...(byRun.get(m[1] as string) ?? []), f])
    }
    // the parts queued from this folder (any run): sent, waiting for their upload, or refused
    parts.set(
      folder,
      [...names]
        .filter((f) => f.endsWith('.upload.json'))
        .map((f) => readPending(join(folder, f.slice(0, -'.upload.json'.length))))
        .filter((p) => p != null),
    )
    for (const [run, list] of byRun) {
      const files = list.sort((a, b) => Number(RUN_FILE.exec(a)?.[2]) - Number(RUN_FILE.exec(b)?.[2])).map((n) => join(folder, n))
      runs.push({ folder, run, files, keys: files.map((f) => known.get(f)?.key ?? statKey(f)) })
    }
  }

  // every file not known yet, read in one go (off the app's thread when `read` says so)
  for (const [file, k] of known) setDigest(cache, file, k.key, k.digest)
  const missing: { file: string; key: string }[] = []
  for (const r of runs)
    r.files.forEach((file, i) => {
      const key = r.keys[i]
      if (key != null && cache.files.get(file)?.key !== key) missing.push({ file, key })
    })
  if (missing.length) {
    const digests = await (o.read ?? readDigests)(missing.map((m) => m.file))
    // a file that could not be read now (locked, gone) is not kept: kept as null, its fights were gone
    // from the list for good (the cache is on disk)
    for (const [i, m] of missing.entries()) {
      const d = digests[i]
      if (d !== UNREAD && d !== undefined) setDigest(cache, m.file, m.key, d)
    }
  }

  const out: FoundFight[] = []
  const seen = new Set<string>()
  for (const { folder, run, files, keys } of runs) {
    for (const f of files) seen.add(f)
    const id = folder + run
    seen.add(id)
    // a file not read yet (UNREAD this time): the run's fights are not kept, or that file's never came
    const complete = files.every((f, i) => keys[i] == null || cache.files.get(f)?.key === keys[i])
    const runKey = complete ? keys.join('|') : null
    let fights = runKey != null && cache.runs.get(id)?.key === runKey ? cache.runs.get(id)?.fights : undefined
    if (!fights) {
      // an unreadable file (the opening, a day long outside any map) is left out of both lists, or every
      // fight after it pointed at the file before its own and sent nothing (2026-12-05)
      const read = files.filter((f, i) => keys[i] != null && cache.files.get(f)?.digest)
      fights = read.length
        ? fightsIn(
            read.map((f) => cache.files.get(f)?.digest as SegmentDigest),
            read,
          )
        : []
      if (runKey != null) cache.runs.set(id, { key: runKey, fights })
      else cache.runs.delete(id)
    }
    const starts = new Set(fights.map((f) => f.from))
    const ofRun = (parts.get(folder) ?? []).filter((p) => p.fileName.startsWith(run))
    for (const f of fights) {
      if (f.to < now - PAST_DAYS * 86_400_000) continue
      out.push({ ...f, folder, ...fightState(ofRun.filter((p) => partOf(p, f, starts))), clusterName: gd.clusterName(f.cluster) })
    }
  }
  // files gone from the disk (cleaned, cleared) or past the days looked at leave the cache
  for (const file of cache.files.keys())
    if (!seen.has(file)) {
      cache.files.delete(file)
      cache.gone.add(file)
    }
  for (const run of cache.runs.keys()) if (!seen.has(run)) cache.runs.delete(run)
  return out.sort((a, b) => b.from - a.from)
}

export function setDigest(cache: ScanCache, file: string, key: string, digest: SegmentDigest | null): void {
  if (cache.files.get(file)?.key === key) return
  cache.files.set(file, { key, digest })
  cache.gone.delete(file)
  cache.fresh.add(file)
}

/**
 * The window start a part was cut for (writeSessionParts: `<base>.sessao-<id8>-<from>.p<k>.ndjson.gz`).
 * A fight's start may be fractional (its margin cut from an estimated time: `…-1796697953277.778.p0`).
 */
const PART_WINDOW = /\.sessao-[0-9a-f]{8}-(\d+(?:\.\d+)?)\.p\d+\.ndjson\.gz$/

/**
 * Whether a queued part belongs to a fight: a fight sent from the app is cut from its own window (the
 * part names its start). A part's time range is no guide: each part starts with the map's context, long
 * before the fight, and would mark the earlier fights of the map as sent too. A part of a live session
 * (apps up to 0.8.x, its window the moment the app joined) counts for the fights it overlaps.
 */
export function partOf(p: PendingUpload, f: { from: number; to: number }, fightStarts: Set<number>): boolean {
  const from = Number(PART_WINDOW.exec(p.fileName)?.[1] ?? Number.NaN)
  if (fightStarts.has(from)) return from === f.from
  return p.end >= f.from && p.start <= f.to
}

/**
 * Where a fight stands, by the parts of its latest send (a refused fight sent again goes by the new
 * session, not the old refused one): none = only on this PC.
 */
export function fightState(parts: PendingUpload[]): Pick<PastFight, 'state' | 'session'> {
  if (!parts.length) return { state: 'new', session: null }
  const latest = parts.reduce((a, b) => (b.savedAt > a.savedAt ? b : a))
  const send = parts.filter((p) => p.sessionId === latest.sessionId)
  const session = latest.sessionId
  if (send.some((p) => p.failed)) return { state: 'failed', session }
  if (send.every((p) => p.uploadedAt != null && p.uploadedAt >= p.savedAt)) return { state: 'sent', session }
  return { state: 'queued', session }
}

/**
 * Each recording's digest, by file, with its version (size and date, or the recorder's own): only a file
 * that changed is read again. And each run's fights, while none of its files changed. `fresh` and `gone`:
 * what the disk copy (saveScanCache) has yet to learn.
 */
export interface ScanCache {
  files: Map<string, { key: string; digest: SegmentDigest | null }>
  runs: Map<string, { key: string; fights: ReturnType<typeof fightsIn> }>
  fresh: Set<string>
  gone: Set<string>
}

export const newScanCache = (): ScanCache => ({ files: new Map(), runs: new Map(), fresh: new Set(), gone: new Set() })

const SCAN_CACHE = newScanCache()

/** The disk copy's format: a new one starts empty (every file read once again). */
const CACHE_VERSION = 1
/** One small file per recording (its digest): a new recording never rewrites the others. */
const cacheEntry = (dir: string, file: string) => join(dir, `${createHash('sha1').update(file).digest('hex').slice(0, 20)}.json`)

/** The digests kept on disk (the app's data folder) into `cache`; files of the recordings only. */
export async function loadScanCache(dir: string, cache: ScanCache): Promise<void> {
  let names: string[]
  try {
    names = (await readdir(dir)).filter((n) => n.endsWith('.json'))
  } catch {
    return
  }
  for (const name of names) {
    try {
      const e = JSON.parse(await readFile(join(dir, name), 'utf8')) as {
        v: number
        file: string
        key: string
        digest: SegmentDigest | null
      }
      if (e.v !== CACHE_VERSION || typeof e.file !== 'string' || typeof e.key !== 'string') throw new Error('old')
      if (!cache.files.has(e.file)) cache.files.set(e.file, { key: e.key, digest: e.digest })
    } catch {
      await unlink(join(dir, name)).catch(() => {})
    }
  }
}

/** Writes what the cache learned since the last call (new digests, files gone); the map being recorded never. */
export async function saveScanCache(dir: string, cache: ScanCache, isLive: (key: string) => boolean): Promise<void> {
  if (!cache.fresh.size && !cache.gone.size) return
  await mkdir(dir, { recursive: true })
  for (const file of cache.fresh) {
    const e = cache.files.get(file)
    if (!e || isLive(e.key)) continue
    try {
      writeAtomic(cacheEntry(dir, file), JSON.stringify({ v: CACHE_VERSION, file, key: e.key, digest: e.digest }))
    } catch {
      // the cache is only a shortcut: read again next time
    }
  }
  for (const file of cache.gone) await unlink(cacheEntry(dir, file)).catch(() => {})
  cache.fresh.clear()
  cache.gone.clear()
}

/** One whole segment file of this PC, or null when it cannot be read. */
export async function readSegmentFile(file: string, gd: GameData): Promise<RecordingSegment | null> {
  try {
    return parseSegment((await gunzipAsync(readFileSync(file))).toString('utf8'), gd).segment
  } catch {
    return null
  }
}
