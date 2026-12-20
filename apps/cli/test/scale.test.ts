// Budgets of a 250-player fight (125 a side, both sides recording, a light copy beside the whole ones), on
// the scaled synthetic fight made dense (zvz-scaled.ts `dense`: potions, the hood, plate reflects with their
// effects, healers at work, four times the swings, four minutes): how long the analysis takes and how big each
// thing the site sends gets. Each budget is twice what it measured when written (2026-12-10, the numbers by
// each), so a change that doubles one (an O(n²) loop per player × event, a field repeated per row) fails here
// before a real fight. The sparse fight these budgets were first set on measured a third of a real one's
// stored report and player pages; the dense one is about half of the real 213-player fight's (JSON 4.2 of
// 8.35 MB, an event's body 35 of 54 KB, a player's page 4.6 of 13 KB).
//
// Runs with the rest; ANG_SCALE=0 skips it (it takes ~12 s of one worker).

import type { BattleReport, BattleSummary } from '@ang/analysis'
import { renderReport, renderReportMarkdown, renderReportPanel } from '@ang/report'
import { beforeAll, describe, expect, it } from 'vitest'
import { SCALED, type ScaledStyle } from '../src/sim/zvz-scaled'
import { expectOneScore, readSide, scaledSegments } from './scaled'

const KB = 1024
/**
 * Analysis of one side's reading of the 250 players, in CPU time of this test's process (the files run side by side,
 * and wall time doubled under their load: 4.2-4.7 s alone, 7.6-8.7 s with the rest, one 8.0 s failure). Measured
 * 2026-12-19, count / brawl: 6.5-6.7 / 5.2-5.3 s alone, 9.7-9.9 / 6.8-7.4 s with the rest. About twice the alone
 * reading: an O(n²) loop per player × event (seconds to minutes here) fails, the suite's load does not. The real
 * 213-player fight took 13.6 s on the worker, with ~3M events against 190k here.
 */
const ANALYSIS_MS = 14_000
/** The page as the site sends it, its heavy tabs, cards and players' pages left out (measured 1.58-1.61 MB). */
const PAGE_KB = 3200
/** The drops-and-defenses tab, its cards closed and empty (measured 33-40 KB). */
const PHASES_KB = 80
/** The biggest card's body with its charts' data, fetched as it opens (measured 218 KB with a count, 426 KB in a brawl). */
const CARD_KB = 860
/** The biggest of our players' page, fetched as it opens (measured 4.6 KB; the real 213-player fight's: 13 KB). */
const PLAYER_KB = 9.5
/** The events tab, its cards closed and empty (measured 71-112 KB). */
const EVENTS_KB = 230
/** The biggest event's body, fetched as it opens (measured 31-35 KB; the real 206-player fight's: 47-54 KB). */
const EVENT_KB = 70
/** The stored report, JSON (measured 3.4-4.2 MB; the real 213-player fight's: 8.35 MB). */
const JSON_KB = 8400

const run = process.env.ANG_SCALE !== '0'

describe.runIf(run).each([
  ['count', { recorders: 'both', light: true }],
  ['brawl', { recorders: 'ours' }],
] as [ScaledStyle, { recorders: 'both' | 'ours'; light?: boolean }][])('250 players, %s', (style, setup) => {
  let report: BattleReport
  let b: BattleSummary
  let analysisMs: number
  beforeAll(() => {
    const segments = scaledSegments({ perSide: 125, style, dense: true, ...setup })
    const started = process.cpuUsage()
    report = readSide(segments, [SCALED.ours])
    const used = process.cpuUsage(started)
    analysisMs = (used.user + used.system) / 1000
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
