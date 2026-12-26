// The picture a battle's link shows when shared (Discord, WhatsApp, X…): the fight's header and the
// numbers of the part the link points at: the guilds (the battle), the top players (?aba=jogadores),
// one player (?jogador=Nome), the deaths and kills (eventos), the drops (drops), the comps (comps), the
// brawl (brawl). 1200 × 630, the size every chat app shows large.

import { BATTLE_MOUNT, fightClock, NO_GUILD, type PublicBattleSummary, ROLE_PLURAL, WEAPON_ROLES } from '@ang/analysis'
import { guildLabel, type Lang, localizeText, parseLang, translator } from '@ang/i18n'
import { englishItem } from '@ang/report'
import { ImageResponse } from 'next/og'
import type { ReactNode } from 'react'
import { resolveBattleId } from '../../../../lib/battles'
import { must } from '../../../../lib/db'
import { englishNames } from '../../../../lib/game-names'
import { AREAS, type AreaSlug, isAreaSlug, isProtected } from '../../../../lib/links'
import { C, clip, keepImage, keptImage, OG_SIZE, OgFrame, pngResponse, Table } from '../../../../lib/og-card'
import { ogFonts } from '../../../../lib/og-fonts'
import { type OgDeath, type OgPlayer, type OgSummary, ogSummary } from '../../../../lib/og-summary'
import { rateLimited, tooManyResponse } from '../../../../lib/rate-limit'
import { battleFacts, battleTitle } from '../../../../lib/share'
import { pickSide, sidesOf } from '../../../../lib/sides'
import { type BattleReportRow, battleReport } from '../../../../lib/stored-reports'
import { publicClient } from '../../../../lib/supabase'

export const runtime = 'nodejs'

/** The areas drawn from the report itself (the others only need the battle's summary). */
const FROM_REPORT = (area: AreaSlug | 'player' | null) => area != null && area !== 'configuracao'

/**
 * What the preview draws of a fight's report (one side's reading, when several sides recorded), kept by
 * battle, version and side: a link pasted in a chat is previewed many times. Only that small summary is
 * kept (lib/og-summary.ts), never the parsed report (tens of MB each). A side's reading not there yet (the
 * default side's stood in) is not kept.
 */
