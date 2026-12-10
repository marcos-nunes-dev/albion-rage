import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { BattleReport } from '@ang/analysis'
import { loadGameData, MINI_FIXTURE_DIR } from '@ang/game-data/node'
import { renderReport, renderReportMarkdown, renderReportPanel } from '@ang/report'
import { beforeAll, describe, expect, it } from 'vitest'
import { analyzeFiles } from '../src/commands/analyze'
import { echartsSource } from '../src/echarts'
import { buildSimFightCaptures, SIM_CALLER, SIM_COMP_FILE } from '../src/sim/zvz-fight'

// The report in English (the site's language switch): the synthetic fight rendered with lang 'en'.
let report: BattleReport
const names = { spells: { DIVINE_JUMP: 'Divine Intervention' }, items: { MAIN_HOLYSTAFF: 'Holy Staff' } }

beforeAll(() => {
  const gameData = loadGameData(MINI_FIXTURE_DIR)
  const dir = mkdtempSync(join(tmpdir(), 'albion-en-'))
  const files = buildSimFightCaptures(gameData).map(({ recorder, pcap }) => {
    const file = join(dir, `${recorder}.pcap`)
    writeFileSync(file, pcap)
    return file
  })
  report = analyzeFiles(files, { outDir: dir, gameData, name: 'en', callers: [SIM_CALLER], compFile: SIM_COMP_FILE }).report
})

/** The page's own words (no data, scripts or names), where leftover Portuguese would show. */
const chrome = (html: string) =>
  html
    .replace(/<script[\s\S]*?<\/script>/g, '')
    .replace(/<style[\s\S]*?<\/style>/g, '')
    .replace(/<[^>]+>/g, ' ')
const PORTUGUESE =
  /\b(não|jogador(es)?|luta|dano|cura|inimigos?|aliados?|mortes?|abates?|recebido|nenhum|nenhuma|quem|ataque|defesa|carregando)\b/i

describe('the report in English', () => {
  it('the page says it is English and its chrome has no Portuguese left', () => {
    const html = renderReport(report, [], { echartsSource: echartsSource(), lang: 'en', names })
    expect(html).toContain('<html lang="en"')
    expect(html).toContain('Fight rhythm')
    expect(chrome(html)).not.toMatch(PORTUGUESE)
    // the page script gets its language, clock and texts
    const data = JSON.parse(/<script type="application\/json" id="report-data">([\s\S]*?)<\/script>/.exec(html)?.[1] ?? '{}')
    expect(data).toMatchObject({ lang: 'en', locale: 'en-US', timeZone: 'UTC' })
    expect(data.status.notUsed.label).toBe('Did not use')
  })

  it('the tabs fetched later are English too, and the page asks for them in English', () => {
    const html = renderReport(report, [], { echartsUrl: '/vendor/echarts', lang: 'en', names, panelsUrl: '/aba' })
    expect(html).toContain('/aba?lang=en&amp;b=0&amp;aba=phases')
    const phases = renderReportPanel(report, 0, 'phases', { lang: 'en', names }) ?? ''
    expect(phases).toContain('Our drops')
    expect(chrome(phases)).not.toMatch(PORTUGUESE)
    expect(chrome(renderReportPanel(report, 0, 'events', { lang: 'en', names }) ?? '')).not.toMatch(PORTUGUESE)
    // a card's body, fetched as it opens
    const card = renderReportPanel(report, 0, 'phase', { lang: 'en', names }, { phase: 0 }) ?? ''
    expect(card).toContain('data-phase-data')
    expect(chrome(card)).not.toMatch(PORTUGUESE)
  })

  it('the AI document is English, with UTC times', () => {
    const md = renderReportMarkdown(report, { lang: 'en', names, title: 'A × B' })
    expect(md).toMatch(/^# A × B — Albion Rage report/)
    expect(md).toContain('## How to read')
    expect(md).toContain('### Players')
    expect(md).toMatch(/\(UTC\)/)
  })

  it('Portuguese stays the default', () => {
    expect(renderReport(report, [], { echartsSource: echartsSource() })).toContain('<html lang="pt-BR"')
    expect(renderReportMarkdown(report)).toContain('## Como ler')
  })
})
