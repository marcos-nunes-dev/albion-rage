// What a battle's report page fetches as the reader opens it (@ang/report's panelsUrl, lib/report-panels.ts):
// a heavy tab (drops and defenses, events), the cards' bodies of those two tabs, one of our players' page. Most
// of a big fight's page, only for who looks at it. Each piece kept rendered and compressed by report version,
// like the page.

import { translator } from '@ang/i18n'
import { panelInShape, renderReportPanel } from '@ang/report'
import { resolveBattleId } from '../../../../../lib/battles'
import { must } from '../../../../../lib/db'
import { reportLang } from '../../../../../lib/i18n'
import { rateLimited, tooManyResponse } from '../../../../../lib/rate-limit'
import { panelAsk, panelHtml } from '../../../../../lib/report-panels'
import { htmlResponse, keepUnlessFallback, languageOptions, textResponse } from '../../../../../lib/report-response'
import { pickSide, sidesOf } from '../../../../../lib/sides'
import { battleReport, knownShape, reportVersionKey } from '../../../../../lib/stored-reports'
import { publicClient } from '../../../../../lib/supabase'

export const runtime = 'nodejs'

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const url = new URL(request.url)
  const lang = await reportLang(request)
  const t = translator(lang)
  const wait = rateLimited(request, 'report')
  if (wait) return tooManyResponse(t('Muitos pedidos seguidos: tente de novo em {n} s.', { n: wait }), wait)
  const ask = panelAsk(url)
  if (!ask) return textResponse(t('Aba desconhecida.'), 400)
  const id = await resolveBattleId((await params).id)
  if (!id) return textResponse(t('Batalha não encontrada.'), 404)
  const data = must(
    await publicClient().from('battles').select('report_at, has_report, report_stored, sides').eq('id', id).maybeSingle(),
    'Não foi possível ler a batalha',
  )
  if (!data?.has_report && !data?.report_stored) return textResponse(t('O relatório desta batalha ainda está sendo preparado.'), 404)
  const side = pickSide(sidesOf(data.sides), url.searchParams.get('lado'))
  // a card or a player this version of the report does not have: refused without reading the file
  const shape = knownShape(reportVersionKey(id, side?.key, data.report_at))
  const parts =
    ask.which === 'phase' || ask.which === 'event' ? ask.cards.map((i) => ({ [ask.which]: i })) : [{ player: ask.player ?? undefined }]
  if (shape && !parts.every((part) => panelInShape(shape, ask.bi, ask.which, part))) return textResponse(t('Aba não encontrada.'), 404)
  const panel = await panelHtml(ask, `panel|${lang}|${id}|${data.report_at}|${side?.key ?? ''}|${ask.bi}`, async (part) => {
    const read = await battleReport(id, side?.key, data)
    return read ? keepUnlessFallback(read, renderReportPanel(read.report, ask.bi, ask.which, languageOptions(lang), part)) : null
  })
  return panel != null ? htmlResponse(panel) : textResponse(t('Aba não encontrada.'), 404)
}
