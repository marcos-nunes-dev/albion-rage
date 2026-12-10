// Wires the pipeline a recorder runs: UDP payloads -> Photon -> Albion events -> segments.
// The desktop app feeds live datagrams; the CLI feeds a pcap file. Same code path for both.

import type { GameData } from '@ang/game-data'
import { ALBION_UDP_PORTS, type PacketMeta, PhotonParser, type PhotonStats, readAlbionUdp, type UdpDatagram } from '@ang/protocol'
import { AlbionDecoder, type DecodedMessage, type Direction, type PhotonMessage } from './decode'
import type { AlbionEvent } from './events'
import { type RecordingSegment, SegmentBuilder, type SegmentBuilderOptions } from './segment'

export interface CaptureOptions {
  appVersion?: string
  /** Every decoded message, including ones without a decoder (used by `ang discover`). */
  onMessage?(message: DecodedMessage): void
  /** Keep the raw game messages in the segments (default true; see SegmentBuilderOptions). */
  keepRaw?: boolean
  /** Long maps closed in pieces, and the map being recorded followed event by event (SegmentBuilderOptions). */
  segments?: Pick<SegmentBuilderOptions, 'piece' | 'onEvent' | 'onMapEnd'>
}

export class CaptureSession {
  private readonly parser: PhotonParser
  private readonly decoder: AlbionDecoder
  private readonly builder: SegmentBuilder
  datagrams = 0

  constructor(
    gd: GameData,
    private readonly options: CaptureOptions = {},
  ) {
    this.decoder = new AlbionDecoder(gd)
    this.builder = new SegmentBuilder(gd, options.appVersion ?? 'dev', { ...options.segments, keepRaw: options.keepRaw ?? true })
    const handle = (direction: Direction) => (message: PhotonMessage, meta: PacketMeta) => this.onPhoton(direction, message, meta)
    this.parser = new PhotonParser({ onEvent: handle('event'), onRequest: handle('request'), onResponse: handle('response') })
  }

  handleDatagram(udp: UdpDatagram): void {
    this.datagrams++
    const fromServer = ALBION_UDP_PORTS.has(udp.srcPort)
    this.parser.handlePayload(udp.payload, { ts: udp.ts, fromServer, connection: `${udp.src}:${udp.srcPort}>${udp.dst}:${udp.dstPort}` })
  }

  /** Adds an event produced by the app (see SegmentBuilder.addLocal). */
  addLocal(event: AlbionEvent): void {
    this.builder.addLocal(event)
  }

  get photonStats(): PhotonStats {
    return this.parser.stats
  }

  get anomalies(): Record<string, number> {
    return this.decoder.anomalies
  }

  /** Maps finished and not drained yet (SegmentBuilder.drain). */
  get finishedMaps(): number {
    return this.builder.finishedMaps
  }

  /** Events of the map being recorded (SegmentBuilder.currentEvents). */
  get currentEvents(): number {
    return this.builder.currentEvents
  }

  /** The finished maps, handed out once and let go of (SegmentBuilder.drain). */
  drain(): RecordingSegment[] {
    return this.builder.drain()
  }

  finish(): RecordingSegment[] {
    const stats = this.parser.stats
    return this.builder.finish({
      retransmissions: stats.retransmissions,
      fragmentsDropped: stats.fragmentsDropped,
      decodeErrors: stats.decodeErrors,
    })
  }

  private onPhoton(direction: Direction, message: PhotonMessage, meta: PacketMeta): void {
    const decoded = this.decoder.decode(direction, message, meta.ts)
    if (!decoded) return
    this.options.onMessage?.(decoded)
    this.builder.add(decoded)
  }
}

export interface PcapRecording {
  segments: RecordingSegment[]
  datagrams: number
  photon: PhotonStats
  anomalies: Record<string, number>
}

export function recordPcap(pcap: Buffer, gd: GameData, options: CaptureOptions = {}): PcapRecording {
  const session = new CaptureSession(gd, options)
  for (const udp of readAlbionUdp(pcap)) session.handleDatagram(udp)
  return { segments: session.finish(), datagrams: session.datagrams, photon: session.photonStats, anomalies: session.anomalies }
}
