// One run of the app: capture stream -> journal pcap (crash-safe, valid as it is) + live decoding
// (identity, status) + segments saved on demand / on exit, next to the session info.

import { createWriteStream, mkdirSync, type WriteStream, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { CaptureSession, type RecordingSegment, serializeSegment } from '@ang/albion'
import type { GameData } from '@ang/game-data'
import { PcapStream } from '@ang/protocol'
import type { SessionInfo } from '@ang/session'
import { LiveTracker } from './live'
import { type PendingUpload, readPending, writePending } from './uploads'

export class Recorder {
  readonly live = new LiveTracker()
  readonly folder: string
  packets = 0
  savedSegments = 0
  private readonly stream = new PcapStream()
  private readonly capture: CaptureSession
  private journal: WriteStream | null = null
  private readonly stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)

  constructor(gd: GameData, baseDir: string, appVersion: string) {
    this.folder = join(baseDir, this.stamp.slice(0, 10))
    this.capture = new CaptureSession(gd, { appVersion, onMessage: (m) => this.live.onMessage(m) })
  }

  /** Bytes from the capture helper (a pcap stream). */
  handleChunk(chunk: Buffer): void {
    this.openJournal().write(chunk)
    for (const udp of this.stream.push(chunk)) {
      this.packets++
      this.live.onDatagram()
      this.capture.handleDatagram(udp)
    }
  }

  /** The caller's drop key (a strong hint of a drop, recorded as a local event). */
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
   * for each stretch spent in a session, the part of each segment inside it, queued for upload
   * (`<file>.upload.json`, see uploads.ts). A part is re-queued only when it changed.
   */
  save(session: SessionInfo | null): string[] {
    mkdirSync(this.folder, { recursive: true })
    const me = this.live.identity
    const who = (me?.name ?? 'gravador').replace(/[^\w-]/g, '')
    const safe = (v: string | null) => (v ?? 'sem-mapa').replace(/[^\w-]/g, '')
    const files: string[] = []
    this.capture.finish().forEach((segment, i) => {
      const base = `${who}-${this.stamp}.${i + 1}-${safe(segment.meta.cluster)}`
      const file = join(this.folder, `${base}.ndjson.gz`)
      writeFileSync(file, gzipSync(serializeSegment(segment)))
      files.push(file)
      if (!me) return
      for (const w of this.windows) {
        const part = slice(segment, w.from, w.to ?? Number.POSITIVE_INFINITY)
        if (!part) continue
        const partFile = join(this.folder, `${base}.sessao-${w.id.slice(0, 8)}-${w.from}.ndjson.gz`)
        const previous = readPending(partFile)
        const last = part.meta.end
        if (previous && previous.meta.events === part.events.length && previous.meta.lastTs === last) continue
        writeFileSync(partFile, gzipSync(serializeSegment(part)))
        const pending: PendingUpload = {
          fileName: basename(partFile),
          character: me.name,
          guild: me.guild,
          sessionId: w.id,
          server: part.meta.server,
          cluster: part.meta.cluster,
          start: part.meta.start,
          end: part.meta.end,
          meta: { events: part.events.length, lastTs: last, appVersion: part.meta.appVersion, gameDataVersion: part.meta.gameDataVersion },
          savedAt: Date.now(),
          uploadedAt: previous?.uploadedAt ?? null,
        }
        writePending(partFile, pending)
      }
    })
    if (session) writeFileSync(join(this.folder, `sessao-${session.id}.json`), JSON.stringify(session, null, 2))
    this.savedSegments = files.length
    return files
  }

  close(session: SessionInfo | null): string[] {
    const files = this.packets ? this.save(session) : []
    this.journal?.end()
    return files
  }

  private openJournal(): WriteStream {
    if (!this.journal) {
      mkdirSync(this.folder, { recursive: true })
      this.journal = createWriteStream(join(this.folder, `captura-${this.stamp}.pcap`))
    }
    return this.journal
  }
}

/** The part of a segment between two times (same clock estimate: it came from the whole segment). */
function slice(segment: RecordingSegment, from: number, to: number): RecordingSegment | null {
  const events = segment.events.filter((e) => e.ts >= from && e.ts <= to)
  if (!events.length) return null
  return {
    meta: {
      ...segment.meta,
      start: (events[0] as { ts: number }).ts,
      end: (events.at(-1) as { ts: number }).ts,
      stats: { ...segment.meta.stats, events: events.length },
    },
    events,
    raw: segment.raw.filter((r) => r.ts >= from && r.ts <= to),
  }
}
