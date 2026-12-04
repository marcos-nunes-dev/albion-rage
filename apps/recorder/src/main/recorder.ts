// One run of the app: capture stream -> journal pcap (crash-safe, valid as it is) + live decoding
// (identity, status) + segments saved on demand / on exit, next to the session info.

import { createWriteStream, mkdirSync, type WriteStream, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { promisify } from 'node:util'
import { gzip as gzipCallback } from 'node:zlib'
import { CaptureSession, type RecordingSegment, serializeSegment } from '@ang/albion'
import type { GameData } from '@ang/game-data'
import { PcapStream } from '@ang/protocol'
import type { SessionInfo } from '@ang/session'
import { LiveTracker } from './live'
import { type PendingUpload, readPending, writeAtomic, writePending } from './uploads'

/** Compression off the main thread (libuv pool): a long recording does not freeze the app on save. */
const gzip = promisify(gzipCallback)

export class Recorder {
  readonly live = new LiveTracker()
  readonly folder: string
  packets = 0
  savedSegments = 0
  private readonly stream = new PcapStream()
  private readonly capture: CaptureSession
  private journal: WriteStream | null = null
  /** Closed (the app quitting) or broken (disk full, drive gone): the capture's bytes are not written any more. */
  private journalDone = false
  /**
   * What each segment was at its last save (events, end, the session windows): an unchanged one is not
   * written, compressed or cut into parts again. Every save redid every map of the run.
   */
  private readonly written = new Map<number, string>()
  /** The run's start (in every file name it writes): what "clear everything" leaves alone. */
  readonly stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)

  constructor(gd: GameData, baseDir: string, appVersion: string) {
    this.folder = join(baseDir, this.stamp.slice(0, 10))
    this.capture = new CaptureSession(gd, { appVersion, onMessage: (m) => this.live.onMessage(m) })
  }

  /** Bytes from the capture helper (a pcap stream). */
  handleChunk(chunk: Buffer): void {
    this.openJournal()?.write(chunk)
    for (const udp of this.stream.push(chunk)) {
      this.packets++
      this.live.onDatagram()
      this.capture.handleDatagram(udp)
    }
  }

  /** A key pressed as a drop call (attack) or a defense mark (defense), recorded as a local event. */
  signal(key: string, kind: 'attack' | 'defense'): void {
    this.capture.addLocal({ type: 'signal', ts: Date.now(), key, kind })
  }

  /** When this app was in which session: only those stretches of the recording go to that session. */
  private readonly windows: { id: string; from: number; to: number | null }[] = []

  enterSession(id: string, at = Date.now()): void {
    const open = this.windows.at(-1)
    if (open && open.to == null && open.id === id) return
    this.leaveSession(at)
    this.windows.push({ id, from: at, to: null })
  }

  leaveSession(at = Date.now()): void {
    const open = this.windows.at(-1)
    if (open && open.to == null) open.to = at
  }

  /**
   * Writes the whole recording of this run to this PC (overwrites the previous save of the run), and,
   * for each stretch spent in a session, the parts (PART_MS each) of each segment inside it, queued for
   * upload (`<file>.upload.json`, see uploads.ts). A part is re-queued only when it changed.
   */
  save(session: SessionInfo | null): Promise<string[]> {
    // one save at a time: an autosave and a manual save never write the same files together
    const run = this.saving.then(() => this.write(session))
    this.saving = run.catch(() => undefined)
    return run
  }

  private saving: Promise<unknown> = Promise.resolve()

  private async write(session: SessionInfo | null): Promise<string[]> {
    mkdirSync(this.folder, { recursive: true })
    const me = this.live.identity
    const safe = (v: string | null) => (v ?? 'sem-mapa').replace(/[^\w-]/g, '')
    const files: string[] = []
    const windows = this.windows.map((w) => `${w.id}:${w.from}:${w.to}`).join(',')
    for (const [i, segment] of this.capture.finish().entries()) {
      // named after the character that recorded this stretch: switching characters later neither
      // renames nor re-uploads it
      const character = segment.meta.recorder?.name ?? me?.name ?? null
      const who = (character ?? 'gravador').replace(/[^\w-]/g, '')
      const base = `${who}-${this.stamp}.${i + 1}-${safe(segment.meta.cluster)}`
      const file = join(this.folder, `${base}.ndjson.gz`)
      files.push(file)
      const state = `${base}|${segment.events.length}|${segment.meta.end}|${segment.raw.length}|${windows}`
      if (this.written.get(i) === state) continue
      writeAtomic(file, await gzip(serializeSegment(segment)))
      // a recorder whose character is not known yet (started inside the map, no zone change) still
      // uploads: the analysis finds it by its own casts
      const guild = segment.meta.recorder?.name === me?.name ? (me?.guild ?? '') : ''
      for (const w of this.windows) await writeSessionParts(segment, { folder: this.folder, base, character, guild, window: w })
      this.written.set(i, state)
    }
    if (session) writeFileSync(join(this.folder, `sessao-${session.id}.json`), JSON.stringify(session, null, 2))
    this.savedSegments = files.length
    return files
  }

  async close(session: SessionInfo | null): Promise<string[]> {
    const files = this.packets ? await this.save(session) : []
    // the helper may still send a chunk while it stops: nothing is written after the end
    this.journalDone = true
    this.journal?.end()
    return files
  }

  /** The raw capture on disk; null once closed or broken (a write error stops it, never the app). */
  private openJournal(): WriteStream | null {
    if (this.journalDone) return null
    if (!this.journal) {
      mkdirSync(this.folder, { recursive: true })
      const journal = createWriteStream(join(this.folder, `captura-${this.stamp}.pcap`))
      // disk full, drive removed: an unhandled stream error crashed the app
      journal.on('error', (error) => {
        console.error('captura bruta', error)
        this.journalDone = true
      })
      this.journal = journal
    }
    return this.journal
  }
}

