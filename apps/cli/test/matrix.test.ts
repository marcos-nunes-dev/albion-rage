// The fight matrix's axes the demo fight does not cover (brawl, mixed, several sides
// recording, a light recorder, came late / fell early, barely seen, a weapon nobody saw), each end to end on
// the scaled synthetic fight: the report renders (page, its tabs, the /ia document) and holds its invariants.

import type { BattleReport, BattleSummary } from '@ang/analysis'
import { MIN_ACTIVE_S, SEEN_PARTIAL, UNSEEN_WEAPON } from '@ang/analysis'
import { renderReport, renderReportMarkdown, renderReportPanel } from '@ang/report'
import { beforeAll, describe, expect, it } from 'vitest'
import { echartsSource } from '../src/echarts'
import { SCALED } from '../src/sim/zvz-scaled'
import { expectFairToTheUnseen, expectOneScore, readSide, scaledSegments } from './scaled'

/** Every surface renders: the page as the site sends it, what it fetches later (tabs, a card, a player), and the AI document. */
function expectRenders(report: BattleReport): void {
  const html = renderReport(report, [], { echartsUrl: '/vendor/echarts', panelsUrl: '/painel' })
  expect(html).toContain('id="report-data"')
  expect(renderReportPanel(report, 0, 'phases')).toContain('data-lazy-body')
  expect(renderReportPanel(report, 0, 'phase', {}, { phase: 0 })).toContain('data-phase-data')
  expect(renderReportPanel(report, 0, 'events')).toBeTruthy()
  const ally = Object.keys(report.battles[0]?.breakdowns ?? {})[0]
  if (ally) expect(renderReportPanel(report, 0, 'player', {}, { player: ally })).toContain('data-breakdown')
  expect(renderReportMarkdown(report)).toContain('## Como ler')
}

const fightOf = (report: BattleReport) => {
  expect(report.battles).toHaveLength(1)
  return report.battles[0] as BattleSummary
}

describe('a brawl', () => {
  let report: BattleReport
  beforeAll(() => {
    report = readSide(scaledSegments({ perSide: 20, style: 'brawl' }), [SCALED.ours])
  })

  it('reads as a brawl, renders and keeps one score', () => {
    const b = fightOf(report)
    expect(b.style?.detected).toBe('brawl')
    expect(b.style?.brawl.hits.length).toBeGreaterThan(0)
    expect(b.pressure).not.toBeNull()
    expectOneScore(b)
    expectRenders(report)
  })
})

describe('a big brawl (25+ damage dealers of ours)', () => {
  // BUG (suspected, left to the analysis' owners): in a big fight every burst has 8+ of ours casting their E
  // (dozens of brawlers on their own cooldowns), so styles.ts CROWD_FACTOR ("twice the needed players
  // dropping together is synced however wide it landed", need capped at MAX_NEEDED = 4) marks every burst a
  // synced drop, 25-29 m wide, and the fight reads as a count with "100% of our damage in groups dropping
  // together". The rule's own comment says the chance argument holds below a big fight's size.
  it.fails('reads as a brawl', () => {
    const b = fightOf(readSide(scaledSegments({ perSide: 40, style: 'brawl' }), [SCALED.ours]))
    expect(b.style?.detected).toBe('brawl')
  })
})

describe('a mixed fight: one guild on a count, the other brawling', () => {
  let report: BattleReport
  beforeAll(() => {
    report = readSide(scaledSegments({ perSide: 20, style: 'mixed' }), [], [SCALED.alliance])
  })

  it('reads each guild its own way, renders and keeps one score', () => {
    const b = fightOf(report)
    expect(b.style?.detected).toBe('mixed')
    expect(b.style?.guilds).toEqual({ [SCALED.ours]: 'count', [SCALED.oursBrawl]: 'brawl' })
    expectOneScore(b)
    expectRenders(report)
  })
})

