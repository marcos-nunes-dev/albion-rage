import { describe, expect, it, vi } from 'vitest'
import type { BattleRow } from '../src/lib/battles'
import { multiSideName, multiTotals } from '../src/lib/multi'

vi.mock('server-only', () => ({}))
vi.mock('next/headers', () => ({ headers: async () => new Headers() }))
// the map's name (a component file: JSX the test runner does not read)
vi.mock('../src/components/visual', () => ({ zoneLabel: (cluster: string | null) => `Mapa ${cluster}` }))

const g = (name: string, players: number, kills: number, deaths: number) => ({ name, players, kills, deaths, alliance: null })
const row = (id: string, startAt: string, cluster: string, guilds: ReturnType<typeof g>[], kills = 10, durationSeconds = 120): BattleRow =>
  ({
    id,
    cluster,
    startAt,
    endAt: startAt,
    confirmed: true,
    version: '1',
    summary: { guilds, players: guilds.reduce((n, x) => n + x.players, 0), kills, durationSeconds, phases: 0 },
  }) as unknown as BattleRow

const night = [
  row('b2', '2026-12-09T23:10:00Z', '1234', [g('OURS', 30, 8, 2), g('THEM', 28, 2, 8)], 10, 200),
  row('b1', '2026-12-09T22:10:00Z', '1234', [g('OURS', 32, 5, 3), g('THEM', 30, 3, 5), g('GANK', 3, 1, 0)], 9, 100),
  row('b3', '2026-12-09T23:40:00Z', '5678', [g('OURS', 25, 1, 6), g('THIRD', 20, 6, 1)], 7, 60),
]

describe('several battles: their numbers (one source for the page, the preview and the picture)', () => {
  it('adds deaths and fighting spans, never players, from the oldest fight', () => {
    const m = multiTotals(night)
    expect(m.count).toBe(3)
    expect(m.kills).toBe(26)
    expect(m.seconds).toBe(360)
    expect(m.first).toBe('2026-12-09T22:10:00Z')
    expect(m.last).toBe('2026-12-09T23:40:00Z')
    expect(m.clusters).toEqual(['1234', '5678'])
    expect(m).not.toHaveProperty('players')
    const ours = m.guilds.find((x) => x.name === 'OURS')
    expect(ours).toEqual({ name: 'OURS', fights: 3, kills: 14, deaths: 11 })
  })

  it('guilds by the fights they were in; one that only passed by is counted, not shown', () => {
    const m = multiTotals(night)
    expect(m.guilds.map((x) => x.name)).toEqual(['OURS', 'THEM', 'THIRD', 'GANK'])
    // THIRD: one fight but 7 kills + deaths; GANK: one fight, one kill
    expect(m.main.map((x) => x.name)).toEqual(['OURS', 'THEM', 'THIRD'])
  })

  it('the side asked for comes first, named as the battles spell it', () => {
    const m = multiTotals(night, 'them')
    expect(m.side).toBe('THEM')
    expect(m.guilds[0]?.name).toBe('THEM')
  })

  it('never names what the address typed: an unknown side is no side', () => {
    expect(multiSideName(night, 'usa-cheat-ban')).toBeNull()
    expect(multiTotals(night, 'usa-cheat-ban').side).toBeNull()
  })
})

describe("several battles' link preview", async () => {
  const { isPreviewBot, multiPreview, previewHtml } = await import('../src/lib/share')

  it('title, line, address and a picture that changes with the battles', () => {
    const p = multiPreview(night, null, 'pt', 'https://albionrage.com')
    expect(p?.title).toBe('3 lutas juntas: OURS, THEM, THIRD')
    expect(p?.description).toContain('26 mortes nas lutas')
    expect(p?.description).toContain('6m00s de luta')
    expect(p?.description).not.toMatch(/jogadores/)
    expect(p?.url).toBe('https://albionrage.com/batalhas/multi?ids=b2,b1,b3')
    const image = new URL(p?.image ?? '')
    expect(image.pathname).toBe('/batalhas/multi/imagem')
    const again = multiPreview(
      [{ ...night[0], version: '2' } as BattleRow, night[1] as BattleRow, night[2] as BattleRow],
      null,
      'pt',
      'https://albionrage.com',
    )
    expect(new URL(again?.image ?? '').searchParams.get('v')).not.toBe(image.searchParams.get('v'))
  })

  it('in English, and with a known side', () => {
    const p = multiPreview(night, 'ours', 'en', 'https://albionrage.com')
    expect(p?.title).toBe("3 fights together, from OURS's side")
    expect(p?.description).toContain('26 deaths in the fights')
    expect(new URL(p?.image ?? '').searchParams.get('lang')).toBe('en')
    expect(new URL(p?.image ?? '').searchParams.get('lado')).toBe('ours')
  })

  it('nothing without a battle', () => {
    expect(multiPreview([], null, 'pt', 'https://albionrage.com')).toBeNull()
  })

  it("a crawler's page escapes the guilds' names", () => {
    const evil = [row('c1', '2026-12-09T22:10:00Z', '1234', [g('"><script>alert(1)</script>', 5, 9, 9), g('B', 5, 1, 1)])]
    const html = previewHtml(
      multiPreview([...evil, ...night], null, 'pt', 'https://albionrage.com') ?? {
        title: '',
        description: '',
        url: '',
        image: null,
        lang: 'pt',
      },
    )
    expect(html).not.toContain('<script>alert')
    expect(html).toContain('&quot;&gt;&lt;script&gt;')
    expect(html).toMatch(/<meta property="og:image" content="https:\/\/albionrage\.com\/batalhas\/multi\/imagem\?/)
  })

  it("knows the chat apps' crawlers, not a reader's browser", () => {
    expect(isPreviewBot('Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)')).toBe(true)
    expect(isPreviewBot('WhatsApp/2.23.20.0')).toBe(true)
    expect(isPreviewBot('TelegramBot (like TwitterBot)')).toBe(true)
    expect(isPreviewBot('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36')).toBe(false)
    expect(isPreviewBot(null)).toBe(false)
  })
})
