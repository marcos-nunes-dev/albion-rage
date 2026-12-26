// What a link shows when shared (Discord, WhatsApp, X…): a title, a line, and a picture. A battle's: the
// part of the fight the link points at (batalhas/[id]/imagem draws it); several battles': their fights
// added up (batalhas/multi/imagem). One shape (SharePreview) for the page's metadata and for the bare page
// the report's address answers a crawler with.

import { NO_GUILD } from '@ang/analysis'
import { BRAND } from '@ang/brand'
import { guildLabel, type Lang, LOCALE, parseLang, t, translator } from '@ang/i18n'
import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { zoneLabel } from '../components/visual'
import { type BattleRow, fmtDate, fmtDay, fmtDuration, fmtNumber, fmtTime, knownPlayer } from './battles'
import { getLang } from './i18n'
import { AREAS, type Area, type AreaSlug, areaPath, battlePath, isProtected, versusOf } from './links'
import { multiPath, multiTotals } from './multi'
import { originFrom } from './origin'
import { isPreviewBot } from './preview-bots'
import { type BattleSide, sideQuery } from './sides'

export async function siteOrigin(): Promise<string> {
  const h = await headers()
  return originFrom(h.get('x-forwarded-host'), h.get('host'), h.get('x-forwarded-proto'))
}

/** "STEELBOUND × FINAL ASCENT" (each side's name, links.ts versusOf), or a neutral name. */
/** What a battle's title reads: its guilds and its sides' names. */
type TitleLine = { summary: Pick<BattleRow['summary'], 'guilds' | 'sideNames'> }

export function versus(b: TitleLine, lang: Lang = 'pt'): string {
  const named = versusOf(b.summary.guilds, b.summary.sideNames)
  return named ? named.replaceAll(NO_GUILD, guildLabel(NO_GUILD, lang)) : t(lang, 'Batalha')
}

/** A battle's title in its previews: its sides, or that it is protected. */
export const battleTitle = (b: TitleLine, lang: Lang) => (isProtected(b.summary.guilds) ? t(lang, 'Batalha protegida') : versus(b, lang))

/** A count as the site writes it, zero included ("0 mortes", not "—"). */
const count = (n: number, lang: Lang) => (n || 0).toLocaleString(LOCALE[lang])

/** A battle's facts in its previews (the page's metadata, the crawler's page, the picture): where, when, how long, how many. */
export function battleFacts(b: Pick<BattleRow, 'cluster' | 'startAt' | 'summary'>, lang: Lang): string[] {
  const tr = translator(lang)
  const s = b.summary
  return [
    zoneLabel(b.cluster, lang),
    fmtDate(b.startAt, lang),
    s.durationSeconds ? fmtDuration(s.durationSeconds) : null,
    tr('{n} jogadores', { n: count(s.players, lang) }),
    tr('{n} mortes na luta', { n: count(s.kills, lang) }),
  ].filter((f): f is string => !!f)
}

/** A tab's line in its link's preview (every tab of the report's REPORT_TABS has one: typed by its address). */
const AREA_LINE: Record<AreaSlug, string> = {
  brawl: 'Brawl: dano contra a cura deles, foco e presença de cada lado.',
  drops: 'Os drops e as defesas, um a um: quem acertou, quem atrasou, o que caiu.',
  jogadores: 'Cada jogador da luta: dano, cura, abates, mortes e a luta de cada um.',
  comps: 'As comps e a build de cada jogador, guilda por guilda.',
  eventos: 'Cada morte e cada abate da luta, com onde aconteceu.',
  configuracao: 'Como a luta foi lida: o estilo de cada guilda e de cada jogador.',
}

/**
 * A battle's preview, for the part of it the link points at. `area.player` must be one of the battle's own
 * players (knownPlayer): a name typed in the address never reaches a preview. `side`: the side whose reading
 * the link opens, when several sides recorded (named in the preview and its picture alike).
 */
