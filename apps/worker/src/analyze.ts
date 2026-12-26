// One session -> one report: downloads that session's recordings, re-validates them (parseSegment),
// runs the same analysis as the CLI with the session's comp, callers and defense callers, stores the
// report and links its fights to the public battles. The session report finds the battle and stays the
// private view of a protected session; the public report is the battle's (battle-report.ts), built from
// every open session of the fight together.

import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { confirmedCluster, isPlayerName, lightSegment, parseSegment, type RecordingSegment, SEGMENT_FORMAT } from '@ang/albion'
import {
  ANALYSIS_VERSION,
  analyzeBattles,
  type BattleReport,
  type CallerSetup,
  type Comp,
  type DefenseCallerSetup,
  declaredMark,
  ownCallers,
} from '@ang/analysis'
import type { GameData } from '@ang/game-data'
import { readReportFile, saveReportFile } from '@ang/server/reports'
import type { SupabaseClient } from '@supabase/supabase-js'
import { fillMaps, linkBattles, purgeRejectedFiles } from './battles'
import { compFor } from './comps'
import { isTransient } from './errors'
import { heavy } from './heavy'
import { io, tracked } from './ops'
import { inOwnFolder } from './storage-paths'
import { watchJob } from './watchdog'

export interface SessionRow {
  id: string
  comp: string
  comp_config: unknown | null
  opened_at: string
  caller_seen_at: string | null
  callers: CallerSetup[]
  defense_callers: DefenseCallerSetup[]
  /** Last change of callers/defense callers (database clock). */
  roles_at: string | null
  /** What the sender marked when sending the fight ('count' | 'brawl'; null: nothing, or an older app). */
  declared_style?: string | null
  /** The sender's guild. */
  scope_name?: string | null
}

export interface AnalyzeOutcome {
  sessionId: string
  recordings: number
  battles: number
  rejected: number
  /** Files that could not be read at all (corrupt, not a segment): skipped. */
  badFiles: number
  /** Public battles this session's fights were linked to. */
  publicBattles: number
  /** Garbage files removed from storage while reading (purgeRejectedFiles). */
  purgedRejected: number
  /** Why removing them failed (best effort: the analysis goes on). */
  purgeError: string | null
  error: string | null
}

export async function analyzeSession(
  db: SupabaseClient,
  gd: GameData,
  comps: Map<string, Comp>,
  sessionId: string,
): Promise<AnalyzeOutcome> {
  const outcome: AnalyzeOutcome = {
    sessionId,
    recordings: 0,
    battles: 0,
    rejected: 0,
    badFiles: 0,
    publicBattles: 0,
    purgedRejected: 0,
    purgeError: null,
    error: null,
  }
  // claimed (and counted) by claim_session_analysis: a session that crashes the worker is not retried forever, one
  // that holds it is parked by the watchdog
  watchJob({ table: 'reports', key: 'session_id', id: sessionId })
  try {
    const { data: session, error } = await db
      .from('sessions')
      .select('id, comp, comp_config, opened_at, caller_seen_at, callers, defense_callers, roles_at, declared_style, scope_name')
      .eq('id', sessionId)
      .single<SessionRow>()
    if (error || !session) throw new Error(error?.message ?? 'sessão não encontrada')
    // the automatic comp (a session made before comps left the app: its own, compFor)
    const comp = compFor(comps, session)
    if (!comp) throw new Error('nenhuma comp configurada')
    const rows = await recordingRows(db, [sessionId])
    const lastUploadAt = rows.reduce<string | null>((max, r) => (max == null || r.uploaded_at > max ? r.uploaded_at : max), null)
    const previous = await previousReport(db, sessionId, session.roles_at)
    // one fight at a time: only its files are in memory while it is analyzed
    let base: BattleReport | null = null
    const battles: BattleReport['battles'] = []
    const spellNames: Record<string, string> = { ...previous?.spellNames }
    // Fights with nothing new since the last analysis are kept as they were: a long session re-analyzes
    // only the fight going on, not every fight since the start. A kept fight never overlaps a re-analyzed one.
    const groups = fightGroups(rows).map((g) => ({ rows: g, changed: !previous || g.some((r) => r.uploaded_at > previous.generatedAt) }))
    if (previous) {
      const changed = groups.filter((g) => g.changed)
      battles.push(
        ...previous.battles.filter((b) => !changed.some((g) => inGroup(b, g.rows)) && groups.some((g) => !g.changed && inGroup(b, g.rows))),
      )
      outcome.recordings += groups.filter((g) => !g.changed).reduce((n, g) => n + g.rows.length, 0)
    }
    for (const { rows: group } of groups.filter((g) => g.changed)) {
      const { segments, sources, rejected, badFiles, purgedRejected, purgeError } = await readRows(db, gd, group)
      outcome.rejected += rejected
      outcome.badFiles += badFiles
      outcome.purgedRejected += purgedRejected
      outcome.purgeError ??= purgeError
      outcome.recordings += segments.length
      if (!segments.length) continue
      const part = analyzeBattles(segments, gd, comp, {
        // a caller who recorded it themselves declared their own drop key (ownCallers)
        callers: ownCallers(
          session.callers ?? [],
          segments.map((s) => s.meta.recorder?.name),
        ),
        defenseCallers: session.defense_callers ?? [],
        declared: [declaredMark(session.declared_style, session.scope_name)].filter((m) => m != null),
        // each recorder is its character under the account that uploaded it (merge.ts)
        accountOf: segmentAccounts(segments, sources),
      }).report
      base ??= part
      battles.push(...part.battles)
      Object.assign(spellNames, part.spellNames)
    }
    base ??= previous?.head ?? null
    if (!base) throw new Error(`nenhuma gravação legível (${outcome.badFiles} arquivo(s) inválido(s))`)
    const report: BattleReport = { ...base, battles: battles.sort((a, b) => Date.parse(a.start) - Date.parse(b.start)), spellNames }
    outcome.battles = report.battles.length

    // the report goes to storage, gzipped; the row keeps what the queues and the site check
    await saveReportFile(db, 'sessions', sessionId, report)
    const { error: saveError } = await db.from('reports').upsert({
      session_id: sessionId,
      report: null,
      report_stored: true,
      recordings: outcome.recordings,
      // "fresh up to this upload / role change": compared with uploaded_at and roles_at (database clock)
      generated_at: latest(lastUploadAt, session.roles_at) ?? new Date().toISOString(),
      analysis_version: ANALYSIS_VERSION,
      error: null,
      attempts: 0,
    })
    if (saveError) throw new Error(saveError.message)
    const linked = await linkBattles(db, sessionId, report)
    outcome.publicBattles = linked.touched.length
    // Maps of fights recorded without one: best effort, never the analysis' failure (the report is saved)
    try {
      // the other way round: this session came into a battle that sessions without a map had joined before
      await fillSiblingMaps(db, gd, linked.joined, sessionId)
      await fillOwnMaps(db, gd, sessionId, report, linked.byIndex)
    } catch (error) {
      console.warn(`mapa das lutas sem mapa (sessão ${sessionId}): ${(error as Error).message}`)
    }
    // this analysis, once its links and maps are written: a battle that did not read it is rebuilt
    // (claim_battle_rebuild). Stamped last, a battle never marks as read what it read only in part; if the
    // stamp is lost, the links remade above are unread anyway.
    await stampAnalyzed(db, sessionId)
  } catch (error) {
    outcome.error = (error as Error).message
    // A download/network failure is retried on the next pass (generated_at untouched); a broken
    // session (no readable file, no comp) is marked so it is not re-analyzed until something changes.
    const transient = isTransient(outcome.error)
    if (!transient) {
      await db.from('reports').upsert({
        session_id: sessionId,
        error: outcome.error,
        generated_at: new Date().toISOString(),
        analyzed_at: new Date().toISOString(),
        analysis_version: ANALYSIS_VERSION,
        attempts: 0,
      })
    }
  } finally {
    // the claim goes: another pass (or worker) may take the session again when something changes
    await db.from('reports').update({ claimed_until: null }).eq('session_id', sessionId)
  }
  return outcome
}

