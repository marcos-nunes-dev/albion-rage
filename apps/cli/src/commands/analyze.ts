// pcap file -> session -> drop analysis -> HTML report + normalized events (JSONL).

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, extname, join, resolve } from 'node:path'
import {
  analyzeDrops,
  buildSession,
  type CaptureStats,
  type CompConfig,
  type DropAnalysis,
  fmtMs,
  readCapture,
  type Session,
} from '@ang/analysis'
import type { GameData } from '@ang/game-data'
import { loadGameData } from '@ang/game-data/node'
import { DEFAULT_COMP, GAME_DATA_DIR } from '../paths'
import { renderReport } from '../report/html'

export interface AnalyzeOptions {
  compFile?: string
  outDir?: string
  gameData?: GameData
}

export interface AnalyzeResult {
  stats: CaptureStats
  session: Session
  analysis: DropAnalysis
  htmlFile: string
  eventsFile: string
}

export function loadComp(file: string): CompConfig {
  return JSON.parse(readFileSync(file, 'utf8')) as CompConfig
}

export function analyzeFile(file: string, { compFile = DEFAULT_COMP, outDir = 'out', gameData }: AnalyzeOptions = {}): AnalyzeResult {
  const gd = gameData ?? loadGameData(GAME_DATA_DIR)
  const config = loadComp(compFile)
  const { events, stats } = readCapture(readFileSync(file), gd)
  const session = buildSession(events, gd, config)
  const analysis = analyzeDrops(session, gd, config)

  mkdirSync(outDir, { recursive: true })
  const name = basename(file, extname(file))
  const htmlFile = join(outDir, `${name}.html`)
  const eventsFile = join(outDir, `${name}.events.jsonl`)

  writeFileSync(htmlFile, renderReport({ file: basename(file), stats, session, analysis, config }))
  writeFileSync(eventsFile, events.map((e) => JSON.stringify(e, jsonReplacer)).join('\n'))

  return { stats, session, analysis, htmlFile, eventsFile }
}

/** JSON.stringify replacer for decoded Photon values (bigint, Buffer). */
export function jsonReplacer(_key: string, value: unknown): unknown {
  if (typeof value === 'bigint') return value.toString()
  if (isSerializedBuffer(value)) return `hex:${Buffer.from(value.data).toString('hex')}`
  return value
}

function isSerializedBuffer(value: unknown): value is { type: 'Buffer'; data: number[] } {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { type?: unknown }).type === 'Buffer' &&
    Array.isArray((value as { data?: unknown }).data)
  )
}

export function printSummary({ stats, session, analysis, htmlFile }: AnalyzeResult): void {
  const { drops, summary } = analysis
  const friendly = [...session.players.values()].filter((p) => p.friendly).length
  console.log(
    `\nCaptura: ${stats.datagrams} datagramas, ${stats.messages} mensagens Photon` +
      ` (${stats.decodeErrors} erros, ${stats.encryptedMessages + stats.encryptedPackets} criptografadas)`,
  )
  console.log(
    `Jogadores: ${session.players.size} (${friendly} aliados) · eventos de dano: ${session.hits.length} · casts: ${session.casts.length}`,
  )
  console.log(`Drops detectados: ${drops.length}\n`)
  for (const drop of drops) {
    const score = drop.score == null ? '—' : `${Math.round(drop.score * 100)}%`
    console.log(
      `  Drop #${drop.number} ${new Date(drop.start).toLocaleTimeString('pt-BR')}  execução ${score}  ordem ${drop.roleOrder.correct ? 'OK' : 'ERRADA'}`,
    )
    for (const e of drop.participants) {
      const delta = e.delta == null ? '' : ` ${e.delta > 0 ? '+' : e.delta < 0 ? '-' : ''}${fmtMs(Math.abs(e.delta))}`
      console.log(`    ${e.status.padEnd(8)} ${e.player.name.padEnd(18)} ${e.role.label.padEnd(18)} ${e.firstSpell}${delta}`)
    }
    for (const m of drop.missing) console.log(`    ${'missing'.padEnd(8)} ${m.player.name.padEnd(18)} ${m.role.label}`)
  }
  if (summary.length) console.log(`\n${summary.length} jogadores no resumo.`)
  console.log(`\nRelatório: ${resolve(htmlFile)}`)
}
