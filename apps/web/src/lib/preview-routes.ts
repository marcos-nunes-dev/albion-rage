// A chat app's crawler at an address that answers readers with something heavy (a battle's report, an AI
// document, several battles' report): the link's preview alone (share.ts), from the battles' rows, never
// the thing behind it (megabytes read and built on the server's shared budget). The language is the
// link's own (?lang=): a crawler sends no cookie.

import 'server-only'
import { type Lang, parseLang } from '@ang/i18n'
import { battle, resolveBattleId } from './battles'
import { AREAS, type Area, type AreaSlug, isUuid } from './links'
import { multiPrefer } from './multi'
import { multiBattles, multiSide } from './multi-report'
import { battlePreview, multiPreview, previewArea, previewResponse, siteOrigin } from './share'
import { sideForLink } from './sides'
import { sessionPreview } from './site-preview'

const linkLang = (url: URL): Lang => parseLang(url.searchParams.get('lang')) ?? 'pt'
const missing = () => new Response('', { status: 404, headers: { 'Cache-Control': 'no-store' } })

/** A battle's report or AI document (?aba=, ?jogador=, ?lado= as the report reads them): the battle's preview there. */
export async function battleBotPreview(request: Request, ref: string): Promise<Response> {
  const url = new URL(request.url)
  const id = await resolveBattleId(ref)
  const found = id ? await battle(id) : null
  if (!found) return missing()
  const b = found.battle
  const aba = url.searchParams.get('aba')
  const player = url.searchParams.get('jogador')?.trim().slice(0, 40) || null
  const asked: Area = player ? { tab: 'jogadores', player } : { tab: aba && aba in AREAS ? (aba as AreaSlug) : null, player: null }
  const [area, origin] = await Promise.all([previewArea(b.id, asked), siteOrigin()])
  const side = sideForLink(b.sides ?? [], url.searchParams.get('lado'), area.player)
  return previewResponse(battlePreview(b, area, side, linkLang(url), origin))
}

/** Several battles' report or AI document: their preview. */
export async function multiBotPreview(request: Request): Promise<Response> {
  const url = new URL(request.url)
  const battles = await multiBattles(url.searchParams.get('ids') ?? '')
  const side = multiSide(battles, multiPrefer(url.searchParams.get('lado') ?? url.searchParams.get('guilda')))
  const preview = multiPreview(
    battles.map((b) => b.row),
    side,
    linkLang(url),
    await siteOrigin(),
  )
  return preview ? previewResponse(preview) : missing()
}

/** A sent fight's report (it may be password-protected): the session's preview, nothing of it read. */
export async function sessionBotPreview(request: Request, id: string): Promise<Response> {
  if (!isUuid(id)) return missing()
  return previewResponse(sessionPreview(id, linkLang(new URL(request.url)), await siteOrigin()))
}
