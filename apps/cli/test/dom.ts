// A report page run in a DOM (jsdom): its own script, what it throws, and (for a page whose tabs, cards and
// players' pages are fetched as they open) a server that answers those fetches from the report.

import type { BattleReport } from '@ang/analysis'
import { renderReportPanel } from '@ang/report'
import { JSDOM, VirtualConsole } from 'jsdom'

/** A chart library that draws nothing (the page's own code is what is tested, not ECharts in a DOM without canvas). */
export const ECHARTS_STUB = `window.echarts = { init: function () { var o = {}; return {
  setOption: function (x) { o = x || o; }, getOption: function () { return { dataZoom: [{ start: 0, end: 100 }], series: [] }; },
  on: function () {}, off: function () {}, resize: function () {}, dispose: function () {}, dispatchAction: function () {},
  getDom: function () { return null; } }; }, getInstanceByDom: function () { return null; } };`

export interface Page {
  dom: JSDOM
  doc: Document
  /** What the page threw or logged as an error. */
  errors: string[]
  /** The addresses it fetched, in order. */
  fetched: string[]
  /** Lets the page's timers and fetches run. */
  settle: () => Promise<void>
}

/**
 * Loads the page. `report`: answer its fetches as the site's panel routes would (lib/report-panels.ts: the
 * lazy tabs, `&f=` the drops' or events' cards' bodies, `&j=` a player's page).
 */
export async function loadPage(html: string, report?: BattleReport): Promise<Page> {
  const errors: string[] = []
  const fetched: string[] = []
  const virtualConsole = new VirtualConsole()
  // what a browser has and jsdom does not (navigation, scrolling, layout) is no error of the page
  virtualConsole.on('jsdomError', (e) => {
    if (!/^Not implemented/.test(e.message)) errors.push(e.stack ?? e.message)
  })
  virtualConsole.on('error', (...args) => errors.push(args.map(String).join(' ')))
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url: 'https://example.test/batalhas/x',
    virtualConsole,
    beforeParse(window) {
      const w = window as unknown as Record<string, unknown>
      w.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
      w.ResizeObserver ??= class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
      w.IntersectionObserver ??= class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
      window.HTMLElement.prototype.scrollIntoView = () => {}
      window.scrollTo = () => {}
      if (report)
        w.fetch = (address: string) => {
          fetched.push(address)
          const url = new URL(address, 'https://example.test')
          const which = url.searchParams.get('aba') as Parameters<typeof renderReportPanel>[2]
          const bi = Number(url.searchParams.get('b'))
          const lang = url.searchParams.get('lang') === 'en' ? ('en' as const) : ('pt' as const)
          const cards = (url.searchParams.get('f') ?? '').split('.').map(Number)
          const parts =
            which === 'phase'
              ? cards.map((phase) => ({ phase }))
              : which === 'event'
                ? cards.map((event) => ({ event }))
                : [{ player: url.searchParams.get('j') ?? undefined }]
          const pieces = parts.map((part) => renderReportPanel(report, bi, which, { lang }, part))
          const ok = pieces.every((p) => p != null)
          return Promise.resolve({ ok, status: ok ? 200 : 404, text: () => Promise.resolve(pieces.join('\n')) })
        }
    },
  })
  const settle = () => new Promise<void>((done) => setTimeout(done, 30))
  await settle()
  return { dom, doc: dom.window.document, errors, fetched, settle }
}
