// Reports frozen before a field existed (a battle is re-analyzed only in its first days: older ones keep the
// shape of their time) must still open: each milestone is the scaled fight's report with the fields that
// came later taken out, rendered (page, tabs, /ia) and its page script run in a DOM, every tab and a player's
// page opened. The numbers the analysis now records are shown from their fallbacks (totals.ts *Of), the
// same numbers the recorded fields hold.

import {
  type BattleReport,
  type BattleSummary,
  battleScore,
  coverageOf,
  dropsOf,
  fightSpanOf,
  pressureOf,
  scoreOf,
  sideNamesOf,
} from '@ang/analysis'
import { renderReport, renderReportMarkdown, renderReportPanel } from '@ang/report'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { SCALED } from '../src/sim/zvz-scaled'
import { ECHARTS_STUB, loadPage } from './dom'
import { readSide, scaledSegments } from './scaled'

// each test here renders whole pages and runs their script: seconds alone, more with every file running at once (the default 5 s failed)
vi.setConfig({ testTimeout: 20_000 })

type Loose = Record<string, unknown>
const drop = (o: object | null | undefined, ...keys: string[]) => {
  for (const k of keys) if (o) delete (o as Loose)[k]
}

/** Before the analysis recorded the headline numbers (totals.ts, side-names.ts): each surface computed them. */
function beforeTotals(r: BattleReport): void {
  for (const b of r.battles) {
    drop(b, 'score', 'drops', 'pressure', 'fightSpan', 'coverage', 'sideNames')
    for (const p of b.players) drop(p, 'fought')
    for (const x of b.recorders) drop(x, 'light')
  }
}

/** Before the effective cleanses and purges, who hit each enemy, and the players' time in combat. */
function beforeCleansDone(r: BattleReport): void {
  beforeTotals(r)
  for (const b of r.battles) {
    drop(b.style?.brawl, 'cleansDone')
    drop(b.series, 'takenFrom', 'active')
    for (const x of Object.values(b.breakdowns ?? {})) {
      drop(x, 'tones', 'mountChanges', 'loot', 'lootUnseen', 'overhealFalls', 'earlyDeath', 'hitsUnseen')
      for (const d of x.deaths) drop(d, 'controlled', 'fallS', 'uncorroborated')
      if (x.drops) drop(x.drops, 'off')
    }
  }
}

/** The first reports: no styles, no player pages, no series, no singles, no names, the phases' bare bones. */
function first(r: BattleReport): void {
  beforeCleansDone(r)
  drop(r, 'spellNames', 'itemNames')
  for (const b of r.battles) {
    drop(b, 'style', 'breakdowns', 'series', 'singles', 'sides', 'fight', 'dropGroup', 'clusterName', 'minimap')
    for (const p of b.players) drop(p, 'weaponId', 'weaponRole', 'loadout', 'gear', 'swaps')
    for (const ph of b.engagements.flatMap((e) => e.phases)) {
      drop(ph.attack, 'setup', 'enemies', 'combos', 'sequence')
      drop(ph.attack?.followUp, 'falls')
      for (const x of ph.attack?.players ?? []) drop(x, 'distance', 'reach')
      drop(ph.defense, 'help', 'stoppers', 'startOffsetMs', 'enemyAttack')
      for (const s of ph.defense?.survival ?? []) drop(s, 'fall', 'helpedBy', 'helpTimeline')
    }
  }
}

const MILESTONES: [string, (r: BattleReport) => void][] = [
  ['today', () => {}],
  ['before the recorded totals (score, drops, pressure, fight span, coverage, side names)', beforeTotals],
  ['before cleansDone, takenFrom and the player page’s later fields', beforeCleansDone],
  ['the first reports (no style, breakdowns, series, singles)', first],
]

/** Runs the page in a DOM, opens every tab and the first player's page; returns the document and what threw. */
async function open(html: string): Promise<{ doc: Document; errors: string[]; playerPage: boolean }> {
  const { dom, doc, errors, settle } = await loadPage(html)
  for (const tab of doc.querySelectorAll<HTMLElement>('.tab')) {
    tab.hidden = false
    tab.click()
    await settle()
  }
  doc.querySelector<HTMLElement>('.pb-btn')?.click()
  await settle()
  const playerPage = doc.querySelector('.pb-hero') != null
  dom.window.close()
  return { doc, errors, playerPage }
}

it('the DOM run catches what a page throws, at load and on a click', async () => {
  const { errors } = await open(
    '<button class="tab">x</button><script>document.querySelector(".tab").onclick = () => { null.x }; undefinedThing()</script>',
  )
  expect(errors).toHaveLength(2)
})

/** Today's report of a small fight, read once for every milestone. */
let today: BattleReport | null = null
const current = () => {
  today ??= readSide(scaledSegments({ perSide: 10, style: 'count' }), [SCALED.ours])
  return today
}

describe.each(MILESTONES)('a report frozen %s', (_, freeze) => {
  let original: BattleSummary
  let report: BattleReport
  let b: BattleSummary
  beforeAll(() => {
    original = structuredClone(current().battles[0] as BattleSummary)
    report = structuredClone(current())
    freeze(report)
    b = report.battles[0] as BattleSummary
  })

  it('its headline numbers from the fallbacks are the ones the analysis records', () => {
    expect(scoreOf(b)).toEqual(original.score)
    expect(battleScore(b)).toEqual(original.score)
    expect(coverageOf(b)).toEqual(original.coverage)
    expect(sideNamesOf(b)).toEqual(original.sideNames)
    expect(fightSpanOf(b)).toEqual(original.fightSpan)
    if (b.style) {
      expect(dropsOf(b)).toEqual(original.drops)
      expect(pressureOf(b)).toEqual(original.pressure)
    }
  })

  it('renders its page, its tabs and its /ia document', () => {
    expect(renderReport(report, [], { echartsUrl: '/vendor/echarts', panelsUrl: '/painel' })).toContain('id="report-data"')
    expect(renderReportPanel(report, 0, 'phases')).toContain('data-lazy-body')
    expect(renderReportPanel(report, 0, 'phase', {}, { phase: 0 })).toContain('data-phase-data')
    expect(renderReportPanel(report, 0, 'events')).toBeTruthy()
    const ally = Object.keys(b.breakdowns ?? {})[0]
    if (ally) expect(renderReportPanel(report, 0, 'player', {}, { player: ally })).toContain('data-breakdown')
    const score = scoreOf(b)
    const md = renderReportMarkdown(report)
    expect(md).toContain(`${score.kills} abates, ${score.deaths} mortes`)
    const d = dropsOf(b)
    if (d.graded) expect(md).toContain(`(${d.good} de ${d.graded} certos`)
  })

  it('its page script runs without an error, every tab and a player page opened, the numbers shown', async () => {
    const { doc, errors, playerPage } = await open(renderReport(report, [], { echartsSource: ECHARTS_STUB }))
    expect(errors).toEqual([])
    expect(playerPage).toBe(b.breakdowns != null)
    const score = scoreOf(b)
    expect(doc.querySelector('.fh-score b')?.textContent).toBe(`${score.kills}×${score.deaths}`)
    const d = dropsOf(b)
    const kpis = doc.querySelector('.kpis')?.textContent ?? ''
    expect(kpis).toContain(d.graded ? `${d.good} de ${d.graded} certos` : 'nenhum drop avaliável')
    expect(kpis).toContain(`${Math.round(coverageOf(b).ours * 100)}%`)
  })
})