/**
 * The last report, when its fights can be kept for what has not changed: same analysis version, made
 * after the last change of roles (callers mark drops in every fight), and without an error.
 */
async function previousReport(
  db: SupabaseClient,
  sessionId: string,
  rolesAt: string | null,
): Promise<{ generatedAt: string; head: BattleReport; battles: BattleReport['battles']; spellNames: Record<string, string> } | null> {
  const r = await storedSessionReport(db, sessionId)
  if (!r?.report || !r.generated_at || r.error || r.analysis_version !== ANALYSIS_VERSION) return null
  if (rolesAt && Date.parse(rolesAt) > Date.parse(r.generated_at)) return null
  const { battles, spellNames, ...head } = r.report
  return { generatedAt: r.generated_at, head: { ...head, battles: [] }, battles: battles ?? [], spellNames: spellNames ?? {} }
}

/** A session's report row and its report (from storage). */
export async function storedSessionReport(
  db: SupabaseClient,
  sessionId: string,
): Promise<{ generated_at: string | null; analysis_version: string | null; error: string | null; report: BattleReport | null } | null> {
  const { data, error } = await db
    .from('reports')
    .select('generated_at, analysis_version, error, report_stored')
    .eq('session_id', sessionId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) return null
  const row = data as { generated_at: string | null; analysis_version: string | null; error: string | null; report_stored: boolean }
  // the old report column is always empty since 2026-12-02 (its reports moved to storage): never read
  const report = row.report_stored ? await readReportFile<BattleReport>(db, 'sessions', sessionId) : null
  return { ...row, report }
}

/** A fight of a report that comes from these files (their map, within their time). */
function inGroup(b: BattleReport['battles'][number], group: RecordingRow[]): boolean {
  const from = Math.min(...group.map((r) => Date.parse(r.start_at))) - FIGHT_GAP_MS
  const to = Math.max(...group.map((r) => Date.parse(r.end_at))) + FIGHT_GAP_MS
  const clusters = new Set(group.map((r) => r.cluster))
  return (clusters.has(b.cluster) || clusters.has(null)) && Date.parse(b.start) <= to && Date.parse(b.end) >= from
}

