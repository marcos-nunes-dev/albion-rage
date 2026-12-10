// One run of the app: capture stream -> capture journal (captura-*.pcap.gz, a valid gzipped pcap as it
// is, a new file each UTC day) + live decoding (identity, status) + segments: each map written when it
// ends and let go of, the map being recorded saved now and then (controller.ts) and on exit. A fight
// sent from the app goes up in the parts of its window (writeSessionParts).

import { createWriteStream, existsSync, mkdirSync, renameSync, statSync, unlinkSync, type WriteStream } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { constants, createGzip, type Gzip } from 'node:zlib'
import { CaptureSession, type RecordingSegment, serializedChunks } from '@ang/albion'
import type { GameData } from '@ang/game-data'
import { PcapStream } from '@ang/protocol'
import { LiveTracker } from './live'
import { type PendingUpload, readPending, writePending } from './uploads'

/** The capture journal is flushed to disk at least this often (what a crash or power cut may lose). */
const JOURNAL_FLUSH_MS = 30_000
/**
 * Bytes waiting in the journal's gzip stream (a disk stalled, an antivirus scanning the file): past this,
 * the journal skips the capture's bytes until it catches up, instead of growing in memory. The journal is
 * for debugging; the fights never depend on it.
 */
const JOURNAL_MAX_PENDING = 32 * 1024 * 1024
const DAY_MS = 86_400_000

/** A time's UTC day: the day folders' names. */
export const utcDay = (t: number): string => new Date(t).toISOString().slice(0, 10)
/** A time as file names carry it (2026-12-09T18-39-34). */
const fileStamp = (t: number): string => new Date(t).toISOString().replace(/[:.]/g, '-').slice(0, 19)

export interface RecorderOptions {
  /** Keep the capture journal (Configs: raw capture kept 0 days = none). Default on. */
  rawCapture?: boolean
  /** A new UTC day began: a new journal and day folder (the controller cleans then). */
  onRotate?(): void
  now?(): number
}

interface Journal {
  path: string
  gzip: Gzip
  file: WriteStream
  /** The next UTC midnight: the journal moves to the new day's folder then. */
  until: number
  flushedAt: number
}

export class Recorder {
  readonly live = new LiveTracker()
  packets = 0
  private readonly stream = new PcapStream()
  private readonly capture: CaptureSession
  private journal: Journal | null = null
  /** Closed (the app quitting) or broken (disk full, drive gone): the capture's bytes are not written any more. */
  private journalDone = false
  /** The run ended (the app quitting): no file of it is open any more. */
  private closed = false
  private rawCapture: boolean
  /** The run's segment files by number (its maps in order, from 1), and what each was when written. */
  private readonly segments = new Map<number, { file: string; state: string }>()
  /** Maps finished and handed to the writer: numbers 1..numbered. The map being recorded is numbered + 1. */
  private numbered = 0
  /** Bytes this run put on disk (segments written, journals closed): the space limit's estimate. */
  private writtenBytes = 0
  private readonly now: () => number
  /** The run's start (in every segment file name it writes). */
  readonly stamp: string

  constructor(
    gd: GameData,
    private readonly baseDir: string,
    appVersion: string,
    private readonly o: RecorderOptions = {},
  ) {
    this.now = o.now ?? Date.now
    this.stamp = fileStamp(this.now())
    this.rawCapture = o.rawCapture ?? true
    // no raw messages in memory: the journal has every byte, and the upload never carried them
    this.capture = new CaptureSession(gd, { appVersion, keepRaw: false, onMessage: (m) => this.live.onMessage(m) })
  }

  /** Today's folder (UTC), where new files go; the recordings folder itself until today has one. */
  get folder(): string {
    const today = join(this.baseDir, utcDay(this.now()))
    return existsSync(today) ? today : this.baseDir
  }

  /** Bytes from the capture helper (a pcap stream). */
  handleChunk(chunk: Buffer): void {
    const datagrams = this.stream.push(chunk)
    this.writeJournal(this.stream.complete)
    for (const udp of datagrams) {
      this.packets++
      this.live.onDatagram()
      this.capture.handleDatagram(udp)
    }
    // a map ended (zone change, login): written out now, nothing of it stays in memory
    if (this.capture.finishedMaps) void this.writeFinished().catch((e) => console.error('salvar mapa', e))
  }