/**
 * A session's stretch of a segment goes up in parts of this length (from the moment the app joined
 * the session): a part in the past never changes, so it is sent once; only the current one is sent
 * again as it grows, and no file of a long fight nears the storage's size limit.
 */
export const PART_MS = 10 * 60_000

/**
 * Writes the parts (PART_MS each) of a segment inside a session window, each queued for upload
 * (`<file>.upload.json`, uploads.ts). A part is re-queued only when it changed. Used by the live save
 * and by a fight sent after the fact from a recording made without a session (past-fights.ts).
 */
export async function writeSessionParts(
  segment: RecordingSegment,
  o: { folder: string; base: string; character: string | null; guild: string; window: { id: string; from: number; to: number | null } },
): Promise<string[]> {
  const files: string[] = []
  const w = o.window
  for (const [k, part] of sessionParts(segment, w)) {
    const partFile = join(o.folder, `${o.base}.sessao-${w.id.slice(0, 8)}-${w.from}.p${k}.ndjson.gz`)
    const previous = readPending(partFile)
    const last = part.meta.end
    if (previous && previous.meta.events === part.events.length && previous.meta.lastTs === last) continue
    writeAtomic(partFile, await gzip(serializeSegment(part)))
    // read again: an upload of the previous version may have finished while this one was compressed
    const latest = readPending(partFile) ?? previous
    const pending: PendingUpload = {
      fileName: basename(partFile),
      character: o.character ?? 'desconhecido',
      guild: o.guild,
      sessionId: w.id,
      server: part.meta.server,
      cluster: part.meta.cluster,
      start: part.meta.start,
      end: part.meta.end,
      meta: {
        events: part.events.length,
        lastTs: last,
        appVersion: part.meta.appVersion,
        gameDataVersion: part.meta.gameDataVersion,
      },
      savedAt: Date.now(),
      uploadedAt: latest?.uploadedAt ?? null,
      // the server's say on the file (light or full) holds for its later versions
      ...(latest?.mode ? { mode: latest.mode } : {}),
      // refused for good (removed from the session…): its growth is not sent, nor reported, again
      ...(latest?.refused ? { refused: true, failed: latest.failed } : {}),
    }
    writePending(partFile, pending)
    files.push(partFile)
  }
  return files
}

export function sessionParts(segment: RecordingSegment, w: { from: number; to: number | null }): [number, RecordingSegment][] {
  const until = w.to ?? Number.POSITIVE_INFINITY
  const first = segment.events[0]?.ts
  const last = segment.events.at(-1)?.ts
  if (first == null || last == null || last < w.from || first >= until) return []
  const out: [number, RecordingSegment][] = []
  for (let k = Math.max(0, Math.floor((first - w.from) / PART_MS)); w.from + k * PART_MS <= Math.min(last, until); k++) {
    const part = slice(segment, w.from + k * PART_MS, Math.min(w.from + (k + 1) * PART_MS, until))
    if (part) out.push([k, part])
  }
  return out
}

/** Events that set state the rest of the segment relies on (who an object is, what it wears…). */
const STATE_TYPES = new Set(['join', 'cluster', 'gameServer', 'party', 'character', 'equipment', 'mounted'])

/**
 * The part of a segment between two times (same clock estimate: it came from the whole segment). A
 * session joined mid-map still needs what was learned before it: the part starts with the latest
 * state from before the window (the recorder's own join, the map, and who each object still in view
 * is, its gear and mount), so the analysis can name the players and find the recorder itself.
 */
function slice(segment: RecordingSegment, from: number, to: number): RecordingSegment | null {
  // [from, to): two parts side by side never share an event
  const events = segment.events.filter((e) => e.ts >= from && e.ts < to)
  if (!events.length) return null
  const state = new Map<string, (typeof segment.events)[number]>()
  for (const e of segment.events) {
    if (e.ts >= from) continue
    const objectId = (e as { objectId?: number }).objectId
    if (e.type === 'leave' && objectId != null) {
      for (const k of [...state.keys()]) if (k.endsWith(`|${objectId}`)) state.delete(k)
      continue
    }
    if (!STATE_TYPES.has(e.type)) continue
    state.set(e.type === 'join' || objectId == null ? e.type : `${e.type}|${objectId}`, e)
  }
  const context = [...state.values()].sort((a, b) => a.ts - b.ts)
  const all = [...context, ...events]
  return {
    meta: {
      ...segment.meta,
      start: (all[0] as { ts: number }).ts,
      end: (events.at(-1) as { ts: number }).ts,
      stats: { ...segment.meta.stats, events: all.length },
    },
    events: all,
    raw: segment.raw.filter((r) => r.ts >= from && r.ts < to),
  }
}