/** A recording inflated past this is refused (the largest real file, 2026-12: 62 MB; parts are 10 min). */
export const MAX_INFLATED_BYTES = 128 * 1024 * 1024
/** A line longer than this is refused before it is parsed (real ones: under 600 bytes). */
export const MAX_LINE_BYTES = 64 * 1024
/**
 * Text bytes that count as one event in the FULL_EVENTS budget: real files are ~330 bytes an event, so
 * their events count; a file of few fat events counts by its size.
 */
const BYTES_PER_EVENT = 400
/** Rows per page when listing recordings (the API returns at most 1000 per request). */
const PAGE = 1000
/**
 * Downloaded files kept on the worker's disk, by path + upload time: a fight's files are read again at
 * every analysis while it goes on, and by its battle. Each version of a file is downloaded once (the
 * storage bills every download); the least recently used go past CACHE_BYTES.
 */
const CACHE_DIR = process.env.ANG_CACHE_DIR ?? join(tmpdir(), 'ang-recordings')
const CACHE_BYTES = Number(process.env.ANG_CACHE_BYTES) || 3 * 1024 ** 3
/** Cached files (name → size), least recently used first. */
const cached = new Map<string, number>()
let cachedBytes = 0
const cacheName = (key: string) => createHash('sha1').update(key).digest('hex')
let indexed: Promise<void> | null = null
/**
 * The files a previous run left in the cache directory (a restart kept the files but lost their index:
 * they were downloaded again and never counted against CACHE_BYTES), the least recently written first.
 * Read once, before the cache is first used. On Railway the directory survives restarts only on a volume.
 */
export function indexCache(dir = CACHE_DIR): Promise<void> {
  indexed ??= (async () => {
    let all: string[]
    try {
      all = await readdir(dir)
    } catch {
      return // no directory yet
    }
    // a write cut short by a restart left only its temp file: never a cached file, removed
    await Promise.all(all.filter((n) => n.endsWith(TEMP)).map((n) => unlink(join(dir, n)).catch(() => {})))
    const names = all.filter((n) => /^[0-9a-f]{40}$/.test(n))
    const files = (
      await Promise.all(
        names.map(async (name) => {
          try {
            const s = await stat(join(dir, name))
            return s.isFile() ? { name, size: s.size, at: s.mtimeMs } : null
          } catch {
            return null
          }
        }),
      )
    ).filter((f): f is { name: string; size: number; at: number } => f != null)
    for (const f of files.sort((a, b) => a.at - b.at)) {
      if (cached.has(f.name)) continue
      cached.set(f.name, f.size)
      cachedBytes += f.size
    }
    await trimCache(dir)
  })()
  return indexed
}

/** The least recently used files go until the cache fits CACHE_BYTES. */
async function trimCache(dir = CACHE_DIR): Promise<void> {
  for (const [old, size] of cached) {
    if (cachedBytes <= CACHE_BYTES) break
    cached.delete(old)
    cachedBytes -= size
    await unlink(join(dir, old)).catch(() => {})
  }
}

/** What the cache holds now (files, bytes). */
export const cacheUsage = () => ({ files: cached.size, bytes: cachedBytes })

async function fromCache(key: string): Promise<Buffer | null> {
  await indexCache()
  const name = cacheName(key)
  const size = cached.get(name)
  if (size == null) return null
  try {
    const bytes = await readFile(join(CACHE_DIR, name))
    cached.delete(name)
    cached.set(name, size)
    return bytes
  } catch {
    cached.delete(name)
    cachedBytes -= size
    return null
  }
}
/** A cached file being written: renamed to its name once whole (a restart midway leaves only this). */
const TEMP = '.tmp'

async function remember(key: string, bytes: Buffer): Promise<void> {
  await indexCache()
  const name = cacheName(key)
  if (cached.has(name)) return
  const temp = join(CACHE_DIR, `${name}.${process.pid}.${Math.random().toString(36).slice(2)}${TEMP}`)
  try {
    await mkdir(CACHE_DIR, { recursive: true })
    // written under a temp name and renamed: a restart midway never leaves a cut file under the final name
    await writeFile(temp, bytes)
    await rename(temp, join(CACHE_DIR, name))
  } catch {
    await unlink(temp).catch(() => {})
    return // no disk room: the file is simply downloaded again next time
  }
  cached.set(name, bytes.length)
  cachedBytes += bytes.length
  await trimCache()
}

/** A cached file that read as garbage leaves the cache (the storage's copy is the one judged). */
async function forget(key: string): Promise<void> {
  const name = cacheName(key)
  const size = cached.get(name)
  if (size == null) return
  cached.delete(name)
  cachedBytes -= size
  await unlink(join(CACHE_DIR, name)).catch(() => {})
}

/** A storage error that will not go away by retrying (the file is gone or refused). */
function permanent(error: { message?: string; status?: number; statusCode?: string | number } | null): boolean {
  const status = Number(error?.status ?? error?.statusCode)
  if (status >= 400 && status < 500 && status !== 408 && status !== 429) return true
  return /not.?found|does not exist|invalid/i.test(error?.message ?? '')
}

/**
 * A row's file read: from the cache, else downloaded. A cached copy that does not read is never the
 * verdict (a cut or damaged copy on the worker's disk would get the storage's file removed as garbage):
 * it leaves the cache and the file is downloaded again; only the downloaded bytes are judged. Null = gone.
 */
