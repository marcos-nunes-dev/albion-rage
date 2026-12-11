// Several battles read as one, as a document for an AI (the battle's /ia, lib/multi-report.ts's report):
// the same budget as one battle's (a night of 20 fights at full detail is megabytes, past any chat), so
// it says each fight's own document, where the detail left out is.

import { gunzipSync } from 'node:zlib'
import { translator } from '@ang/i18n'
import { renderReportMarkdown } from '@ang/report'
import { langVary, reportLang } from '../../../../lib/i18n'
import { battlePath } from '../../../../lib/links'
import { multiPath, multiPrefer } from '../../../../lib/multi'
import { MultiBusy, multiBattles, multiKey, multiReport, multiSide } from '../../../../lib/multi-report'
import { multiBotPreview } from '../../../../lib/preview-routes'
import { clientIp, rateLimited, tooManyResponse } from '../../../../lib/rate-limit'
import { cachedHtml, languageOptions, textResponse } from '../../../../lib/report-response'
import { isPreviewBot, siteOrigin } from '../../../../lib/share'
import { pickSide, sideQuery } from '../../../../lib/sides'

export const runtime = 'nodejs'

export async function GET(request: Request) {
  const lang = await reportLang(request)
  const t = translator(lang)
  // a chat app's crawler: the link's preview alone, on the previews' budget (lib/preview-routes.ts)
  const bot = isPreviewBot(request.headers.get('user-agent'))
  const wait = rateLimited(request, bot ? 'image' : 'report')
  if (wait) return tooManyResponse(t('Muitos pedidos seguidos: tente de novo em {n} s.', { n: wait }), wait)
  if (bot) return multiBotPreview(request)
  const url = new URL(request.url)
  const battles = await multiBattles(url.searchParams.get('ids') ?? '')
  if (!battles.length) return textResponse(t('Nenhuma batalha nesta seleção'), 404)
  const ids = battles.map((b) => b.row.id)
  const prefer = multiSide(battles, multiPrefer(url.searchParams.get('lado') ?? url.searchParams.get('guilda')))
  const origin = await siteOrigin()
  const en = (path: string) => (lang === 'en' ? `${path}${path.includes('?') ? '&' : '?'}lang=en` : path)
  let doc: Buffer | null
  try {
    doc = await render()
  } catch (error) {
    if (error instanceof MultiBusy)
      return tooManyResponse(
        t('Muitos relatórios sendo montados agora: tente de novo em {n} s.', { n: error.retryAfter }),
        error.retryAfter,
      )
    throw error
  }
  if (!doc) return textResponse(t('O relatório destas lutas ainda está sendo preparado.'), 404)
  return new Response(new Uint8Array(gunzipSync(doc)), {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
      ...langVary(request),
      'Access-Control-Allow-Origin': '*',
      'X-Content-Type-Options': 'nosniff',
      ...(url.searchParams.has('baixar')
        ? { 'Content-Disposition': `attachment; filename="albion-rage-${battles.length}-lutas-${ids[0]?.slice(0, 8) ?? ''}.md"` }
        : {}),
    },
  })

  function render() {
    return cachedHtml(`multi-ia|${lang}|${origin}|${multiKey(battles, prefer)}`, async () => {
      const multi = await multiReport(battles, prefer, clientIp(request.headers))
      if (!multi) return null
      const rows = new Map(battles.map((b) => [b.row.id, b.row]))
      return renderReportMarkdown(multi.report, {
        title: multi.guild
          ? t('{n} lutas juntas, do lado de {guild}', { n: multi.used.length, guild: multi.guild })
          : t('{n} lutas juntas', { n: multi.used.length }),
        url: `${origin}${en(multiPath(ids, '', prefer))}`,
        // each fight's own document, from the same side it is read from here
        partUrl: (id) => {
          const row = rows.get(id)
          if (!row) return null
          const sides = row.sides ?? []
          return `${origin}${en(`${battlePath(id, row.summary.guilds)}/ia${sideQuery(sides, pickSide(sides, multi.sides[id] ?? null))}`)}`
        },
        ...languageOptions(lang),
      })
    })
  }
}
