// A report as the same self-contained HTML the CLI produces, with the headers that keep it isolated.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { gunzipSync, gzip } from 'node:zlib'
import type { BattleReport } from '@ang/analysis'
import type { Lang } from '@ang/i18n'
import { type RenderOptions, renderReport, type SiteFooter } from '@ang/report'
import { englishNames } from './game-names'
import { report, reportCache } from './ops'

// The site's bundler rewrites module resolution, so the chart library is read from the app's own deps.
const echartsDir = join(process.cwd(), 'node_modules', 'echarts')
let echarts: string | null = null
export const echartsSource = () => (echarts ??= readFileSync(join(echartsDir, 'dist', 'echarts.min.js'), 'utf8'))
let echartsAddress: string | null = null
/**
 * The chart library as its own file (app/vendor/echarts/route.ts), its version in the address so the
 * browser keeps it for good: ~1 MB less in every battle report page.
 */
export function echartsUrl(): string {
  if (!echartsAddress) {
    const { version } = JSON.parse(readFileSync(join(echartsDir, 'package.json'), 'utf8')) as { version: string }
    echartsAddress = `/vendor/echarts?v=${version}`
  }
  return echartsAddress
}

/** What a report in this language needs besides its texts: the game's English names. */
export const languageOptions = (lang: Lang): Pick<RenderOptions, 'lang' | 'names'> =>
  lang === 'en' ? { lang, names: englishNames() } : { lang }

/**
 * A report page: everything inline (a protected session's report: its sandboxed frame can't fetch its
 * tabs with the password cookie), or in `site` mode.
 */
export function reportHtml(
  report: BattleReport,
  links: { href: string; label: string }[] = [],
  seal?: RenderOptions['seal'],
  share?: RenderOptions['share'],
  /**
   * The site's pages: the chart library from its own file, the two heaviest tabs fetched when opened, and
   * the site's footer (a page of its own, outside the layout).
   */
  site?: { panelsUrl: string; notice?: string; footer?: SiteFooter },
  lang: Lang = 'pt',
): string {
  return renderReport(
    report,
    [],
    site
      ? {
          echartsUrl: echartsUrl(),
          panelsUrl: site.panelsUrl,
          notice: site.notice,
          siteFooter: site.footer,
          links,
          seal,
          share,
          ...languageOptions(lang),
        }
      : { echartsSource: echartsSource(), links, seal, share, ...languageOptions(lang) },
  )
}

/**
 * Rendered reports kept in memory, compressed, by what they depend on (the battle and its report's
 * version): a fight shared in a guild's Discord is opened by dozens at once, and each render read
 * megabytes from the database and built megabytes of page. Kept gzipped (~8x smaller: that many more
 * fights in the same memory); the least recently used go past HTML_CACHE_BYTES.
 */
const HTML_CACHE_BYTES = 200 * 1024 * 1024
/**
 * One cache per process: Next bundles each route apart, each with its own copy of this module (lib/ops.ts),
 * so a page and its tabs each kept their own 200 MB and rendered the same report apart.
 * `rendering`: renders in progress, by key: a fight shared on Discord is opened by dozens at once, and each
 * of them missed the cache and downloaded, parsed and rendered the same report. They now wait for the one.
 */
const shared = globalThis as typeof globalThis & {
  __angHtml?: { cache: Map<string, Buffer>; bytes: number; rendering: Map<string, Promise<Buffer | null>>; slots: RenderSlots }
}
/**
 * Renders at once, at most: each holds a parsed report (a big fight's is ~150 MB) and the page's work runs
 * on the server's only thread, so five big fights rebuilt at once rendered dozens of pages side by side and
 * every other page (the list, the home) waited behind them (2026-12-23: tabs took 7–21 s). The rest wait in
 * line, oldest first.
 */
const RENDER_SLOTS = 2
interface RenderSlots {
  busy: number
  waiting: (() => void)[]
}
shared.__angHtml ??= { cache: new Map(), bytes: 0, rendering: new Map(), slots: { busy: 0, waiting: [] } }
const html = shared.__angHtml
const htmlCache = html.cache
const rendering = html.rendering

async function inSlot<T>(job: () => Promise<T>): Promise<T> {
  const slots = html.slots
  if (slots.busy >= RENDER_SLOTS) await new Promise<void>((go) => slots.waiting.push(go))
  else slots.busy++
  try {
    return await job()
  } finally {
    // the slot passes to the next in line (busy unchanged), or frees
    const next = slots.waiting.shift()
    if (next) next()
    else slots.busy--
  }
}

const gzipAsync = promisify(gzip)

/** A page rendered but not to be kept (it is not what its key names, e.g. another side's reading). */
export interface Unkept {
  html: string
  keep: false
}

/**
 * What a render is, for its ops row: the key's first part (report, ia, panel, multi…) and what it is about (a
 * battle's or a session's id; several battles' ids, cut short). Keys are `<type>|<lang>|<id>|…`.
 */
