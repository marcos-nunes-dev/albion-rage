import { beforeEach, describe, expect, it, vi } from 'vitest'

// the shared address of several battles (/batalhas/multi/relatorio): a chat app's crawler must get the
// preview alone, never a report built from up to 20 (the server's shared budget)
vi.mock('server-only', () => ({}))
vi.mock('next/headers', () => ({ headers: async () => new Headers() }))
vi.mock('../src/components/visual', () => ({ zoneLabel: (cluster: string | null) => `Mapa ${cluster}` }))
vi.mock('../src/lib/i18n', () => ({ reportLang: async () => 'pt', getLang: async () => 'pt' }))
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
const multiReport = vi.fn(async () => null)
const night = [
  {
    id: 'aaaaaaaa-0000-0000-0000-000000000000',
    startAt: '2026-12-09T22:10:00Z',
    guilds: [{ name: 'OURS', alliance: '', players: 30, kills: 8, deaths: 2 }],
  },
  {
    id: 'bbbbbbbb-0000-0000-0000-000000000000',
    startAt: '2026-12-09T23:10:00Z',
    guilds: [{ name: 'THEM', alliance: '', players: 28, kills: 2, deaths: 8 }],
  },
].map((b) => ({
  row: {
    id: b.id,
    cluster: '1234',
    startAt: b.startAt,
    endAt: b.startAt,
    confirmed: true,
    version: '1',
    summary: { guilds: b.guilds, players: 58, kills: 10, durationSeconds: 120, phases: 0 },
  },
  ready: true,
}))
vi.mock('../src/lib/multi-report', () => ({
  MultiBusy: class extends Error {},
  multiBattles: async () => night,
  multiKey: () => 'k',
  multiReport,
  multiSide: () => null,
}))

const { GET } = await import('../src/app/batalhas/multi/relatorio/route')
const address = 'https://albionrage.com/batalhas/multi/relatorio?ids=aaaaaaaa,bbbbbbbb'

describe("several battles' shared address", () => {
  beforeEach(() => {
    buckets.length = 0
    multiReport.mockClear()
  })

  it("answers a chat app's crawler with the preview alone, on the previews' budget", async () => {
    const res = await GET(new Request(address, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; Discordbot/2.0)' } }))
    expect(res.status).toBe(200)
    const html = await res.text()
    expect(html).toContain('<meta property="og:title" content="2 lutas juntas: OURS, THEM">')
    expect(html).toContain('/batalhas/multi/imagem?ids=aaaaaaaa%2Cbbbbbbbb')
    expect(multiReport).not.toHaveBeenCalled()
    expect(buckets).toEqual(['image'])
    // the same address answers readers with the report: never kept for anyone else
    expect(res.headers.get('cache-control')).toContain('no-store')
    expect(res.headers.get('vary')).toContain('User-Agent')
  })

  it('a reader gets the report', async () => {
    await GET(new Request(address, { headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/131.0' } }))
    expect(multiReport).toHaveBeenCalled()
    expect(buckets).toEqual(['report'])
  })
})
