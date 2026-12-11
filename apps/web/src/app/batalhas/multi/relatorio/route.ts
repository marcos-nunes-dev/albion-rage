// Several battles read as one report (lib/multi-report.ts): the same page as a battle's, its numbers
// those of every fight added up. Rendered when asked, kept by the battles' report versions.

import { translator } from '@ang/i18n'
import { zoneLabel } from '../../../../components/visual'
import { appRelease } from '../../../../lib/app-release'
import { fmtTime } from '../../../../lib/battles'
import { reportLang } from '../../../../lib/i18n'
import { multiPath, multiPrefer } from '../../../../lib/multi'
import { MultiBusy, multiBattles, multiKey, multiReport, multiSide } from '../../../../lib/multi-report'
import { clientIp, rateLimited, tooManyResponse } from '../../../../lib/rate-limit'
import { cachedHtml, cachedHtmlResponse, reportHtml, textResponse } from '../../../../lib/report-response'
import { isPreviewBot, multiPreview, previewHtml, siteOrigin } from '../../../../lib/share'
import { siteFooter } from '../../../../lib/site-footer'

export const runtime = 'nodejs'

export async function GET(request: Request) {
  const lang = await reportLang(request)
  const t = translator(lang)
  // a link preview's crawler (a few addresses for a whole chat app): the previews' budget, not a reader's
  const bot = isPreviewBot(request.headers.get('user-agent'))
  const wait = rateLimited(request, bot ? 'image' : 'report')
  if (wait) return tooManyResponse(t('Muitos pedidos seguidos: tente de novo em {n} s.', { n: wait }), wait)
  const url = new URL(request.url)
  const battles = await multiBattles(url.searchParams.get('ids') ?? '')
  if (!battles.length) return textResponse(t('Nenhuma batalha nesta seleção'), 404)
  const ids = battles.map((b) => b.row.id)
  // the side asked for (?lado= or ?guilda=), carried to every address of the report
  const prefer = multiSide(battles, multiPrefer(url.searchParams.get('lado') ?? url.searchParams.get('guilda')))
  // this address is the one shared (the report keeps it): a link preview's crawler gets the preview alone,
  // never a report built from up to 20 (and never the "busy" or "not ready" answers)
  if (bot) {
    const preview = multiPreview(
      battles.map((b) => b.row),
      prefer,
      lang,
      await siteOrigin(),
    )
    if (preview)
      return new Response(previewHtml(preview), {
        // the same address answers readers with the report: never kept for anyone else
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'private, no-store',
          Vary: 'User-Agent',
          'X-Content-Type-Options': 'nosniff',
        },
      })
  }
  // the fights as a document for an AI (the "Perguntar à IA" menu), at the site's public address
  const ai = `${await siteOrigin()}${multiPath(ids, '/ia', prefer)}${lang === 'en' ? '&lang=en' : ''}`
  // the site's footer under it, as on every page (its app version: part of the page's key)
  const footer = siteFooter(lang, (await appRelease())?.latest ?? null)
  let page: Buffer | null
  try {
    page = await render()
  } catch (error) {
    if (error instanceof MultiBusy)
      return tooManyResponse(
        t('Muitos relatórios sendo montados agora: tente de novo em {n} s.', { n: error.retryAfter }),
        error.retryAfter,
      )
    throw error
  }
  return page ? cachedHtmlResponse(page) : textResponse(t('O relatório destas lutas ainda está sendo preparado.'), 404)

  function render() {
    return cachedHtml(`multi|${lang}|${multiKey(battles, prefer)}|${ai}|${footer.version ?? ''}`, async () => {
      const multi = await multiReport(battles, prefer, clientIp(request.headers))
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
          { href: multiPath(ids, '', prefer), label: t('As lutas') },
        ],
        undefined,
        { ai },
        { panelsUrl: multiPath(ids, '/relatorio/aba', prefer), notice: notice || undefined, footer },
        lang,
      )
    })
  }
}