const SUMMARIES_MAX = 50
const summaries = new Map<string, Promise<{ og: OgSummary; fallback: boolean } | null>>()
function summaryOf(id: string, lado: string | null, row: BattleReportRow): Promise<{ og: OgSummary; fallback: boolean } | null> {
  const key = `${id}|${row.report_at}|${lado ?? ''}`
  const kept = summaries.get(key)
  if (kept) {
    summaries.delete(key)
    summaries.set(key, kept)
    return kept
  }
  const job = battleReport(id, lado, row).then((r) => {
    const fight = r?.report.battles[0]
    if (!fight || r.fallback) drop()
    return fight ? { og: ogSummary(fight), fallback: r.fallback } : null
  })
  const drop = () => {
    if (summaries.get(key) === job) summaries.delete(key)
  }
  job.catch(drop)
  summaries.set(key, job)
  for (const k of summaries.keys()) if (summaries.size > SUMMARIES_MAX) summaries.delete(k)
  return job
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  // the fonts load while the battle is read (the first preview of a server fetches them)
  const fonts = ogFonts()
  const url = new URL(request.url)
  // the language in the address only (share.ts adds it for English): a preview is cached publicly and
  // fetched by crawlers, whose cookie or Accept-Language say nothing about the link's language
  const lang: Lang = parseLang(url.searchParams.get('lang')) ?? 'pt'
  const t = translator(lang)
  const wait = rateLimited(request, 'image')
  if (wait) return tooManyResponse(t('Muitos pedidos seguidos: tente de novo em {n} s.', { n: wait }), wait)
  const id = await resolveBattleId((await params).id)
  if (!id) return new Response(t('Batalha não encontrada.'), { status: 404 })
  const asked = url.searchParams.get('aba')
  const tab = isAreaSlug(asked) ? asked : null
  const playerName = url.searchParams.get('jogador')?.trim().slice(0, 40) || null
  const b = must(
    await publicClient()
      .from('battles')
      .select('cluster, start_at, summary, verified_at, report_at, report_stored, sides')
      .eq('id', id)
      .maybeSingle(),
    'Não foi possível ler a batalha',
  )
  if (!b) return new Response(t('Batalha não encontrada.'), { status: 404 })
  // several sides recorded: the picture says whose reading it shows ("ours" in it is that side)
  const side = pickSide(sidesOf(b.sides), url.searchParams.get('lado'))
  const read = FROM_REPORT(playerName ? 'player' : tab) ? await summaryOf(id, side?.key ?? null, b) : null
  const og = read?.og ?? null
  const row = b as {
    cluster: string | null
    start_at: string
    summary: (PublicBattleSummary & { sideNames?: { ours: string[]; theirs: string[] } }) | null
    verified_at: string | null
  }
  const s =
    row.summary ?? ({ guilds: [], players: 0, kills: 0, durationSeconds: 0, phases: 0 } as unknown as NonNullable<typeof row.summary>)
  const players = og?.players ?? []
  const player = playerName ? players.find((p) => p.name.toLowerCase() === playerName.toLowerCase()) : undefined

  // drawn before (same battle version, seal, area, side, player, language): the same picture
  const key = [id, b.report_at, row.verified_at ? 1 : 0, tab ?? '', side?.key ?? '', player?.name ?? '', og ? 1 : 0, lang].join('|')
  const drawn = keptImage(`battle|${key}`)
  if (drawn) return pngResponse(drawn)

  let label: string | null = tab ? t(AREAS[tab].label) : null
  let body: ReactNode
  // another side's reading standing in, or a player's weapon icon that did not come in time: drawn, not kept
  let complete = !read?.fallback
  if (player) {
    label = t('Jogador')
    const icon = await weaponIcon(player.weaponId)
    complete &&= !player.weaponId || !!icon
    body = <PlayerCard p={player} icon={icon} t={t} lang={lang} />
  } else if (tab === 'jogadores' && players.length) body = <TopPlayers players={players} t={t} lang={lang} />
  else if (tab === 'eventos' && og?.falls?.any) body = <Falls falls={og.falls} t={t} />
  else if (tab === 'drops' && og?.drops) body = <Drops drops={og.drops} t={t} lang={lang} />
  else if (tab === 'comps' && players.length) body = <Comps players={players} t={t} lang={lang} />
  else if (tab === 'brawl' && players.length) body = <Brawl players={players} t={t} lang={lang} />
  else body = <Guilds s={s} t={t} lang={lang} />
  // every recording password-protected: no guild or player anywhere (its line has none), as on its page
  if (isProtected(s.guilds)) {
    label = tab ? t(AREAS[tab].label) : null
    body = <Protected t={t} />
  }

  // the title and the facts of its link's preview (share.ts), the side's reading named as there
  const title = battleTitle({ summary: s }, lang)
  const facts = [
    side ? t('Visão de {side}', { side: side.label }) : null,
    ...battleFacts({ cluster: row.cluster, startAt: row.start_at, summary: s }, lang),
  ].filter((f): f is string => !!f)

  const picture = new ImageResponse(
    <OgFrame
      label={label}
      corner={
        <span style={{ display: 'flex', fontSize: 20, color: row.verified_at ? C.good : C.text3 }}>
          {row.verified_at ? t('✓ Confirmada no killboard') : t('Ainda não confirmada no killboard')}
        </span>
      }
      title={title}
      facts={facts}
    >
      {body}
    </OgFrame>,
    { ...OG_SIZE, fonts: await fonts },
  )
  const png = Buffer.from(await picture.arrayBuffer())
  if (complete) keepImage(`battle|${key}`, png)
  return pngResponse(png)
}

type T = ReturnType<typeof translator>
/** "12,3k" (Portuguese) / "12.3k" (English). */
const short = (n: number, lang: Lang = 'pt') =>
  n >= 1_000_000
    ? `${(n / 1_000_000).toFixed(1).replace('.', lang === 'en' ? '.' : ',')}M`
    : n >= 10_000
      ? `${Math.round(n / 1000)}k`
      : n >= 1000
        ? `${(n / 1000).toFixed(1).replace('.', lang === 'en' ? '.' : ',')}k`
        : String(Math.round(n))