async function readRowFile(db: SupabaseClient, row: RecordingRow, gd: GameData): Promise<ReturnType<typeof readSegmentFile> | null> {
  const got = await download(db, row.storage_path, row.uploaded_at)
  if (!got) return null
  const file = readSegmentFile(got.bytes, gd)
  if (file.read || !got.cached) return inTime(file, row.uploaded_at)
  await forget(cacheKey(row.storage_path, row.uploaded_at))
  const fresh = await download(db, row.storage_path, row.uploaded_at)
  return fresh ? inTime(readSegmentFile(fresh.bytes, gd), row.uploaded_at) : null
}

/** How far a file may end after its upload (the database's clock) and still be a recording: a PC clock ahead. */
export const MAX_END_AFTER_UPLOAD_MS = 60 * 60 * 1000

/**
 * A file that ends more than MAX_END_AFTER_UPLOAD_MS after it was uploaded is garbage like an unreadable
 * one: no recording ends after it reached the storage. link_fight refuses such a fight too (p_start past
 * now + 1 h); this keeps it out of every reading, whatever row or rebuild points to it.
 */
export function inTime(file: ReturnType<typeof readSegmentFile>, uploadedAt: string): ReturnType<typeof readSegmentFile> {
  const uploaded = Date.parse(uploadedAt)
  if (!file.read || !Number.isFinite(uploaded)) return file
  return file.read.segment.meta.end > uploaded + MAX_END_AFTER_UPLOAD_MS ? { read: null, garbage: true } : file
}

const cacheKey = (path: string, uploadedAt: string) => `${path}|${uploadedAt}`

/**
 * A recording row whose file names a map its events do not back (confirmedCluster) has the map cleared,
 * as the file reads: the battle's queries pick its recordings by map, and this one belongs to the battle
 * its fight is in. Best effort: the next read tries again.
 */
async function forgetUnconfirmedClusters(db: SupabaseClient, segments: RecordingSegment[], rows: RecordingRow[]): Promise<void> {
  for (const [i, segment] of segments.entries()) {
    const row = rows[i]
    if (!row || row.cluster == null || segment.meta.cluster != null) continue
    const { error } = await db.from('recordings').update({ cluster: null }).eq('storage_path', row.storage_path).eq('cluster', row.cluster)
    if (error) console.warn(`mapa da gravação ${row.storage_path}: ${error.message}`)
    else row.cluster = null
  }
}

/** One file: from the cache, else downloaded (network errors retried with backoff); null = gone for good. */
async function download(db: SupabaseClient, path: string, uploadedAt: string): Promise<{ bytes: Buffer; cached: boolean } | null> {
  const key = cacheKey(path, uploadedAt)
  const hit = await fromCache(key)
  if (hit) {
    io.cacheHits++
    return { bytes: hit, cached: true }
  }
  for (let attempt = 0; ; attempt++) {
    const { data: blob, error } = await db.storage.from('recordings').download(path)
    if (blob && !error) {
      const bytes = Buffer.from(await blob.arrayBuffer())
      io.downloads++
      io.downloadedBytes += bytes.length
      await remember(key, bytes)
      return { bytes, cached: false }
    }
    if (permanent(error as never)) return null
    if (attempt >= 2) throw new Error(`download ${path}: ${error?.message}`)
    await new Promise((r) => setTimeout(r, 1000 * 3 ** attempt))
  }
}

/** A recording's row: where its file is and what it covers. */
export interface RecordingRow {
  storage_path: string
  uploaded_at: string
  session_id: string
  user_id: string
  cluster: string | null
  start_at: string
  end_at: string
  /** The file was removed from storage (7 days after its upload, RETAIN_MS): only the row is left. */
  purged_at?: string | null
}

/** Read recordings: each segment with the row it came from (`sources[i]` is `segments[i]`'s). */
export interface ReadSegments {
  segments: RecordingSegment[]
  sources: RecordingRow[]
  rejected: number
  badFiles: number
  /** Garbage files removed from storage (purgeRejectedFiles), and why that failed. */
  purgedRejected: number
  purgeError: string | null
  lastUploadAt: string | null
}

/**
 * Downloads and re-validates the recordings of these sessions (a few files at a time). A file that is
 * gone or unreadable is counted and skipped; only a network failure that outlasts the retries fails
 * the run (retried on the next pass).
 */
export async function loadSegments(
  db: SupabaseClient,
  gd: GameData,
  sessionIds: string[],
  /** Only the recordings of one fight: its map (or none known) and time, with a margin. */
  fight?: { cluster: string | null; from: string; to: string },
): Promise<ReadSegments> {
  return readRows(db, gd, await recordingRows(db, sessionIds, fight))
}

