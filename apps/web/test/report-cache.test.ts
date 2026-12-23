import { gunzipSync } from 'node:zlib'
import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('../src/lib/ops', () => ({ report: async () => {}, reportCache: { hits: 0, renders: 0, bytes: 0 } }))

const { cachedHtml, keepUnlessFallback } = await import('../src/lib/report-response')

const text = (gz: Buffer | null) => (gz ? gunzipSync(gz).toString('utf8') : null)

describe('rendered reports kept by key', () => {
  it('a page is rendered once and then served from memory', async () => {
    let renders = 0
    const render = async () => `page ${++renders}`
    expect(text(await cachedHtml('t|pt|kept', render))).toBe('page 1')
    expect(text(await cachedHtml('t|pt|kept', render))).toBe('page 1')
    expect(renders).toBe(1)
  })

  it("another side's reading standing in for the side asked is shown but not kept under its key", async () => {
    let renders = 0
    const render = async () => keepUnlessFallback({ fallback: true }, `default side ${++renders}`)
    expect(text(await cachedHtml('t|pt|side-b', render))).toBe('default side 1')
    expect(text(await cachedHtml('t|pt|side-b', render))).toBe('default side 2')
    // once the side's own file is there, it is kept
    const own = async () => keepUnlessFallback({ fallback: false }, 'side b')
    expect(text(await cachedHtml('t|pt|side-b', own))).toBe('side b')
    expect(text(await cachedHtml('t|pt|side-b', render))).toBe('side b')
  })

  it('nothing rendered is nothing kept', async () => {
    expect(await cachedHtml('t|pt|none', async () => keepUnlessFallback({ fallback: true }, null))).toBeNull()
    expect(text(await cachedHtml('t|pt|none', async () => 'later'))).toBe('later')
  })
})

describe('renders at once', () => {
  it('two at most: the rest wait in line, oldest first, and all of them are served', async () => {
    let running = 0
    let peak = 0
    const order: number[] = []
    const render = (n: number) => async () => {
      running++
      peak = Math.max(peak, running)
      await new Promise((r) => setTimeout(r, 5))
      order.push(n)
      running--
      return `page ${n}`
    }
    const pages = await Promise.all([1, 2, 3, 4, 5].map((n) => cachedHtml(`t|pt|slot-${n}`, render(n))))
    expect(pages.map(text)).toEqual(['page 1', 'page 2', 'page 3', 'page 4', 'page 5'])
    expect(peak).toBe(2)
    expect(order.slice(2)).toEqual([3, 4, 5])
  })

  it('a render that fails frees its slot', async () => {
    const failing = Array.from({ length: 3 }, (_, i) => cachedHtml(`t|pt|fail-${i}`, async () => Promise.reject(new Error('down'))))
    for (const f of failing) await expect(f).rejects.toThrow('down')
    expect(text(await cachedHtml('t|pt|after-fail', async () => 'ok'))).toBe('ok')
  })
})
