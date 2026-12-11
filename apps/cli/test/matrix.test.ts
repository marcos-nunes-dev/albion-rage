// The fight matrix's axes the demo fight does not cover (brawl, mixed, several sides
// recording, a light recorder, came late / fell early, barely seen, a weapon nobody saw), each end to end on
// the scaled synthetic fight: the report renders (page, its tabs, the /ia document) and holds its invariants.

import type { BattleReport, BattleSummary } from '@ang/analysis'
import { MIN_ACTIVE_S, SEEN_PARTIAL, UNSEEN_WEAPON } from '@ang/analysis'
import { renderReport, renderReportMarkdown, renderReportPanel } from '@ang/report'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { echartsSource } from '../src/echarts'
import { SCALED } from '../src/sim/zvz-scaled'
import { expectFairToTheUnseen, expectOneScore, readSide, scaledSegments } from './scaled'

// each test here builds and reads fights of up to 100 a side: seconds alone, more with every file running at once (the default 5 s failed)
vi.setConfig({ testTimeout: 20_000 })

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

describe('a burst of ours that was no drop (attack.burst)', () => {
  it('the AI document says so and judges nobody in it, as the page does', () => {
    const report = readSide(scaledSegments({ perSide: 20, style: 'count' }), [SCALED.ours])
    const b = fightOf(report)
    const phase = b.engagements.flatMap((e) => e.phases).find((p) => p.attack && !p.attack.otherGroup)
    const a = phase?.attack
    expect(a).toBeDefined()
    if (!a) return
    // as judgeDrops strips one: no rows, nothing graded
    Object.assign(a, { burst: true, results: [], players: [], good: 0, graded: 0, excused: 0 })
    const md = renderReportMarkdown(report)
    expect(md).toContain('- Rajada sem drop: não caiu junto nem teve call.')
    expect(md).not.toContain('acerto 0 de 0')
    expect(md).toContain('Não usou (posição não vista)')
    expect(md).toContain('"encadeou o CC"')
    const en = renderReportMarkdown(report, { lang: 'en' })
    expect(en).toContain('- Burst with no drop: it did not land together and had no call.')
    expect(en).toContain('Did not use (position not seen)')
    expect(en).toContain('"chained the CC"')
  })
})

describe('a big fight (25+ damage dealers of ours)', () => {
  // dozens of brawlers on their own cooldowns put 8+ of ours in every burst and tight groups of 6-12 by
  // chance: the count is read from each weapon's E landing together beyond the spot's rhythm
  it('a big brawl reads as a brawl', () => {
    const b = fightOf(readSide(scaledSegments({ perSide: 40, style: 'brawl' }), [SCALED.ours]))
    expect(b.style?.detected).toBe('brawl')
    expect(b.style?.syncedDrops).toBe(0)
    expect(Object.values(b.style?.groups ?? {}).every((st) => st === 'brawl')).toBe(true)
  })

  it('a big brawl of 100 a side still reads as a brawl', () => {
    const b = fightOf(readSide(scaledSegments({ perSide: 100, style: 'brawl', seed: 5 }), [SCALED.ours]))
    expect(b.style?.detected).toBe('brawl')
  })

  it('a big fight on a count reads as a count', () => {
    const b = fightOf(readSide(scaledSegments({ perSide: 40, style: 'count' }), [SCALED.ours]))
    expect(b.style?.detected).toBe('count')
    expect(b.style?.syncedDrops).toBe(b.style?.drops)
  })

  it('a big fight where one guild drops on a count and the other brawls reads mixed, by weapon', () => {
    const b = fightOf(readSide(scaledSegments({ perSide: 40, style: 'mixed' }), [], [SCALED.alliance]))
    expect(b.style?.detected).toBe('mixed')
    // the first guild's weapons drop on the count, the second's brawl (zvz-scaled.ts DEALERS halves)
    const groups = Object.entries(b.style?.groups ?? {})
    expect(groups.filter(([, st]) => st === 'count')).toHaveLength(5)
    expect(groups.filter(([, st]) => st === 'brawl')).toHaveLength(5)
    const second = b.players.filter((p) => p.friendly && p.guild === SCALED.oursBrawl && b.style?.players[p.name]?.style === 'count')
    expect(second.map((p) => p.name)).toEqual([])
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
    expect(far?.notes.some((n) => /^Visto em só \d+% da luta \(longe de quem gravava\)/.test(n.text))).toBe(true)
    expect(far?.arrived).toBeUndefined()
    expectFairToTheUnseen(b)
  })

  it('came late: said when they came, not "far from the recorders"', () => {
    const late = breakdown(SCALED.late)
    // Late1 comes 40 s before the end of a 150 s fight
    expect(late?.arrived).toBeGreaterThanOrEqual(105)
    expect(late?.arrived).toBeLessThanOrEqual(115)
    expect(late?.notes.some((n) => /^Chegou aos 1:[45]\d: visto só a partir dali \(\d+% da luta\)/.test(n.text))).toBe(true)
    expect(late?.notes.some((n) => n.text.includes('longe de quem gravava'))).toBe(false)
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
