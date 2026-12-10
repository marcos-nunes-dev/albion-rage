// Budgets of a 250-player fight (125 a side, both sides recording, a light copy beside the whole ones), on
// the scaled synthetic fight: how long the analysis takes and how big each thing the site sends gets. Each
// budget is about twice what it measured when written (2026-12-10, see the numbers by each): a change that
// blows one up (an O(n²) loop per player × event, a field repeated per row) fails here before a real fight.
//
// Runs with the rest; ANG_SCALE=0 skips it (it takes ~10 s of one worker).

import type { BattleReport, BattleSummary } from '@ang/analysis'
import { renderReport, renderReportMarkdown, renderReportPanel } from '@ang/report'
import { beforeAll, describe, expect, it } from 'vitest'
import { SCALED, type ScaledStyle } from '../src/sim/zvz-scaled'
import { expectOneScore, readSide, scaledSegments } from './scaled'

const KB = 1024
/** Analysis of one side's reading of the 250 players (measured 1.6-2.1 s alone, up to 3.8 s beside the other test files). */
const ANALYSIS_MS = 8000
/** The page as the site sends it, its heavy tabs left out (measured 1.33-1.42 MB). */
const PAGE_KB = 2600
/** The drops-and-defenses tab (measured 1.8 MB with a count, 3.4 MB in a brawl: every burst is a phase). */
const PHASES_KB = 6800
/** The events tab (measured 0.49-0.84 MB). */
const EVENTS_KB = 1700
/** The stored report, JSON (measured 1.7-2.5 MB). */
const JSON_KB = 5000

const run = process.env.ANG_SCALE !== '0'

describe.runIf(run).each([
  ['count', { recorders: 'both', light: true }],
  ['brawl', { recorders: 'ours' }],
] as [ScaledStyle, { recorders: 'both' | 'ours'; light?: boolean }][])('250 players, %s', (style, setup) => {
  let report: BattleReport
  let b: BattleSummary
  let analysisMs: number
  beforeAll(() => {
    const segments = scaledSegments({ perSide: 125, style, ...setup })
    const started = performance.now()
    report = readSide(segments, [SCALED.ours])
    analysisMs = performance.now() - started
    b = report.battles[0] as BattleSummary
  }, 120_000)

  it('is analyzed in time, every player in it, one score', () => {
    // our recorder alone never sees one in five of theirs
    expect(b.players).toHaveLength(setup.recorders === 'both' ? 250 : 225)
    expectOneScore(b)
    expect(analysisMs).toBeLessThan(ANALYSIS_MS)
  })

  it('the page, its tabs, the stored report and the AI document fit their budgets', () => {
    const page = renderReport(report, [], { echartsUrl: '/vendor/echarts', panelsUrl: '/painel' })
    expect(page.length / KB).toBeLessThan(PAGE_KB)
    expect((renderReportPanel(report, 0, 'phases')?.length ?? 0) / KB).toBeLessThan(PHASES_KB)
    expect((renderReportPanel(report, 0, 'events')?.length ?? 0) / KB).toBeLessThan(EVENTS_KB)
    expect(JSON.stringify(report).length / KB).toBeLessThan(JSON_KB)
    // the document fits the /ia budget (markdown.ts MAX_CHARS) at one of its detail levels, as the real big
    // fights do (level 2 of 3): never cut at the end
    expect(renderReportMarkdown(report)).not.toContain('Documento cortado aqui')
  })
})