export function renderRef(key: string): { type: string; ref: string | null; lang: string | null } {
  const [type = '', lang = null, ref = null] = key.split('|')
  return { type, lang, ref: ref ? ref.slice(0, 120) : null }
}

/**
 * `log: false`: a piece of a page (a card's body), not a row of its own: the caller reports the pieces it
 * rendered together (report-panels.ts panelHtml).
 */
export async function cachedHtml(
  key: string,
  render: () => Promise<string | Unkept | null>,
  options: { log?: boolean } = {},
): Promise<Buffer | null> {
  const hit = htmlCache.get(key)
  if (hit != null) {
    htmlCache.delete(key)
    htmlCache.set(key, hit)
    reportCache.hits++
    return hit
  }
  const running = rendering.get(key)
  if (running) return running
  const job = renderAndKeep(key, render, options.log !== false).finally(() => rendering.delete(key))
  rendering.set(key, job)
  return job
}

async function renderAndKeep(key: string, render: () => Promise<string | Unkept | null>, log: boolean): Promise<Buffer | null> {
  const started = performance.now()
  let queuedMs = 0
  const done = await inSlot(async () => {
    queuedMs = performance.now() - started
    const out = await render()
    if (out == null) return null
    const page = typeof out === 'string' ? out : out.html
    // compressed off the server's thread (a big fight's page is megabytes)
    return { out, page, gz: await gzipAsync(page) }
  })
  if (done == null) return null
  const { out, page, gz } = done
  reportCache.renders++
  if (log) {
    const { type, ref, lang } = renderRef(key)
    void report(
      'report_render',
      true,
      ref,
      { type, lang, bytes: page.length, gzip_bytes: gz.length, queued_ms: Math.round(queuedMs) },
      performance.now() - started,
    )
  }
  if (typeof out !== 'string') return gz
  htmlCache.set(key, gz)
  html.bytes += gz.length
  for (const [k, v] of htmlCache) {
    if (html.bytes <= HTML_CACHE_BYTES) break
    htmlCache.delete(k)
    html.bytes -= v.length
  }
  reportCache.bytes = html.bytes
  return gz
}

/** The page of a report read: kept unless it is the default side's reading standing in for another side. */
export const keepUnlessFallback = (read: { fallback: boolean }, html: string | null): string | Unkept | null =>
  html != null && read.fallback ? { html, keep: false } : html

/**
 * The report's isolation: its own inline script and styles, fonts, the game's icons; `self` for the
 * chart library's file and the tabs fetched when opened (and the site's address by name: a sandboxed
 * frame's origin is opaque).
 */
const csp = (self: boolean, origin = '', sandbox = false) =>
  `default-src 'none'; script-src 'unsafe-inline'${self ? ` 'self'${origin && ` ${origin}`}` : ''};${self ? ` connect-src 'self'${origin && ` ${origin}`};` : ''} style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src data: https://render.albiononline.com; base-uri 'none'; form-action 'none'; frame-ancestors 'self'${sandbox ? `; ${SANDBOX}` : ''}`

/**
 * A page made for an opaque origin (it runs in the site's sandboxed frame) keeps one when opened in a tab
 * of its own too: its script never runs as the site's origin, with the site's cookies and storage. Links
 * still open (popups, out of the sandbox) and its exports still download. Never `allow-same-origin`: that
 * would hand the page the site's origin back.
 */
const SANDBOX = 'sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox allow-downloads'

const HTML_HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
}

export interface HtmlOptions {
  origin?: string
  cors?: boolean
  sandbox?: boolean
}

/**
 * A cached report page (kept gzipped), inflated to send: Next compresses route responses itself and
 * ignores a Content-Encoding set here (it gzipped the gzip: seen 2026-12-02).
 */
export function cachedHtmlResponse(
  gz: Buffer,
  /**
   * origin: the site's address, for a page shown in a sandboxed frame; cors: a tab such a page fetches;
   * sandbox: the page keeps an opaque origin even opened top-level (only a page that needs nothing of the
   * site's origin: a battle's report saves corrections and fetches its tabs as the site).
   */
  options: HtmlOptions = {},
): Response {
  return htmlResponse(new Uint8Array(gunzipSync(gz)) as Uint8Array<ArrayBuffer>, options)
}

/** A report's HTML (or a part of it) with the headers that keep it isolated (cachedHtmlResponse's options). */
export function htmlResponse(html: string | Uint8Array<ArrayBuffer>, options: HtmlOptions = {}): Response {
  return new Response(html, {
    headers: {
      ...HTML_HEADERS,
      'Content-Security-Policy': csp(true, options.origin, options.sandbox),
      ...(options.cors ? { 'Access-Control-Allow-Origin': '*' } : {}),
    },
  })
}

export const textResponse = (text: string, status: number) =>
  new Response(text, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