/** The recordings' rows of these sessions (only their metadata: no file is read). */
export async function recordingRows(
  db: SupabaseClient,
  sessionIds: string[],
  fight?: { cluster: string | null; from: string; to: string },
): Promise<RecordingRow[]> {
  const rows: RecordingRow[] = []
  for (let from = 0; ; from += PAGE) {
    let query = db
      .from('recordings')
      .select('storage_path, uploaded_at, session_id, user_id, cluster, start_at, end_at, purged_at')
      .in('session_id', sessionIds)
    if (fight) {
      query = query.lte('start_at', fight.to).gte('end_at', fight.from)
      // the cluster goes into a PostgREST filter string: only the shape the game gives it (cleanMeta), quoted;
      // anything else matches the recordings without a cluster only, never a filter of its own
      if (fight.cluster != null)
        query = CLUSTER_RE.test(fight.cluster) ? query.or(`cluster.eq."${fight.cluster}",cluster.is.null`) : query.is('cluster', null)
    }
    const { data, error } = await query.order('storage_path').range(from, from + PAGE - 1)
    if (error) throw new Error(error.message)
    rows.push(...(data ?? []))
    if ((data ?? []).length < PAGE) break
  }
  // The same stretch uploaded twice by one account under another name (apps before 0.5.0 renamed and
  // re-sent every part when the player switched characters): the first upload is kept, it carries
  // the character that really recorded it.
  const byStretch = new Map<string, RecordingRow>()
  for (const r of [...rows].sort((a, b) => (a.uploaded_at < b.uploaded_at ? -1 : 1))) {
    const key = `${r.session_id}|${r.user_id}|${r.cluster}|${r.start_at}|${r.end_at}`
    if (!byStretch.has(key)) byStretch.set(key, r)
  }
  return [...byStretch.values()]
}

/**
 * The rows split by fight: the same map at touching times (FIGHT_GAP_MS apart at most, through any
 * recorder). One fight's analysis never needs another's files, so a long session is read and analyzed
 * one fight at a time instead of all of it at once.
 */
export function fightGroups(rows: RecordingRow[]): RecordingRow[][] {
  const groups: { cluster: string | null; from: number; to: number; rows: RecordingRow[] }[] = []
  const sorted = [...rows].sort((a, b) => Date.parse(a.start_at) - Date.parse(b.start_at))
  for (const r of sorted) {
    const from = Date.parse(r.start_at)
    const to = Date.parse(r.end_at)
    // a part saved before its map was known joins the fight it overlaps the most
    const overlap = (x: (typeof groups)[number]) => Math.min(to, x.to) - Math.max(from, x.from)
    const g = groups
      .filter((x) => (x.cluster === r.cluster || r.cluster == null) && overlap(x) >= -FIGHT_GAP_MS)
      .sort((x, y) => overlap(y) - overlap(x))[0]
    if (g) {
      g.rows.push(r)
      g.from = Math.min(g.from, from)
      g.to = Math.max(g.to, to)
    } else groups.push({ cluster: r.cluster, from, to, rows: [r] })
  }
  return groups.map((g) => g.rows)
}

/** Parts of one map this far apart in time (between any of its recorders) are still one fight. */
const FIGHT_GAP_MS = 10 * 60_000

/**
 * The account that uploaded each segment (its row's user_id, the server's record): the analysis' recorder
 * identity (merge.ts), never what the file says about its recorder. `sources[i]` is `segments[i]`'s row.
 */
export function segmentAccounts(segments: RecordingSegment[], sources: { user_id: string }[]): (s: RecordingSegment) => string | null {
  const account = new Map(segments.map((s, i) => [s, sources[i]?.user_id ?? null]))
  return (s) => account.get(s) ?? null
}

/** Downloads and reads these rows' files within the FULL_EVENTS budget (see below). */
export async function readRows(db: SupabaseClient, gd: GameData, rows: RecordingRow[]): Promise<ReadSegments> {
  // One file at a time from download to its parsed events (a few downloads ahead): the compressed files
  // are never all held at once. Each read file is kept whole while the fight fits FULL_EVENTS; past it,
  // every file keeps only what its own recorder alone has (lighten) and the files that see the most of
  // the fight are read whole again (chooseFull).
  let budgetLeft = FULL_EVENTS
  const read = await mapLimit(rows, DOWNLOADS_AT_ONCE, async (row) => {
    // a row points only into its own session/user folder (the database checks it too)
    const file = !row.purged_at && inOwnFolder(row) ? await readRowFile(db, row, gd) : null
    const parsed = file?.read ?? null
    // garbage (never a recording, whatever the worker): its file goes at once (below)
    if (!parsed) return { row, segment: null, refused: !!file?.garbage, rejected: 0, units: new Set<string>(), events: 0, cost: 0 }
    const events = parsed.segment.events.length
    const units = coverageUnits(parsed.segment)
    // its events, or its size when its events are few and fat (what the memory really holds)
    const cost = Math.max(events, Math.ceil(parsed.bytes / BYTES_PER_EVENT))
    budgetLeft -= cost
    // past the budget, files are held light from here on (the whole ones so far are lightened below)
    return {
      row,
      segment: budgetLeft >= 0 ? parsed.segment : lighten(parsed.segment),
      refused: false,
      rejected: parsed.rejected,
      units,
      events,
      cost,
    }
  })
  io.events += read.reduce((n, r) => n + r.events, 0)
  // a garbage file never goes into a report: it is removed now, not kept 7 days against the storage
  // budget (best effort: the analysis goes on without it either way)
  const refused = read.filter((r) => r.refused).map((r) => r.row)
  let purgedRejected = 0
  let purgeError: string | null = null
  if (refused.length) {
    try {
      purgedRejected = await purgeRejectedFiles(db, refused)
    } catch (error) {
      purgeError = (error as Error).message
      console.warn(`arquivos recusados não removidos: ${purgeError}`)
    }
  }
  if (budgetLeft < 0) {
    io.overBudget++
    for (const r of read) if (r.segment) r.segment = lighten(r.segment)
    const chosen = chooseFull(
      read.filter((r) => r.segment).map((r) => ({ r, units: r.units, events: r.cost })),
      FULL_EVENTS,
    ).map((c) => c.r)
    for (const r of chosen) {
      const parsed = (await readRowFile(db, r.row, gd))?.read
      if (parsed) r.segment = parsed.segment
    }
  }
  const segments: RecordingSegment[] = []
  const sources: RecordingRow[] = []
  let rejected = 0
  let badFiles = 0
  for (const r of read) {
    if (r.segment) {
      // lightened here (over the budget); a light copy sent by the app counts as a file
      if (r.segment.events.length < r.events) io.lightened++
      else io.files++
    }
    if (!r.segment) badFiles++
    else {
      segments.push(r.segment)
      sources.push(r.row)
      rejected += r.rejected
    }
  }
  // the newest upload analyzed, on the DATABASE clock (the worker's clock may differ by a few ms)
  const lastUploadAt = rows.reduce<string | null>((max, r) => (max == null || r.uploaded_at > max ? r.uploaded_at : max), null)
  fillServers(segments)
  await forgetUnconfirmedClusters(db, segments, sources)
  return { segments, sources, rejected, badFiles, purgedRejected, purgeError, lastUploadAt }
}

