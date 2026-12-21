// One or more recordings of the same fight (pcap or segment files) -> consolidated BattleReport
// (JSON) + HTML preview.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, extname, join, resolve } from 'node:path'
import { analyzeBattles, type BattleAnalysis, type CallerSetup, type Comp, mergeCallers, ownCallers, parseComp } from '@ang/analysis'
import type { GameData } from '@ang/game-data'
import { loadGameData } from '@ang/game-data/node'
import { attackStatusOf, renderReport, statusOf } from '@ang/report'
import { echartsSource } from '../echarts'
import { type InputSource, loadInput } from '../inputs'
import { DEFAULT_COMP, GAME_DATA_DIR } from '../paths'

export interface AnalyzeOptions {
  compFile?: string
  outDir?: string
  name?: string
  gameData?: GameData
  /** Callers given on the command line (--caller): the user's own word on them, own setups. */
  callers?: CallerSetup[]
  /** Callers saved by the recorder apps (sessao-*.json): own when the caller recorded these files (calls.ts ownCallers). */
  sessionCallers?: CallerSetup[]
}

export interface AnalyzeResult extends BattleAnalysis {
  sources: InputSource[]
  comp: Comp
  jsonFile: string
  htmlFile: string
}

export function loadComp(file: string): Comp {
  return parseComp(JSON.parse(readFileSync(file, 'utf8')))
}

export function analyzeFiles(
  files: string[],
  { compFile = DEFAULT_COMP, outDir = 'out', name, gameData, callers: given = [], sessionCallers = [] }: AnalyzeOptions = {},
): AnalyzeResult {
  const gd = gameData ?? loadGameData(GAME_DATA_DIR)
  const comp = loadComp(compFile)
  const sources = files.map((f) => loadInput(f, gd))
  // one setup per caller, as the server merges them (worker analyze.ts): their own word wins over another sender's
  const recorders = sources.flatMap((s) => s.segments.map((x) => x.meta.recorder?.name))
  const callers = mergeCallers([ownCallers(sessionCallers, recorders), given.map((c) => ({ ...c, own: true }))])
  const analysis = analyzeBattles(
    sources.flatMap((s) => s.segments),
    gd,
    comp,
    callers?.length ? { callers } : {},
  )

  mkdirSync(outDir, { recursive: true })
  const base = name ?? (files.length === 1 ? basename(files[0] as string, extname(files[0] as string)) : 'consolidado')
  const jsonFile = join(outDir, `${base}.report.json`)
  const htmlFile = join(outDir, `${base}.html`)
  writeFileSync(jsonFile, JSON.stringify(analysis.report, null, 1))
  writeFileSync(htmlFile, renderReport(analysis.report, sources, { echartsSource: echartsSource() }))
  return { ...analysis, sources, comp, jsonFile, htmlFile }
}

const statusPt = (status: string) => statusOf(status).label.toLowerCase().padEnd(17)
const KIND_PT: Record<string, string> = { attack: 'ATAQUE', defense: 'DEFESA', counter: 'CONTRA-ATAQUE', trade: 'TROCA' }

export function printSummary({ report, sources, htmlFile, jsonFile }: AnalyzeResult): void {
  for (const s of sources) {
    const r = s.recording
    const anomalies = r ? Object.values(r.anomalies).reduce((a, b) => a + b, 0) : 0
    const extra = r
      ? ` · ${r.datagrams} datagramas, ${r.photon.retransmissions} retransmissões, ${anomalies} anomalias`
      : ` · ${s.rejected} eventos rejeitados`
    console.log(`${s.file}: ${s.segments.length} segmento(s)${extra}`)
  }
  for (const b of report.battles) {
    const ours = b.players.filter((p) => p.friendly)
    console.log(
      `\n== Mapa ${b.cluster ?? '?'} · ${clock(b.start)} · ${b.durationSeconds}s · gravadores: ${b.recorders.map((r) => r.name).join(', ')}` +
        ` · ${b.stats.mergedEvents} eventos (${b.stats.corroborated} vistos por 2+ gravadores)`,
    )
    console.log(`   ${ours.length} aliados, ${b.players.length - ours.length} outros · ${b.engagements.length} engajamento(s)`)
    for (const e of b.engagements) {
      console.log(`   Engajamento #${e.index} ${clock(e.start)} (${e.durationSeconds}s) vs ${e.opponents.join(', ') || '?'}`)
      for (const p of e.phases) {
        // what happened, not a verdict: hits, kills, and who did not use their skill (and why)
        const facts = p.attack
          ? ` acertamos ${p.attack.enemiesHit}${p.attack.followUp.kills ? ` · ${p.attack.followUp.kills} abate(s)` : ''}`
          : ''
        console.log(`     ${clock(p.at)} ${KIND_PT[p.kind]}${facts}`)
        for (const pl of p.attack?.players ?? []) {
          if (attackStatusOf(pl.status, pl).label === 'Usou') continue
          console.log(`        ${statusPt(pl.status)} ${pl.name.padEnd(14)} ${pl.roleLabel.padEnd(16)} ${pl.issues.join('; ')}`)
        }
        for (const pl of p.defense?.players ?? []) {
          if (pl.status === 'ok') continue
          console.log(`        ${statusPt(pl.status)} ${pl.name.padEnd(14)} ${pl.roleLabel.padEnd(16)} ${pl.issues.join('; ')}`)
        }
        for (const g of p.defense?.groups ?? []) {
          if (!g.ok && g.required > 1) console.log(`        ${g.label}: ${g.together}/${g.required} abriram juntos`)
        }
      }
    }
  }
  console.log(`\nRelatório: ${resolve(htmlFile)}\nJSON:      ${resolve(jsonFile)}`)
}

function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString('pt-BR')
}
