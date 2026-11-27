// Generates a synthetic kite-comp fight capture and analyzes it, so the report can be
// seen without the game running.

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { hasGameData, loadGameData } from '@ang/game-data/node'
import { GAME_DATA_DIR, MINI_GAME_DATA_DIR } from '../paths'
import { buildKiteFightPcap } from '../sim/kite-fight'
import { type AnalyzeResult, analyzeFile } from './analyze'

export function runDemo(outDir: string, captureDir: string): AnalyzeResult {
  // The committed mini fixture covers everything the simulation needs, so the demo works offline.
  const gameData = loadGameData(hasGameData(GAME_DATA_DIR) ? GAME_DATA_DIR : MINI_GAME_DATA_DIR)
  mkdirSync(captureDir, { recursive: true })
  const file = join(captureDir, 'demo-kite.pcap')
  writeFileSync(file, buildKiteFightPcap(gameData))
  console.log(`Captura sintética gerada: ${file}`)
  return analyzeFile(file, { outDir, gameData })
}
