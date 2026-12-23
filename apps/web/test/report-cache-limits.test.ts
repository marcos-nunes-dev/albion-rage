import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('../src/lib/ops', () => ({ report: async () => {}, reportCache: { hits: 0, renders: 0, bytes: 0 } }))
// a page's compressed size without compressing hundreds of MB: "size:<MB>" stands for a page that gzips to that
vi.mock('node:zlib', async (original) => {
  const zlib = await original<typeof import('node:zlib')>()
  return {
    ...zlib,
    gzip: (html: string, done: (error: Error | null, gz: Buffer) => void) => {
      const mb = /^size:(\d+)/.exec(html)
      done(null, mb ? ({ length: Number(mb[1]) * 1024 * 1024, page: html } as unknown as Buffer) : zlib.gzipSync(html))
    },
  }
})

const { cachedHtml } = await import('../src/lib/report-response')
const { reportCache } = await import('../src/lib/ops')

const page = (gz: Buffer | null) => (gz as unknown as { page: string } | null)?.page

describe('rendered reports kept in memory', () => {
  it('a page opened by many at once is rendered once: they all wait for the same render', async () => {
    let renders = 0
    let finish: (html: string) => void = () => {}
    const render = () => {
      renders++
      return new Promise<string>((done) => {
        finish = done
      })
    }
    const asked = Array.from({ length: 5 }, () => cachedHtml('t|pt|shared', render))
    finish('size:1 shared')
    const pages = await Promise.all(asked)
    expect(renders).toBe(1)
    expect(new Set(pages).size).toBe(1)
    expect(page(pages[0] as Buffer)).toBe('size:1 shared')
  })

  it('past 200 MB compressed, the least recently opened go first', async () => {
    const render = (key: string) => async () => `size:60 ${key}`
    await cachedHtml('t|pt|a', render('a'))
    await cachedHtml('t|pt|b', render('b'))
    await cachedHtml('t|pt|c', render('c'))
    // a opened again: now the most recent
    await cachedHtml('t|pt|a', render('a'))
    const renders = reportCache.renders
    // a fourth page of 60 MB: 1 (shared) + 240 MB is past the budget, b goes
    await cachedHtml('t|pt|d', render('d'))
    expect(reportCache.bytes).toBeLessThanOrEqual(200 * 1024 * 1024)
    await cachedHtml('t|pt|a', render('a'))
    await cachedHtml('t|pt|c', render('c'))
    await cachedHtml('t|pt|d', render('d'))
    expect(reportCache.renders).toBe(renders + 1)
    await cachedHtml('t|pt|b', render('b'))
    expect(reportCache.renders).toBe(renders + 2)
  })

  it('a failed render is not kept: the next visitor renders again', async () => {
    let renders = 0
    const failing = async () => {
      renders++
      throw new Error('storage down')
    }
    await expect(cachedHtml('t|pt|failing', failing)).rejects.toThrow('storage down')
    await expect(cachedHtml('t|pt|failing', failing)).rejects.toThrow('storage down')
    expect(renders).toBe(2)
    expect(page(await cachedHtml('t|pt|failing', async () => 'size:1 back'))).toBe('size:1 back')
  })

  it('a missing report (null) is not kept either', async () => {
    let renders = 0
    const none = async () => {
      renders++
      return null
    }
    expect(await cachedHtml('t|pt|none', none)).toBeNull()
    expect(await cachedHtml('t|pt|none', none)).toBeNull()
    expect(renders).toBe(2)
  })
})
