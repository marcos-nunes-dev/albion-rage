// The picture a battle's link shows when shared (Discord, WhatsApp, X…): the fight's header and the
// numbers of the part the link points at: the guilds (the battle), the top players (?aba=jogadores),
// one player (?jogador=Nome), the deaths and kills (eventos), the drops (drops), the comps (comps), the
// brawl (brawl). 1200 × 630, the size every chat app shows large.

import { fightClock, type PublicBattleSummary, ROLE_PLURAL, WEAPON_ROLES } from '@ang/analysis'
import { type Lang, localizeText, parseLang, translator } from '@ang/i18n'
import { ImageResponse } from 'next/og'
import type { ReactNode } from 'react'
import { zoneLabel } from '../../../../components/visual'
import { fmtDate, fmtDuration, resolveBattleId } from '../../../../lib/battles'
import { must } from '../../../../lib/db'
import { AREAS, type AreaSlug, versusOf } from '../../../../lib/links'
import { ogFonts } from '../../../../lib/og-fonts'
import { type OgDeath, type OgPlayer, type OgSummary, ogSummary } from '../../../../lib/og-summary'
import { rateLimited, tooManyResponse } from '../../../../lib/rate-limit'
import { pickSide, sidesOf } from '../../../../lib/sides'
import { type BattleReportRow, battleReport } from '../../../../lib/stored-reports'
import { publicClient } from '../../../../lib/supabase'

export const runtime = 'nodejs'

const C = {
  bg: '#0e1015',
  surface: '#181b22',
  line: '#2c3039',
  text: '#f3f4f6',
  text2: '#b0b3ba',
  text3: '#7d818b',
  primary: '#f5003d',
  good: '#2ee6d6',
  bad: '#ff5a3c',
  gold: '#f6c46a',
  blue: '#3ea6ff',
}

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

/**
 * The pictures drawn, by everything they show (battle, report version, killboard seal, area, side, player,
 * language): a link shared in a guild's Discord is previewed by every client that shows it, and each
 * drew the same picture again. The least recently used go past IMAGES_BYTES.
 */
const IMAGES_BYTES = 40 * 1024 * 1024
const images = new Map<string, Buffer>()
let imageBytes = 0
function keepImage(key: string, png: Buffer): void {
  const before = images.get(key)
  if (before) imageBytes -= before.length
  images.delete(key)
  images.set(key, png)
  imageBytes += png.length
  for (const [k, v] of images) {
    if (imageBytes <= IMAGES_BYTES) break
    images.delete(k)
    imageBytes -= v.length
  }
}

// previews are fetched once per link and version (?v=): cache them
const IMAGE_HEADERS = {
  'Content-Type': 'image/png',
  'Cache-Control': 'public, max-age=600, s-maxage=3600, stale-while-revalidate=86400',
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
  const tab = asked && asked in AREAS ? (asked as AreaSlug) : null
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
  const drawn = images.get(key)
  if (drawn) {
    images.delete(key)
    images.set(key, drawn)
    return new Response(new Uint8Array(drawn), { headers: IMAGE_HEADERS })
  }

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
  else if (tab === 'comps' && players.length) body = <Comps players={players} t={t} />
  else if (tab === 'brawl' && players.length) body = <Brawl players={players} t={t} lang={lang} />
  else body = <Guilds s={s} t={t} />

  const title = versusOf(s.guilds, s.sideNames) ?? t('Batalha')
  const facts = [
    side && og ? t('Visão de {side}', { side: side.label }) : null,
    zoneLabel(row.cluster, lang),
    fmtDate(row.start_at, lang),
    s.durationSeconds ? fmtDuration(s.durationSeconds) : null,
    t('{n} jogadores', { n: s.players }),
    t('{n} mortes na luta', { n: s.kills }),
  ].filter(Boolean)

  const picture = new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        background: C.bg,
        color: C.text,
        fontFamily: 'Inter',
        padding: '44px 56px',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <Logo />
          <span style={{ fontFamily: 'Saira', fontWeight: 700, fontSize: 22, letterSpacing: 4, color: C.text2 }}>ALBION RAGE</span>
          {label ? (
            <span
              style={{
                display: 'flex',
                marginLeft: 10,
                padding: '5px 14px',
                borderRadius: 999,
                border: `2px solid ${C.primary}`,
                color: C.text,
                fontSize: 20,
                fontWeight: 700,
              }}
            >
              {label}
            </span>
          ) : null}
        </div>
        <span style={{ display: 'flex', fontSize: 20, color: row.verified_at ? C.good : C.text3 }}>
          {row.verified_at ? t('✓ Confirmada no killboard') : t('Ainda não confirmada no killboard')}
        </span>
      </div>
      <div
        style={{
          display: 'flex',
          marginTop: 26,
          fontFamily: 'Saira',
          fontWeight: 700,
          fontSize: title.length > 34 ? 48 : 60,
          lineHeight: 1.05,
          maxWidth: 1088,
        }}
      >
        {clip(title, 52)}
      </div>
      <div style={{ display: 'flex', marginTop: 10, fontSize: 24, color: C.text2 }}>{facts.join('  ·  ')}</div>
      <div
        style={{
          display: 'flex',
          flex: 1,
          marginTop: 26,
          padding: '22px 30px',
          background: C.surface,
          borderRadius: 18,
          border: `1px solid ${C.line}`,
        }}
      >
        {body}
      </div>
    </div>,
    {
      width: 1200,
      height: 630,
      fonts: await fonts,
    },
  )
  const png = Buffer.from(await picture.arrayBuffer())
  if (complete) keepImage(key, png)
  return new Response(new Uint8Array(png), { headers: IMAGE_HEADERS })
}

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text)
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