describe('both sides recorded: a report from each side', () => {
  let sides: [BattleSummary, BattleSummary]
  let reports: BattleReport[]
  beforeAll(() => {
    const segments = scaledSegments({ perSide: 16, style: 'count', recorders: 'both' })
    const labels = [
      { key: 'guild1', label: SCALED.ours, accounts: 1 },
      { key: 'guild3', label: SCALED.theirs, accounts: 1 },
    ]
    reports = [SCALED.ours, SCALED.theirs].map((guild, i) => ({
      ...readSide(segments, [guild]),
      perspective: { key: labels[i]?.key as string, label: guild, sides: labels },
    }))
    sides = reports.map(fightOf) as [BattleSummary, BattleSummary]
  })

  it("each side's 'ours' is that side, and one side's kills are the other's deaths", () => {
    const [a, b] = sides
    expect(new Set(a.players.filter((p) => p.friendly).map((p) => p.guild))).toEqual(new Set([SCALED.ours]))
    expect(new Set(b.players.filter((p) => p.friendly).map((p) => p.guild))).toEqual(new Set([SCALED.theirs]))
    expect(a.recorders).toHaveLength(2)
    expectOneScore(a)
    expectOneScore(b)
    expect(a.score?.kills).toBe(b.score?.deaths)
    expect(a.score?.deaths).toBe(b.score?.kills)
  })

  it('every reading renders, names its side and links to the other', () => {
    for (const r of reports) expectRenders(r)
    const html = renderReport(reports[1] as BattleReport, [], { echartsSource: echartsSource(), share: { base: '/batalhas/x' } })
    expect(html).toContain('class="sides-bar"')
    expect(html).toContain('href="?lado=guild1"')
    expect(renderReportMarkdown(reports[1] as BattleReport)).toContain(`**Ponto de vista: ${SCALED.theirs}.**`)
  })
})

describe('a light recorder beside a whole one; came late, fell early, barely seen, weapon unseen', () => {
  let b: BattleSummary
  let report: BattleReport
  beforeAll(() => {
    report = readSide(scaledSegments({ perSide: 20, style: 'count', light: true }), [SCALED.ours])
    b = fightOf(report)
  })
  const breakdown = (name: string) => b.breakdowns?.[name]

  it('the light copy is one of the recorders, and the report holds', () => {
    expect(b.recorders.map((r) => r.name).sort()).toEqual(['Player1', 'Player2'])
    expectOneScore(b)
    expectRenders(report)
  })

  it('who came late or fell early fought under a minute: said so, compared with no one', () => {
    for (const name of [SCALED.late, SCALED.early]) {
      const x = breakdown(name)
      expect(x?.activeS, name).toBeLessThan(MIN_ACTIVE_S)
      expect(x?.average, name).toBeNull()
      expect(
        x?.notes.some((n) => /^Esteve na luta só \d+ s/.test(n.text)),
        name,
      ).toBe(true)
    }
    expect(b.players.find((p) => p.name === SCALED.early)?.metrics.deaths).toBe(1)
  })

  it('barely seen: nothing counts against them', () => {
    const far = breakdown(SCALED.far)
    expect(far?.seenShare).toBeLessThan(0.4)
    expect(far?.notes.some((n) => /^Visto em só \d+% da luta/.test(n.text))).toBe(true)
    expectFairToTheUnseen(b)
  })

  it('a weapon nobody saw: out of every average, ranking and comparison', () => {
    const unseen = breakdown(SCALED.unseen)
    expect(unseen?.role).toBe(UNSEEN_WEAPON)
    expectFairToTheUnseen(b)
    // the guild's averages count only who can be compared (the unseen weapon is not one of them)
    const comparable = Object.values(b.breakdowns ?? {}).filter(
      (x) =>
        x.guild === SCALED.ours && x.activeS >= MIN_ACTIVE_S && x.role !== UNSEEN_WEAPON && x.seenShare >= SEEN_PARTIAL && !x.hitsUnseen,
    )
    const averaged = Object.values(b.breakdowns ?? {}).find((x) => x.average?.scope === 'guild')
    expect(averaged?.average?.players).toBe(comparable.length)
  })
})
