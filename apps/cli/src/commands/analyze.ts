// One or more recordings of the same fight (pcap or segment files) -> consolidated BattleReport
// (JSON) + HTML preview.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, extname, join, resolve } from 'node:path'
import { analyzeBattles, type BattleAnalysis, type CallerSetup, type Comp, fmtMs, parseComp, parseCorrections } from '@ang/analysis'
import type { GameData } from '@ang/game-data'
import { loadGameData } from '@ang/game-data/node'
import { renderReport } from '@ang/report'
import { type InputSource, loadInput } from '../inputs'
import { DEFAULT_COMP, GAME_DATA_DIR } from '../paths'

export interface AnalyzeOptions {
  compFile?: string
  outDir?: string
  name?: string
  gameData?: GameData
  callers?: CallerSetup[]
  /** Corrections file (ang-corrections JSON) made on the report page. */
  correctionsFile?: string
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
  { compFile = DEFAULT_COMP, outDir = 'out', name, gameData, callers, correctionsFile }: AnalyzeOptions = {},
): AnalyzeResult {
  const gd = gameData ?? loadGameData(GAME_DATA_DIR)
  const comp = loadComp(compFile)
  const sources = files.map((f) => loadInput(f, gd))
  const corrections = correctionsFile ? parseCorrections(JSON.parse(readFileSync(correctionsFile, 'utf8'))) : undefined
  const analysis = analyzeBattles(
    sources.flatMap((s) => s.segments),
    gd,
    comp,
    { ...(callers?.length ? { callers } : {}), ...(corrections ? { corrections } : {}) },
  )

  mkdirSync(outDir, { recursive: true })
  const base = name ?? (files.length === 1 ? basename(files[0] as string, extname(files[0] as string)) : 'consolidado')
  const jsonFile = join(outDir, `${base}.report.json`)
  const htmlFile = join(outDir, `${base}.html`)
  writeFileSync(jsonFile, JSON.stringify(analysis.report, null, 1))
  writeFileSync(htmlFile, renderReport(analysis.report, sources))
  return { ...analysis, sources, comp, jsonFile, htmlFile }
}

const STATUS_PT: Record<string, string> = {
  ok: 'ok',
  late: 'atrasado',
  early: 'adiantado',
  missed: 'errou',
  notUsed: 'não usou',
  cooldown: 'em recarga',
  maybeCooldown: 'talvez recarga',
  down: 'derrubado',
  uncovered: 'sem cobertura',
  far: 'longe',
  anchor: 'âncora',
}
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
        const score = p.attack?.score != null ? ` execução ${Math.round(p.attack.score * 100)}%` : ''
        const order = p.attack ? ` ordem ${p.attack.roleOrder.correct ? 'OK' : 'ERRADA'}` : ''
        console.log(`     ${clock(p.at)} ${KIND_PT[p.kind]}${score}${order}`)
        for (const pl of p.attack?.players ?? []) {
          if (pl.status === 'ok' && !pl.outlier && !pl.wrongDirection) continue
          const delta = pl.deltaMs == null ? '' : ` ${pl.deltaMs > 0 ? '+' : ''}${fmtMs(pl.deltaMs)}`
          console.log(
            `        ${STATUS_PT[pl.status]?.padEnd(13)} ${pl.name.padEnd(14)} ${pl.roleLabel.padEnd(16)}${delta} ${pl.issues.join('; ')}`,
          )
        }
        for (const pl of p.defense?.players ?? []) {
          if (pl.status === 'ok') continue
          console.log(
            `        ${STATUS_PT[pl.status]?.padEnd(13)} ${pl.name.padEnd(14)} ${pl.roleLabel.padEnd(16)} ${pl.issues.join('; ')}`,
          )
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
