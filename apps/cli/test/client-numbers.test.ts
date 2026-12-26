// The page script recounts a stretch of the fight from the per-slice series and the falls (client/overview,
// client/brawl): the same functions, run in the page as it ships, counting the whole fight as a stretch must
// give the numbers the analysis recorded for it (totals.ts).

import {
  alliancesOf,
  type BattleReport,
  type BattleSummary,
  battleDrops,
  battleSideNames,
  damageLostIn,
  damageSeconds,
  dropsOf,
  dropTallyOf,
  MAX_LOST_SHARE,
  NOT_GRADED,
  pressureOf,
  scoreOf,
  sideNameOf,
} from '@ang/analysis'
import { renderReport } from '@ang/report'
import { beforeAll, describe, expect, it } from 'vitest'
import { SCALED, type ScaledStyle } from '../src/sim/zvz-scaled'
import { ECHARTS_STUB, loadPage } from './dom'
import { readSide, scaledSegments } from './scaled'

/** The script's own functions, reached from outside its scope (added at its end, for this test only). */
const EXPOSED = ['score', 'dropTally', 'dropTallyOf', 'playersIn', 'metricsIn', 'alliancesOf', 'sideNameOf', 'presenceOf', 'damageSecs']

type Fn = (...args: unknown[]) => unknown

