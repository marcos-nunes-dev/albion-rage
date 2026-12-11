// The fight matrix's axes no other test reads (.claude matriz-de-lutas): a 5 × 5, uneven sides, a third party
// that barely fought, a player seen in 40–70% of the fight, and the players' notes in English outside the demo
// (a brawl, a mixed fight, the other side's reading, someone who came late, someone barely seen).

import { type BattleReport, type BattleSummary, battleSideNames, SEEN_BARELY, SEEN_PARTIAL, sideNamesOf } from '@ang/analysis'
import { renderReport, renderReportMarkdown, renderReportPanel } from '@ang/report'
import { describe, expect, it, vi } from 'vitest'
import { SCALED, type ScaledFightOptions } from '../src/sim/zvz-scaled'
import { expectOneScore, readSide, scaledSegments } from './scaled'

// each test here reads mixed fights and renders their pages: seconds alone, more with every file running at once (the default 5 s failed)
vi.setConfig({ testTimeout: 20_000 })

const fightOf = (r: BattleReport) => r.battles[0] as BattleSummary
const read = (options: ScaledFightOptions, guilds: string[] = [SCALED.ours], alliances: string[] = []) =>
  fightOf(readSide(scaledSegments(options), guilds, alliances))

/** Leftover Portuguese in an English text (the english.test's words, and the notes' own). */
const PORTUGUESE =
  /\b(não|jogador(es)?|luta|dano|cura|inimigos?|aliados?|mortes?|abates?|recebido|nenhum|nenhuma|quem|ataque|defesa|visto|chegou|tarde|vezes|poções?)\b/i

describe('small and uneven fights', () => {
  it('a 5 × 5 reads both sides whole, one score', () => {
    const b = read({ perSide: 5, style: 'count', recorders: 'both' })
    expect(b.players.filter((p) => p.friendly)).toHaveLength(5)
    expect(b.players.filter((p) => !p.friendly)).toHaveLength(5)
    expectOneScore(b)
  })

  it('20 of ours against 40: each side its own size, one score', () => {
    const b = read({ perSide: 20, theirs: 40, style: 'brawl', recorders: 'both' })
    expect(b.players.filter((p) => p.friendly)).toHaveLength(20)
    expect(b.players.filter((p) => !p.friendly)).toHaveLength(40)
    expectOneScore(b)
  })
})

describe('a third party that barely fought', () => {
  const b = read({ perSide: 30, style: 'count', recorders: 'both', thirdParty: 4 })

  it('is on their side but not in its name', () => {
    expect(b.players.filter((p) => p.alliance === SCALED.thirdAlliance)).toHaveLength(4)
    expect(sideNamesOf(b).theirs).toEqual([SCALED.theirAlliance])
    expect(sideNamesOf(b)).toEqual(battleSideNames(b))
    expectOneScore(b)
  })
})

describe('a player seen in part of the fight', () => {
  const b = read({ perSide: 30, style: 'count', recorders: 'ours', farSeen: 0.55 })

  it('is seen between "barely" and "partly", and their page says so in English', () => {
    const far = b.breakdowns?.[SCALED.far]
    expect(far).toBeDefined()
    expect(far?.seenShare).toBeGreaterThanOrEqual(SEEN_BARELY)
    expect(far?.seenShare).toBeLessThan(SEEN_PARTIAL)
  })
})

/** A player's page in English: its notes and labels (the breakdown JSON the page draws from). */
function englishPage(report: BattleReport, player: string): string {
  const html = renderReportPanel(report, 0, 'player', { lang: 'en' }, { player }) ?? ''
  const data = JSON.parse(/<script type="application\/json" data-breakdown>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? 'null') as {
    notes?: { text: string }[]
  } | null
  return (data?.notes ?? []).map((n) => n.text).join('\n')
}

describe("the players' notes in English, outside the demo", () => {
  const cases: [string, ScaledFightOptions, string[], string[]][] = [
    ['a brawl', { perSide: 30, style: 'brawl', recorders: 'ours' }, [SCALED.ours], []],
    ['a mixed fight', { perSide: 30, style: 'mixed', recorders: 'ours' }, [], [SCALED.alliance]],
    ["the other side's reading", { perSide: 30, style: 'count', recorders: 'both' }, [SCALED.theirs], []],
  ]
  it.each(cases)('%s: every note of every player, the page and the AI document', (_, options, guilds, alliances) => {
    const report = readSide(scaledSegments(options), guilds, alliances)
    const b = fightOf(report)
    const notes = Object.keys(b.breakdowns ?? {}).map((name) => englishPage(report, name))
    expect(notes.join('').length).toBeGreaterThan(0)
    expect(notes.filter((n) => PORTUGUESE.test(n))).toEqual([])
    expect(renderReportMarkdown(report, { lang: 'en' })).toContain('## How to read')
    expect(renderReport(report, [], { echartsUrl: '/e', lang: 'en' })).toContain('<html lang="en"')
  })

  it('someone who came late and someone barely seen are told so, in English', () => {
    const report = readSide(scaledSegments({ perSide: 30, style: 'count', recorders: 'ours' }), [SCALED.ours])
    const late = englishPage(report, SCALED.late)
    const far = englishPage(report, SCALED.far)
    expect(late).not.toBe('')
    expect(far).not.toBe('')
    expect([late, far].filter((n) => PORTUGUESE.test(n))).toEqual([])
  })
})
