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
/**
 * The page as the site sends it, its heavy tabs, cards and players' pages left out (measured 1.08-1.09 MB;
 * 1.33-1.42 MB before the players' pages and the packed series left it).
 */
const PAGE_KB = 2200
/** The drops-and-defenses tab, its cards closed and empty (measured 19-25 KB; 1.8-3.4 MB when it came whole). */
const PHASES_KB = 50
/** The biggest card's body with its charts' data, fetched as it opens (measured 212 KB with a count, 380 KB in a brawl). */
const CARD_KB = 760
/** The biggest of our players' page, fetched as it opens (measured 3 KB; the real 213-player fight's: 13 KB). */
const PLAYER_KB = 8
/** The events tab, its cards closed and empty (measured 49-87 KB; 0.58-0.72 MB when it came whole). */
const EVENTS_KB = 180
/** The biggest event's body, fetched as it opens (measured 15-21 KB; the real 206-player fight's: 47 KB). */
const EVENT_KB = 50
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

  it("the page, its tabs, a card, an event, a player's page, the stored report and the AI document fit their budgets", () => {
    const page = renderReport(report, [], { echartsUrl: '/vendor/echarts', panelsUrl: '/painel' })
    const size = (html: string | null) => (html?.length ?? 0) / KB
    const phases = b.engagements.flatMap((e) => e.phases).map((_, phase) => size(renderReportPanel(report, 0, 'phase', {}, { phase })))
    const players = Object.keys(b.breakdowns ?? {}).map((player) => size(renderReportPanel(report, 0, 'player', {}, { player })))
    const events = (b.singles ?? []).map((_, event) => size(renderReportPanel(report, 0, 'event', {}, { event })))
    expect(size(page)).toBeLessThan(PAGE_KB)
    expect(size(renderReportPanel(report, 0, 'phases'))).toBeLessThan(PHASES_KB)
    expect(size(renderReportPanel(report, 0, 'events'))).toBeLessThan(EVENTS_KB)
    expect(Math.max(...phases)).toBeLessThan(CARD_KB)
    expect(Math.max(...events)).toBeLessThan(EVENT_KB)
    expect(Math.max(...players)).toBeLessThan(PLAYER_KB)
    expect(JSON.stringify(report).length / KB).toBeLessThan(JSON_KB)
    // the document fits the /ia budget (markdown.ts MAX_CHARS) at one of its detail levels, as the real big
    // fights do (level 2 of 3): never cut at the end
    expect(renderReportMarkdown(report)).not.toContain('Documento cortado aqui')
  })
})
