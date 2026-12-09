// One of the two heaviest tabs of several battles' report (drops and defenses, events), fetched when the
// tab opens, like a battle's (../../../[id]/relatorio/aba).

import { translator } from '@ang/i18n'
import { renderReportPanel } from '@ang/report'
import { reportLang } from '../../../../../lib/i18n'
import { multiBattles, multiKey, multiReport } from '../../../../../lib/multi-report'
import { cachedHtml, cachedHtmlResponse, languageOptions, textResponse } from '../../../../../lib/report-response'

export const runtime = 'nodejs'

export async function GET(request: Request) {
  const url = new URL(request.url)
  const lang = await reportLang(request)
  const t = translator(lang)
  const which = url.searchParams.get('aba')
  const bi = Number(url.searchParams.get('b') ?? '0')
  if ((which !== 'phases' && which !== 'events') || !Number.isInteger(bi) || bi < 0) return textResponse(t('Aba desconhecida.'), 400)
  const battles = await multiBattles(url.searchParams.get('ids') ?? '')
  if (!battles.length) return textResponse(t('Nenhuma batalha nesta seleção'), 404)
  const panel = await cachedHtml(`multi-panel|${lang}|${multiKey(battles)}|${bi}|${which}`, async () => {
    const multi = await multiReport(battles)
    return multi ? renderReportPanel(multi.report, bi, which, languageOptions(lang)) : null
  })
  return panel ? cachedHtmlResponse(panel) : textResponse(t('Aba não encontrada.'), 404)
}