  /** Writes the map being recorded to this PC (and any map just finished). Resolves with the run's files. */
  save(): Promise<string[]> {
    const finished = this.writeFinished()
    const n = this.numbered + 1
    const events = this.capture.currentEvents
    // unchanged since its last save: not built, compressed nor written again
    const current = events && this.segments.get(n)?.state.split('|')[1] !== String(events) ? this.capture.finish().at(-1) : undefined
    return finished.then(() => this.queue(async () => (current ? await this.writeSegment(n, current) : undefined))).then(() => this.files())
  }

  /** Every segment file of the run so far. */
  files(): string[] {
    return [...this.segments.values()].map((s) => s.file)
  }

  get savedSegments(): number {
    return this.segments.size
  }

  /** Bytes this run wrote to disk so far (the open journal's included). */
  bytesWritten(): number {
    return this.writtenBytes + (this.journal?.file.bytesWritten ?? 0)
  }

  /** Files open for writing: the journal and the map being recorded (cleaning never touches them). */
  openFiles(): Set<string> {
    const open = new Set<string>()
    if (this.closed) return open
    if (this.journal) open.add(this.journal.path)
    const current = this.segments.get(this.numbered + 1)?.file
    if (current) open.add(current)
    return open
  }

  /** The journal's tail on disk when the game went quiet (the controller's heartbeat calls it). */
  flushJournal(): void {
    const j = this.journal
    if (j && this.now() - j.flushedAt >= JOURNAL_FLUSH_MS) {
      j.flushedAt = this.now()
      j.gzip.flush(constants.Z_SYNC_FLUSH)
    }
  }

  /** Keep the capture journal or not (Configs); turned off, the open one is closed now. */
  setRawCapture(on: boolean): void {
    this.rawCapture = on
    if (!on) void this.closeJournal()
  }

  async close(): Promise<string[]> {
    const files = this.packets ? await this.save() : this.files()
    // the helper may still send a chunk while it stops: nothing is written after the end
    this.journalDone = true
    this.closed = true
    await this.closeJournal()
    // a journal closed at the day's turn may still be finishing: the run ends with it on disk
    await Promise.all(this.closing)
    return files
  }

  /** One write at a time, in order: a map's save and its final version never cross. */
  private queue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.writing.then(task)
    this.writing = run.catch(() => undefined)
    return run
  }

  private writing: Promise<unknown> = Promise.resolve()

  /** The maps finished since the last call, numbered and queued for writing (held only until written). */
  private writeFinished(): Promise<void> {
    const maps = this.capture.drain().map((segment) => ({ n: ++this.numbered, segment }))
    if (!maps.length) return this.queue(async () => undefined)
    return this.queue(async () => {
      for (const { n, segment } of maps) await this.writeSegment(n, segment)
    })
  }

  private async writeSegment(n: number, segment: RecordingSegment): Promise<void> {
    const previous = this.segments.get(n)
    // named after the character that recorded this stretch: switching characters later neither renames
    // nor re-uploads it
    const who = (segment.meta.recorder?.name ?? this.live.identity?.name ?? 'gravador').replace(/[^\w-]/g, '')
    const cluster = (segment.meta.cluster ?? 'sem-mapa').replace(/[^\w-]/g, '')
    // a map stays in the folder it was first written to (a map open at midnight is not split)
    const folder = previous ? dirname(previous.file) : join(this.baseDir, utcDay(this.now()))
    const file = join(folder, `${who}-${this.stamp}.${n}-${cluster}.ndjson.gz`)
    const state = `${file}|${segment.events.length}|${segment.meta.end}`
    if (previous?.state === state) return
    mkdirSync(folder, { recursive: true })
    const before = previous && previous.file === file ? sizeOf(file) : 0
    this.writtenBytes += (await writeSegmentFile(file, segment)) - before
    // the map got its name after its first save (the zone known later): the old file goes
    if (previous && previous.file !== file) {
      try {
        unlinkSync(previous.file)
      } catch {
        // gone already
      }
    }
    this.segments.set(n, { file, state })
  }

  /** The capture's bytes on disk, whole records only; a new file each UTC day. Never stops the app. */
  private writeJournal(bytes: Buffer): void {
    if (!bytes.length || this.journalDone || !this.rawCapture) return
    const now = this.now()
    if (this.journal && now >= this.journal.until) {
      void this.closeJournal()
      this.o.onRotate?.()
    }
    const j = this.journal ?? this.openJournal(now)
    if (!j || j.gzip.writableLength > JOURNAL_MAX_PENDING) return
    j.gzip.write(bytes)
    if (now - j.flushedAt >= JOURNAL_FLUSH_MS) {
      j.flushedAt = now
      j.gzip.flush(constants.Z_SYNC_FLUSH)
    }
  }

  private openJournal(now: number): Journal | null {
    const header = this.stream.fileHeader
    if (!header) return null
    try {
      const folder = join(this.baseDir, utcDay(now))
      mkdirSync(folder, { recursive: true })
      const path = join(folder, `captura-${fileStamp(now)}.pcap.gz`)
      // level 1: the journal is written all the time, during fights too (~57% smaller than the plain pcap)
      const gzip = createGzip({ level: 1 })
      const file = createWriteStream(path)
      const broken = (error: Error) => {
        // disk full, drive removed: an unhandled stream error crashed the app
        console.error('captura bruta', error)
        this.journalDone = true
        if (this.journal?.path === path) this.journal = null
      }
      gzip.on('error', broken)
      file.on('error', broken)
      gzip.pipe(file)
      gzip.write(header)
      this.journal = { path, gzip, file, until: (Math.floor(now / DAY_MS) + 1) * DAY_MS, flushedAt: now }
      return this.journal
    } catch (error) {
      console.error('captura bruta', error)
      this.journalDone = true
      return null
    }
  }

  /** Journals still being closed (their gzip's end written). */
  private readonly closing = new Set<Promise<void>>()

  private closeJournal(): Promise<void> {
    const j = this.journal
    this.journal = null
    if (!j) return Promise.resolve()
    const done = new Promise<void>((resolve) => {
      const done = () => {
        this.writtenBytes += j.file.bytesWritten
        resolve()
      }
      j.file.once('close', done)
      j.file.once('error', done)
      j.gzip.end()
    })
    this.closing.add(done)
    void done.then(() => this.closing.delete(done))
    return done
  }
}

