// The battle's report: every open session that recorded the fight, analyzed together. Several sides
// recorded: one report per side (?lado=<key>, sides.ts), the default side's without it.

import { ANALYSIS_VERSION, type GuildLine } from '@ang/analysis'
import { translator } from '@ang/i18n'
import { appRelease } from '../../../../lib/app-release'
import { resolveBattleId } from '../../../../lib/battles'
import { must } from '../../../../lib/db'
import { reportLang } from '../../../../lib/i18n'
import { battlePath, isProtected } from '../../../../lib/links'
import { battleBotPreview } from '../../../../lib/preview-routes'
import { rateLimited, tooManyResponse } from '../../../../lib/rate-limit'
import { cachedHtml, cachedHtmlResponse, keepUnlessFallback, reportHtml, textResponse } from '../../../../lib/report-response'
import { SEAL_CONFIRMED } from '../../../../lib/seal'
import { battleTitle, isPreviewBot, siteOrigin } from '../../../../lib/share'
import { pickSide, sideQuery, sidesOf } from '../../../../lib/sides'
import { siteFooter } from '../../../../lib/site-footer'
import { staleNotice } from '../../../../lib/stale'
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
  // what the page depends on, without the report itself: a rendered page of this version is reused
  const data = must(
    await publicClient()
      .from('battles')
      .select(
        'summary, verified_at, verify_at, report_at, has_report, report_stored, sides, report_version, report_error, created_at, dirty_since, attempts, parked_at',
      )
      .eq('id', id)
      .maybeSingle(),
    'Não foi possível ler a batalha',
  )
  if (!data?.has_report && !data?.report_stored) return textResponse(t('O relatório desta batalha ainda está sendo preparado.'), 404)
  // shown as the battle page itself: a way back to the list
  const seal = data.verified_at
    ? {
        ok: true,
        text: t('Confirmada no killboard'),
        title: t(SEAL_CONFIRMED),
      }
    : data.verify_at
      ? {
          ok: false,
          text: t('Ainda não confirmada'),
          title: t('O killboard oficial do Albion costuma levar horas para mostrar uma luta. Conferimos até ele confirmar.'),
        }
      : { ok: false, text: t('Não confirmada no killboard'), title: t('A luta não apareceu no killboard oficial do Albion.') }
  const sides = sidesOf(data.sides)
  const side = pickSide(sides, new URL(request.url).searchParams.get('lado'))
  const lado = sideQuery(sides, side)
  // the address bar follows the reader on the battle's friendly paths (…/jogadores, …/jogadores/Nome)
  const summary = data.summary as { guilds?: GuildLine[]; sideNames?: { ours: string[]; theirs: string[] } } | null
  const guilds = (summary?.guilds ?? []) as GuildLine[]
  const share = {
    base: battlePath(id, guilds),
    // the battle as a document for an AI (the "Perguntar a uma IA" menu), at the site's public address
    ai: `${await siteOrigin()}${battlePath(id, guilds)}/ia${lado}${lang === 'en' ? `${lado ? '&' : '?'}lang=en` : ''}`,
    title: isProtected(guilds)
      ? undefined
      : battleTitle({ summary: { guilds, sideNames: summary?.sideNames } }, lang) +
        (side ? t(' · visão de {side}', { side: side.label }) : ''),
  }
  // an older analysis, or a failed rebuild: said above the report
  const notice = staleNotice(data, ANALYSIS_VERSION, t) ?? undefined
  // the site's footer under it, as on every page (its app version: part of the page's key)
  const footer = siteFooter(lang, (await appRelease())?.latest ?? null)
  const page = await cachedHtml(
    `battle|${lang}|${id}|${data.report_at}|${side?.key ?? ''}|${seal.text}|${share.base}|${share.ai}|${notice ?? ''}|${footer.version ?? ''}`,
    async () => {
      const read = await battleReport(id, side?.key, data)
      return read
        ? keepUnlessFallback(
            read,
            reportHtml(
              read.report,
              [{ href: '/batalhas', label: t('Batalhas') }],
              seal,
              share,
              { panelsUrl: `/batalhas/${id}/relatorio/aba${lado}`, notice, footer },
              lang,
            ),
          )
        : null
    },
  )
  return page ? cachedHtmlResponse(page) : textResponse(t('O relatório desta batalha ainda está sendo preparado.'), 404)
}
