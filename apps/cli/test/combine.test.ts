import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { addedFightSeconds, type BattleReport, type BattleSummary, cleansDoneOf, combineFights, fightSpanOf } from '@ang/analysis'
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

  it("a night's style: a fight too small to read does not vote, each player keeps the style they played most", () => {
    const styled = (detected: 'count' | 'brawl', weak: boolean) => {
      const copy = structuredClone(report)
      const st = (copy.battles[0] as BattleSummary).style
      if (!st) throw new Error('the synthetic fight has a style')
      st.detected = detected
      st.weak = weak
      for (const p of Object.values(st.players)) if (p.style === 'count' || p.style === 'brawl') p.style = detected
      return copy
    }
    const name = Object.entries(one.style?.players ?? {}).find(([, p]) => p.style === 'count' || p.style === 'brawl')?.[0] as string
    const read = (...parts: BattleReport[]) =>
      (combineFights(parts.map((r, i) => ({ id: String(i), report: r })))?.battles[0] as BattleSummary | undefined)?.style
    // a weak fight falls back to a count: with a brawl read, the night is a brawl, not mixed
    expect(read(styled('brawl', false), styled('count', true))?.detected).toBe('brawl')
    // two brawls then a count: the player played brawl most, not the last fight's count
    const night = read(styled('brawl', false), styled('brawl', false), styled('count', false))
    expect(night?.detected).toBe('mixed')
    expect(night?.players[name]?.style).toBe('brawl')
  })

  // the length is the fights' fighting added (the list's own), never the stretches kept around them
  it("lasts the fights' fighting, as the list adds them up", () => {
    const span = fightSpanOf(one).seconds
    expect(both.parts?.map((p) => p.fightSeconds)).toEqual([span, span])
    expect(fightSpanOf(both).seconds).toBe(addedFightSeconds([span, span]))
    expect(fightSpanOf(both).seconds).toBeLessThan((both.parts ?? []).reduce((n, p) => n + p.seconds, 0))
  })

  // "visto" weighs each fight by the time alive in it, the table and the player's page alike
  it('weighs "visto" by the time alive in each fight', () => {
    const second = structuredClone(report)
    const b2 = second.battles[0] as BattleSummary
    const name = Object.keys(b2.breakdowns ?? {})[0] as string
    const x = b2.breakdowns?.[name] as NonNullable<BattleSummary['breakdowns']>[string]
    const p = b2.players.find((q) => q.name === name) as BattleSummary['players'][number]
    const x1 = one.breakdowns?.[name] as typeof x
    expect(x1.aliveS).toBeGreaterThan(0)
    // the second fight: alive three times as long, seen in half of it
    x.aliveS = (x1.aliveS ?? 0) * 3
    x.seenS = x.aliveS / 2
    x.seenShare = 0.5
    p.metrics.aliveSeconds = x.aliveS
    p.metrics.coverage = 0.5
    const sum = combineFights([
      { id: 'a', report },
      { id: 'b', report: second },
    ])?.battles[0] as BattleSummary
    const expected = Math.round(((x1.seenShare * (x1.aliveS ?? 0) + 0.5 * x.aliveS) / ((x1.aliveS ?? 0) + x.aliveS)) * 100) / 100
    expect(sum.breakdowns?.[name]?.seenShare).toBe(expected)
    const m1 = one.players.find((q) => q.name === name)?.metrics
    expect(sum.players.find((q) => q.name === name)?.metrics.coverage).toBe(
      Math.round((((m1?.coverage ?? 0) * (m1?.aliveSeconds ?? 0) + 0.5 * x.aliveS) / ((m1?.aliveSeconds ?? 0) + x.aliveS)) * 100) / 100,
    )
  })

  // "came late" moves with its fight, and holds only for the first fight of the selection
  it('keeps a late arrival only in the first fight, on the combined timeline', () => {
    const name = Object.keys(one.breakdowns ?? {})[0] as string
    const late = (r: BattleReport, at: number) => {
      const c = structuredClone(r)
      const b = (c.battles[0] as BattleSummary).breakdowns?.[name]
      if (b) b.arrived = at
      return c
    }
    const fromSecond = (r: BattleReport) => {
      const c = structuredClone(r)
      const b = c.battles[0] as BattleSummary
      const kept = b.breakdowns?.[name]
      b.breakdowns = Object.fromEntries(Object.entries(b.breakdowns ?? {}).filter(([n]) => n !== name))
      return { c, kept }
    }
    const at = Math.round((one.fight?.[0]?.[0] ?? 0) + 5)
    // late in the first fight, seen from the start in the second: gone
    const twice = combineFights([
      { id: 'a', report: late(report, at) },
      { id: 'b', report: structuredClone(report) },
    ])?.battles[0] as BattleSummary
    expect(twice.breakdowns?.[name]?.arrived).toBeUndefined()
    // late in the only fight they were in, the first: kept, moved to the combined timeline
    const { c: without } = fromSecond(report)
    const firstOnly = combineFights([
      { id: 'a', report: late(report, at) },
      { id: 'b', report: without },
    ])?.battles[0] as BattleSummary
    const from = Math.floor(Math.max(0, Math.min(...(one.fight ?? []).flat()) - 20) / 10) * 10
    expect(firstOnly.breakdowns?.[name]?.arrived).toBe(Math.round(at - from))
    // in the second fight only: not "came late" (the first fight's time was not theirs to be seen in)
    const secondOnly = combineFights([
      { id: 'a', report: without },
      { id: 'b', report: late(report, at) },
    ])?.battles[0] as BattleSummary
    expect(secondOnly.breakdowns?.[name]?.arrived).toBeUndefined()
  })

  // 2026-12-18 audit: where a player rode through the group's drops, on the combined timeline and from every fight
  it("places each fight's rides through drops on the combined timeline", () => {
    const name = Object.keys(one.breakdowns ?? {})[0] as string
    const at = Math.round((one.fight?.[0]?.[0] ?? 0) + 5)
    const riding = () => {
      const c = structuredClone(report)
      const b = (c.battles[0] as BattleSummary).breakdowns?.[name]
      if (b) b.rides = [{ at: [at, at + 10], drops: 2 }]
      return c
    }
    const two = combineFights([
      { id: 'a', report: riding() },
      { id: 'b', report: riding() },
    ])?.battles[0] as BattleSummary
    const [a, b] = two.parts ?? []
    const from = Math.floor(Math.max(0, Math.min(...(one.fight ?? []).flat()) - 20) / 10) * 10
    expect(two.breakdowns?.[name]?.rides).toEqual([
      { at: [at - from, at + 10 - from], drops: 2 },
      { at: [at - from + (b?.offsetS ?? 0) - (a?.offsetS ?? 0), at + 10 - from + (b?.offsetS ?? 0) - (a?.offsetS ?? 0)], drops: 2 },
    ])
  })

  // 2026-12-19: a battle mount in one fight, the weapon in the others: the job held longest, each mount's work apart
  it("keeps the job held longest and each battle mount's work apart", () => {
    const name = Object.keys(one.breakdowns ?? {})[0] as string
    const own = one.players.find((p) => p.name === name)
    const riding = (mount: string, spell: string, count: number) => {
      const c = structuredClone(report)
      const battle = c.battles[0] as BattleSummary
      const p = battle.players.find((x) => x.name === name)
      if (p) Object.assign(p, { weaponRole: 'Montaria de batalha', battleMount: { mount, uses: [{ spell, count }] } })
      const b = battle.breakdowns?.[name]
      if (b) b.role = 'Montaria de batalha'
      return c
    }
    const three = combineFights([
      { id: 'a', report: riding('UNIQUE_MOUNT_JUGGERNAUT_GOLD', 'MOUNTSPELL_JUGGERNAUT_EARTH_TORNADO', 3) },
      { id: 'b', report: structuredClone(report) },
      { id: 'c', report: structuredClone(report) },
    ])?.battles[0] as BattleSummary
    // two fights of three on the weapon: the weapon's job, whatever fight came last
    expect(three.players.find((p) => p.name === name)?.weaponRole).toBe(own?.weaponRole)
    expect(three.breakdowns?.[name]?.role).toBe(one.breakdowns?.[name]?.role)
    const mounts = combineFights([
      { id: 'a', report: riding('UNIQUE_MOUNT_JUGGERNAUT_GOLD', 'MOUNTSPELL_JUGGERNAUT_EARTH_TORNADO', 3) },
      { id: 'b', report: riding('UNIQUE_MOUNT_TOWER_CHARIOT_SILVER', 'MOUNTSPELL_CHARIOT_CONSTANTBUFF', 40) },
    ])?.battles[0] as BattleSummary
    expect(mounts.players.find((p) => p.name === name)?.battleMount).toEqual({
      mount: 'UNIQUE_MOUNT_TOWER_CHARIOT_SILVER',
      uses: [
        { spell: 'MOUNTSPELL_CHARIOT_CONSTANTBUFF', count: 40 },
        { spell: 'MOUNTSPELL_JUGGERNAUT_EARTH_TORNADO', count: 3, mount: 'UNIQUE_MOUNT_JUGGERNAUT_GOLD' },
      ],
    })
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

  // 2026-12-24 audit A-10: each fight's retreat on the combined timeline, the deaths after it moved with it
  it("places each fight's mounted retreats on the combined timeline", () => {
    // a retreat a third into the fight, a death on foot 5 s after it
    const at = Math.round(one.durationSeconds * 3.33) * 100
    const withRetreat = structuredClone(report)
    const b = withRetreat.battles[0] as BattleSummary
    b.retreats = [
      {
        offsetMs: at,
        at: b.start,
        guild: 'Guild1',
        mounted: 5,
        of: 8,
        left: [{ name: 'Player1', offsetMs: at + 5000, fate: 'chased', freeS: 8 }],
      },
    ]
    const two = combineFights([
      { id: 'a', report: withRetreat },
      { id: 'b', report: structuredClone(withRetreat) },
    ])?.battles[0] as BattleSummary
    const second = (two.parts?.[1]?.offsetS ?? 0) * 1000
    expect(two.retreats?.map((r) => r.offsetMs)).toEqual([at, at + second])
    expect(two.retreats?.[1]?.left[0]?.offsetMs).toBe(at + 5000 + second)
  })
})
