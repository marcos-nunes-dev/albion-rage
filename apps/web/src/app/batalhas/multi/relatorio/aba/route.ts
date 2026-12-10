// What several battles' report page fetches as the reader opens it (a heavy tab, the drops tab's cards'
// bodies, a player's page), like a battle's (../../../[id]/relatorio/aba).

import { translator } from '@ang/i18n'
import { renderReportPanel } from '@ang/report'
import { reportLang } from '../../../../../lib/i18n'
import { multiPrefer } from '../../../../../lib/multi'
import { MultiBusy, multiBattles, multiKey, multiReport, multiSide } from '../../../../../lib/multi-report'
import { clientIp, rateLimited, tooManyResponse } from '../../../../../lib/rate-limit'
import { panelAsk, panelHtml } from '../../../../../lib/report-panels'
import { htmlResponse, languageOptions, textResponse } from '../../../../../lib/report-response'

export const runtime = 'nodejs'

export async function GET(request: Request) {
  const url = new URL(request.url)
  const lang = await reportLang(request)
  const t = translator(lang)
  const wait = rateLimited(request, 'report')
  if (wait) return tooManyResponse(t('Muitos pedidos seguidos: tente de novo em {n} s.', { n: wait }), wait)
  const ask = panelAsk(url)
  if (!ask) return textResponse(t('Aba desconhecida.'), 400)
  const battles = await multiBattles(url.searchParams.get('ids') ?? '')
  if (!battles.length) return textResponse(t('Nenhuma batalha nesta seleção'), 404)
  const prefer = multiSide(battles, multiPrefer(url.searchParams.get('lado') ?? url.searchParams.get('guilda')))
  try {
    const panel = await panelHtml(ask, `multi-panel|${lang}|${multiKey(battles, prefer)}|${ask.bi}`, async (part) => {
      const multi = await multiReport(battles, prefer, clientIp(request.headers))
      return multi ? renderReportPanel(multi.report, ask.bi, ask.which, languageOptions(lang), part) : null
    })
    return panel != null ? htmlResponse(panel) : textResponse(t('Aba não encontrada.'), 404)
  } catch (error) {
    if (error instanceof MultiBusy)
      return tooManyResponse(
        t('Muitos relatórios sendo montados agora: tente de novo em {n} s.', { n: error.retryAfter }),
        error.retryAfter,
      )
    throw error
  }
}
