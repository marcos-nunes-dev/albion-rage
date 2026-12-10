// One of the two heaviest tabs of an open session's report (drops and defenses, events), fetched by its
// page when the tab opens, like a battle's (batalhas/[id]/relatorio/aba). The page runs in a sandboxed
// frame (an opaque origin): the tab is sent to any origin, as the report it belongs to is public.

import { translator } from '@ang/i18n'
import { renderReportPanel } from '@ang/report'
import { reportLang } from '../../../../../lib/i18n'
import { rateLimited, tooManyResponse } from '../../../../../lib/rate-limit'
import { cachedHtml, cachedHtmlResponse, languageOptions, textResponse } from '../../../../../lib/report-response'
import { sessionAccess } from '../../../../../lib/supabase'

export const runtime = 'nodejs'

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const url = new URL(request.url)
  const lang = await reportLang(request)
  const t = translator(lang)
  const wait = rateLimited(request, 'report')
  if (wait) return tooManyResponse(t('Muitos pedidos seguidos: tente de novo em {n} s.', { n: wait }), wait)
  const which = url.searchParams.get('aba')
  const bi = Number(url.searchParams.get('b') ?? '0')
  if ((which !== 'phases' && which !== 'events') || !Number.isInteger(bi) || bi < 0) return textResponse(t('Aba desconhecida.'), 400)
  const { id } = await params
  // open sessions only: a protected session's page has its tabs inline (and no cookie comes with this)
  const access = await sessionAccess(id)
  if (access.state !== 'open' || access.protected) return textResponse(t('Aba não encontrada.'), 404)
  const panel = await cachedHtml(`session-panel|${lang}|${id}|${access.version}|${bi}|${which}`, async () => {
    const report = await access.load()
    return report ? renderReportPanel(report, bi, which, languageOptions(lang)) : null
  })
  return panel ? cachedHtmlResponse(panel, { cors: true }) : textResponse(t('Aba não encontrada.'), 404)
}
