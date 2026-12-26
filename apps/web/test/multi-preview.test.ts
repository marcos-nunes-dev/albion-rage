import { describe, expect, it, vi } from 'vitest'
import type { BattleRow } from '../src/lib/battles'
import { multiSideName, multiTotals } from '../src/lib/multi'

vi.mock('server-only', () => ({}))
vi.mock('next/headers', () => ({ headers: async () => new Headers() }))
// the map's name (a component file: JSX the test runner does not read)
vi.mock('../src/components/visual', () => ({ zoneLabel: (cluster: string | null) => `Mapa ${cluster}` }))

const g = (name: string, players: number, kills: number, deaths: number, alliance = '') => ({ name, players, kills, deaths, alliance })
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

// OURS and FRIENDS share an alliance; THEM is the zerg against them; GANK only passed by
const night = [
  row('b2', '2026-12-09T23:10:00Z', '1234', [g('OURS', 30, 8, 2, 'AL'), g('THEM', 28, 2, 8, 'EN')], 10, 200),
  row('b1', '2026-12-09T22:10:00Z', '1234', [g('OURS', 32, 5, 3, 'AL'), g('THEM', 30, 3, 5, 'EN'), g('GANK', 3, 1, 0)], 9, 100),
  row('b3', '2026-12-09T23:40:00Z', '5678', [g('OURS', 25, 1, 6, 'AL'), g('FRIENDS', 20, 6, 1, 'AL'), g('GANK', 4, 0, 1)], 7, 60),
]

describe('several battles: their numbers (one source for the page, the preview and the picture)', () => {
  it('adds deaths, kills and fighting spans; players only as the biggest group in one fight', () => {
    const m = multiTotals(night)
    expect(m.count).toBe(3)
    expect(m.kills).toBe(26)
    expect(m.seconds).toBe(360)
    expect(m.first).toBe('2026-12-09T22:10:00Z')
    expect(m.last).toBe('2026-12-09T23:40:00Z')
    expect(m.clusters).toEqual(['1234', '5678'])
    expect(m).not.toHaveProperty('players')
    expect(m.guilds.find((x) => x.name === 'OURS')).toEqual({ name: 'OURS', fights: 3, kills: 14, deaths: 11, maxPlayers: 32, ours: false })
  })

  it('by their weight in the fights, not by how many they passed by; a gank is counted, not shown', () => {
    const m = multiTotals(night)
    expect(m.guilds.map((x) => x.name)).toEqual(['OURS', 'THEM', 'FRIENDS', 'GANK'])
    // GANK: two fights, but 2 kills + deaths in them
    expect(m.main.map((x) => x.name)).toEqual(['OURS', 'THEM', 'FRIENDS'])
  })

  it('the guild asked for and its alliance are ours, first', () => {
    const them = multiTotals(night, 'them')
    expect(them.side).toBe('THEM')
    expect(them.guilds.filter((x) => x.ours).map((x) => x.name)).toEqual(['THEM'])
    expect(multiTotals(night, 'ours').guilds.map((x) => [x.name, x.ours])).toEqual([
      ['OURS', true],
      ['FRIENDS', true],
      ['THEM', false],
      ['GANK', false],
    ])
  })

  it('never names what the address typed, nor a side the report would name otherwise', () => {
    expect(multiSideName(night, 'usa-cheat-ban')).toBeNull()
    expect(multiTotals(night, 'usa-cheat-ban').side).toBeNull()
    // a side's own key (not a guild): the report reads its guild from its players, a battle's line cannot
    const sided = [{ ...night[0], sides: [{ key: 'al-side', label: 'OURS + FRIENDS' }] } as BattleRow]
    expect(multiSideName(sided, 'al-side')).toBeNull()
  })
})

describe("several battles' link preview", async () => {
  const { isPreviewBot, multiPreview, previewHtml } = await import('../src/lib/share')

  it('title, line, address and a picture that changes with the battles', () => {
    const p = multiPreview(night, null, 'pt', 'https://albionrage.com')
    expect(p?.title).toBe('3 lutas juntas: OURS, THEM, FRIENDS')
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
    // the page's address keeps the language too (a crawler sends no cookie), as one battle's does
    expect(new URL(p?.url ?? '').searchParams.get('lang')).toBe('en')
    expect(new URL(multiPreview(night, null, 'pt', 'https://albionrage.com')?.url ?? '').searchParams.has('lang')).toBe(false)
  })

  it("titled by the sides' names when every battle has them, as one battle's title is", () => {
    const named = (r: BattleRow, ours: string[], theirs: string[]) =>
      ({ ...r, summary: { ...r.summary, sideNames: { ours, theirs } } }) as BattleRow
    const sided = [
      named(night[0] as BattleRow, ['TIMBA'], ['MUDOS']),
      named(night[1] as BattleRow, ['TIMBA'], ['MUDOS', 'GANK']),
      named(night[2] as BattleRow, ['TIMBA'], ['OUTROS']),
    ]
    expect(multiTotals(sided).versus).toEqual({ ours: ['TIMBA'], theirs: ['MUDOS', 'OUTROS'] })
    expect(multiPreview(sided, null, 'pt', 'https://albionrage.com')?.title).toBe('3 lutas juntas: TIMBA × MUDOS, OUTROS')
    // one battle without names (a line from before them): the guilds, never half the sides
    const mixed = [sided[0], sided[1], night[2]] as BattleRow[]
    expect(multiTotals(mixed).versus).toBeNull()
    expect(multiPreview(mixed, null, 'pt', 'https://albionrage.com')?.title).toBe('3 lutas juntas: OURS, THEM, FRIENDS')
  })

  it('nothing without a battle', () => {
    expect(multiPreview([], null, 'pt', 'https://albionrage.com')).toBeNull()
  })

  it("a crawler's page escapes the guilds' names", () => {
    const evil = [row('c1', '2026-12-09T22:10:00Z', '1234', [g('"><script>alert(1)</script>', 5, 9, 9), g('B', 5, 1, 1)])]
    const preview = multiPreview([...evil, ...night], null, 'pt', 'https://albionrage.com')
    expect(preview).not.toBeNull()
    const html = previewHtml(preview as NonNullable<typeof preview>)
    expect(html).not.toContain('<script>alert')
    expect(html).toContain('&quot;&gt;&lt;script&gt;')
    expect(html).toContain('<meta name="robots" content="noindex">')
    expect(html).toMatch(/<meta property="og:image" content="https:\/\/albionrage\.com\/batalhas\/multi\/imagem\?/)
  })

  it("knows the chat apps' crawlers, not a reader's browser", () => {
    expect(isPreviewBot('Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)')).toBe(true)
    expect(isPreviewBot('WhatsApp/2.23.20.0')).toBe(true)
    expect(isPreviewBot('TelegramBot (like TwitterBot)')).toBe(true)
    expect(isPreviewBot('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36')).toBe(false)
    // the Pinterest app's own browser is a reader
    expect(isPreviewBot('Mozilla/5.0 (iPhone) Mobile/15E148 [Pinterest/iOS]')).toBe(false)
    expect(isPreviewBot(null)).toBe(false)
  })
})
