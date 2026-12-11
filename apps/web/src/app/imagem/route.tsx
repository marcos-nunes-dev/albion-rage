// The picture of the site's own pages' links (lib/site-preview.ts): the home (what a report has), the
// download page (the app, its version, what it does) and the battles' list (the latest fights confirmed by
// the killboard). Kept by what it shows: an address's extras never draw it again.

import { type Lang, LOCALE, parseLang, translator } from '@ang/i18n'
import { ImageResponse } from 'next/og'
import type { ReactNode } from 'react'
import { zoneLabel } from '../../components/visual'
import { appRelease } from '../../lib/app-release'
import { fmtDate, listBattles, listedTotal } from '../../lib/battles'
import { C, clip, keepImage, keptImage, OG_SIZE, OgFrame, pngResponse, Table } from '../../lib/og-card'
import { ogFonts } from '../../lib/og-fonts'
import { rateLimited, tooManyResponse } from '../../lib/rate-limit'
import { battleTitle } from '../../lib/share'
import { FEATURES, HOME_SECTIONS } from '../../lib/site-copy'
import { battlesCount, HOME_LINE, isSitePage } from '../../lib/site-preview'

export const runtime = 'nodejs'

/** The latest battles drawn on the list's picture: only those the killboard confirmed (a fake can wait there). */
const LATEST = 4

export async function GET(request: Request) {
  const url = new URL(request.url)
  const page = url.searchParams.get('pagina')
  const lang: Lang = parseLang(url.searchParams.get('lang')) ?? 'pt'
  const t = translator(lang)
  if (!isSitePage(page)) return new Response(t('Página não encontrada'), { status: 404 })
  const wait = rateLimited(request, 'image')
  if (wait) return tooManyResponse(t('Muitos pedidos seguidos: tente de novo em {n} s.', { n: wait }), wait)
  const fonts = ogFonts()

  let label: string | null
  let title: string
  let facts: string[]
  let body: ReactNode
  let key: string
  try {
    if (page === 'baixar') {
      const release = await appRelease()
      key = `site|baixar|${lang}|${release?.latest ?? ''}`
      const drawn = keptImage(key)
      if (drawn) return pngResponse(drawn)
      label = t('Download')
      title = `${t('Grave suas lutas.')} ${t('Entenda cada drop.')}`
      facts = [release ? `${t('Albion Rage para Windows')} v${release.latest}` : t('Albion Rage para Windows'), t('Windows 10 e 11')]
      body = <Tiles items={FEATURES.slice(0, 4)} t={t} />
    } else if (page === 'batalhas') {
      const [{ battles }, total] = await Promise.all([listBattles({ size: 12 }), listedTotal()])
      const latest = battles.filter((b) => b.confirmed).slice(0, LATEST)
      key = `site|batalhas|${lang}|${total ?? 0}|${latest.map((b) => `${b.id}@${b.version ?? ''}`).join(',')}`
      const drawn = keptImage(key)
      if (drawn) return pngResponse(drawn)
      label = t('Batalhas')
      title = battlesCount(total ?? 0, lang)
      facts = [t('conferidas no killboard oficial do Albion')]
      body = (
        <Table
          head={[t('Batalhas recentes'), t('Jogadores'), t('Mortes')]}
          rows={latest.map((b) => ({
            key: b.id,
            // the fight, and where it was beside it
            cells: [
              <span key="n" style={{ display: 'flex', gap: 14, alignItems: 'baseline' }}>
                <span style={{ display: 'flex' }}>{clip(battleTitle(b, lang), 28)}</span>
                <span style={{ display: 'flex', fontSize: 19, color: C.text3 }}>{clip(zoneLabel(b.cluster, lang), 24)}</span>
              </span>,
              b.summary.players.toLocaleString(LOCALE[lang]),
              b.summary.kills.toLocaleString(LOCALE[lang]),
            ],
            colors: [undefined, C.blue, C.bad],
          }))}
          foot={latest[0] ? t('última luta: {when}', { when: fmtDate(latest[0].startAt, lang) }) : null}
        />
      )
    } else {
      key = `site|inicio|${lang}`
      const drawn = keptImage(key)
      if (drawn) return pngResponse(drawn)
      label = null
      title = `${t('A análise de ZvZ')} ${t('feita pela sua guilda')}`
      facts = [t(HOME_LINE)]
      body = <Tiles items={HOME_SECTIONS.slice(0, 4).map((s): [string, string] => [s.title, s.lead])} t={t} />
    }
  } catch {
    // the database out: no picture (never one kept or cached with the error)
    return new Response(t('Tente de novo em instantes.'), { status: 503, headers: { 'Cache-Control': 'no-store' } })
  }

  const picture = new ImageResponse(
    <OgFrame label={label} title={title} facts={facts}>
      {body}
    </OgFrame>,
    { ...OG_SIZE, fonts: await fonts },
  )
  const png = Buffer.from(await picture.arrayBuffer())
  keepImage(key, png)
  return pngResponse(png)
}

type T = ReturnType<typeof translator>

/** A page's points, two by two: its name and its line. */
function Tiles({ items, t }: { items: [string, string][]; t: T }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, width: '100%' }}>
      {items.map(([name, line]) => (
        <div
          key={name}
          style={{ display: 'flex', flexDirection: 'column', width: 498, padding: '12px 18px', borderRadius: 12, background: C.bg }}
        >
          <span style={{ display: 'flex', fontSize: 24, fontWeight: 700, color: C.text }}>{t(name)}</span>
          <span style={{ display: 'flex', marginTop: 6, fontSize: 19, lineHeight: 1.3, color: C.text2 }}>{clip(t(line), 110)}</span>
        </div>
      ))}
    </div>
  )
}
