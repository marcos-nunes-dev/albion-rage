// A report as the same self-contained HTML the CLI produces, with the headers that keep it isolated.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import type { BattleReport } from '@ang/analysis'
import type { Lang } from '@ang/i18n'
import { type RenderOptions, renderReport } from '@ang/report'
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

export function reportResponse(
  report: BattleReport,
  links: { href: string; label: string }[] = [],
  seal?: RenderOptions['seal'],
  share?: RenderOptions['share'],
  lang: Lang = 'pt',
): Response {
  return htmlResponse(reportHtml(report, links, seal, share, undefined, lang))
}

/** What a report in this language needs besides its texts: the game's English names. */
export const languageOptions = (lang: Lang): Pick<RenderOptions, 'lang' | 'names'> =>
  lang === 'en' ? { lang, names: englishNames() } : { lang }

/**
 * A report page. A session's report keeps everything inline: it runs in a sandboxed frame,
 * self-contained.
 */
export function reportHtml(
  report: BattleReport,
  links: { href: string; label: string }[] = [],
  seal?: RenderOptions['seal'],
  share?: RenderOptions['share'],
  /** The battle's page: the chart library from its own file, the two heaviest tabs fetched when opened. */
  site?: { panelsUrl: string; notice?: string },
  lang: Lang = 'pt',
): string {
  return renderReport(
    report,
    [],
    site
      ? { echartsUrl: echartsUrl(), panelsUrl: site.panelsUrl, notice: site.notice, links, seal, share, ...languageOptions(lang) }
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
const htmlCache = new Map<string, Buffer>()
let htmlBytes = 0
/**
 * Renders in progress, by key: a fight shared on Discord is opened by dozens at once, and each of them
 * missed the cache and downloaded, parsed and rendered the same report. They now wait for the one render.
 */
const rendering = new Map<string, Promise<Buffer | null>>()

/** A page rendered but not to be kept (it is not what its key names, e.g. another side's reading). */
export interface Unkept {
  html: string
  keep: false
}

export async function cachedHtml(key: string, render: () => Promise<string | Unkept | null>): Promise<Buffer | null> {
  const hit = htmlCache.get(key)
  if (hit != null) {
    htmlCache.delete(key)
    htmlCache.set(key, hit)
    reportCache.hits++
    return hit
  }
  const running = rendering.get(key)
  if (running) return running
  const job = renderAndKeep(key, render).finally(() => rendering.delete(key))
  rendering.set(key, job)
  return job
}

async function renderAndKeep(key: string, render: () => Promise<string | Unkept | null>): Promise<Buffer | null> {
  const started = performance.now()
  const out = await render()
  if (out == null) return null
  const html = typeof out === 'string' ? out : out.html
  const gz = gzipSync(html)
  reportCache.renders++
  void report('report_render', true, key.split('|')[1] ?? null, { bytes: html.length, gzip_bytes: gz.length }, performance.now() - started)
  if (typeof out !== 'string') return gz
  htmlCache.set(key, gz)
  htmlBytes += gz.length
  for (const [k, v] of htmlCache) {
    if (htmlBytes <= HTML_CACHE_BYTES) break
    htmlCache.delete(k)
    htmlBytes -= v.length
  }
  reportCache.bytes = htmlBytes
  return gz
}

/** The page of a report read: kept unless it is the default side's reading standing in for another side. */
export const keepUnlessFallback = (read: { fallback: boolean }, html: string | null): string | Unkept | null =>
  html != null && read.fallback ? { html, keep: false } : html

/**
 * The report's isolation: its own inline script and styles, fonts, the game's icons; `self` for the
 * chart library's file and the tabs fetched when opened.
 */
const csp = (self: boolean) =>
  `default-src 'none'; script-src 'unsafe-inline'${self ? " 'self'" : ''};${self ? " connect-src 'self';" : ''} style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src data: https://render.albiononline.com; base-uri 'none'; form-action 'none'; frame-ancestors 'self'`

const HTML_HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
}

export function htmlResponse(html: string): Response {
  return new Response(html, { headers: { ...HTML_HEADERS, 'Content-Security-Policy': csp(false) } })
}

/**
 * A cached report page (kept gzipped), inflated to send: Next compresses route responses itself and
 * ignores a Content-Encoding set here (it gzipped the gzip: seen 2026-12-02).
 */
export function cachedHtmlResponse(gz: Buffer): Response {
  return new Response(new Uint8Array(gunzipSync(gz)), { headers: { ...HTML_HEADERS, 'Content-Security-Policy': csp(true) } })
}

export const textResponse = (text: string, status: number) =>
  new Response(text, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })

/** Too many requests: try again in `seconds` (429 with Retry-After). */
export const tooManyResponse = (text: string, seconds: number) =>
  new Response(text, { status: 429, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': String(seconds) } })