/** "3:07" from the fight's start (analysis clock.ts, the AI document's). */
const clock = (ms: number) => fightClock(ms / 1000)

function Guilds({ s, t, lang }: { s: PublicBattleSummary; t: T; lang: Lang }) {
  return (
    <Table
      head={[t('Guilda'), t('Jogadores'), t('Abates'), t('Mortes')]}
      rows={s.guilds.slice(0, 6).map((g) => ({
        key: g.name,
        cells: [clip(guildLabel(g.name, lang), 30), g.players, g.kills, g.deaths],
        colors: [undefined, C.blue, C.good, C.bad],
      }))}
    />
  )
}

function TopPlayers({ players, t, lang }: { players: OgPlayer[]; t: T; lang: Lang }) {
  const top = [...players].sort((a, b) => b.metrics.damageToPlayers - a.metrics.damageToPlayers).slice(0, 6)
  return (
    <Table
      head={[t('Jogador · maior dano'), t('Dano'), t('Cura'), t('Abates'), t('Mortes')]}
      rows={top.map((p) => ({
        key: p.name,
        cells: [
          <span key="n" style={{ display: 'flex', gap: 12, alignItems: 'baseline' }}>
            <span style={{ display: 'flex' }}>{clip(p.name, 18)}</span>
            <span style={{ display: 'flex', fontSize: 19, color: C.text3 }}>{clip(guildLabel(p.guild || NO_GUILD, lang), 18)}</span>
          </span>,
          short(p.metrics.damageToPlayers, lang),
          short(p.metrics.healing, lang),
          p.metrics.kills,
          p.metrics.deaths,
        ],
        colors: [undefined, C.gold, C.good, C.good, C.bad],
      }))}
    />
  )
}

/**
 * The weapon's icon from the game's render service, embedded: the renderer would wait for it as long
 * as it takes (15 s seen), and chat apps give up on a slow preview. Without it in time, no icon.
 */
function weaponIcon(weaponId: string | null | undefined): Promise<string | null> {
  if (!weaponId) return Promise.resolve(null)
  let icon = icons.get(weaponId)
  if (!icon) {
    icon = fetch(`https://render.albiononline.com/v1/item/${encodeURIComponent(weaponId)}.png?size=160`, {
      signal: AbortSignal.timeout(4_000),
    })
      .then(async (res) => (res.ok ? `data:image/png;base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}` : null))
      .catch(() => null)
    // a miss (slow or down) is tried again on a later preview
    void icon.then((found) => {
      if (!found) icons.delete(weaponId)
    })
    if (icons.size > 500) icons.clear()
    icons.set(weaponId, icon)
  }
  return icon
}
/** Icons already fetched, by weapon (the same weapons show up in preview after preview). */
const icons = new Map<string, Promise<string | null>>()

