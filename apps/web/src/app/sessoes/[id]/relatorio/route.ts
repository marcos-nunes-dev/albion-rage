// The session's report as the same self-contained HTML the CLI produces (embedded by the session page).
// Read as the signed-in player: the server's policies decide whether this guild may see it.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { BattleReport } from '@ang/analysis'
import { renderReport } from '@ang/report'
import { serverClient } from '../../../../lib/supabase'

export const runtime = 'nodejs'

// The site's bundler rewrites module resolution, so the chart library is read from the app's own deps.
let echarts: string | null = null
const echartsSource = () => (echarts ??= readFileSync(join(process.cwd(), 'node_modules', 'echarts', 'dist', 'echarts.min.js'), 'utf8'))

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const db = await serverClient()
  const { data } = await db.from('reports').select('report').eq('session_id', id).maybeSingle()
  if (!data?.report) return new Response('Relatório não encontrado.', { status: 404 })
  return new Response(renderReport(data.report as BattleReport, [], { echartsSource: echartsSource() }), {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store' },
  })
}
