import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('../src/lib/ops', () => ({ report: async () => {}, reportCache: { hits: 0, renders: 0, bytes: 0 } }))

const { MAX_CARDS, panelAsk, panelHtml } = await import('../src/lib/report-panels')

const ask = (query: string) => panelAsk(new URL(`https://x.test/batalhas/1/relatorio/aba?${query}`))

describe("a report page's panels (lib/report-panels.ts)", () => {
  it("reads which cards' bodies are asked, of the drops or the events tab, ten at most", () => {
    expect(ask('b=0&aba=phase&f=3.1.3')).toEqual({ which: 'phase', bi: 0, cards: [3, 1], player: null })
    expect(ask('b=1&aba=event&f=0.12')).toEqual({ which: 'event', bi: 1, cards: [0, 12], player: null })
    expect(ask('b=0&aba=events')).toEqual({ which: 'events', bi: 0, cards: [], player: null })
    const many = Array.from({ length: MAX_CARDS + 1 }, (_, i) => i).join('.')
    expect(ask(`b=0&aba=event&f=${many}`)).toBeNull()
    expect(ask('b=0&aba=event&f=-1')).toBeNull()
    expect(ask('b=0&aba=event&f=1.x')).toBeNull()
    expect(ask('b=0&aba=nada')).toBeNull()
  })

  it("renders each event's body once, whichever request asked for it", async () => {
    const asked: number[] = []
    const render = async (part: { event?: number; phase?: number }) => {
      asked.push(part.event as number)
      return part.phase == null ? `<div data-event-body="${part.event}"></div>` : null
    }
    const first = await panelHtml(ask('b=0&aba=event&f=2.5') as NonNullable<ReturnType<typeof ask>>, 'k|events-test', render)
    const second = await panelHtml(ask('b=0&aba=event&f=5.7') as NonNullable<ReturnType<typeof ask>>, 'k|events-test', render)
    expect(first).toBe('<div data-event-body="2"></div>\n<div data-event-body="5"></div>')
    expect(second).toBe('<div data-event-body="5"></div>\n<div data-event-body="7"></div>')
    expect(asked).toEqual([2, 5, 7])
    // a drop's card of the same index is another piece
    expect(await panelHtml(ask('b=0&aba=phase&f=2') as NonNullable<ReturnType<typeof ask>>, 'k|events-test', render)).toBeNull()
  })
})
