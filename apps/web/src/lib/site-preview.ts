// The site's own pages' link previews (the home, the download page, the battles' list, a sent fight's
// page): the same shape as a battle's (share.ts SharePreview), their picture drawn by app/imagem. Nothing
// from the address goes in them (a search, a session's id): a preview never says what a link's author typed.

import { BRAND } from '@ang/brand'
import { type Lang, LOCALE, translator } from '@ang/i18n'
import type { Metadata } from 'next'
import { appRelease } from './app-release'
import { listedTotal } from './battles'
import { PRIVACY, TERMS } from './legal'
import { previewLang, previewMetadata, type SharePreview, siteOrigin } from './share'

/** The site pages' banners' look (lib/og-banner.tsx): in their address and in every kept picture's key. */
export const BANNER_LOOK = 'b4'

/** The pages with a picture of their own (app/imagem?pagina=). */
export const SITE_PAGES = ['inicio', 'baixar', 'batalhas'] as const
export type SitePage = (typeof SITE_PAGES)[number]
export const isSitePage = (page: string | null): page is SitePage => SITE_PAGES.includes(page as SitePage)

/** What a site page's preview shows that changes: how many battles are listed, the app's version. */
export interface SiteData {
  total: number | null
  version: string | null
}

const PATH: Record<SitePage, string> = { inicio: '/', baixar: '/baixar', batalhas: '/batalhas' }

/** The home's and the download page's own lines (their pages show the same). */
export const HOME_LINE =
  'A guilda grava jogando. O Albion Rage junta tudo num relatório só: quem entrou no drop, quem atrasou, quem segurou o engage. Pronto em minutos, sem uma noite de VOD.'
export const DOWNLOAD_LINE =
  'Instale, entre com o Discord e deixe aberto enquanto joga. O app grava sozinho; você envia cada luta com um clique.'

/** The listed battles' count as the list writes it ("1.234 batalhas"). */
export function battlesCount(total: number, lang: Lang): string {
  const t = translator(lang)
  return `${total.toLocaleString(LOCALE[lang])} ${total === 1 ? t('batalha') : t('batalhas')}`
}

export function sitePreview(page: SitePage, data: SiteData, lang: Lang, origin: string): SharePreview {
  const t = translator(lang)
  const image = new URL(`${origin}/imagem`)
  image.searchParams.set('pagina', page)
  // the picture's look: a new one is a new address, so chat apps fetch it again
  image.searchParams.set('d', BANNER_LOOK)
  // what the picture shows changed: a new address, so chat apps fetch it again
  const v = page === 'baixar' ? data.version : page === 'batalhas' && data.total != null ? String(data.total) : null
  if (v) image.searchParams.set('v', v)
  if (lang === 'en') image.searchParams.set('lang', 'en')
  const url = `${origin}${PATH[page]}${lang === 'en' ? '?lang=en' : ''}`
  const base = { url, image: image.toString(), lang }
  if (page === 'baixar')
    return {
      ...base,
      title: t('Baixar o app'),
      description: `${t(DOWNLOAD_LINE)}${data.version ? ` ${t('Albion Rage para Windows')} v${data.version} · ${t('Windows 10 e 11')}.` : ''}`,
    }
  if (page === 'batalhas')
    return {
      ...base,
      title: t('Batalhas'),
      description: `${data.total != null ? `${battlesCount(data.total, lang)} ` : ''}${t('conferidas no killboard oficial do Albion')}.`,
    }
  return { ...base, title: `${BRAND.name}: ${t('A ZvZ inteira,')} ${t('sem abrir um VOD.')}`, description: t(HOME_LINE) }
}

/** What a page's preview needs, read from what the pages already keep (a minute): never fails a page. */
export async function siteData(page: SitePage): Promise<SiteData> {
  const [total, release] = await Promise.all([
    page === 'batalhas' ? listedTotal().catch(() => null) : null,
    page === 'baixar' ? appRelease() : null,
  ])
  return { total, version: release?.latest ?? null }
}

/** A site page's metadata: its preview, in the link's language (?lang=, previewLang). */
export async function siteMetadata(page: SitePage, asked?: string | string[]): Promise<Metadata> {
  const [origin, lang, data] = await Promise.all([siteOrigin(), previewLang(asked), siteData(page)])
  const preview = sitePreview(page, data, lang, origin)
  // the home's title is the brand's own (no "· Albion Rage" after it)
  return { ...previewMetadata(preview), ...(page === 'inicio' ? { title: { absolute: preview.title } } : {}) }
}

/**
 * A sent fight's page (/sessoes/<id>): nothing of the session (it may be password-protected, and the public
 * lists no sessions), the home's picture. One battle redirects to it, and the crawler follows to its preview.
 */
export function sessionPreview(id: string, lang: Lang, origin: string): SharePreview {
  const t = translator(lang)
  const home = sitePreview('inicio', { total: null, version: null }, lang, origin)
  return {
    ...home,
    title: t('Luta enviada'),
    description: t(HOME_LINE),
    url: `${origin}/sessoes/${id}${lang === 'en' ? '?lang=en' : ''}`,
  }
}

export async function sessionMetadata(id: string, asked?: string | string[]): Promise<Metadata> {
  const [origin, lang] = await Promise.all([siteOrigin(), previewLang(asked)])
  return { ...previewMetadata(sessionPreview(id, lang, origin)), robots: { index: false } }
}

/** The privacy and terms pages: their own title and lead, the home's picture (they had no preview at all). */
export type LegalPath = 'privacidade' | 'termos'

export function legalPreview(page: LegalPath, lang: Lang, origin: string): SharePreview {
  const doc = (page === 'privacidade' ? PRIVACY : TERMS)[lang]
  const home = sitePreview('inicio', { total: null, version: null }, lang, origin)
  return { ...home, title: doc.title, description: doc.lead, url: `${origin}/${page}${lang === 'en' ? '?lang=en' : ''}` }
}

export async function legalMetadata(page: LegalPath, asked?: string | string[]): Promise<Metadata> {
  const [origin, lang] = await Promise.all([siteOrigin(), previewLang(asked)])
  return previewMetadata(legalPreview(page, lang, origin))
}
