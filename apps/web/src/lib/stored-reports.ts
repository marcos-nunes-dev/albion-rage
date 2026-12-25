// The reports' files (storage, private bucket): read only on the server, with the service key, and
// only after the database said the reader may see them (battles are public; a session's report is
// public when the session is open, else unlocked by its password). Never imported by a client file.

import 'server-only'
import type { BattleReport } from '@ang/analysis'
import { type PanelShape, panelShape } from '@ang/report'
import { readReportFile } from '@ang/server/reports'
import { must } from './db'
import { versionedStorage } from './report-bytes'
import { serviceClient } from './service-client'
import { type BattleSide, pickSide, sideFileId, sidesOf } from './sides'
import { publicClient } from './supabase'

/** The battle's row as a report read needs it (a route that already read it passes it: one version). */
export interface BattleReportRow {
  report_stored: boolean | null
  sides: unknown
  report_at: string | null
}

export interface StoredBattleReport {
  report: BattleReport
  /** The side whose reading it is (its key; null: the battle has one side only). */
  side: string | null
  /**
   * The side asked had no file yet (a rebuild in progress) and this is the default side's reading: shown,
   * but never kept under the side asked (it would stay the wrong side's for that report version).
   */
  fallback: boolean
}

/**
 * A battle's report: its file when stored there, else the database column (older reports). Several
 * sides recorded: the reading of the side ?lado names (sides.ts), the default side's otherwise. `row`:
 * the battle's row the caller already read, so the report read is the version its cache key names.
 */
export async function battleReport(id: string, lado?: string | null, row?: BattleReportRow): Promise<StoredBattleReport | null> {
  const data =
    row ??
    must(
      await publicClient().from('battles').select('report_stored, sides, report_at').eq('id', id).maybeSingle(),
      'Não foi possível ler a batalha',
    )
  if (!data) return null
  const sides = sidesOf(data.sides)
  const side = pickSide(sides, lado)
  const key = reportVersionKey(id, side?.key, data.report_at)
  const kept = recent.get(key)
  if (kept && Date.now() - kept.at < RECENT_MS) {
    // read again while kept: kept longer (a reader opening the drops tab's cards one by one), and last to
    // go (the oldest read goes first, not the first one read: a much-read fight outlived a 5th one opened)
    kept.at = Date.now()
    recent.delete(key)
    recent.set(key, kept)
    return kept.report
  }
  const entry = { at: Date.now(), report: readBattleReport(id, sides, side, data, key) }
  recent.set(key, entry)
  for (const [k, v] of recent) if (recent.size > RECENT_MAX || Date.now() - v.at >= RECENT_MS) recent.delete(k)
  // a failed read, none, or another side's reading is not kept
  const drop = () => {
    if (recent.get(key) === entry) recent.delete(key)
  }
  entry.report.then((r) => {
    if (!r || r.fallback) return drop()
    // only a help: a report it cannot read is still served (and refused by its own render)
    try {
      keepShape(key, panelShape(r.report))
    } catch {}
  }, drop)
  return entry.report
}

/** A battle's report as read: the battle, the side and the report's version (report_at, never null once built). */
export const reportVersionKey = (id: string, side: string | null | undefined, reportAt: string | null) => `${id}|${side ?? ''}|${reportAt}`

/**
 * What each report version read lately has (its panels: fights, cards, players' pages), kept small and long:
 * an ask for a card or a player the report does not have is refused without reading the file again (a
 * made-up name asked over and over downloaded and parsed a big fight's report each time).
 */
export function knownShape(key: string): PanelShape | undefined {
  return cached.shapes.get(key)
}
function keepShape(key: string, shape: PanelShape): void {
  cached.shapes.delete(key)
  cached.shapes.set(key, shape)
  for (const k of cached.shapes.keys()) {
    if (cached.shapes.size <= SHAPES_MAX) break
    cached.shapes.delete(k)
  }
}
const SHAPES_MAX = 500

/**
 * The last reports read, parsed, for a short while after their last read: a report's page asks for its panels
 * (each fight's tabs, then its cards and players' pages as they open), and each of those downloaded and parsed
 * the whole file again.
 * A few only: a big fight's report is tens of MB once parsed. Includes reads in progress.
 */
// one per process: Next bundles each route apart, each with its own copy of this module (lib/ops.ts)
const shared = globalThis as typeof globalThis & {
  __angStoredReports?: {
    recent: Map<string, { at: number; report: Promise<StoredBattleReport | null> }>
    sessions: Map<string, { at: number; report: Promise<BattleReport | null> }>
    shapes: Map<string, PanelShape>
  }
}
shared.__angStoredReports ??= { recent: new Map(), sessions: new Map(), shapes: new Map() }
const cached = shared.__angStoredReports
const recent = cached.recent
const RECENT_MAX = 4
const RECENT_MS = 2 * 60_000

async function readBattleReport(
  id: string,
  sides: BattleSide[],
  side: BattleSide | null,
  data: BattleReportRow,
  version: string,
): Promise<StoredBattleReport | null> {
  const asked = side?.key ?? null
  // the battle's own file and the database column hold the default side's reading
  const ofDefault = (report: BattleReport): StoredBattleReport => {
    const read = sides[0]?.key ?? null
    return { report, side: read, fallback: read !== asked }
  }
  if (data.report_stored) {
    // the file's bytes are kept by the report's version: a later miss above is a parse, not a download
    const db = versionedStorage(serviceClient(), version)
    const file = sideFileId(id, sides, side)
    const own = await readReportFile<BattleReport>(db, 'battles', file)
    if (own) return { report: own, side: asked, fallback: false }
    // a side's file not there (a rebuild in progress): the default side's, which names its side
    const first = file !== id ? await readReportFile<BattleReport>(db, 'battles', id) : null
    if (first) return ofDefault(first)
  }
  const old = must(await publicClient().from('battles').select('report').eq('id', id).maybeSingle(), 'Não foi possível ler o relatório')
  const report = (old?.report as BattleReport | null) ?? null
  return report ? ofDefault(report) : null
}

/**
 * A session's report file, for a reader the database already let in (open session, or unlocked). By its
 * version (the row's): kept parsed a short while, as a battle's, for the tabs its page fetches next.
 */
export function sessionReportFile(id: string, version: string): Promise<BattleReport | null> {
  const key = `${id}|${version}`
  const kept = recentSessions.get(key)
  if (kept && Date.now() - kept.at < RECENT_MS) {
    // read again while kept: kept longer, and last to go (as a battle's)
    kept.at = Date.now()
    recentSessions.delete(key)
    recentSessions.set(key, kept)
    return kept.report
  }
  const entry = { at: Date.now(), report: readReportFile<BattleReport>(versionedStorage(serviceClient(), version), 'sessions', id) }
  recentSessions.set(key, entry)
  for (const [k, v] of recentSessions) if (recentSessions.size > RECENT_SESSIONS || Date.now() - v.at >= RECENT_MS) recentSessions.delete(k)
  const drop = () => {
    if (recentSessions.get(key) === entry) recentSessions.delete(key)
  }
  entry.report.then((r) => r ?? drop(), drop)
  return entry.report
}
const recentSessions = cached.sessions
const RECENT_SESSIONS = 2

/** A session's report row as the site checks it (service key: only after the reader was let in). */
export async function sessionReportRow(
  id: string,
): Promise<{ report_stored: boolean | null; generated_at: string | null; analysis_version: string | null; error: string | null } | null> {
  return must(
    await serviceClient().from('reports').select('report_stored, generated_at, analysis_version, error').eq('session_id', id).maybeSingle(),
    'Não foi possível ler o relatório da sessão',
  )
}
