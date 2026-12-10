// The site's report page sends only what the battle's tabs show first: the drops tab, its cards' bodies and
// each player's page come as they open (@ang/report renderReportPanel). Run in a DOM against the page with
// everything in it: the same numbers on every tab, the same card and the same player's page once fetched.

import type { BattleReport } from '@ang/analysis'
import { renderReport } from '@ang/report'
import { beforeAll, describe, expect, it } from 'vitest'
import { SCALED, type ScaledStyle } from '../src/sim/zvz-scaled'
import { ECHARTS_STUB, loadPage, type Page } from './dom'
import { readSide, scaledSegments } from './scaled'

const opened = async (page: Page, id: string) => {
  const tab = page.doc.querySelector<HTMLElement>(`.tab[aria-controls="b0-${id}"]`)
  if (!tab) return null
  tab.hidden = false
  tab.click()
  await page.settle()
  return page.doc.getElementById(`b0-${id}`)
}
const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim()
/** Opens a card: its toggle event, as a click would (jsdom may not fire it on its own). */
const openCard = (page: Page, d: HTMLDetailsElement) => {
  d.open = true
  d.dispatchEvent(new page.dom.window.Event('toggle'))
}

describe.each(['count', 'brawl'] as ScaledStyle[])('a report page whose heavy parts come as they open (%s)', (style) => {
  let report: BattleReport
  let full: Page
  let lazy: Page
  beforeAll(async () => {
    report = readSide(scaledSegments({ perSide: 30, style }), [SCALED.ours])
    full = await loadPage(renderReport(report, [], { echartsSource: ECHARTS_STUB }))
    lazy = await loadPage(renderReport(report, [], { echartsSource: ECHARTS_STUB, panelsUrl: '/painel' }), report)
  }, 120_000)

  it("shows the same numbers on the battle's tabs as the page with everything in it", async () => {
    expect(text(lazy.doc.querySelector('.fight-head'))).toBe(text(full.doc.querySelector('.fight-head')))
    for (const id of ['overview', 'players', 'comps', 'brawl']) {
      const a = await opened(full, id)
      const b = await opened(lazy, id)
      expect(text(b), id).toBe(text(a))
    }
    expect(lazy.fetched).toEqual([])
    expect(lazy.errors).toEqual([])
    expect(full.errors).toEqual([])
  })

  it('the drops tab comes with its cards empty, and a card brings the same body as it opens', async () => {
    const panel = await opened(lazy, 'phases')
    expect(lazy.fetched).toEqual(['/painel?b=0&aba=phases'])
    const cards = [...(panel?.querySelectorAll<HTMLDetailsElement>('details.phase') ?? [])]
    expect(cards.length).toBeGreaterThan(1)
    expect(cards.every((d) => d.querySelector('.phase-body[data-lazy-body]'))).toBe(true)
    const card = cards[1] as HTMLDetailsElement
    openCard(lazy, card)
    await lazy.settle()
    expect(lazy.fetched.at(-1)).toBe(`/painel?b=0&aba=phase&f=${card.id.replace(/^b0p/, '')}`)
    const body = card.querySelector('.phase-body')
    expect(body?.hasAttribute('data-lazy-body')).toBe(false)
    await opened(full, 'phases')
    expect(body?.innerHTML).toBe(full.doc.getElementById(card.id)?.querySelector('.phase-body')?.innerHTML)
    expect(lazy.errors).toEqual([])
  })

  it('a search opens every card with the player: their bodies come ten to a request at most', async () => {
    const before = lazy.fetched.length
    const cards = [...lazy.doc.querySelectorAll<HTMLDetailsElement>('#b0-phases details.phase')]
    // the player in the most cards
    const counts = new Map<string, number>()
    for (const d of cards) for (const k of (d.dataset.players ?? '').split('|')) counts.set(k, (counts.get(k) ?? 0) + 1)
    const [who] = [...counts].sort((x, y) => y[1] - x[1])[0] as [string, number]
    const search = lazy.doc.querySelector<HTMLInputElement>('.finder input[type=search]') as HTMLInputElement
    search.value = who
    search.dispatchEvent(new lazy.dom.window.Event('input'))
    await new Promise((done) => setTimeout(done, 200))
    await lazy.settle()
    // (the search looks in the events tab too: it comes whole)
    const asked = lazy.fetched.slice(before).filter((a) => !a.endsWith('aba=events'))
    expect(asked.length).toBeGreaterThan(0)
    const shown = cards.filter((d) => d.open)
    expect(shown.length).toBeGreaterThan(1)
    expect(asked.filter((a) => !/aba=phase&f=\d+(\.\d+){0,9}$/.test(a))).toEqual([])
    expect(shown.every((d) => !d.querySelector('.phase-body[data-lazy-body]'))).toBe(true)
    // and the rows of anyone else are hidden in what came
    const rows = shown.flatMap((d) => [...d.querySelectorAll<HTMLElement>('tr[data-player]')])
    // (the search finds a part of a name: "player1" is in "player12" too)
    expect(rows.filter((r) => !r.dataset.player?.includes(who) && !r.classList.contains('is-hidden')).map((r) => r.dataset.player)).toEqual(
      [],
    )
    expect(rows.some((r) => r.classList.contains('is-hidden'))).toBe(true)
    search.value = ''
    search.dispatchEvent(new lazy.dom.window.KeyboardEvent('keydown', { key: 'Escape' }))
    expect(lazy.errors).toEqual([])
  })

  it("a player's page comes as it opens, the same page", async () => {
    await opened(lazy, 'players')
    await opened(full, 'players')
    const button = lazy.doc.querySelector<HTMLElement>('#b0-players .pb-btn') as HTMLElement
    const name = button.dataset.pb as string
    button.click()
    await lazy.settle()
    await lazy.settle()
    expect(lazy.fetched.at(-1)).toBe(`/painel?b=0&aba=player&j=${encodeURIComponent(name)}`)
    full.doc.querySelector<HTMLElement>(`#b0-players .pb-btn[data-pb="${name}"]`)?.click()
    await full.settle()
    expect(lazy.doc.querySelector('.pb-hero')).not.toBeNull()
    expect(text(lazy.doc.querySelector('.pb-page'))).toBe(text(full.doc.querySelector('.pb-page')))
    expect(lazy.errors).toEqual([])
  })
})