const sizeOf = (file: string): number => {
  try {
    return statSync(file).size
  } catch {
    return 0
  }
}

/**
 * Writes a segment gzipped, in pieces (serializedChunks) with a pause between them: a big map never
 * holds the app (a whole-string save blocked it for seconds) nor doubles its memory. Written to a temp
 * file and renamed: a reader never sees it half-written. Resolves with the file's size.
 */
export async function writeSegmentFile(file: string, segment: RecordingSegment): Promise<number> {
  const temp = `${file}.tmp`
  await pipeline(Readable.from(paced(serializedChunks(segment))), createGzip(), createWriteStream(temp))
  renameSync(temp, file)
  return sizeOf(file)
}

async function* paced(chunks: Iterable<string>): AsyncGenerator<string> {
  for (const chunk of chunks) {
    yield chunk
    await new Promise((resolve) => setImmediate(resolve))
  }
}

/**
 * A sent fight's window goes up in parts of this length (from the window's start): a part never changes
 * once written, and no file of a long fight nears the storage's size limit.
 */
export const PART_MS = 10 * 60_000

/**
 * Writes the parts (PART_MS each) of a segment inside a sent fight's window (the session the server
 * opened for it), each queued for upload (`<file>.upload.json`, uploads.ts). The file name carries the
 * window's start (past-fights.ts tells a fight's parts by it). A part is re-queued only when it changed.
 */
export async function writeSessionParts(
  segment: RecordingSegment,
  o: { folder: string; base: string; character: string; guild: string; window: { id: string; from: number; to: number } },
): Promise<string[]> {
  const files: string[] = []
  const w = o.window
  for (const [k, part] of sessionParts(segment, w)) {
    const partFile = join(o.folder, `${o.base}.sessao-${w.id.slice(0, 8)}-${w.from}.p${k}.ndjson.gz`)
    const previous = readPending(partFile)
    const last = part.meta.end
    if (previous && previous.meta.events === part.events.length && previous.meta.lastTs === last) continue
    await writeSegmentFile(partFile, part)
    // read again: an upload of the previous version may have finished while this one was compressed
    const latest = readPending(partFile) ?? previous
    const pending: PendingUpload = {
      fileName: basename(partFile),
      character: o.character,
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
      // refused for good by the server: its growth is not sent, nor reported, again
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
 * window starting mid-map still needs what was learned before it: the part starts with the latest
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
