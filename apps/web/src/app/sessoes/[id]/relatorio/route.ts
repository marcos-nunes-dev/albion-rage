// The session's report as the same self-contained HTML the CLI produces (embedded by the battle page).
// Protected sessions need the password saved by the unlock form.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { BattleReport } from '@ang/analysis'
import { renderReport } from '@ang/report'
import { sessionReport } from '../../../../lib/supabase'

export const runtime = 'nodejs'

// The site's bundler rewrites module resolution, so the chart library is read from the app's own deps.
let echarts: string | null = null
const echartsSource = () => (echarts ??= readFileSync(join(process.cwd(), 'node_modules', 'echarts', 'dist', 'echarts.min.js'), 'utf8'))

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const state = await sessionReport(id)
  if (!state?.report) {
    return state?.locked
      ? new Response('Relatório protegido por senha.', { status: 403 })
      : new Response('Relatório não encontrado.', { status: 404 })
  }
  return new Response(renderReport(state.report as BattleReport, [], { echartsSource: echartsSource() }), {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-store',
      // The report is self-contained: its own inline script and styles, the brand fonts, nothing else.
      'Content-Security-Policy':
        "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
