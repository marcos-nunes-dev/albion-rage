// The player's page run in a DOM: which cards a player's job and the fight's lens show.

import type { BattleReport, BattleSummary } from '@ang/analysis'
import { renderReport } from '@ang/report'
import { describe, expect, it, vi } from 'vitest'
import { SCALED, type ScaledStyle } from '../src/sim/zvz-scaled'
import { ECHARTS_STUB, loadPage } from './dom'
import { readSide, scaledSegments } from './scaled'

// each test here renders whole pages and runs their script: seconds alone, more with every file running at once
vi.setConfig({ testTimeout: 60_000 })

/** The labels of the player's page's cards, after opening `name`'s page. */
async function cardsOf(report: BattleReport, name: string): Promise<string> {
  const page = await loadPage(renderReport(report, [], { echartsSource: ECHARTS_STUB }))
  const tab = page.doc.querySelector<HTMLElement>('.tab[aria-controls="b0-players"]')
  if (tab) {
    tab.hidden = false
    tab.click()
    await page.settle()
  }
  const button = page.doc.querySelector<HTMLElement>(`.pb-btn[data-pb="${name}"]`)
  if (!button) throw new Error(`no page for ${name}`)
  button.click()
  await page.settle()
  expect(page.errors).toEqual([])
  const text = (page.doc.querySelector('.pb-page')?.textContent ?? '').replace(/\s+/g, ' ')
  page.dom.window.close()
  return text
}

/** One of ours made a battle mount's rider, with drops on their record (a count fight would show the card). */
function rider(style: ScaledStyle): { report: BattleReport; name: string } {
  const report = readSide(scaledSegments({ perSide: 30, style }), [SCALED.ours])
  const b = report.battles[0] as BattleSummary
  const p = b.players.find((x) => x.friendly && b.breakdowns?.[x.name]) as BattleSummary['players'][number]
  const pb = b.breakdowns?.[p.name] as NonNullable<BattleSummary['breakdowns']>[string]
  p.battleMount = { mount: 'T8_MOUNT_SIEGE_BALLISTA', uses: [{ spell: 'HIT_TEST', count: 6 }] }
  pb.role = 'Montaria de batalha'
  pb.drops = { graded: 4, good: 3, late: 1, early: 0, notUsed: 0, missed: 0, excused: 0 }
  return { report, name: p.name }
}

describe("a battle mount rider's page", () => {
  // review 2026-12-25 (A4-7): in a brawl the rider fell into the count fight's cards and showed "Drops certos"
  it('shows no drops card in a brawl, and keeps it in a count fight', async () => {
    const brawl = rider('brawl')
    expect((brawl.report.battles[0] as BattleSummary).style?.detected).toBe('brawl')
    expect(await cardsOf(brawl.report, brawl.name)).not.toContain('Drops certos')
    const count = rider('count')
    expect(await cardsOf(count.report, count.name)).toContain('Drops certos')
  })
})
