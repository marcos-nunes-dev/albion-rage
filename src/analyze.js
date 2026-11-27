// Programmatic entry point: pcap -> session -> drop analysis -> HTML report.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, extname, join, resolve } from 'node:path'
import { readCapture, loadLayouts } from './pipeline.js'
import { buildSession } from './analysis/session.js'
import { analyzeDrops, fmtMs } from './analysis/drops.js'
import { renderReport } from './report/html.js'

export function loadConfig(file) {
  return JSON.parse(readFileSync(file, 'utf8'))
}

export function analyzeFile(file, { configFile = 'config/kite-comp.json', outDir = 'out' } = {}) {
  const config = loadConfig(configFile)
  const layouts = loadLayouts()
  const { events, stats, gd } = readCapture(file, { layouts })
  const session = buildSession(events, gd, config)
  const analysis = analyzeDrops(session, gd, config)

  mkdirSync(outDir, { recursive: true })
  const name = basename(file, extname(file))
  const htmlFile = join(outDir, `${name}.html`)
  const eventsFile = join(outDir, `${name}.events.jsonl`)

  writeFileSync(
    htmlFile,
    renderReport({ file: basename(file), stats, session, analysis, config, layoutsKnown: Object.keys(layouts).length > 0 }),
  )
  writeFileSync(eventsFile, events.map((e) => JSON.stringify(e, jsonReplacer)).join('\n'))

  return { stats, session, analysis, htmlFile, eventsFile }
}

export function jsonReplacer(_key, value) {
  if (typeof value === 'bigint') return value.toString()
  if (value && value.type === 'Buffer' && Array.isArray(value.data)) return `hex:${Buffer.from(value.data).toString('hex')}`
  return value
}

export function printSummary({ stats, session, analysis, htmlFile }) {
  const { drops, summary } = analysis
  console.log(
    `\nCaptura: ${stats.datagrams} datagramas, ${stats.messages} mensagens Photon` +
      ` (${stats.decodeErrors} erros, ${stats.encryptedMessages + stats.encryptedPackets} criptografadas)`,
  )
  console.log(`Jogadores: ${session.players.size} (${[...session.players.values()].filter((p) => p.friendly).length} aliados) · eventos de dano: ${session.hits.length} · casts: ${session.casts.length}`)
  console.log(`Drops detectados: ${drops.length}\n`)
  for (const drop of drops) {
    const score = drop.score == null ? '—' : `${Math.round(drop.score * 100)}%`
    console.log(`  Drop #${drop.number} ${new Date(drop.start).toLocaleTimeString('pt-BR')}  execução ${score}  ordem ${drop.roleOrder.correct ? 'OK' : 'ERRADA'}`)
    for (const e of drop.participants) {
      const delta = e.delta == null ? '' : ` ${e.delta > 0 ? '+' : e.delta < 0 ? '-' : ''}${fmtMs(Math.abs(e.delta))}`
      console.log(`    ${e.status.padEnd(8)} ${e.player.name.padEnd(18)} ${e.role.label.padEnd(18)} ${e.firstSpell}${delta}`)
    }
    for (const m of drop.missing) console.log(`    ${'missing'.padEnd(8)} ${m.player.name.padEnd(18)} ${m.role.label}`)
  }
  if (summary.length) console.log(`\n${summary.length} jogadores no resumo.`)
  console.log(`\nRelatório: ${resolve(htmlFile)}`)
}