describe.each(['count', 'brawl'] as ScaledStyle[])("the page script's recount of a stretch (%s)", (style) => {
  let report: BattleReport
  let b: BattleSummary
  let fns: Record<string, Fn>
  let battle: { players: { name: string; friendly: boolean; metrics: Record<string, number> }[]; durationSeconds: number }
  beforeAll(async () => {
    report = readSide(scaledSegments({ perSide: 30, style }), [SCALED.ours])
    b = report.battles[0] as BattleSummary
    const html = renderReport(report, [], { echartsSource: ECHARTS_STUB, panelsUrl: '/painel' }).replace(
      /\}\)\(\);\s*<\/script>\s*<\/body>/,
      `window.__ang = { ${EXPOSED.join(', ')}, data };\n})();</script></body>`,
    )
    const page = await loadPage(html, report)
    expect(page.errors).toEqual([])
    const ang = (page.dom.window as unknown as { __ang: Record<string, unknown> }).__ang
    fns = ang as Record<string, Fn>
    battle = (ang.data as { battles: (typeof battle)[] }).battles[0] as typeof battle
  }, 120_000)

  // the whole fight as a stretch: from before its start to past its end
  const whole = () => [-1, (b.durationSeconds ?? 0) + 60]

  // review 2026-12-25 (uma-verdade U2): the Função × função's damage per minute divided by the time in combat, the
  // player's page, rank and averages by it without what an enemy's damage cut took (decision 19). Review 2026-12-25
  // (D1): read for both sides from the series, never from our breakdowns only (the duel leaned our way)
  it.runIf(style === 'count')(
    "divides both sides' damage per minute by the analysis' time, without the damage cut, in a stretch too",
    () => {
      const cut = { lostS: 4, lost: [[10, 20, 0.4]] as [number, number, number][] }
      const fake = {
        series: { damageCut: { Player1: cut, Enemy1: cut } },
        breakdowns: { Player1: { activeS: 300, damageCut: { s: 10, ...cut } } },
      }
      const secs = fns.damageSecs as Fn
      expect(secs(fake, null, 'Player1', 300)).toBe(damageSeconds({ activeS: 300, damageCut: { s: 10, ...cut } }))
      expect(secs(fake, [15, 100], 'Player1', 85)).toBeCloseTo(85 - damageLostIn(cut.lost, [15, 100], 85, MAX_LOST_SHARE))
      // theirs: the same reading
      expect(secs(fake, null, 'Enemy1', 300)).toBe(296)
      expect(secs(fake, [15, 100], 'Enemy1', 85)).toBeCloseTo(85 - damageLostIn(cut.lost, [15, 100], 85, MAX_LOST_SHARE))
      // the whole fight with the stretch's ceiling: half the time at most
      expect(secs(fake, null, 'Enemy1', 6)).toBe(3)
      // an older report (only our breakdowns had the cut): no cut on either side
      expect(secs({ breakdowns: fake.breakdowns }, null, 'Player1', 300)).toBe(300)
      expect(secs(fake, null, 'None1', 300)).toBe(300)
    },
  )

  it('counts the score of the whole fight as the analysis recorded it', () => {
    const players = (fns.playersIn as Fn)(battle, whole())
    const s = (fns.score as Fn)(battle, whole(), players) as { kills: number; deaths: number }
    expect({ kills: s.kills, deaths: s.deaths }).toEqual({ kills: scoreOf(b).kills, deaths: scoreOf(b).deaths })
  })

  // (a brawl reads no one by the drops: the page grades none in a stretch, while the whole fight shows the
  // analysis' tally; left as it is, see the front's notes)
  it.runIf(style === 'count')('counts the drops of the whole fight as the analysis graded them', () => {
    const t = (fns.dropTally as Fn)(battle, whole()) as { drops: number; judged: number; graded: number; good: number }
    const d = dropsOf(b)
    expect({ drops: t.drops, judged: t.judged, graded: t.graded, good: t.good }).toEqual({
      drops: d.drops,
      judged: d.judged,
      graded: d.graded,
      good: d.good,
    })
  })

  // a burst that was no drop (attack.burst) judges nobody: in a stretch as in the analysis (totals.ts battleDrops)
  it.runIf(style === 'count')('leaves a burst that was no drop out of the judged, in a stretch too', () => {
    type Phase = { attack?: { burst?: boolean; otherGroup?: boolean; players: { status: string }[] } }
    const data = structuredClone(battle) as unknown as { phases: Phase[] }
    const phase = data.phases.find((p) => p.attack && !p.attack.otherGroup && p.attack.players.some((r) => r.status === 'ok'))
    expect(phase).toBeDefined()
    const before = (fns.dropTally as Fn)(data, whole()) as { drops: number; judged: number; graded: number }
    if (phase?.attack) phase.attack.burst = true
    const after = (fns.dropTally as Fn)(data, whole()) as { drops: number; judged: number; graded: number }
    expect(after.drops).toBe(before.drops)
    expect(after.judged).toBe(before.judged - 1)
    expect(after.graded).toBeLessThan(before.graded)
  })

  // review 2026-12-25 (uma-verdade Q1): the page counted a few's own damage (a solo bomb next to another front's drop)
  // as a drop, and judged a drop whose players all read without a count; the analysis did neither. The payload carries
  // `few`, the page counts with the analysis' own dropTallyOf
  it.runIf(style === 'count')(
    "counts a stretch's drops with the analysis' own tally: no few, no drop of brawlers only",
    async () => {
      const own = structuredClone(report)
      const ob = own.battles[0] as BattleSummary
      const phases = ob.engagements.flatMap((e) => e.phases)
      const few = phases.find((p) => p.attack && !p.attack.otherGroup && !p.attack.burst && p.attack.players.length)
      expect(few).toBeDefined()
      if (few) few.few = true
      const html = renderReport(own, [], { echartsSource: ECHARTS_STUB, panelsUrl: '/painel' }).replace(
        /\}\)\(\);\s*<\/script>\s*<\/body>/,
        `window.__ang = { ${EXPOSED.join(', ')}, data };
})();</script></body>`,
      )
      const page = await loadPage(html, own)
      expect(page.errors).toEqual([])
      const ang = (page.dom.window as unknown as { __ang: Record<string, unknown> }).__ang
      type Phase = { few?: boolean; attack?: { players: { name: string }[] } }
      const data = (ang.data as { battles: (typeof battle & { phases: Phase[] })[] }).battles[0] as typeof battle & { phases: Phase[] }
      expect(data.phases.filter((p) => p.few)).toHaveLength(1)
      const t = (ang.dropTally as Fn)(data, whole()) as ReturnType<typeof dropTallyOf>
      expect(t).toEqual(battleDrops(ob))
      expect(battleDrops(ob).drops).toBe(dropsOf(b).drops - 1)
      // a drop whose players all brawled: shown, judged in none (battleDrops' fightLens), in the page's own copy too
      const brawler = (name: string) => name.startsWith('~')
      const brawled = structuredClone(data.phases)
      const drop = brawled.find((p) => !p.few && p.attack && p.attack.players.length)
      for (const r of drop?.attack?.players ?? []) r.name = `~${r.name}`
      const notGraded = (ang.data as { notGraded: string[] }).notGraded
      const script = ang.dropTallyOf as typeof dropTallyOf
      expect(script(brawled as never, brawler, notGraded)).toEqual(dropTallyOf(brawled as never, brawler, [...NOT_GRADED]))
      expect(script(brawled as never, brawler, notGraded).judged).toBe(t.judged - 1)
    },
    120_000,
  )

  // a stretch's side names are recounted in the page with the analysis' rule (side-names.ts): the whole fight
  // recounted gives the recorded names, and a third party that barely fought stays out the same way
  it('names each side as the analysis does (side-names.ts), a third party out', () => {
    const players = (fns.playersIn as Fn)(battle, whole()) as { friendly: boolean }[]
    const names = (friendly: boolean) => (fns.sideNameOf as Fn)((fns.alliancesOf as Fn)(players.filter((p) => p.friendly === friendly)))
    expect({ ours: names(true), theirs: names(false) }).toEqual(battleSideNames(b))
    const m = (d: number) => ({ damageToPlayers: d, damageFromOpponents: 0, healing: 0 })
    const side = [
      ...Array.from({ length: 10 }, (_, i) => ({ name: `A${i}`, alliance: 'BIG', guild: 'G1', metrics: m(5000) })),
      ...Array.from({ length: 6 }, (_, i) => ({ name: `B${i}`, alliance: 'MID', guild: 'G2', metrics: m(2000) })),
      ...Array.from({ length: 8 }, (_, i) => ({ name: `C${i}`, alliance: 'PASSING', guild: 'G3', metrics: m(50) })),
    ]
    const ours = sideNameOf(alliancesOf(side as unknown as Parameters<typeof alliancesOf>[0]))
    expect(ours).toEqual(['BIG', 'MID'])
    expect((fns.sideNameOf as Fn)((fns.alliancesOf as Fn)(side))).toEqual(ours)
    // fighters without an alliance, a few with one passing by: the fighters' guilds name the side, in both
    const solo = [
      ...Array.from({ length: 12 }, (_, i) => ({ name: `S${i}`, alliance: '', guild: 'SOLO', metrics: m(5000) })),
      ...Array.from({ length: 3 }, (_, i) => ({ name: `P${i}`, alliance: 'PASSING', guild: 'G4', metrics: m(50) })),
    ]
    const named = sideNameOf(alliancesOf(solo as unknown as Parameters<typeof alliancesOf>[0]))
    expect(named).toEqual(['SOLO'])
    expect((fns.sideNameOf as Fn)((fns.alliancesOf as Fn)(solo))).toEqual(named)
  })

  // "Presença": the Brawl tab reads the analysis' share for the whole fight and recounts a stretch the same
  // way (presence-share.ts): the whole fight recounted as a stretch gives the recorded share
  it("recounts each player's presence as the analysis recorded it (presence-share.ts)", () => {
    let compared = 0
    for (const p of battle.players.filter((x) => x.friendly)) {
      const recorded = b.breakdowns?.[p.name]?.presence
      const pr = (fns.presenceOf as Fn)(battle, whole(), p.name) as { share: number } | null
      if (!recorded) {
        expect(pr, p.name).toBeNull()
        continue
      }
      expect(Math.abs((pr?.share ?? -1) - recorded.share), p.name).toBeLessThanOrEqual(0.0005)
      expect(((fns.presenceOf as Fn)(battle, null, p.name) as { share: number }).share).toBe(recorded.share)
      compared++
    }
    expect(compared).toBeGreaterThan(0)
  })

  it("sums each player's slices of the whole fight to their damage and healing (to the rounding of each slice)", () => {
    const slices = new Set<number>()
    const sl = (b.series?.sliceSeconds ?? 5) as number
    for (let i = -1; i * sl <= (b.durationSeconds ?? 0) + 60; i++) slices.add(i)
    for (const p of battle.players) {
      const { m } = (fns.metricsIn as Fn)(battle, p.name, slices) as { m: Record<string, number> }
      // each slice holds its numbers rounded: the sum may be off by a little, never more
      const near = (a: number, x: number) => Math.abs(a - x) <= Math.max(2, x * 0.005)
      expect(
        near(m.damageToPlayers ?? 0, p.metrics.damageToPlayers ?? 0),
        `${p.name} ${m.damageToPlayers} ${p.metrics.damageToPlayers}`,
      ).toBe(true)
      expect(near(m.healing ?? 0, p.metrics.healing ?? 0), `${p.name} ${m.healing} ${p.metrics.healing}`).toBe(true)
    }
  })
})