function PlayerCard({ p, icon, t, lang }: { p: OgPlayer; icon: string | null; t: T; lang: Lang }) {
  const m = p.metrics
  const tiles: [string, string, string][] = [
    [t('Dano causado'), short(m.damageToPlayers, lang), C.gold],
    [t('Cura'), short(m.healing, lang), C.good],
    [t('Dano recebido'), short(m.damageFromOpponents, lang), C.text],
    [t('Abates'), String(m.kills), C.good],
    [t('Mortes'), String(m.deaths), C.bad],
    [t('CC aplicado'), `${Math.round(m.ccTotalSeconds)} s`, C.blue],
  ]
  return (
    <div style={{ display: 'flex', width: '100%', gap: 34, alignItems: 'center' }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 230 }}>
        {icon ? (
          // biome-ignore lint/performance/noImgElement: drawn into a PNG, not a page
          <img src={icon} width={170} height={170} alt="" />
        ) : (
          <div style={{ display: 'flex', width: 170, height: 170, borderRadius: 20, background: C.bg }} />
        )}
        <span style={{ display: 'flex', marginTop: 6, fontSize: 20, color: C.text2 }}>
          {clip(
            (p.weapon && lang === 'en' && p.weaponId ? (englishItem(p.weaponId, englishNames().items) ?? p.weapon) : p.weapon) ??
              (p.weaponRole ? localizeText(lang, p.weaponRole) : ''),
            22,
          )}
        </span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
        <span style={{ display: 'flex', fontFamily: 'Saira', fontWeight: 700, fontSize: 50, lineHeight: 1 }}>{clip(p.name, 22)}</span>
        <span style={{ display: 'flex', marginTop: 8, fontSize: 24, color: C.text2 }}>
          {[p.guild, p.alliance && `[${p.alliance}]`, p.weaponRole && localizeText(lang, p.weaponRole)].filter(Boolean).join('  ·  ')}
        </span>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, marginTop: 20 }}>
          {tiles.map(([k, v, color]) => (
            <div
              key={k}
              style={{ display: 'flex', flexDirection: 'column', width: 236, padding: '10px 16px', borderRadius: 12, background: C.bg }}
            >
              <span style={{ display: 'flex', fontSize: 17, color: C.text3 }}>{k}</span>
              <span style={{ display: 'flex', fontSize: 34, fontWeight: 700, color }}>{v}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function Falls({ falls, t }: { falls: NonNullable<OgSummary['falls']>; t: T }) {
  const { ourKills, ourDeaths, side } = falls
  const recent: OgDeath[] = falls.first
  return (
    <div style={{ display: 'flex', width: '100%', gap: 36 }}>
      <div style={{ display: 'flex', flexDirection: 'column', width: 250, gap: 14, justifyContent: 'center' }}>
        <Big label={side ? `${t('Abates')} · ${clip(side, 14)}` : t('Abates')} value={ourKills} color={C.good} />
        <Big label={side ? `${t('Mortes')} · ${clip(side, 14)}` : t('Mortes')} value={ourDeaths} color={C.bad} />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
        <span style={{ display: 'flex', fontSize: 17, fontWeight: 700, letterSpacing: 1.5, color: C.text3, paddingBottom: 8 }}>
          {t('AS PRIMEIRAS MORTES')}
        </span>
        {recent.map((f) => (
          <div
            key={`${f.victim}-${f.offsetMs}`}
            style={{ display: 'flex', alignItems: 'baseline', gap: 14, fontSize: 24, padding: '6px 0', borderTop: `1px solid ${C.line}` }}
          >
            <span style={{ display: 'flex', width: 70, color: C.text3, fontSize: 20 }}>{clock(f.offsetMs)}</span>
            <span style={{ display: 'flex', color: f.ours ? C.bad : C.good, fontWeight: 700 }}>{clip(f.victim, 18)}</span>
            <span style={{ display: 'flex', color: C.text3, fontSize: 19 }}>{clip(f.victimGuild, 16)}</span>
            {f.by ? (
              <span style={{ display: 'flex', color: C.text2, fontSize: 21 }}>{t('por {name}', { name: clip(f.by, 18) })}</span>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  )
}

function Big({ label, value, color }: { label: string; value: ReactNode; color: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, padding: '12px 18px', borderRadius: 12, background: C.bg }}>
      <span style={{ display: 'flex', fontSize: 18, color: C.text3 }}>{label}</span>
      <span style={{ display: 'flex', fontSize: 52, fontWeight: 700, color, lineHeight: 1.1 }}>{value}</span>
    </div>
  )
}

function Drops({ drops, t, lang }: { drops: NonNullable<OgSummary['drops']>; t: T; lang: Lang }) {
  const { side, attacks, good, graded, kills, brawl } = drops
  // a brawl grades no drop: its number is the pressure, as on the page (analysis totals.ts pressureOf)
  const lead: [string, ReactNode, string] =
    brawl !== undefined
      ? [
          t('Dano × cura deles'),
          brawl?.healedBack
            ? `${(brawl.dealt / brawl.healedBack).toLocaleString(lang === 'en' ? 'en-US' : 'pt-BR', { maximumFractionDigits: 1 })}×`
            : '—',
          brawl?.healedBack && brawl.dealt >= brawl.healedBack ? C.good : C.gold,
        ]
      : [t('Acerto nos drops'), graded ? `${Math.round((good / graded) * 100)}%` : '—', C.gold]
  const tiles: [string, ReactNode, string][] = [
    [side ? `${t('Drops')} · ${clip(side, 16)}` : t('Drops'), attacks, C.text],
    lead,
    [t('Abates até 5 s depois'), kills, C.good],
    [t('Defesas'), drops.defenses, C.blue],
    [t('Contra-drops'), drops.counters, C.text],
    [t('Trocas'), drops.trades, C.text],
  ]
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, width: '100%', justifyContent: 'center' }}>
      {[tiles.slice(0, 3), tiles.slice(3)].map((line) => (
        <div key={line[0]?.[0]} style={{ display: 'flex', gap: 16 }}>
          {line.map(([k, v, color]) => (
            <Big key={k} label={k} value={v} color={color} />
          ))}
        </div>
      ))}
    </div>
  )
}

/** Per guild (the biggest four): how many of each weapon role. */
function Comps({ players, t, lang }: { players: OgPlayer[]; t: T; lang: Lang }) {
  const guilds = new Map<string, Record<string, number>>()
  for (const p of players) {
    const name = guildLabel(p.guild || NO_GUILD, lang)
    const g = guilds.get(name) ?? {}
    g[p.weaponRole ?? 'Dano'] = (g[p.weaponRole ?? 'Dano'] ?? 0) + 1
    g.total = (g.total ?? 0) + 1
    guilds.set(name, g)
  }
  const top = [...guilds].sort((a, b) => (b[1].total ?? 0) - (a[1].total ?? 0)).slice(0, 5)
  // a battle mount's rider is in no weapon role (analysis weapon-roles.ts BATTLE_MOUNT): counted under the table
  const riders = top.reduce((n, [, g]) => n + (g[BATTLE_MOUNT] ?? 0), 0)
  return (
    <Table
      foot={riders ? `${t(BATTLE_MOUNT)}: ${riders}` : null}
      head={[t('Guilda'), ...WEAPON_ROLES.map((r) => t(ROLE_PLURAL[r]))]}
      rows={top.map(([name, g]) => ({
        key: name,
        // a weapon nobody saw is in no role
        cells: [clip(name, 26), ...WEAPON_ROLES.map((r) => g[r] ?? 0)],
        colors: [undefined, C.blue, C.gold, C.good, C.bad],
      }))}
    />
  )
}

/** Per guild (the biggest five): damage dealt, healing, damage taken. */
function Brawl({ players, t, lang }: { players: OgPlayer[]; t: T; lang: Lang }) {
  const guilds = new Map<string, { n: number; dmg: number; heal: number; taken: number }>()
  for (const p of players) {
    const key = guildLabel(p.guild || NO_GUILD, lang)
    const g = guilds.get(key) ?? { n: 0, dmg: 0, heal: 0, taken: 0 }
    g.n++
    g.dmg += p.metrics.damageToPlayers
    g.heal += p.metrics.healing
    g.taken += p.metrics.damageFromOpponents
    guilds.set(key, g)
  }
  const top = [...guilds].sort((a, b) => b[1].n - a[1].n).slice(0, 5)
  return (
    <Table
      head={[t('Guilda'), t('Dano'), t('Cura'), t('Recebido')]}
      rows={top.map(([name, g]) => ({
        key: name,
        cells: [clip(name, 28), short(g.dmg, lang), short(g.heal, lang), short(g.taken, lang)],
        colors: [undefined, C.gold, C.good, C.bad],
      }))}
    />
  )
}

/** A protected battle: what its page says too, no table of guilds it has none of. */
function Protected({ t }: { t: T }) {
  return (
    <div style={{ display: 'flex', flex: 1, alignItems: 'center', justifyContent: 'center', fontSize: 30, color: C.text2 }}>
      {t('Sessões protegidas por senha')}
    </div>
  )
}
