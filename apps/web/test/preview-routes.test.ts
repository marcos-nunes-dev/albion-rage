import { beforeEach, describe, expect, it, vi } from 'vitest'

// a chat app's crawler at a battle's heavy addresses (its report, its AI document, a sent fight's report):
// the preview alone, from the battle's row, never the report read or built
vi.mock('server-only', () => ({}))
vi.mock('next/headers', () => ({ headers: async () => new Headers() }))
vi.mock('../src/components/visual', () => ({ zoneLabel: (cluster: string | null) => `Mapa ${cluster}` }))
vi.mock('../src/lib/i18n', () => ({ reportLang: async () => 'pt', getLang: async () => 'pt', langVary: () => ({}) }))
vi.mock('../src/lib/app-release', () => ({ appRelease: async () => null }))
vi.mock('../src/lib/site-footer', () => ({ siteFooter: () => ({ version: null, note: '', columns: [] }) }))
const buckets: string[] = []
vi.mock('../src/lib/rate-limit', () => ({
  rateLimited: (_: Request, bucket: string) => {
    buckets.push(bucket)
    return 0
  },
  tooManyResponse: () => new Response('', { status: 429 }),
  clientIp: () => '1.1.1.1',
}))
const reads = vi.fn()
vi.mock('../src/lib/stored-reports', () => ({ battleReport: reads }))
const db = vi.fn()
vi.mock('../src/lib/supabase', () => ({ publicClient: db, sessionAccess: db }))
const id = 'f0a2fef7-0000-0000-0000-000000000000'
vi.mock('../src/lib/battles', async (actual) => ({
  ...(await actual<typeof import('../src/lib/battles')>()),
  resolveBattleId: async () => id,
  knownPlayer: async (_id: string, name: string) => name.toLowerCase() === 'fulano',
  battle: async () => ({
    battle: {
      id,
      cluster: '1234',
      startAt: '2026-12-09T22:10:00Z',
      endAt: '2026-12-09T22:20:00Z',
      confirmed: true,
      version: '7',
      summary: {
        guilds: [{ name: 'OURS', alliance: '', players: 20, kills: 8, deaths: 2 }],
        players: 20,
        kills: 2,
        durationSeconds: 300,
        phases: 0,
      },
      sides: [],
    },
    check: { state: 'confirmed', fame: 0, kills: 0 },
    // not ready: a reader gets "being prepared", a crawler still the preview
    report: { ready: false, error: null },
    listed: true,
  }),
}))

const report = await import('../src/app/batalhas/[id]/relatorio/route')
const ai = await import('../src/app/batalhas/[id]/ia/route')
const session = await import('../src/app/sessoes/[id]/relatorio/route')
const { isSitePage } = await import('../src/lib/site-preview')
const discord = { 'user-agent': 'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)' }
const params = Promise.resolve({ id })

describe("a crawler at a battle's heavy addresses", () => {
  beforeEach(() => {
    buckets.length = 0
    reads.mockClear()
    db.mockClear()
  })

  it("its report: the battle's preview there, its report never read, on the previews' budget", async () => {
    const res = await report.GET(
      new Request(`https://albionrage.com/batalhas/${id}/relatorio?aba=jogadores&jogador=Fulano`, { headers: discord }),
      {
        params,
      },
    )
    expect(res.status).toBe(200)
    const html = await res.text()
    expect(html).toContain('<meta property="og:title" content="Fulano · OURS')
    expect(html).toContain('/imagem?aba=jogadores&amp;jogador=Fulano')
    expect(reads).not.toHaveBeenCalled()
    expect(db).not.toHaveBeenCalled()
    expect(buckets).toEqual(['image'])
    expect(res.headers.get('cache-control')).toContain('no-store')
    expect(res.headers.get('vary')).toContain('User-Agent')
  })

  it('a name typed in the address never reaches it', async () => {
    const res = await report.GET(
      new Request(`https://albionrage.com/batalhas/${id}/relatorio?jogador=Guilda%20X%20usa%20bot`, { headers: discord }),
      {
        params,
      },
    )
    expect(await res.text()).not.toContain('usa bot')
  })

  it('its AI document, in the language the link names', async () => {
    const res = await ai.GET(new Request(`https://albionrage.com/batalhas/${id}/ia?lang=en`, { headers: discord }), { params })
    const html = await res.text()
    expect(html).toContain('<meta property="og:locale" content="en_US">')
    expect(html).toContain('deaths in the fight')
    expect(reads).not.toHaveBeenCalled()
  })

  it("a sent fight's report: nothing of the session read", async () => {
    const res = await session.GET(
      new Request('https://albionrage.com/sessoes/11111111-2222-3333-4444-555555555555/relatorio', { headers: discord }),
      {
        params: Promise.resolve({ id: '11111111-2222-3333-4444-555555555555' }),
      },
    )
    expect(await res.text()).toContain('content="Luta enviada"')
    expect(db).not.toHaveBeenCalled()
  })
})

describe("the site's picture (app/imagem)", () => {
  it('draws only its own pages: anything else is refused before anything is read or drawn', () => {
    expect(['inicio', 'baixar', 'batalhas'].every(isSitePage)).toBe(true)
    expect(isSitePage('qualquer')).toBe(false)
    expect(isSitePage(null)).toBe(false)
  })
})
