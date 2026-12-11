// The site's report page sends only what the battle's tabs show first: the drops and events tabs, their cards' bodies and
// each player's page come as they open (@ang/report renderReportPanel). Run in a DOM against the page with
// everything in it: the same numbers on every tab, the same card and the same player's page once fetched.

import type { BattleReport } from '@ang/analysis'
import { renderReport } from '@ang/report'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { SCALED, type ScaledStyle } from '../src/sim/zvz-scaled'
import { ECHARTS_STUB, loadPage, type Page } from './dom'
import { readSide, scaledSegments } from './scaled'

// each test here renders whole pages and runs their script: seconds alone, more with every file running at once (the default 5 s failed)
vi.setConfig({ testTimeout: 20_000 })

/** Cards' bodies in one request at most (the page script's BODIES_PER_REQUEST, the site's MAX_CARDS). */
const BODIES = 10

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

  it('the events tab comes with its cards empty, each brings the same body as it opens, ten to a request', async () => {
    const panel = await opened(lazy, 'events')
    const whole = await opened(full, 'events')
    expect(lazy.fetched.at(-1)).toBe('/painel?b=0&aba=events')
    const cards = [...(panel?.querySelectorAll<HTMLDetailsElement>('details.kind-single') ?? [])]
    const fullCards = [...(whole?.querySelectorAll<HTMLDetailsElement>('details.kind-single') ?? [])]
    expect(cards.length).toBeGreaterThan(2)
    // the list: the same cards, their summaries and filters, before any body came
    expect(cards.map((d) => d.id)).toEqual(fullCards.map((d) => d.id))
    expect(cards.map((d) => d.querySelector('summary')?.outerHTML)).toEqual(fullCards.map((d) => d.querySelector('summary')?.outerHTML))
    expect(text(panel?.querySelector('.ev-filters'))).toBe(text(whole?.querySelector('.ev-filters')))
    expect(cards.every((d) => d.querySelector('.phase-body[data-lazy-body]'))).toBe(true)
    // one card: its body, as the whole tab has it
    const card = cards[1] as HTMLDetailsElement
    openCard(lazy, card)
    await lazy.settle()
    expect(lazy.fetched.at(-1)).toBe('/painel?b=0&aba=event&f=1')
    expect(card.querySelector('.phase-body')?.hasAttribute('data-lazy-body')).toBe(false)
    expect(card.querySelector('.phase-body')?.innerHTML).toBe(fullCards[1]?.querySelector('.phase-body')?.innerHTML)
    // every other card at once: ten to a request, and then the tab reads as the whole one
    const before = lazy.fetched.length
    for (const d of cards) if (d !== card) openCard(lazy, d)
    await lazy.settle()
    await lazy.settle()
    const asked = lazy.fetched.slice(before)
    expect(asked.length).toBe(Math.ceil((cards.length - 1) / BODIES))
    expect(asked.every((a) => /aba=event&f=\d+(\.\d+){0,9}$/.test(a))).toBe(true)
    expect(cards.every((d) => !d.querySelector('.phase-body[data-lazy-body]'))).toBe(true)
    cards.forEach((d, i) => {
      expect(d.querySelector('.phase-body')?.innerHTML, d.id).toBe(fullCards[i]?.querySelector('.phase-body')?.innerHTML)
    })
    expect(text(panel)).toBe(text(whole))
    expect(lazy.errors).toEqual([])
  }, 15_000)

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
    // (the search looks in the events tab too: its list, then the bodies of the events with the player)
    const asked = lazy.fetched.slice(before).filter((a) => !a.endsWith('aba=events'))
    expect(asked.length).toBeGreaterThan(0)
    const shown = cards.filter((d) => d.open)
    expect(shown.length).toBeGreaterThan(1)
    expect(asked.filter((a) => !/aba=(phase|event)&f=\d+(\.\d+){0,9}$/.test(a))).toEqual([])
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
    // (dozens of cards' bodies rendered and parsed in a DOM: seconds under a full test run's load)
  }, 15_000)

  it('a search of one or two letters marks the cards, opens none and fetches no body', async () => {
    const before = lazy.fetched.length
    const cards = [...lazy.doc.querySelectorAll<HTMLDetailsElement>('#b0-phases details.phase')]
    for (const d of cards) d.open = false
    const search = lazy.doc.querySelector<HTMLInputElement>('.finder input[type=search]') as HTMLInputElement
    search.value = 'a'
    search.dispatchEvent(new lazy.dom.window.Event('input'))
    await new Promise((done) => setTimeout(done, 200))
    await lazy.settle()
    expect(cards.filter((d) => d.open)).toEqual([])
    expect(lazy.fetched.slice(before).filter((a) => /aba=(phase|event)&/.test(a))).toEqual([])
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
