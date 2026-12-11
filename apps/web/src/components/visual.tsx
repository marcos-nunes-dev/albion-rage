// The listing's pieces: a zone's map thumbnail, one battle row, the day groups.

import { guildLabel, type Lang, t } from '@ang/i18n'
import Link from 'next/link'
import type { CSSProperties } from 'react'
import { type BattleRow, type BattleSort, dayLabel, fmtAgo, fmtDuration, fmtNumber, fmtTime } from '../lib/battles'
import { battlePath, isProtected } from '../lib/links'
import { hasMinimap, zoneName } from '../lib/zones'
import { PickDay, PickRow } from './multi-pick'
import { STAT_TIPS, Tip } from './tip'

/** The zone's map turned 45° like the game camera; a plain tile when there is none. */
export function ZoneMap({ cluster, size = 44 }: { cluster: string | null; size?: number }) {
  return (
    <span className="zmap" style={{ ['--s' as string]: `${size}px` } as CSSProperties}>
      {hasMinimap(cluster) ? (
        // biome-ignore lint/performance/noImgElement: a small static map, served by the site itself
        <img src={`/mapas/${cluster}`} alt="" loading="lazy" />
      ) : null}
    </span>
  )
}

/** The searched player's weapon in a battle, where the map would be. */
export function WeaponIcon({ id, size = 44, lang = 'pt' }: { id: string; size?: number; lang?: Lang }) {
  return (
    <span className="zmap zweapon" style={{ ['--s' as string]: `${size}px` } as CSSProperties} title={t(lang, 'Arma do jogador buscado')}>
      {/* biome-ignore lint/performance/noImgElement: the game's own render service, a small icon */}
      <img src={`https://render.albiononline.com/v1/item/${encodeURIComponent(id)}.png?size=${size * 2}`} alt="" loading="lazy" />
    </span>
  )
}

export const zoneLabel = (cluster: string | null, lang: Lang = 'pt') =>
  zoneName(cluster) ?? (cluster ? t(lang, 'Mapa {id}', { id: cluster }) : t(lang, 'Mapa desconhecido'))

/** Up to two letters for a guild's avatar: "Clap in Down" -> "CD", "SLICED" -> "SL". */
function initials(name: string): string {
  const words = name
    .replace(/[^\p{L}\p{N} ]/gu, '')
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 2 || /^\p{Lu}/u.test(w))
  if (words.length > 2 && words.every((w) => w.length === 1)) return words.join('').slice(0, 2).toUpperCase()
  const letters = words.length > 1 ? `${words[0]?.[0] ?? ''}${words[words.length - 1]?.[0] ?? ''}` : name.replace(/\s/g, '').slice(0, 2)
  return letters.toUpperCase()
}

