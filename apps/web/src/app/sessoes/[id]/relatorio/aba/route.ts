// What an open session's report page fetches as the reader opens it (a heavy tab, the drops tab's cards'
// bodies, a player's page), like a battle's (batalhas/[id]/relatorio/aba). The page runs in a sandboxed
// frame (an opaque origin): the tab is sent to any origin, as the report it belongs to is public.

import { translator } from '@ang/i18n'
import { renderReportPanel } from '@ang/report'
import { reportLang } from '../../../../../lib/i18n'
import { rateLimited, tooManyResponse } from '../../../../../lib/rate-limit'
import { panelAsk, panelHtml } from '../../../../../lib/report-panels'
import { htmlResponse, languageOptions, textResponse } from '../../../../../lib/report-response'
import { sessionAccess } from '../../../../../lib/supabase'

export const runtime = 'nodejs'

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const url = new URL(request.url)
  const lang = await reportLang(request)
  const t = translator(lang)
  const wait = rateLimited(request, 'report')
  if (wait) return tooManyResponse(t('Muitos pedidos seguidos: tente de novo em {n} s.', { n: wait }), wait)
  const ask = panelAsk(url)
  if (!ask) return textResponse(t('Aba desconhecida.'), 400)
  const { id } = await params
  // open sessions only: a protected session's page has its tabs inline (and no cookie comes with this)
  const access = await sessionAccess(id)
  if (access.state !== 'open' || access.protected) return textResponse(t('Aba não encontrada.'), 404)
  const panel = await panelHtml(ask, `session-panel|${lang}|${id}|${access.version}|${ask.bi}`, async (part) => {
    const report = await access.load()
    return report ? renderReportPanel(report, ask.bi, ask.which, languageOptions(lang), part) : null
  })
  return panel != null ? htmlResponse(panel, { cors: true }) : textResponse(t('Aba não encontrada.'), 404)
}