function Logo() {
  return (
    <svg width="34" height="34" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill={C.primary} />
      <path d="M19.8 6.5 9.2 19.2h6.1l-3.1 6.3 10.6-12.7h-6.1Z" fill={C.bg} />
    </svg>
  )
}

/** A table: the first column wide, the others numbers on the right. */
function Table({ head, rows }: { head: string[]; rows: { key: string; cells: ReactNode[]; colors?: (string | undefined)[] }[] }) {
  // the name column takes the room left; the number columns are fixed (never an undefined style value:
  // the renderer fails on it)
  const column = (i: number) => (i === 0 ? { flex: 1, minWidth: 0 } : { width: 150, justifyContent: 'flex-end' as const })
  return (
    <div style={{ display: 'flex', flexDirection: 'column', width: '100%' }}>
      <div style={{ display: 'flex', fontSize: 17, fontWeight: 700, letterSpacing: 1.5, color: C.text3, paddingBottom: 10 }}>
        {head.map((h, i) => (
          <span key={h} style={{ display: 'flex', ...column(i) }}>
            {h.toUpperCase()}
          </span>
        ))}
      </div>
      {rows.map((r) => (
        <div
          key={r.key}
          style={{ display: 'flex', alignItems: 'center', fontSize: 27, padding: '6px 0', borderTop: `1px solid ${C.line}` }}
        >
          {r.cells.map((c, i) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: fixed columns
              key={i}
              style={{
                display: 'flex',
                ...column(i),
                color: r.colors?.[i] ?? C.text,
                fontWeight: i ? 700 : 500,
                overflow: 'hidden',
              }}
            >
              {typeof c === 'number' ? String(c) : c}
            </span>
          ))}
        </div>
      ))}
    </div>
  )
}

function Guilds({ s, t }: { s: PublicBattleSummary; t: T }) {
  return (
    <Table
      head={[t('Guilda'), t('Jogadores'), t('Abates'), t('Mortes')]}
      rows={s.guilds.slice(0, 6).map((g) => ({
        key: g.name,
        cells: [clip(g.name === '(sem guilda)' ? t('(sem guilda)') : g.name, 30), g.players, g.kills, g.deaths],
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
            <span style={{ display: 'flex', fontSize: 19, color: C.text3 }}>{clip(p.guild, 18)}</span>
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
          {clip(p.weapon ?? (p.weaponRole ? localizeText(lang, p.weaponRole) : ''), 22)}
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
function Comps({ players, t }: { players: OgPlayer[]; t: T }) {
  const guilds = new Map<string, Record<string, number>>()
  for (const p of players) {
    const g = guilds.get(p.guild || t('(sem guilda)')) ?? {}
    g[p.weaponRole ?? 'Dano'] = (g[p.weaponRole ?? 'Dano'] ?? 0) + 1
    g.total = (g.total ?? 0) + 1
    guilds.set(p.guild || t('(sem guilda)'), g)
  }
  const top = [...guilds].sort((a, b) => (b[1].total ?? 0) - (a[1].total ?? 0)).slice(0, 5)
  return (
    <Table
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
    const key = p.guild || t('(sem guilda)')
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