/** One battle in the listing: map, where and when, the guilds, the numbers. */
export function BattleItem({
  b,
  index = 0,
  clock = false,
  when,
  pickable = false,
  lang = 'pt',
}: {
  b: BattleRow
  index?: number
  /** The time of day instead of "3 h ago" (under a day's title). */
  clock?: boolean
  /** Its own moment instead (a list of several days: date and time). */
  when?: string
  /** A check over the row while picking battles to read together (multi-pick.tsx). */
  pickable?: boolean
  lang?: Lang
}) {
  const guilds = b.summary.guilds
  return (
    <li style={{ ['--i' as string]: Math.min(index, 14) } as CSSProperties}>
      {pickable ? <PickRow id={b.id} lang={lang} /> : null}
      <Link href={battlePath(b.id, guilds)} className="brow">
        {b.weapon ? <WeaponIcon id={b.weapon} lang={lang} /> : <ZoneMap cluster={b.cluster} />}
        <span className="brow-where">
          <b>{zoneLabel(b.cluster, lang)}</b>
          <small>
            {when ?? (clock ? fmtTime(b.startAt, lang) : fmtAgo(b.startAt, lang))}
            {b.confirmed ? null : (
              <em
                className="unconfirmed"
                title={t(
                  lang,
                  'O killboard oficial do Albion ainda não mostrou esta luta (costuma levar horas). Ela segue na lista enquanto isso.',
                )}
              >
                {t(lang, 'não confirmada')}
              </em>
            )}
          </small>
        </span>
        <span className="brow-guilds">
          {!isProtected(guilds) ? (
            <>
              {guilds.slice(0, 2).map((g, i) => (
                <span key={g.name} className="gchip">
                  {i ? <em>{t(lang, 'vs')}</em> : null}
                  <i>{initials(g.name)}</i>
                  <span>{guildLabel(g.name, lang)}</span>
                  <small>{g.players}</small>
                </span>
              ))}
              {guilds.length > 2 ? (
                <small
                  className="gmore"
                  title={guilds
                    .slice(2)
                    .map((g) => `${guildLabel(g.name, lang)} (${g.players})`)
                    .join(', ')}
                >
                  +{guilds.length - 2}
                </small>
              ) : null}
            </>
          ) : (
            <small>{t(lang, 'Sessões protegidas por senha')}</small>
          )}
        </span>
        <span className="brow-n">{fmtNumber(b.summary.players, lang)}</span>
        <span className="brow-n hot">{fmtNumber(b.summary.kills, lang)}</span>
        <span className="brow-n">{fmtDuration(b.summary.durationSeconds)}</span>
        <span className="brow-n">{b.summary.phases}</span>
        <svg
          className="brow-go"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="m9 6 6 6-6 6" />
        </svg>
      </Link>
    </li>
  )
}

/**
 * The listing's column titles. With `sortHref` (the listing), the numbers sort it: a click orders by that
 * column, largest first, and a second click goes back to the newest first.
 */
export function BattleHeader({
  lang = 'pt',
  sort = 'recent',
  sortHref,
}: {
  lang?: Lang
  sort?: BattleSort
  sortHref?: (sort: BattleSort) => string
}) {
  const column = (key: Exclude<BattleSort, 'recent'>, label: string) =>
    sortHref ? (
      <Link
        href={sortHref(sort === key ? 'recent' : key)}
        className={`brow-n brow-sort${sort === key ? ' on' : ''}`}
        aria-sort={sort === key ? 'descending' : undefined}
        title={sort === key ? t(lang, 'Voltar para as mais recentes') : t(lang, 'Ordenar por {col}', { col: label.toLowerCase() })}
      >
        {label}
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </Link>
    ) : (
      <span className="brow-n">{label}</span>
    )
  return (
    <div className="brow brow-th">
      <span />
      <span>{t(lang, 'Local')}</span>
      <span>{t(lang, 'Guildas')}</span>
      {column('players', t(lang, 'Jogadores'))}
      {column('kills', t(lang, 'Mortes'))}
      {column('duration', t(lang, 'Duração'))}
      <span className="brow-n">
        {t(lang, 'Fases')}
        <Tip text={t(lang, STAT_TIPS.phases)} below focusable={false} />
      </span>
      <span />
    </div>
  )
}

/** Battles under day headers ("Hoje", "Ontem", "sáb., 28 de nov."), each row with its time. */
export function BattleDays({ battles, pickable = false, lang = 'pt' }: { battles: BattleRow[]; pickable?: boolean; lang?: Lang }) {
  const days: { label: string; rows: BattleRow[] }[] = []
  for (const b of battles) {
    const label = dayLabel(b.startAt, lang)
    const last = days[days.length - 1]
    if (last?.label === label) last.rows.push(b)
    else days.push({ label, rows: [b] })
  }
  let i = 0
  return (
    <>
      {days.map((d) => (
        <section key={d.label} className="bday">
          <h3 className="bday-head">
            {d.label}
            <span>{d.rows.length}</span>
            {pickable ? <PickDay ids={d.rows.map((b) => b.id)} lang={lang} /> : null}
          </h3>
          <ol className="blist">
            {d.rows.map((b) => (
              <BattleItem key={b.id} b={b} index={i++} clock pickable={pickable} lang={lang} />
            ))}
          </ol>
        </section>
      ))}
    </>
  )
}
