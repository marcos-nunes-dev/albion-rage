// One run of the app: capture stream -> journal pcap (crash-safe, valid as it is) + live decoding
// (identity, status) + segments saved on demand / on exit, next to the session info.

import { createWriteStream, mkdirSync, type WriteStream, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { CaptureSession, serializeSegment } from '@ang/albion'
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

  /**
   * Writes the segments recorded so far (overwrites the previous save of this run), the session, and
   * next to each segment what the uploader needs (`<file>.upload.json`, see uploads.ts).
   */
  save(session: SessionInfo | null): string[] {
    mkdirSync(this.folder, { recursive: true })
    const me = this.live.identity
    const who = (me?.name ?? 'gravador').replace(/[^\w-]/g, '')
    const files = this.capture.finish().map((segment, i) => {
      const file = join(this.folder, `${who}-${this.stamp}.${i + 1}-${segment.meta.cluster ?? 'sem-mapa'}.ndjson.gz`)
      writeFileSync(file, gzipSync(serializeSegment(segment)))
      // Only recordings of a session go to the server (the app records locally all the time).
      if (me && session) {
        const pending: PendingUpload = {
          fileName: basename(file),
          character: me.name,
          guild: me.guild,
          sessionId: session.id,
          server: segment.meta.server,
          cluster: segment.meta.cluster,
          start: segment.meta.start,
          end: segment.meta.end,
          meta: { events: segment.events.length, appVersion: segment.meta.appVersion, gameDataVersion: segment.meta.gameDataVersion },
          savedAt: Date.now(),
          uploadedAt: readPending(file)?.uploadedAt ?? null,
        }
        writePending(file, pending)
      }
      return file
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
