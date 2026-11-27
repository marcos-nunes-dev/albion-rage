// Generates the synthetic two-recorder fight (see sim/kite-fight.ts) and analyzes both captures
// together, so the whole pipeline can be seen without the game running.

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { hasGameData, loadGameData } from '@ang/game-data/node'
import { GAME_DATA_DIR, MINI_GAME_DATA_DIR } from '../paths'
import { buildKiteFightCaptures, SIM_CALLER } from '../sim/kite-fight'
import { type AnalyzeResult, analyzeFiles } from './analyze'

export function runDemo(outDir: string, captureDir: string): AnalyzeResult {
  // The committed mini fixture covers everything the simulation needs, so the demo works offline.
  const gameData = loadGameData(hasGameData(GAME_DATA_DIR) ? GAME_DATA_DIR : MINI_GAME_DATA_DIR)
  mkdirSync(captureDir, { recursive: true })
  const files = buildKiteFightCaptures(gameData).map(({ recorder, pcap }) => {
    const file = join(captureDir, `demo-${recorder.toLowerCase()}.pcap`)
    writeFileSync(file, pcap)
    console.log(`Captura sintética: ${file}`)
    return file
  })
  return analyzeFiles(files, { outDir, gameData, name: 'demo', callers: [SIM_CALLER] })
}
