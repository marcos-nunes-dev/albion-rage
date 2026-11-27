// pcap file -> normalized Albion events (time-ordered).

import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readAlbionUdp } from './capture/pcap-reader.js'
import { PhotonParser } from './photon/photon-parser.js'
import { decodeMessage } from './albion/decode.js'
import { gameData } from './albion/game-data.js'

const LAYOUTS_FILE = join(dirname(fileURLToPath(import.meta.url)), '..', 'config', 'protocol-layouts.json')

export function loadLayouts() {
  if (!existsSync(LAYOUTS_FILE)) return {}
  const json = JSON.parse(readFileSync(LAYOUTS_FILE, 'utf8'))
  return Object.fromEntries(Object.entries(json).filter(([key]) => !key.startsWith('_')))
}

export function readCapture(file, { layouts = loadLayouts(), onRaw } = {}) {
  const gd = gameData()
  const parser = new PhotonParser()
  const events = []
  let datagrams = 0
  let firstTs = null
  let lastTs = null

  for (const direction of ['event', 'request', 'response']) {
    parser.on(direction, (message, meta) => {
      onRaw?.(direction, message, meta)
      for (const ev of decodeMessage(direction, message, meta.ts, gd, layouts)) events.push(ev)
    })
  }

  for (const udp of readAlbionUdp(file)) {
    datagrams++
    firstTs ??= udp.ts
    lastTs = udp.ts
    parser.handlePayload(udp.payload, { ts: udp.ts, fromServer: [5055, 5056, 5058].includes(udp.srcPort) })
  }

  events.sort((a, b) => a.ts - b.ts)
  return { events, stats: { datagrams, firstTs, lastTs, ...parser.stats }, gd }
}
