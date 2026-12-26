// The battle as a document for an AI (@ang/report's renderReportMarkdown): read by an AI that browses
// (ChatGPT, Claude, Gemini… given this address), or downloaded (?baixar=1) to attach to any chat. The
// same facts as the report page, in a size a chat takes; kept by report version, like the page.

import { gunzipSync } from 'node:zlib'
import type { GuildLine } from '@ang/analysis'
import { translator } from '@ang/i18n'
import { renderReportMarkdown } from '@ang/report'
import { resolveBattleId } from '../../../../lib/battles'
import { must } from '../../../../lib/db'
import { langVary, reportLang } from '../../../../lib/i18n'
import { battlePath, slugify } from '../../../../lib/links'
import { battleBotPreview } from '../../../../lib/preview-routes'
import { rateLimited, tooManyResponse } from '../../../../lib/rate-limit'
import { cachedHtml, keepUnlessFallback, languageOptions, textResponse } from '../../../../lib/report-response'
import { battleTitle, isPreviewBot, siteOrigin } from '../../../../lib/share'
import { pickSide, sideQuery, sidesOf } from '../../../../lib/sides'
import { partialNotice } from '../../../../lib/stale'
import { battleReport } from '../../../../lib/stored-reports'
import { publicClient } from '../../../../lib/supabase'

export const runtime = 'nodejs'

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const lang = await reportLang(request)
  const t = translator(lang)
  // a chat app's crawler: the link's preview alone, on the previews' budget (lib/preview-routes.ts)
  const bot = isPreviewBot(request.headers.get('user-agent'))
  const wait = rateLimited(request, bot ? 'image' : 'report')
  if (wait) return tooManyResponse(t('Muitos pedidos seguidos: tente de novo em {n} s.', { n: wait }), wait)
  if (bot) return battleBotPreview(request, (await params).id)
  const id = await resolveBattleId((await params).id)
  if (!id) return textResponse(t('Batalha não encontrada.'), 404)
  const data = must(
    await publicClient()
      .from('battles')
      .select('summary, report_at, has_report, report_stored, sides, dirty_since, attempts, parked_at')
      .eq('id', id)
      .maybeSingle(),
    'Não foi possível ler a batalha',
  )
  if (!data?.has_report && !data?.report_stored) return textResponse(t('O relatório desta batalha ainda está sendo preparado.'), 404)
  const summary = data.summary as { guilds?: GuildLine[]; sideNames?: { ours: string[]; theirs: string[] } } | null
  const guilds = (summary?.guilds ?? []) as GuildLine[]
  const title = battleTitle({ summary: { guilds, sideNames: summary?.sideNames } }, lang)
  const url = new URL(request.url)
  const sides = sidesOf(data.sides)
  const side = pickSide(sides, url.searchParams.get('lado'))
  // the address the visitor used: request.url is the server's own (0.0.0.0:8080 behind the proxy)
  const lado = sideQuery(sides, side)
  const page = `${await siteOrigin()}${battlePath(id, guilds)}${lado}${lang === 'en' ? `${lado ? '&' : '?'}lang=en` : ''}`
  const doc = await cachedHtml(`ia|${lang}|${id}|${data.report_at}|${side?.key ?? ''}`, async () => {
    const read = await battleReport(id, side?.key, data)
    return read
      ? keepUnlessFallback(
          read,
          renderReportMarkdown(read.report, {
            title: side ? t('{title} (visão de {side})', { title, side: side.label }) : title,
            url: page,
            ...languageOptions(lang),
          }),
        )
      : null
  })
  if (!doc) return textResponse(t('O relatório desta batalha ainda está sendo preparado.'), 404)
  const download = url.searchParams.has('baixar')
  // a partial reading said atop it (outside the kept document: a join does not render it again)
  const changing = partialNotice(data, t)
  const body = gunzipSync(doc)
  return new Response(
    new Uint8Array(
      changing
        ? Buffer.concat([
            Buffer.from(`> ${changing}

`),
            body,
          ])
        : body,
    ),
    {
      headers: {
        'Content-Type': 'text/markdown; charset=utf-8',
        'Cache-Control': 'public, max-age=300',
        ...langVary(request),
        'Access-Control-Allow-Origin': '*',
        'X-Content-Type-Options': 'nosniff',
        ...(download
          ? {
              'Content-Disposition': `attachment; filename="albion-rage-${[slugify(title) || id.slice(0, 8), side?.key].filter(Boolean).join('-')}.md"`,
            }
          : {}),
      },
    },
  )
}