export function battlePreview(b: BattleRow, area: Area, side: BattleSide | null, lang: Lang, origin: string): SharePreview {
  const tr = translator(lang)
  const s = b.summary
  const sides = b.sides ?? []
  const fight = `${battleTitle(b, lang)}${side ? tr(' · visão de {side}', { side: side.label }) : ''}`
  const title = area.player ? `${area.player} · ${fight}` : area.tab ? `${tr(AREAS[area.tab].label)} · ${fight}` : fight
  const facts = `${battleFacts(b, lang).join(' · ')}.`
  const description = area.player
    ? `${tr('A luta de {player} em {fight}: números, skills, o que trabalhar e o loot.', { player: area.player, fight })} ${facts}`
    : area.tab
      ? `${tr(AREA_LINE[area.tab])} ${facts}`
      : isProtected(s.guilds)
        ? facts
        : `${s.guilds
            .slice(0, 4)
            .map((g) => guildLabel(g.name, lang))
            .join(', ')}. ${facts}`
  const path = `${battlePath(b.id, s.guilds)}${areaPath(area)}${sideQuery(sides, side)}`
  const image = new URL(`${origin}${battlePath(b.id, s.guilds)}/imagem`)
  if (area.tab) image.searchParams.set('aba', area.tab)
  if (area.player) image.searchParams.set('jogador', area.player)
  if (side && side.key !== sides[0]?.key) image.searchParams.set('lado', side.key)
  if (b.version) image.searchParams.set('v', b.version)
  // crawlers send no cookie: the preview's language goes in its address
  if (lang === 'en') image.searchParams.set('lang', 'en')
  return {
    title,
    description,
    url: `${origin}${path}${lang === 'en' ? `${path.includes('?') ? '&' : '?'}lang=en` : ''}`,
    image: image.toString(),
    lang,
  }
}

/** The part of a battle a preview shows: a player's only when they fought in it (knownPlayer), else the players' tab. */
export async function previewArea(id: string, area: Area): Promise<Area> {
  if (!area.player) return area
  return (await knownPlayer(id, area.player)) ? area : { tab: 'jogadores', player: null }
}

/** A battle page's metadata (its preview, in the link's language: previewLang). */
export async function battleMetadata(b: BattleRow, area: Area, side: BattleSide | null = null, lang?: Lang): Promise<Metadata> {
  const [origin, reader] = await Promise.all([siteOrigin(), lang ?? getLang()])
  return previewMetadata(battlePreview(b, area, side, reader, origin))
}

/** What a shared link shows: its title, its line, its address and its picture (1200 × 630). */
export interface SharePreview {
  title: string
  description: string
  url: string
  image: string | null
  lang: Lang
}

export function previewMetadata(p: SharePreview): Metadata {
  const images = p.image ? [{ url: p.image, width: 1200, height: 630, alt: p.title }] : []
  return {
    title: p.title,
    description: p.description,
    alternates: { canonical: p.url },
    openGraph: {
      type: 'website',
      siteName: BRAND.name,
      url: p.url,
      title: p.title,
      description: p.description,
      images,
      locale: p.lang === 'en' ? 'en_US' : 'pt_BR',
    },
    twitter: {
      card: p.image ? 'summary_large_image' : 'summary',
      title: p.title,
      description: p.description,
      images: images.map((i) => i.url),
    },
  }
}

/**
 * Several battles' preview (their lines only: no report is read, a crawler must never build one). Their
 * numbers are multiTotals', as on their page; `side`: a side these battles know (multiSide), named as they
 * spell it, never as the address does. null without a battle.
 */
export function multiPreview(battles: BattleRow[], side: string | null, lang: Lang, origin: string): SharePreview | null {
  if (!battles.length) return null
  const t = translator(lang)
  const ids = battles.map((b) => b.id)
  const m = multiTotals(battles, side)
  const names = m.main.slice(0, 4).map((g) => guildLabel(g.name, lang))
  // the sides they were fought between, as one battle's title names them; a line from before them: its guilds
  const sides = multiVersusLine(m, lang)
  const title = m.side
    ? t('{n} lutas juntas, do lado de {guild}', { n: m.count, guild: guildLabel(m.side, lang) })
    : `${t('{n} lutas juntas', { n: m.count })}${sides ? `: ${sides}` : names.length ? `: ${names.slice(0, 3).join(', ')}` : ''}`
  const description = `${names.length ? `${names.join(', ')}. ` : ''}${multiFacts(m, lang).join(' · ')}.`
  const image = new URL(`${origin}${multiPath(ids, '/imagem', side)}`)
  // the battles' versions: a fight analyzed again (or a report ready) is a new picture for the chat apps
  image.searchParams.set('v', versionsHash(battles))
  // crawlers send no cookie: the preview's language goes in its address (the picture's and the page's)
  if (lang === 'en') image.searchParams.set('lang', 'en')
  const path = multiPath(ids, '', side)
  return { title, description, url: `${origin}${path}${lang === 'en' ? '&lang=en' : ''}`, image: image.toString(), lang }
}

/** "TIMBA × MUDOS, ALIADOS": the sides several battles were fought between (multiTotals' versus), or null. */
export function multiVersusLine(m: Pick<ReturnType<typeof multiTotals>, 'versus'>, lang: Lang): string | null {
  if (!m.versus) return null
  const side = (names: string[]) => names.map((n) => guildLabel(n, lang)).join(', ')
  return `${side(m.versus.ours)} × ${side(m.versus.theirs)}`
}

