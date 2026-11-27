// pcap -> segment files (gzip NDJSON): exactly what the desktop app will upload.

import { mkdirSync, writeFileSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { serializeSegment } from '@ang/albion'
import { loadGameData } from '@ang/game-data/node'
import { loadInput } from '../inputs'
import { GAME_DATA_DIR } from '../paths'

export function writeSegments(file: string, outDir: string): string[] {
  const gd = loadGameData(GAME_DATA_DIR)
  const { segments } = loadInput(file, gd)
  mkdirSync(outDir, { recursive: true })
  const base = basename(file, extname(file))
  return segments.map((segment, i) => {
    const out = join(outDir, `${base}.${i + 1}-${segment.meta.cluster ?? 'sem-mapa'}.ndjson.gz`)
    const bytes = gzipSync(serializeSegment(segment))
    writeFileSync(out, bytes)
    console.log(`${out}  ${segment.events.length} eventos, ${segment.raw.length} brutos, ${(bytes.length / 1024).toFixed(0)} KB`)
    return out
  })
}
