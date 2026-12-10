import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { type BattleReport, type BattleSummary, cleansDoneOf, combineFights } from '@ang/analysis'
import { loadGameData, MINI_FIXTURE_DIR } from '@ang/game-data/node'
import { renderReport } from '@ang/report'
import { beforeAll, describe, expect, it } from 'vitest'
import { analyzeFiles } from '../src/commands/analyze'
import { echartsSource } from '../src/echarts'
import { buildSimFightCaptures, SIM_CALLER, SIM_COMP_FILE } from '../src/sim/zvz-fight'

// Several fights read as one (combine.ts), on the synthetic fight read twice: everything doubles, the
// second fight sits after the first on the timeline, and the report renders.
let report: BattleReport
let one: BattleSummary
let both: BattleSummary
let before: string

beforeAll(() => {
  const gameData = loadGameData(MINI_FIXTURE_DIR)
  const dir = mkdtempSync(join(tmpdir(), 'albion-combine-'))
  const files = buildSimFightCaptures(gameData).map(({ recorder, pcap }) => {
    const file = join(dir, `${recorder}.pcap`)
    writeFileSync(file, pcap)
    return file
  })
  report = analyzeFiles(files, { outDir: dir, gameData, name: 'test', callers: [SIM_CALLER], compFile: SIM_COMP_FILE }).report
  one = report.battles[0] as BattleSummary
  before = JSON.stringify(report)
  // a copy: the combiner must not change the reports it reads
  const copy = structuredClone(report)
  both = combineFights([
    { id: 'a', report },
    { id: 'b', report: copy },
  ])?.battles[0] as BattleSummary
})

describe('several fights read as one', () => {
  it('puts the fights one after the other, each with its real span', () => {
    const [a, b] = both.parts ?? []
    expect(both.parts).toHaveLength(2)
    expect(a?.offsetS).toBe(0)
    expect(b?.offsetS).toBe((a?.seconds ?? 0) + 30)
    expect(both.durationSeconds).toBe((b?.offsetS ?? 0) + (b?.seconds ?? 0))
    expect(a?.start).toBe(b?.start)
  })

  it("adds up every player's numbers, by name", () => {
    expect(both.players).toHaveLength(one.players.length)
    for (const p of one.players) {
      const sum = both.players.find((x) => x.name === p.name)
      expect(sum?.metrics.kills).toBe(p.metrics.kills * 2)
      expect(sum?.metrics.damageToPlayers).toBeCloseTo(p.metrics.damageToPlayers * 2)
      expect(sum?.metrics.coverage).toBeCloseTo(p.metrics.coverage, 1)
    }
  })

  it('keeps every drop, death and event, the second fight later on the timeline', () => {
    const phases = (b: BattleSummary) => b.engagements.flatMap((e) => e.phases)
    expect(phases(both)).toHaveLength(phases(one).length * 2)
    expect(both.engagements.map((e) => e.index)).toEqual(both.engagements.map((_, i) => i))
    const ticks = phases(both).map((p) => p.t)
    expect([...ticks].sort((x, y) => x - y)).toEqual(ticks)
    expect(ticks.every((t) => t >= 0 && t <= both.endT)).toBe(true)
    expect(both.falls?.length).toBe((one.falls?.length ?? 0) * 2)
    expect(both.singles?.length).toBe((one.singles?.length ?? 0) * 2)
    // a death in the second fight points at a drop of the second fight
    const n = phases(one).length
    const late = (both.singles ?? []).slice(one.singles?.length ?? 0)
    for (const s of late) if (s.phase != null) expect(s.phase).toBeGreaterThanOrEqual(n)
    expect(new Set(both.singles?.map((s) => s.id)).size).toBe(both.singles?.length)
  })

  it("adds up each of our players' fight and reads them again against each other", () => {
    for (const [name, x] of Object.entries(one.breakdowns ?? {})) {
      const sum = both.breakdowns?.[name]
      expect(sum?.activeS).toBe(x.activeS * 2)
      expect(sum?.totals.damage).toBe(x.totals.damage * 2)
      expect(sum?.active.length).toBe(x.active.length * 2)
      expect(sum?.slots.map((s) => s.key)).toEqual(x.slots.map((s) => s.key))
      for (const s of sum?.slots ?? []) expect(s.uses.every((u) => u >= 0 && u <= both.durationSeconds)).toBe(true)
      expect(sum?.notes.length).toBeGreaterThan(0)
    }
  })

  it('adds up the timeline and the brawl, every row inside the report', () => {
    const sum = (l: number[]) => l.reduce((n, v) => n + v, 0)
    expect(sum(both.damageTimeline.dealt)).toBe(sum(one.damageTimeline.dealt) * 2)
    expect(both.damageTimeline.dealt.length).toBe(both.damageTimeline.taken.length)
    expect(both.damageTimeline.dealt.length * 5).toBeGreaterThanOrEqual(both.durationSeconds)
    const brawl = both.style?.brawl
    expect(brawl?.allies).toEqual(one.style?.brawl.allies)
    expect(brawl?.hits.length).toBe((one.style?.brawl.hits.length ?? 0) * 2)
    for (const r of brawl?.hits ?? []) expect((r[0] as number) * 5).toBeLessThanOrEqual(both.durationSeconds)
  })

  it('adds up the effective purges and cleanses, by who made them, only when every fight has them', () => {
    // [slice, side (0 ours), ally or foe, what (0 purge, 1 cleanse), players it served on]
    const planted = () => {
      const copy = structuredClone(report)
      const B = (copy.battles[0] as BattleSummary).style?.brawl
      if (!B) throw new Error('the synthetic fight has brawl data')
      B.cleansDone = [
        [0, 0, 0, 1, 2],
        [1, 1, 0, 0, 1],
      ]
      return copy
    }
    const a = planted()
    const sum = combineFights([
      { id: 'a', report: a },
      { id: 'b', report: planted() },
    ])?.battles[0] as BattleSummary
    const once = cleansDoneOf(a.battles[0] as BattleSummary)
    const twice = cleansDoneOf(sum)
    expect(twice?.ours.cleanses).toBe((once?.ours.cleanses ?? 0) * 2)
    expect(twice?.theirs.purges).toBe((once?.theirs.purges ?? 0) * 2)
    expect(twice?.players.map((p) => [p.name, p.cleanses, p.purges])).toEqual(
      once?.players.map((p) => [p.name, p.cleanses * 2, p.purges * 2]),
    )
    // the second fight's rows sit after the first on the timeline
    const rows = sum.style?.brawl.cleansDone ?? []
    expect(rows).toHaveLength(4)
    expect((rows[2]?.[0] ?? 0) * 5).toBeGreaterThanOrEqual(sum.parts?.[1]?.offsetS ?? 0)
    // with one fight from before they were kept, none: its sides count every use, the two can't be summed
    const old = structuredClone(report)
    delete (old.battles[0] as BattleSummary).style?.brawl.cleansDone
    const mixed = combineFights([
      { id: 'a', report: planted() },
      { id: 'b', report: old },
    ])?.battles[0] as BattleSummary
    expect(cleansDoneOf(mixed)).toBeNull()
  })

  it('renders as one report, without changing the reports it read', () => {
    expect(JSON.stringify(report)).toBe(before)
    const html = renderReport(
      combineFights([
        { id: 'a', report },
        { id: 'b', report: structuredClone(report) },
      ]) as BattleReport,
      [],
      { echartsSource: echartsSource() },
    )
    expect(html).toContain('2 lutas')
  })
})