/**
 * The line of several battles' facts (their preview and their picture): when (one evening: a span of hours),
 * where (up to three maps named), the deaths in them and the time spent fighting.
 */
export function multiFacts(m: ReturnType<typeof multiTotals>, lang: Lang): string[] {
  const t = translator(lang)
  const when =
    m.first && m.last && m.last !== m.first
      ? `${fmtDate(m.first, lang)} → ${fmtDay(m.first, lang) === fmtDay(m.last, lang) ? fmtTime(m.last, lang) : fmtDate(m.last, lang)}`
      : m.first
        ? fmtDate(m.first, lang)
        : null
  // up to three maps named; more: two, then how many others (always two or more)
  const named = m.clusters.length > 3 ? 2 : 3
  const maps = m.clusters.slice(0, named).map((c) => zoneLabel(c, lang))
  if (m.clusters.length > named) maps.push(t('+{n} mapas', { n: m.clusters.length - named }))
  return [
    when,
    maps.join(', ') || null,
    t('{n} mortes nas lutas', { n: fmtNumber(m.kills, lang) }),
    m.seconds ? t('{time} de luta', { time: fmtDuration(m.seconds) }) : null,
  ].filter((f): f is string => !!f)
}

/** A short hash of the battles' versions (each changes when its numbers or report do). */
function versionsHash(battles: BattleRow[]): string {
  let h = 0
  for (const c of battles.map((b) => `${b.id}@${b.version ?? ''}`).join(',')) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0
  return (h >>> 0).toString(36)
}

/** Several battles' page metadata: one battle is that battle's own. */
export async function multiMetadata(battles: BattleRow[], side: string | null, asked?: string | string[]): Promise<Metadata> {
  const [origin, lang] = await Promise.all([siteOrigin(), previewLang(asked)])
  const t = translator(lang)
  const [only] = battles
  // one battle: its own preview (its default side's: a several-battles side is a guild, a battle's a side)
  if (battles.length === 1 && only)
    return { ...(await battleMetadata(only, { tab: null, player: null }, null, lang)), robots: { index: false } }
  const preview = multiPreview(battles, side, lang, origin)
  return preview
    ? { ...previewMetadata(preview), robots: { index: false } }
    : { title: t('Relatório de várias lutas'), robots: { index: false } }
}

/**
 * A crawler fetching a link preview (Discord, WhatsApp, X…): answered with the preview alone, never with the
 * page behind it (a report, an AI document: megabytes built on the server's shared budget).
 */
export { isPreviewBot }

/** The language of a link's preview: the link's own (?lang=), else the reader's; a crawler has none: Portuguese. */
export async function previewLang(asked?: string | string[] | null): Promise<Lang> {
  const named = parseLang(Array.isArray(asked) ? asked[0] : asked)
  if (named) return named
  return isPreviewBot((await headers()).get('user-agent')) ? 'pt' : getLang()
}

/** A crawler's answer from a route that answers readers with something else (never kept for them). */
export const previewResponse = (p: SharePreview) =>
  new Response(previewHtml(p), {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-store',
      Vary: 'User-Agent',
      'X-Content-Type-Options': 'nosniff',
    },
  })

const attr = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/'/g, '&#39;')

/** The bare page a crawler gets: the preview's tags and nothing else. */
export function previewHtml(p: SharePreview): string {
  const og: [string, string][] = [
    ['og:type', 'website'],
    ['og:site_name', BRAND.name],
    ['og:url', p.url],
    ['og:title', p.title],
    ['og:description', p.description],
    ['og:locale', p.lang === 'en' ? 'en_US' : 'pt_BR'],
  ]
  if (p.image) og.push(['og:image', p.image], ['og:image:width', '1200'], ['og:image:height', '630'], ['og:image:alt', p.title])
  const twitter: [string, string][] = [
    ['twitter:card', p.image ? 'summary_large_image' : 'summary'],
    ['twitter:title', p.title],
    ['twitter:description', p.description],
  ]
  if (p.image) twitter.push(['twitter:image', p.image])
  return `<!doctype html>
<html lang="${p.lang === 'en' ? 'en' : 'pt-BR'}">
<head>
<meta charset="utf-8">
<title>${attr(p.title)} · ${BRAND.name}</title>
<meta name="description" content="${attr(p.description)}">
<meta name="robots" content="noindex">
<link rel="canonical" href="${attr(p.url)}">
${og.map(([k, v]) => `<meta property="${k}" content="${attr(v)}">`).join('\n')}
${twitter.map(([k, v]) => `<meta name="${k}" content="${attr(v)}">`).join('\n')}
</head>
<body><a href="${attr(p.url)}">${attr(p.title)}</a></body>
</html>`
}
