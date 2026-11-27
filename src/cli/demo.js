#!/usr/bin/env node
// Generates a synthetic kite-comp fight capture and analyzes it, so the report can be
// seen without the game running. Usage: npm run demo

import { mkdirSync, writeFileSync } from 'node:fs'
import { gameData } from '../albion/game-data.js'
import { buildKiteFightPcap } from '../sim/kite-fight.js'
import { analyzeFile, printSummary } from '../analyze.js'

const file = 'captures/demo-kite.pcap'
mkdirSync('captures', { recursive: true })
writeFileSync(file, buildKiteFightPcap(gameData()))
console.log(`Captura sintética gerada: ${file}`)

printSummary(analyzeFile(file))
