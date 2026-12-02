// A report as the same self-contained HTML the CLI produces, with the headers that keep it isolated.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { BattleReport } from '@ang/analysis'
import { type RenderOptions, renderReport } from '@ang/report'
import { report, reportCache } from './ops'

// The site's bundler rewrites module resolution, so the chart library is read from the app's own deps.
let echarts: string | null = null
const echartsSource = () => (echarts ??= readFileSync(join(process.cwd(), 'node_modules', 'echarts', 'dist', 'echarts.min.js'), 'utf8'))

export function reportResponse(
  report: BattleReport,
  links: { href: string; label: string }[] = [],
  seal?: RenderOptions['seal'],
  share?: RenderOptions['share'],
): Response {
  return htmlResponse(reportHtml(report, links, seal, share))
}

export function reportHtml(
  report: BattleReport,
  links: { href: string; label: string }[] = [],
  seal?: RenderOptions['seal'],
  share?: RenderOptions['share'],
): string {
  return renderReport(report, [], { echartsSource: echartsSource(), links, seal, share })
}

/**
 * Rendered reports kept in memory by what they depend on (the battle and its report's version): a
 * fight shared in a guild's Discord is opened by dozens at once, and each render read megabytes from
 * the database and built megabytes of page. The least recently used go past HTML_CACHE_BYTES.
 */
const HTML_CACHE_BYTES = 200 * 1024 * 1024
const htmlCache = new Map<string, string>()
let htmlBytes = 0
export async function cachedHtml(key: string, render: () => Promise<string | null>): Promise<string | null> {
  const hit = htmlCache.get(key)
  if (hit != null) {
    htmlCache.delete(key)
    htmlCache.set(key, hit)
    reportCache.hits++
    return hit
  }
  const started = performance.now()
  const html = await render()
  if (html == null) return null
  reportCache.renders++
  void report('report_render', true, key.split('|')[1] ?? null, { bytes: html.length }, performance.now() - started)
  htmlCache.set(key, html)
  htmlBytes += html.length
  for (const [k, v] of htmlCache) {
    if (htmlBytes <= HTML_CACHE_BYTES) break
    htmlCache.delete(k)
    htmlBytes -= v.length
  }
  reportCache.bytes = htmlBytes
  return html
}

export function htmlResponse(html: string): Response {
  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-store',
      // The report is self-contained: its own inline script and styles, the brand fonts and the game's
      // item/spell icons (Albion's render service), nothing else.
      'Content-Security-Policy':
        "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src data: https://render.albiononline.com; base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

export const textResponse = (text: string, status: number) =>
  new Response(text, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
