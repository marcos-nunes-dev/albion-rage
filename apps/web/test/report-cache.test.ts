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