// "Dano × cura deles": the overview's number and the Brawl tab's "Nosso lado" are one number (the same players:
// our whole side, healers and supports too), the analysis' recorded pressure
describe("a brawl's pressure on the overview and on the Brawl tab", () => {
  it('is the same number, the one the analysis recorded', async () => {
    const report = readSide(scaledSegments({ perSide: 30, style: 'brawl' }), [SCALED.ours])
    const b = report.battles[0] as BattleSummary
    const page = await loadPage(renderReport(report, [], { echartsSource: ECHARTS_STUB }))
    const kpi = [...page.doc.querySelectorAll('.kpi')].find((k) => /Dano × cura deles/.test(k.textContent ?? ''))
    const tab = page.doc.querySelector<HTMLElement>('.tab[aria-controls="b0-brawl"]') as HTMLElement
    tab.hidden = false
    tab.click()
    await page.settle()
    const hint = page.doc.querySelector('#b0-brawl .brawl .hint b')
    const pr = pressureOf(b)
    expect(pr?.healedBack).toBeGreaterThan(0)
    const ratio = ((pr?.dealt ?? 0) / (pr?.healedBack ?? 1)).toLocaleString('pt-BR', { maximumFractionDigits: 1 })
    expect(kpi?.querySelector('b')?.textContent).toBe(`${ratio}×`)
    expect(hint?.textContent).toBe(`${ratio}×`)
    expect(page.errors).toEqual([])
  }, 120_000)
})
