// The picture of the site's own pages' links (lib/site-preview.ts), as banners in the home's look
// (lib/og-banner.tsx): the home (you recording, the players around you, the guild's other recorders), the
// battles' list (the latest fights confirmed by the killboard) and the download page (the app recording,
// its fights to send). Kept by what it shows: an address's extras never draw it again.

import { type Lang, LOCALE, parseLang, translator } from '@ang/i18n'
import { ImageResponse } from 'next/og'
import type { ReactElement } from 'react'
import { zoneLabel } from '../../components/visual'
import { appRelease } from '../../lib/app-release'
import { listBattles, listedTotal } from '../../lib/battles'
import { DEFENSE, DROP, MULTI_FIGHTS } from '../../lib/home-demo'
import { AppPicture, Banner, BattlesPicture, NetPicture } from '../../lib/og-banner'
import { clip, keepImage, keptImage, OG_SIZE, pngResponse } from '../../lib/og-card'
import { ogFonts } from '../../lib/og-fonts'
import { rateLimited, tooManyResponse } from '../../lib/rate-limit'
import { battleTitle } from '../../lib/share'
import { BANNER_LOOK, battlesCount, isSitePage } from '../../lib/site-preview'

export const runtime = 'nodejs'

/** The latest battles drawn on the list's picture: only those the killboard confirmed (a fake can wait there). */
const LATEST = 4

/** The players' weapons on the home's picture: the home's own fight's (lib/home-demo.ts). */
const WEAPONS = [...new Set([...DROP.skills.map((s) => s.weaponId), ...DEFENSE.allies.map((a) => a.weaponId)])].filter(Boolean)

export async function GET(request: Request) {
  const url = new URL(request.url)
  const page = url.searchParams.get('pagina')
  const lang: Lang = parseLang(url.searchParams.get('lang')) ?? 'pt'
  const t = translator(lang)
  if (!isSitePage(page)) return new Response(t('Página não encontrada'), { status: 404 })
  const wait = rateLimited(request, 'image')
  if (wait) return tooManyResponse(t('Muitos pedidos seguidos: tente de novo em {n} s.', { n: wait }), wait)
  const fonts = ogFonts()

  let banner: ReactElement
  let key: string
  try {
    if (page === 'baixar') {
      const release = await appRelease()
      key = `${BANNER_LOOK}|site|baixar|${lang}|${release?.latest ?? ''}`
      const drawn = keptImage(key)
      if (drawn) return pngResponse(drawn)
      banner = (
        <Banner
          title={[t('Grave a próxima luta.'), t('O review sai sozinho.')]}
          line={t('Deixe aberto enquanto joga. Envie cada luta com um clique.')}
          chips={[t('Windows 10 e 11'), ...(release ? [`v${release.latest}`] : []), t('Código aberto')]}
        >
          <AppPicture
            recording={t('Gravando')}
            fights={MULTI_FIGHTS.map((f, i) => {
              const [when, where] = f.split(' · ')
              return { key: f, where: where ?? f, when: when ?? '', action: i === 0 ? t('Enviar') : t('Enviada'), sent: i > 0 }
            }).reverse()}
          />
        </Banner>
      )
    } else if (page === 'batalhas') {
      const [{ battles }, total] = await Promise.all([listBattles({ size: 12 }), listedTotal()])
      const latest = battles.filter((b) => b.confirmed).slice(0, LATEST)
      key = `${BANNER_LOOK}|site|batalhas|${lang}|${total ?? 0}|${latest.map((b) => `${b.id}@${b.version ?? ''}`).join(',')}`
      const drawn = keptImage(key)
      if (drawn) return pngResponse(drawn)
      banner = (
        <Banner
          title={[`${battlesCount(total ?? 0, lang)},`, t('lidas drop a drop.')]}
          line={t('Todas conferidas no killboard oficial do Albion. Abra qualquer uma e veja quem entrou no drop.')}
          chips={[t('Ver batalhas'), 'albionrage.com']}
        >
          <BattlesPicture
            title={t('Batalhas recentes')}
            count={(total ?? 0).toLocaleString(LOCALE[lang])}
            rows={latest.map((b) => ({
              key: b.id,
              name: clip(battleTitle(b, lang), 30),
              where: clip(zoneLabel(b.cluster, lang), 30),
              players: b.summary.players.toLocaleString(LOCALE[lang]),
              deaths: b.summary.kills.toLocaleString(LOCALE[lang]),
            }))}
          />
        </Banner>
      )
    } else {
      key = `${BANNER_LOOK}|site|inicio|${lang}`
      const drawn = keptImage(key)
      if (drawn) return pngResponse(drawn)
      banner = (
        <Banner
          title={[t('A ZvZ inteira,'), t('sem abrir um VOD.')]}
          line={t('Quem entrou no drop, quem atrasou, quem segurou o engage.')}
          chips={[t('Baixar para Windows'), t('Código aberto')]}
        >
          <NetPicture weapons={WEAPONS} you={t('você, gravando')} />
        </Banner>
      )
    }
  } catch {
    // the database out: no picture (never one kept or cached with the error)
    return new Response(t('Tente de novo em instantes.'), { status: 503, headers: { 'Cache-Control': 'no-store' } })
  }

  const picture = new ImageResponse(banner, { ...OG_SIZE, fonts: await fonts })
  const png = Buffer.from(await picture.arrayBuffer())
  keepImage(key, png)
  return pngResponse(png)
}
