// The picture several battles' link shows when shared (Discord, WhatsApp, X…): how many fights, when and
// where, and the guilds that fought in them, added up from the battles' lines (lib/multi.ts multiTotals):
// never their reports (a crawler must not build a report of up to 20).

import { guildLabel, type Lang, parseLang, translator } from '@ang/i18n'
import { ImageResponse } from 'next/og'
import { multiPrefer, multiTotals } from '../../../../lib/multi'
import { multiBattles, multiKey, multiSide } from '../../../../lib/multi-report'
import { C, clip, keepImage, keptImage, OG_SIZE, OgFrame, pngResponse, Table } from '../../../../lib/og-card'
import { ogFonts } from '../../../../lib/og-fonts'
import { rateLimited, tooManyResponse } from '../../../../lib/rate-limit'
import { multiFacts, multiVersusLine } from '../../../../lib/share'

export const runtime = 'nodejs'

/** The guilds drawn (the main ones: multiTotals), the others counted under the table. */
const ROWS = 5

export async function GET(request: Request) {
  const fonts = ogFonts()
  const url = new URL(request.url)
  // the language in the address only (share.ts adds it for English), as a battle's picture
  const lang: Lang = parseLang(url.searchParams.get('lang')) ?? 'pt'
  const t = translator(lang)
  const wait = rateLimited(request, 'image')
  if (wait) return tooManyResponse(t('Muitos pedidos seguidos: tente de novo em {n} s.', { n: wait }), wait)
  const battles = await multiBattles(url.searchParams.get('ids') ?? '')
  if (!battles.length) return new Response(t('Nenhuma batalha nesta seleção'), { status: 404 })
  // a side these battles know, or none (never the address's own text)
  const side = multiSide(battles, multiPrefer(url.searchParams.get('lado') ?? url.searchParams.get('guilda')))

  // drawn before: the same battles and versions, side and language (?v= only busts the chat apps' caches)
  const key = `multi|${multiKey(battles, side)}|${lang}`
  const drawn = keptImage(key)
  if (drawn) return pngResponse(drawn)

  const m = multiTotals(
    battles.map((b) => b.row),
    side,
  )
  const shown = m.main.slice(0, ROWS)
  const more = m.guilds.length - shown.length
  const label = (name: string) => guildLabel(name, lang)
  // a side asked for: ours against the guild that weighed most against it; else the sides the battles were
  // fought between (as one battle's picture names them), or on lines from before them the guilds that weighed most
  const them = shown.find((g) => !g.ours)
  const title = m.side
    ? `${label(m.side)}${them ? ` × ${label(them.name)}` : ''}`
    : (multiVersusLine(m, lang) ??
      shown
        .slice(0, 3)
        .map((g) => label(g.name))
        .join(' · '))
  const picture = new ImageResponse(
    <OgFrame
      label={t('{n} lutas juntas', { n: m.count })}
      corner={
        m.side ? (
          <span style={{ display: 'flex', fontSize: 20, color: C.text2 }}>{t('Visão de {side}', { side: clip(label(m.side), 24) })}</span>
        ) : null
      }
      title={title || t('{n} lutas juntas', { n: m.count })}
      facts={multiFacts(m, lang)}
    >
      <Table
        head={[t('Guilda'), t('Maior grupo'), t('Lutas'), t('Abates'), t('Mortes')]}
        rows={shown.map((g) => ({
          key: g.name,
          // its biggest group in one fight (players never add up across fights); "3/5": a guild in fewer
          // fights is not read as one that held all of them; ours (the side asked for, its alliance) in gold
          cells: [clip(label(g.name), 24), g.maxPlayers, `${g.fights}/${m.count}`, g.kills, g.deaths],
          colors: [g.ours ? C.gold : undefined, C.text2, C.blue, C.good, C.bad],
        }))}
        foot={more > 0 ? t('+{n} guildas', { n: more }) : null}
      />
    </OgFrame>,
    { ...OG_SIZE, fonts: await fonts },
  )
  const png = Buffer.from(await picture.arrayBuffer())
  keepImage(key, png)
  return pngResponse(png)
}