/**
 * Sessions recorded without their map, in the battles this session just linked: their reports take the
 * battle's map (fillMaps). Without this, one analyzed before any session with a map kept "Mapa ?" for
 * good (nothing re-analyzes it when another session places the battle). Only sessions with a recording
 * of no map are read.
 */
/** This session's fights recorded without a map take the map of the battle each joined (fillMaps): saved again. */
async function fillOwnMaps(db: SupabaseClient, gd: GameData, sessionId: string, report: BattleReport, byIndex: Map<number, string>) {
  if (!report.battles.some((b) => b.cluster == null) || !byIndex.size) return
  const { data: places, error } = await db
    .from('battles')
    .select('id, cluster, server')
    .in('id', [...new Set(byIndex.values())])
  if (error) throw new Error(error.message)
  const byId = new Map(
    (places ?? []).map((p) => [p.id as string, { cluster: p.cluster as string | null, server: p.server as string | null }]),
  )
  if (
    fillMaps(
      report,
      byIndex,
      byId,
      (c) => gd.clusterName(c),
      (c) => gd.minimap(c),
    )
  )
    await saveReportFile(db, 'sessions', sessionId, report)
}

async function fillSiblingMaps(db: SupabaseClient, gd: GameData, battleIds: string[], except: string): Promise<void> {
  if (!battleIds.length) return
  const { data: places, error } = await db.from('battles').select('id, cluster, server').in('id', battleIds).not('cluster', 'is', null)
  if (error) throw new Error(error.message)
  if (!places?.length) return
  const byId = new Map(places.map((p) => [p.id as string, { cluster: p.cluster as string | null, server: p.server as string | null }]))
  const { data: links, error: linkError } = await db
    .from('battle_sessions')
    .select('session_id, battle_index, battle_id')
    .in('battle_id', [...byId.keys()])
    .neq('session_id', except)
  if (linkError) throw new Error(linkError.message)
  const sessions = [...new Set((links ?? []).map((l) => l.session_id as string))]
  if (!sessions.length) return
  const { data: blind, error: blindError } = await db
    .from('recordings')
    .select('session_id')
    .in('session_id', sessions)
    .is('cluster', null)
    .limit(1000)
  if (blindError) throw new Error(blindError.message)
  const candidates = [...new Set((blind ?? []).map((r) => r.session_id as string))]
  if (!candidates.length) return
  // one being analyzed right now saves its own report (with the map, once linked): never overwrite it
  const { data: busy, error: busyError } = await db
    .from('reports')
    .select('session_id')
    .in('session_id', candidates)
    .gt('claimed_until', new Date().toISOString())
  if (busyError) throw new Error(busyError.message)
  const skip = new Set((busy ?? []).map((r) => r.session_id as string))
  for (const id of candidates.filter((x) => !skip.has(x))) {
    const report = await readReportFile<BattleReport>(db, 'sessions', id)
    if (!report) continue
    const byIndex = new Map(
      (links ?? []).filter((l) => l.session_id === id).map((l) => [l.battle_index as number, l.battle_id as string] as [number, string]),
    )
    if (
      fillMaps(
        report,
        byIndex,
        byId,
        (c) => gd.clusterName(c),
        (c) => gd.minimap(c),
      )
    ) {
      await saveReportFile(db, 'sessions', id, report)
      // its fight changed (the map): a battle that copied it is rebuilt
      await stampAnalyzed(db, id)
    }
  }
}

/** A session's analysis changed (claim_battle_rebuild compares it with what each battle read). */
async function stampAnalyzed(db: SupabaseClient, sessionId: string): Promise<void> {
  const { error } = await db.from('reports').update({ analyzed_at: new Date().toISOString() }).eq('session_id', sessionId)
  if (error) console.warn(`marca da análise (sessão ${sessionId}): ${error.message}`)
}

