// One run of the app: capture stream -> capture journal (captura-*.pcap.gz, a valid gzipped pcap as it
// is, a new file each UTC day) + live decoding (identity, status) + segments: each map written when it
// ends and let go of, the map being recorded saved now and then (controller.ts) and on exit. A fight
// sent from the app goes up in the parts of its window (writeSessionParts).

import { createWriteStream, existsSync, mkdirSync, renameSync, statSync, unlinkSync, type WriteStream } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { constants, createGzip, type Gzip } from 'node:zlib'
import { CaptureSession, type RecordingSegment, serializedChunks, stateContext } from '@ang/albion'
import type { GameData } from '@ang/game-data'
import { PcapStream } from '@ang/protocol'
import { DigestBuilder, type SegmentDigest } from './digest'
import { LiveTracker } from './live'
import { fileVersion } from './past-fights'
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
  /** A map (or a piece of one) written: its file, its version (size and date) and its digest, for the fights list. */
  onWritten?(file: string, key: string, digest: SegmentDigest): void
  /** Long maps are closed in pieces this long or this big (default MAP_PIECE). */
  piece?: { ms: number; events: number }
  /** Events of finished maps kept waiting for a write that failed (default UNWRITTEN_MAX_EVENTS). */
  unwrittenMax?: number
  now?(): number
}

/**
 * A map being recorded is closed in pieces of this length or this many events (a big ZvZ fills 150
 * thousand in ~10 min): its memory stays flat over hours (200 to 330 MB an hour of ZvZ, ~400 MB over a
 * day AFK in a city before), each piece is written once closed, and a file never spans more than a
 * recording may (6 h: past that a file was refused when read, and its fights were gone).
 */
export const MAP_PIECE = { ms: 30 * 60_000, events: 150_000 }
/** A broken journal (disk full, drive removed) is tried again this much later. */
export const JOURNAL_RETRY_MS = 10 * 60_000
/**
 * Finished maps not on disk yet (a write failing: disk full, a folder the antivirus guards, a file it
 * holds) wait in memory and are tried again on every save; past this many events waiting, all of them
 * counted, the oldest goes (the app must not grow without end while every write fails).
 */
