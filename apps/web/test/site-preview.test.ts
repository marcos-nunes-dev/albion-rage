import { describe, expect, it, vi } from 'vitest'
import type { BattleRow } from '../src/lib/battles'

// every link preview the site gives (lib/share.ts, lib/site-preview.ts): the battle's, the site's own pages'
vi.mock('server-only', () => ({}))
vi.mock('next/headers', () => ({ headers: async () => new Headers() }))
vi.mock('../src/components/visual', () => ({ zoneLabel: (cluster: string | null) => `Mapa ${cluster}` }))
const known = new Set(['fulano'])
vi.mock('../src/lib/battles', async (actual) => ({
  ...(await actual<typeof import('../src/lib/battles')>()),
  knownPlayer: async (_id: string, name: string) => known.has(name.trim().toLowerCase()),
}))

const { battlePreview, previewArea, previewHtml } = await import('../src/lib/share')
const { BANNER_LOOK, legalPreview, sessionPreview, sitePreview } = await import('../src/lib/site-preview')
const origin = 'https://albionrage.com'

const battle = (guilds: { name: string; players: number; kills: number; deaths: number }[], extra: Partial<BattleRow> = {}): BattleRow =>
  ({
    id: 'f0a2fef7-0000-0000-0000-000000000000',
    cluster: '1234',
    startAt: '2026-12-09T22:10:00Z',
    endAt: '2026-12-09T22:20:00Z',
    confirmed: true,
    version: '7',
    summary: {
      guilds: guilds.map((g) => ({ ...g, alliance: '' })),
      players: guilds.reduce((n, g) => n + g.players, 0),
      kills: guilds.reduce((n, g) => n + g.deaths, 0),
      durationSeconds: 300,
      phases: 0,
    },
    ...extra,
  }) as BattleRow

const fight = battle([
  { name: 'OURS', players: 20, kills: 8, deaths: 2 },
  { name: '(sem guilda)', players: 3, kills: 0, deaths: 4 },
])

describe("a battle's link preview", () => {
  it('its sides, where, when, how long, how many; a picture of its version', () => {
    const p = battlePreview(fight, { tab: null, player: null }, null, 'pt', origin)
    expect(p.description).toMatch(/^OURS, \(sem guilda\)\. Mapa 1234 · 09\/12, 19:10 · 5m00s · 23 jogadores · 6 mortes na luta\.$/)
    const image = new URL(p.image ?? '')
    expect(image.searchParams.get('v')).toBe('7')
    expect(image.searchParams.has('lang')).toBe(false)
  })

  it('in English: the guild without one translated, the link and its picture say the language', () => {
    const p = battlePreview(fight, { tab: null, player: null }, null, 'en', origin)
    expect(p.description).toContain('(no guild)')
    expect(p.description).not.toContain('sem guilda')
    expect(p.url).toMatch(/\?lang=en$/)
    expect(new URL(p.image ?? '').searchParams.get('lang')).toBe('en')
  })

  it('a protected battle: says so, no guild, no stray dot, zero deaths written as zero', () => {
    const locked = battle([], { summary: { guilds: [], players: 40, kills: 0, durationSeconds: 120, phases: 0 } } as never)
    const p = battlePreview(locked, { tab: null, player: null }, null, 'pt', origin)
    expect(p.title).toBe('Batalha protegida')
    expect(p.description).toBe('Mapa 1234 · 09/12, 19:10 · 2m00s · 40 jogadores · 0 mortes na luta.')
  })

  it("a player's name only when they fought in it: a name typed in the address is the players' tab", async () => {
    expect(await previewArea(fight.id, { tab: 'jogadores', player: 'Fulano' })).toEqual({ tab: 'jogadores', player: 'Fulano' })
    const typed = await previewArea(fight.id, { tab: 'jogadores', player: 'Guilda X usa bot' })
    expect(typed).toEqual({ tab: 'jogadores', player: null })
    const p = battlePreview(fight, typed, null, 'pt', origin)
    expect(JSON.stringify(p)).not.toContain('usa bot')
  })

  it("the side's reading named, and its picture asked for it", () => {
    const sides = [
      { key: 'ours', label: 'OURS', accounts: 1, sessions: [], players: [] },
      { key: 'them', label: 'THEM', accounts: 1, sessions: [], players: [] },
    ]
    const p = battlePreview({ ...fight, sides }, { tab: null, player: null }, sides[1] ?? null, 'pt', origin)
    expect(p.title).toContain('visão de THEM')
    expect(new URL(p.image ?? '').searchParams.get('lado')).toBe('them')
  })
})

describe("the site's own pages' previews", () => {
  it('the list: its count, nothing of a search; a new count is a new picture', () => {
    const p = sitePreview('batalhas', { total: 1234, version: null }, 'pt', origin)
    expect(p.title).toBe('Batalhas')
    expect(p.description).toBe('1.234 batalhas conferidas no killboard oficial do Albion.')
    expect(p.url).toBe(`${origin}/batalhas`)
    const image = new URL(p.image ?? '')
    expect(`${image.pathname}?${image.searchParams}`).toBe('/imagem?pagina=batalhas&d=' + BANNER_LOOK + '&v=1234')
  })

  it("the download page: the app's version, in its picture's address too", () => {
    const p = sitePreview('baixar', { total: null, version: '0.9.3' }, 'en', origin)
    expect(p.title).toBe('Get the app')
    expect(p.description).toContain('v0.9.3')
    expect(new URL(p.image ?? '').searchParams.get('v')).toBe('0.9.3')
    expect(new URL(p.image ?? '').searchParams.get('lang')).toBe('en')
  })

  it('a sent fight: nothing of the session (it may be password-protected)', () => {
    const p = sessionPreview('11111111-2222-3333-4444-555555555555', 'pt', origin)
    expect(p.title).toBe('Luta enviada')
    expect(new URL(p.image ?? '').searchParams.get('pagina')).toBe('inicio')
    expect(previewHtml(p)).toContain('<meta property="og:title" content="Luta enviada">')
  })
})

describe('the privacy and terms pages', () => {
  it("have a preview of their own, in the link's language, with the home's picture", () => {
    const pt = legalPreview('privacidade', 'pt', origin)
    expect(pt.url).toBe('https://albionrage.com/privacidade')
    expect(new URL(pt.image ?? '').searchParams.get('pagina')).toBe('inicio')
    const html = previewHtml(pt)
    for (const tag of ['og:title', 'og:url', 'og:image', 'og:description']) expect(html).toContain(`property="${tag}"`)
    const en = legalPreview('termos', 'en', origin)
    expect(en.url).toBe('https://albionrage.com/termos?lang=en')
    expect(en.title).not.toBe(legalPreview('termos', 'pt', origin).title)
    expect(en.description).not.toBe(legalPreview('termos', 'pt', origin).description)
  })
})