/** Lines in a file (its newline bytes), without decoding it. */
export function lineCount(bytes: Buffer): number {
  return lineStats(bytes).lines
}

/** Lines in a file and its longest line (bytes), without decoding it. */
export function lineStats(bytes: Buffer): { lines: number; longest: number } {
  let lines = 0
  let longest = 0
  let start = 0
  for (let i = bytes.indexOf(0x0a); i !== -1; i = bytes.indexOf(0x0a, i + 1)) {
    lines++
    longest = Math.max(longest, i - start)
    start = i + 1
  }
  return { lines, longest: Math.max(longest, bytes.length - start) }
}

/** A file's bytes as a re-validated segment (and its text size); null when it is not a readable recording. */
export function readSegment(bytes: Buffer, gd: GameData): SegmentRead | null {
  return readSegmentFile(bytes, gd).read
}

export interface SegmentRead {
  segment: RecordingSegment
  rejected: number
  bytes: number
}

/**
 * readSegment, saying also whether a refused file is garbage: never a recording whatever the worker's
 * version (not gzip or a segment, inflating or with lines past any real recording, an impossible time).
 * Garbage is removed at once (readRows). A file refused for what another worker might read (a newer segment
 * version, events this game data does not know) is only skipped.
 */
export function readSegmentFile(bytes: Buffer, gd: GameData): { read: SegmentRead | null; garbage: boolean } {
  let raw: Buffer
  try {
    // a file that inflates past any real recording is refused (a "gzip bomb" would take the worker down)
    raw = bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes, { maxOutputLength: MAX_INFLATED_BYTES }) : bytes
  } catch {
    return { read: null, garbage: true }
  }
  if (raw.length > MAX_INFLATED_BYTES) return { read: null, garbage: true }
  // and so is one with more lines than a whole analysis holds (FULL_EVENTS), counted before any line is
  // read: ~400 KB of gzip can be 9 million tiny valid events, several times the worker's memory; or with
  // a line no real event comes near (one huge line is parsed into memory at once)
  const { lines, longest } = lineStats(raw)
  if (lines > FULL_EVENTS || longest > MAX_LINE_BYTES) return { read: null, garbage: true }
  if (!segmentHeader(raw)) return { read: null, garbage: true }
  try {
    const parsed = parseSegment(raw.toString('utf8'), gd)
    cleanMeta(parsed.segment.meta)
    // a map its own events do not back (a ChangeCluster with no Join after it) is unknown: it would keep
    // the recording out of its fight's battle (another map's) and make a battle of its own
    parsed.segment.meta.cluster = confirmedCluster(parsed.segment)
    return { read: { ...parsed, bytes: raw.length }, garbage: false }
  } catch {
    return { read: null, garbage: false }
  }
}

/** The first line is a segment's header (any version) with a possible time span. */
function segmentHeader(raw: Buffer): boolean {
  const end = raw.indexOf(0x0a)
  try {
    const head = JSON.parse(raw.subarray(0, end < 0 ? raw.length : end).toString('utf8')) as { meta?: Record<string, unknown> } | null
    const meta = head?.meta
    if (meta?.format !== SEGMENT_FORMAT) return false
    const { start, end: to } = meta as { start: unknown; end: unknown }
    return typeof start === 'number' && typeof to === 'number' && Number.isFinite(start) && Number.isFinite(to) && to >= start
  } catch {
    return false
  }
}

/** A cluster (map instance) id as the game gives it: "0309", "@ISLAND@…", letters, digits, _ @ . - only. */
export const CLUSTER_RE = /^[\w@.-]{1,64}$/

/**
 * The segment's header comes from the client like its events: what it says of the place, the recorder and
 * the app is kept only when it has the shape the game and the app give it (else it is unknown).
 */
export function cleanMeta(meta: RecordingSegment['meta']): void {
  const text = (v: unknown, re: RegExp) => typeof v === 'string' && re.test(v)
  if (meta.server != null && !text(meta.server, /^[\w.-]{1,100}(:\d{1,5})?$/)) meta.server = null
  if (meta.cluster != null && !text(meta.cluster, CLUSTER_RE)) meta.cluster = null
  const r = meta.recorder
  if (r != null && (typeof r !== 'object' || !isPlayerName(r.name) || (r.objectId != null && !Number.isInteger(r.objectId))))
    meta.recorder = null
  else if (r && r.guid != null && !text(r.guid, /^[\w-]{1,64}$/)) r.guid = null
  if (!text(meta.appVersion, /^[\w.+-]{1,40}$/)) meta.appVersion = ''
  if (!text(meta.gameDataVersion, /^[\w.+-]{1,40}$/)) meta.gameDataVersion = ''
  const clock = meta.clock as Partial<RecordingSegment['meta']['clock']> | null
  if (clock == null || typeof clock !== 'object') meta.clock = { offset: null, samples: 0, jitter: null }
  else {
    if (clock.offset != null && !Number.isFinite(clock.offset)) clock.offset = null
    if (clock.jitter != null && !Number.isFinite(clock.jitter)) clock.jitter = null
    if (!Number.isFinite(clock.samples)) clock.samples = 0
  }
}