export const UNWRITTEN_MAX_EVENTS = 600_000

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
  /** Closed (the app quitting): the capture's bytes are not written any more. */
  private journalDone = false
  /** The journal broke (disk full, drive gone): why, and when (tried again JOURNAL_RETRY_MS later). */
  private journalBroken: { at: number; error: string } | null = null
  /** The run ended (the app quitting): no file of it is open any more. */
  private closed = false
  private rawCapture: boolean
  /** The run's segment files by number (its maps in order, from 1), and what each was when written. */
  private readonly segments = new Map<number, { file: string; state: string }>()
  /** Maps finished and handed to the writer: numbers 1..numbered. The map being recorded is numbered + 1. */
  private numbered = 0
  /** Finished maps not on disk yet (queued, or their write failed: tried again on the next save), in order. */
  private unwritten: { n: number; segment: RecordingSegment; digest: SegmentDigest }[] = []
  /** The map being recorded's digest, event by event (the fights list never saves nor reads it). */
  private liveDigest = new DigestBuilder()
  /** Digests of the maps finished and not drained yet, in order. */
  private readonly endedDigests: DigestBuilder[] = []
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
    this.capture = new CaptureSession(gd, {
      appVersion,
      keepRaw: false,
      onMessage: (m) => this.live.onMessage(m),
      segments: {
        piece: o.piece ?? MAP_PIECE,
        onEvent: (e) => this.liveDigest.add(e),
        onMapEnd: (kept, pieceStart) => {
          if (kept) this.endedDigests.push(this.liveDigest)
          this.liveDigest = new DigestBuilder(pieceStart)
        },
      },
    })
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
    // a map (or a piece of one) ended: written out now, nothing of it stays in memory
    if (this.capture.finishedMaps) void this.writeFinished().catch((e) => console.error('salvar mapa', e))
  }

  /** Writes the map being recorded to this PC (and any map just finished). Resolves with the run's files. */
  save(): Promise<string[]> {
    const finished = this.writeFinished()
    const n = this.numbered + 1
    const events = this.capture.currentEvents
    // unchanged since its last save: not built, compressed nor written again
    const current = events && this.segments.get(n)?.state.split('|')[1] !== String(events) ? this.capture.finish().at(-1) : undefined
    const digest = this.liveDigest
    // the map being recorded is tried even when an older one failed to be written: one bad map never
    // keeps the rest of the run off the disk; the older map's error is still the save's
    const older = finished.then(
      () => null,
      (error: unknown) => ({ error }),
    )
    return older.then(async (failed) => {
      await this.queue(async () => (current ? await this.writeSegment(n, current, digest) : undefined))
      if (failed) throw failed.error
      return this.files()
    })
  }

  /** Events of the finished maps waiting in memory to be written. */
  get unwrittenEvents(): number {
    return this.unwritten.reduce((sum, u) => sum + u.segment.events.length, 0)
  }

  /**
   * The map being recorded as the fights list sees it: its file (where it is or will be written), its
   * version (the events so far) and its digest. Null before any event.
   */
  currentDigest(): { file: string; key: string; digest: SegmentDigest } | null {
    const events = this.capture.currentEvents
    if (!events) return null
    const digest = this.liveDigest.result()
    const n = this.numbered + 1
    const file = this.segments.get(n)?.file ?? this.fileFor(n, digest.recorder, digest.cluster, null)
    return { file, key: `${LIVE_KEY}${n}:${this.liveDigest.events}`, digest }
  }

  /** The map being recorded's file once saved (null before its first save). */
  currentFile(): string | null {
    return this.segments.get(this.numbered + 1)?.file ?? null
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

  /** Why the capture journal is not being written (Configs), null when it is (or is off). */
  get journalError(): string | null {
    return this.rawCapture && !this.closed ? (this.journalBroken?.error ?? null) : null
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

  /**
   * The journal's tail on disk: when the game went quiet (the controller's heartbeat), at most every
   * JOURNAL_FLUSH_MS, or right now (`now`: the game closed, the PC may be shutting down).
   */
  flushJournal(now = false): void {
    const j = this.journal
    if (j && (now || this.now() - j.flushedAt >= JOURNAL_FLUSH_MS)) {
      j.flushedAt = this.now()
      j.gzip.flush(constants.Z_SYNC_FLUSH)
    }
  }

  /** Keep the capture journal or not (Configs); turned off, the open one is closed now. */
  setRawCapture(on: boolean): void {
    this.rawCapture = on
    this.journalBroken = null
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

  /**
   * The maps finished since the last call, numbered and queued for writing (held only until written), after
   * the ones whose write failed before: a map is let go of once on disk, or dropped past unwrittenMax.
   */
  private writeFinished(): Promise<void> {
    const segments = this.capture.drain()
    const digests = this.endedDigests.splice(0, segments.length)
    for (const [i, segment] of segments.entries())
      this.unwritten.push({ n: ++this.numbered, segment, digest: (digests[i] ?? new DigestBuilder()).result(segment.meta) })
    // every write failing for long (disk full, a guarded folder): the oldest map goes rather than the
    // app's memory growing for ever; every map waiting counts, whether its write was tried yet or not
    const max = this.o.unwrittenMax ?? UNWRITTEN_MAX_EVENTS
    let waiting = this.unwrittenEvents
    while (waiting > max && this.unwritten.length) {
      const dropped = this.unwritten.shift()
      waiting -= dropped?.segment.events.length ?? 0
      console.error('mapa descartado sem gravar', dropped?.n)
    }
    if (!this.unwritten.length) return this.queue(async () => undefined)
    return this.queue(async () => {
      while (this.unwritten.length) {
        const next = this.unwritten[0] as (typeof this.unwritten)[number]
        // a failure leaves it first in line, in order, for the next save to try again
        await this.writeSegment(next.n, next.segment, next.digest)
        if (this.unwritten[0] === next) this.unwritten.shift()
      }
    })
  }

  /** A segment file's path: named after the character that recorded it and its map. */
  private fileFor(n: number, who: string | null, cluster: string | null, folder: string | null): string {
    const name = (who ?? this.live.identity?.name ?? 'gravador').replace(/[^\w-]/g, '')
    const map = (cluster ?? 'sem-mapa').replace(/[^\w-]/g, '')
    return join(folder ?? join(this.baseDir, utcDay(this.now())), `${name}-${this.stamp}.${n}-${map}.ndjson.gz`)
  }

  private async writeSegment(n: number, segment: RecordingSegment, digest: SegmentDigest | DigestBuilder): Promise<void> {
    const previous = this.segments.get(n)
    // named after the character that recorded this stretch: switching characters later neither renames
    // nor re-uploads it; a map stays in the folder it was first written to (a map open at midnight is not split)
    const file = this.fileFor(n, segment.meta.recorder?.name ?? null, segment.meta.cluster, previous ? dirname(previous.file) : null)
    const folder = dirname(file)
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
    const key = fileVersion(file)
    if (key) this.o.onWritten?.(file, key, digest instanceof DigestBuilder ? digest.result(segment.meta) : digest)
  }

  /** The capture's bytes on disk, whole records only; a new file each UTC day. Never stops the app. */
  private writeJournal(bytes: Buffer): void {
    if (!bytes.length || this.journalDone || !this.rawCapture) return
    const now = this.now()
    if (this.journal && now >= this.journal.until) {
      void this.closeJournal()
      this.o.onRotate?.()
    }
    // broken a while ago: a new file is tried (the disk may have room again, the drive be back)
    if (!this.journal && this.journalBroken && now - this.journalBroken.at < JOURNAL_RETRY_MS) return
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
    const broken = (error: unknown, j?: Journal) => {
      // disk full, drive removed: an unhandled stream error crashed the app; a stream left open kept its
      // file handle and its buffer
      console.error('captura bruta', error)
      this.journalBroken = { at: this.now(), error: (error as Error)?.message ?? String(error) }
      if (j) {
        if (this.journal === j) this.journal = null
        j.gzip.destroy()
        j.file.destroy()
      }
    }
    try {
      const folder = join(this.baseDir, utcDay(now))
      mkdirSync(folder, { recursive: true })
      const path = join(folder, `captura-${fileStamp(now)}.pcap.gz`)
      // level 1: the journal is written all the time, during fights too (~57% smaller than the plain pcap)
      const gzip = createGzip({ level: 1 })
      const file = createWriteStream(path)
      const j: Journal = { path, gzip, file, until: (Math.floor(now / DAY_MS) + 1) * DAY_MS, flushedAt: now }
      gzip.on('error', (e) => broken(e, j))
      file.on('error', (e) => broken(e, j))
      // written again: the error is gone (Configs)
      file.once('ready', () => {
        if (this.journal === j) this.journalBroken = null
      })
      gzip.pipe(file)
      gzip.write(header)
      this.journal = j
      return j
    } catch (error) {
      broken(error)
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

/** The version key of the map being recorded's digest (it has no file version: it grows). */
export const LIVE_KEY = 'live:'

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
  // an antivirus or the search indexer may hold the new file a moment: tried again before giving up
  for (let attempt = 1; ; attempt++) {
    try {
      renameSync(temp, file)
      break
    } catch (error) {
      const code = (error as { code?: string }).code
      if (attempt >= RENAME_ATTEMPTS || (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES')) throw error
      await new Promise((resolve) => setTimeout(resolve, 100 * attempt))
    }
  }
  return sizeOf(file)
}

/** Tries of a temp file's rename (100, 200… ms apart). */
const RENAME_ATTEMPTS = 6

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
  for (const [k, part, ownStart] of sessionParts(segment, w)) {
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
      // recordings.start_at: the part's own first event, never the state carried from before its window (that
      // state can be minutes older, and the worker's fight windows would claim time the part never covered)
      start: ownStart,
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

/** [k, part, its own first event's time] for each PART_MS of the window (the part also carries older state). */
export function sessionParts(segment: RecordingSegment, w: { from: number; to: number | null }): [number, RecordingSegment, number][] {
  const until = w.to ?? Number.POSITIVE_INFINITY
  const first = segment.events[0]?.ts
  const last = segment.events.at(-1)?.ts
  if (first == null || last == null || last < w.from || first >= until) return []
  const out: [number, RecordingSegment, number][] = []
  for (let k = Math.max(0, Math.floor((first - w.from) / PART_MS)); w.from + k * PART_MS <= Math.min(last, until); k++) {
    const from = w.from + k * PART_MS
    const part = slice(segment, from, Math.min(w.from + (k + 1) * PART_MS, until))
    const own = part?.events.find((e) => e.ts >= from)
    if (part && own) out.push([k, part, own.ts])
  }
  return out
}

/**
 * The part of a segment between two times (same clock estimate: it came from the whole segment). A
 * window starting mid-map still needs what was learned before it: the part starts with the state from
 * before the window (stateContext), so the analysis can name the players and find the recorder itself.
 */
function slice(segment: RecordingSegment, from: number, to: number): RecordingSegment | null {
  // [from, to): two parts side by side never share an event
  const events = segment.events.filter((e) => e.ts >= from && e.ts < to)
  if (!events.length) return null
  const all = [...stateContext(segment.events, from), ...events]
  return {
    meta: {
      ...segment.meta,
      // the state carried from before the window is in the file, so the file starts there: parseSegment (the
      // worker) rejects any event before meta.start. The part's own start (recordings.start_at) is sessionParts'
      start: (all[0] as { ts: number }).ts,
      end: (events.at(-1) as { ts: number }).ts,
      stats: { ...segment.meta.stats, events: all.length },
    },
    events: all,
    raw: segment.raw.filter((r) => r.ts >= from && r.ts < to),
  }
}
