// pcap bytes -> normalized Albion events (time-ordered). No I/O: the caller reads the file.

import { type AlbionEvent, CAST_LAYOUTS, type CastLayouts, type Direction, decodeMessage, type PhotonMessage } from '@ang/albion'
import type { GameData } from '@ang/game-data'
import { ALBION_UDP_PORTS, type PacketMeta, PhotonParser, type PhotonStats, readAlbionUdp } from '@ang/protocol'

export interface CaptureStats extends PhotonStats {
  datagrams: number
  firstTs: number | null
  lastTs: number | null
}

export interface ReadCaptureOptions {
  layouts?: CastLayouts
  /** Called for every raw Photon message before decoding (used by `discover`). */
  onRaw?(direction: Direction, message: PhotonMessage, meta: PacketMeta): void
}

export interface Capture {
  events: AlbionEvent[]
  stats: CaptureStats
}

export function readCapture(pcap: Buffer, gd: GameData, { layouts = CAST_LAYOUTS, onRaw }: ReadCaptureOptions = {}): Capture {
  const events: AlbionEvent[] = []
  const handle = (direction: Direction) => (message: PhotonMessage, meta: PacketMeta) => {
    onRaw?.(direction, message, meta)
    for (const ev of decodeMessage(direction, message, meta.ts, gd, layouts)) events.push(ev)
  }
  const parser = new PhotonParser({ onEvent: handle('event'), onRequest: handle('request'), onResponse: handle('response') })

  let datagrams = 0
  let firstTs: number | null = null
  let lastTs: number | null = null
  for (const udp of readAlbionUdp(pcap)) {
    datagrams++
    firstTs ??= udp.ts
    lastTs = udp.ts
    parser.handlePayload(udp.payload, { ts: udp.ts, fromServer: ALBION_UDP_PORTS.has(udp.srcPort) })
  }

  events.sort((a, b) => a.ts - b.ts)
  return { events, stats: { datagrams, firstTs, lastTs, ...parser.stats } }
}