/**
 * Events held whole at once in one analysis (all its files together). Measured 2026-12-02: ~140 bytes
 * an event once read, so ~400 MB; a 69-player fight is ~175k events per recorder, a 400-player one
 * about six times that, and a fight can have dozens of recorders seeing nearly the same thing.
 */
export const FULL_EVENTS = 3_000_000

/** The light copy of a recording (@ang/albion's lightSegment): what only its own recorder has. */
export const lighten = lightSegment

/** What a file sees of its fight: each character on screen, minute by minute, on its map. */
export function coverageUnits(segment: RecordingSegment): Set<string> {
  const units = new Set<string>()
  const where = `${segment.meta.server ?? ''}|${segment.meta.cluster ?? ''}`
  for (const e of segment.events) if (e.type === 'presence') units.add(`${where}|${e.objectId}|${Math.floor(e.ts / 60_000)}`)
  return units
}

/**
 * The files to read whole, within `budget` events: greedily the one that adds the most not yet seen
 * (characters × minutes), so two recorders side by side count about once and a recorder elsewhere in
 * the fight is taken early. Stops when nothing more is added or the budget is spent.
 */
export function chooseFull<T extends { units: Set<string>; events: number }>(items: T[], budget: number): T[] {
  const seen = new Set<string>()
  const left = [...items]
  const chosen: T[] = []
  let spent = 0
  while (left.length) {
    let best = -1
    let gain = 0
    for (let i = 0; i < left.length; i++) {
      const item = left[i] as T
      if (spent + item.events > budget && chosen.length) continue
      let g = 0
      for (const u of item.units) if (!seen.has(u)) g++
      if (g > gain) {
        gain = g
        best = i
      }
    }
    if (best < 0 || gain === 0) break
    const [item] = left.splice(best, 1) as [T]
    chosen.push(item)
    spent += item.events
    for (const u of item.units) seen.add(u)
  }
  return chosen
}

/**
 * The game server comes once, when the recorder enters a map: a part saved later in the same map has
 * none. It is the same server as the recorder's other parts in that map (the closest in time), and
 * without it the fight could not be matched with the battle it already is (nor the killboard region).
 */
export function fillServers(segments: RecordingSegment[]): void {
  for (const s of segments) {
    if (s.meta.server != null || s.meta.cluster == null) continue
    const who = s.meta.recorder?.name
    const same = segments.filter(
      (o) => o !== s && o.meta.server != null && o.meta.cluster === s.meta.cluster && o.meta.recorder?.name === who,
    )
    const gap = (o: RecordingSegment) => Math.min(Math.abs(o.meta.end - s.meta.start), Math.abs(s.meta.end - o.meta.start))
    const near = same.sort((a, b) => gap(a) - gap(b))[0]
    if (near && gap(near) <= SAME_MAP_GAP_MS) s.meta.server = near.meta.server
  }
}

/** Parts of the same map this close in time are the same visit (the recorder never left). */
const SAME_MAP_GAP_MS = 60 * 60_000

/**
 * (Re)analyzes every session whose report is stale, one claimed at a time (claim_session_analysis):
 * several workers can run side by side, each taking a different session.
 */
/** `only`: these sessions alone (tests share the local database with real sessions). */
export async function runOnce(db: SupabaseClient, gd: GameData, comps: Map<string, Comp>, only?: string[]): Promise<AnalyzeOutcome[]> {
  const out: AnalyzeOutcome[] = []
  for (;;) {
    const done = await heavy(async () => {
      // uploads still landing wait 30 s (one analysis per burst); `only` (tests) analyzes at once
      const { data: id, error } = await db.rpc('claim_session_analysis', {
        p_version: ANALYSIS_VERSION,
        p_quiet: only ? '0 seconds' : '30 seconds',
        p_only: only ?? null,
      })
      if (error) throw new Error(error.message)
      if (!id) return null
      return await tracked(
        db,
        'session_analysis',
        id as string,
        () => analyzeSession(db, gd, comps, id as string),
        (o) => ({
          ok: !o.error,
          detail: {
            error: o.error ?? undefined,
            recordings: o.recordings,
            battles: o.battles,
            linked: o.publicBattles,
            rejected: o.rejected,
            bad_files: o.badFiles,
            purged_rejected: o.purgedRejected || undefined,
            purge_error: o.purgeError ?? undefined,
          },
        }),
      )
    })
    if (!done) return out
    out.push(done)
  }
}

/**
 * The later of two database timestamps, returned verbatim: re-formatting would drop the microseconds
 * and leave generated_at a hair before roles_at, re-analyzing forever.
 */
export function latest(a: string | null, b: string | null): string | null {
  if (a == null || b == null) return a ?? b
  const [ta, tb] = [Date.parse(a), Date.parse(b)]
  if (ta !== tb) return ta > tb ? a : b
  return a > b ? a : b
}

const DOWNLOADS_AT_ONCE = 6

/** Like Promise.all over items, with at most `limit` tasks running (results keep the input order). */
export async function mapLimit<T, R>(items: T[], limit: number, task: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length)
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const i = next++
      out[i] = await task(items[i] as T)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return out
}
