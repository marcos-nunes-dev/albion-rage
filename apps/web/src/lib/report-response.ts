// A report as the same self-contained HTML the CLI produces, with the headers that keep it isolated.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { BattleReport } from '@ang/analysis'
import { type RenderOptions, renderReport } from '@ang/report'

// The site's bundler rewrites module resolution, so the chart library is read from the app's own deps.
let echarts: string | null = null
const echartsSource = () => (echarts ??= readFileSync(join(process.cwd(), 'node_modules', 'echarts', 'dist', 'echarts.min.js'), 'utf8'))

export function reportResponse(
  report: BattleReport,
  links: { href: string; label: string }[] = [],
  seal?: RenderOptions['seal'],
  share?: RenderOptions['share'],
): Response {
  return new Response(renderReport(report, [], { echartsSource: echartsSource(), links, seal, share }), {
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
