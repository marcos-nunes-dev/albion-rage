// A sent fight's own report (the page of a session of an older app that crossed several fights, and the
// private view of a protected session, behind its password). Shown in a sandboxed frame. Kept rendered
// and compressed by the report's version, like a battle's: a session's report is tens of MB rendered
// whole, so an open session's page fetches its two heaviest tabs when opened (./aba). A protected one
// keeps everything inline: its frame can't send the password cookie to fetch them.

import { translator } from '@ang/i18n'
import { reportLang } from '../../../../lib/i18n'
import { sessionBotPreview } from '../../../../lib/preview-routes'
import { rateLimited, tooManyResponse } from '../../../../lib/rate-limit'
import { cachedHtml, cachedHtmlResponse, reportHtml, textResponse } from '../../../../lib/report-response'
import { isPreviewBot, siteOrigin } from '../../../../lib/share'
import { sessionAccess } from '../../../../lib/supabase'

export const runtime = 'nodejs'

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const lang = await reportLang(request)
  const t = translator(lang)
  // a chat app's crawler: the link's preview alone, on the previews' budget (lib/preview-routes.ts)
  const bot = isPreviewBot(request.headers.get('user-agent'))
  const wait = rateLimited(request, bot ? 'image' : 'report')
  if (wait) return tooManyResponse(t('Muitos pedidos seguidos: tente de novo em {n} s.', { n: wait }), wait)
  if (bot) return sessionBotPreview(request, id)
  // who may see it first: the cache is only reached by a reader the database let in
  const access = await sessionAccess(id)
  if (access.state === 'locked') return textResponse(t('Relatório protegido por senha.'), 403)
  if (access.state !== 'open') return textResponse(t('Relatório não encontrado.'), 404)
  // A protected report is read with the password cookie: a page elsewhere could fetch() it (same-site, the
  // cookie goes along) and read the body, which no CSP of this response guards. Only a navigation or a
  // frame gets it; a browser that sends no Sec-Fetch-Dest (old ones, tools) still does. The tabs (./aba)
  // and the AI document have no protected form: ./aba refuses a protected session, and sessions have no /ia.
  if (access.protected && !openedAsPage(request)) return textResponse(t('Relatório protegido por senha.'), 403)
  const site = !access.protected
  const page = await cachedHtml(`session|${lang}|${id}|${access.version}|${site ? 'site' : 'inline'}`, async () => {
    const report = await access.load()
    return report
      ? reportHtml(report, [], undefined, undefined, site ? { panelsUrl: `/sessoes/${id}/relatorio/aba` } : undefined, lang)
      : null
  })
  // made for the opaque origin of its frame (tabs fetched with cors, nothing saved as the site): opened in a
  // tab of its own, it keeps one
  return page ? cachedHtmlResponse(page, { origin: await siteOrigin(), sandbox: true }) : textResponse(t('Relatório não encontrado.'), 404)
}

/** Asked as a page to show (a tab, a frame), not read by a script; a request that doesn't say passes. */
function openedAsPage(request: Request): boolean {
  const dest = request.headers.get('sec-fetch-dest')
  return dest == null || dest === 'document' || dest === 'iframe'
}
