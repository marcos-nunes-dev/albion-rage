import { describe, expect, it, vi } from 'vitest'

// a sent fight's report keeps an opaque origin even opened in a tab of its own, and a protected one is never
// handed to a script's fetch() (it is read with the password cookie, and a CSP does not guard a body read)
vi.mock('server-only', () => ({}))
vi.mock('next/headers', () => ({ headers: async () => new Headers() }))
vi.mock('../src/lib/ops', () => ({ report: async () => {}, reportCache: { hits: 0, renders: 0, bytes: 0 } }))
vi.mock('../src/lib/i18n', () => ({ reportLang: async () => 'pt', getLang: async () => 'pt', langVary: () => ({}) }))
vi.mock('../src/lib/rate-limit', () => ({
  rateLimited: () => 0,
  tooManyResponse: () => new Response('', { status: 429 }),
  clientIp: () => '1.1.1.1',
}))
vi.mock('../src/lib/preview-routes', () => ({ sessionBotPreview: async () => new Response('preview') }))
vi.mock('../src/lib/share', () => ({ isPreviewBot: () => false, siteOrigin: async () => 'https://albionrage.com' }))
let isProtected = true
vi.mock('../src/lib/supabase', () => ({
  sessionAccess: async () => ({ state: 'open', protected: isProtected, version: '1', load: async () => ({}) }),
}))
vi.mock('../src/lib/report-response', async (actual) => ({
  ...(await actual<typeof import('../src/lib/report-response')>()),
  reportHtml: () => '<!doctype html><p>report</p>',
}))

const { htmlResponse } = await import('../src/lib/report-response')
const session = await import('../src/app/sessoes/[id]/relatorio/route')
const id = 'a1b2c3d4-0000-0000-0000-000000000000'
const ask = (dest?: string) =>
  session.GET(new Request(`https://albionrage.com/sessoes/${id}/relatorio`, { headers: dest ? { 'sec-fetch-dest': dest } : {} }), {
    params: Promise.resolve({ id }),
  })

describe("a report page's sandbox", () => {
  it('asked for: the CSP sandboxes it, never giving the origin back', () => {
    const csp = htmlResponse('x', { sandbox: true }).headers.get('Content-Security-Policy') ?? ''
    expect(csp).toContain('sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox allow-downloads')
    expect(csp).not.toContain('allow-same-origin')
  })

  it("not asked for (a battle's report): no sandbox", () => {
    expect(htmlResponse('x').headers.get('Content-Security-Policy')).not.toContain('sandbox')
    expect(htmlResponse('x', { origin: 'https://albionrage.com', cors: true }).headers.get('Content-Security-Policy')).not.toContain(
      'sandbox',
    )
  })
})

describe("a protected session's report", () => {
  it("a script's fetch() is refused", async () => {
    isProtected = true
    const res = await ask('empty')
    expect(res.status).toBe(403)
    expect(await res.text()).not.toContain('report')
  })

  it('its frame, a tab or a request that says nothing gets it, sandboxed', async () => {
    isProtected = true
    for (const dest of ['iframe', 'document', undefined]) {
      const res = await ask(dest)
      expect(res.status).toBe(200)
      expect(res.headers.get('Content-Security-Policy')).toContain('sandbox allow-scripts')
    }
  })

  it('an open one is sandboxed too, and not checked (its body is public)', async () => {
    isProtected = false
    const res = await ask('empty')
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Security-Policy')).toContain('sandbox allow-scripts')
  })
})
