// Several battles read as one report (lib/multi-report.ts): the same page as a battle's, its numbers
// those of every fight added up. Rendered when asked, kept by the battles' report versions.

import { translator } from '@ang/i18n'
import { zoneLabel } from '../../../../components/visual'
import { fmtTime } from '../../../../lib/battles'
import { reportLang } from '../../../../lib/i18n'
import { multiPath } from '../../../../lib/multi'
import { multiBattles, multiKey, multiReport } from '../../../../lib/multi-report'
import { cachedHtml, cachedHtmlResponse, reportHtml, textResponse } from '../../../../lib/report-response'
import { siteOrigin } from '../../../../lib/share'

export const runtime = 'nodejs'

export async function GET(request: Request) {
  const lang = await reportLang(request)
  const t = translator(lang)
  const battles = await multiBattles(new URL(request.url).searchParams.get('ids') ?? '')
  if (!battles.length) return textResponse(t('Nenhuma batalha nesta seleção'), 404)
  const ids = battles.map((b) => b.row.id)
  // the fights as a document for an AI (the "Perguntar à IA" menu), at the site's public address
  const ai = `${await siteOrigin()}${multiPath(ids, '/ia')}${lang === 'en' ? '&lang=en' : ''}`
  const page = await cachedHtml(`multi|${lang}|${multiKey(battles)}|${ai}`, async () => {
    const multi = await multiReport(battles)
    if (!multi) return null
    // which side every fight is read from, and the fights left out (by map and time)
    const named = (list: string[]) =>
      list
        .map((id) => battles.find((b) => b.row.id === id)?.row)
        .filter((b) => b != null)
        .map((b) => `${zoneLabel(b.cluster, lang)} ${fmtTime(b.startAt, lang)}`)
        .join(', ')
    const notice = [
      multi.guild ? t('{n} lutas lidas juntas, do lado de {guild}.', { n: multi.used.length, guild: multi.guild }) : '',
      multi.otherSide.length
        ? t('Fora, sem leitura do lado de {guild} (sem {guild} na luta, ou gravada só pelo outro lado): {list}.', {
            guild: multi.guild ?? '?',
            list: named(multi.otherSide),
          })
        : '',
      multi.pending.length ? t('Fora, relatório ainda em preparo: {list}.', { list: named(multi.pending) }) : '',
    ]
      .filter(Boolean)
      .join(' ')
    return reportHtml(
      multi.report,
      [
        { href: '/batalhas', label: t('Batalhas') },
        { href: multiPath(ids), label: t('As lutas') },
      ],
      undefined,
      { ai },
      { panelsUrl: multiPath(ids, '/relatorio/aba'), notice: notice || undefined },
      lang,
    )
  })
  return page ? cachedHtmlResponse(page) : textResponse(t('O relatório destas lutas ainda está sendo preparado.'), 404)
}
