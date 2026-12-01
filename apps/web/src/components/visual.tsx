// The listing's pieces: a numbers tile, a zone's map thumbnail, one battle row.

import Link from 'next/link'
import type { CSSProperties } from 'react'
import { type BattleRow, dayLabel, fmtAgo, fmtDuration, fmtNumber, fmtTime } from '../lib/battles'
import { hasMinimap, zoneName } from '../lib/zones'
import { Counter } from './counter'

/** A labeled number that counts up when it appears. */
export function Kpi({ value, label, suffix = '', decimals = 0 }: { value: number; label: string; suffix?: string; decimals?: number }) {
  return (
    <div className="kpi">
      <b>
        <Counter to={value} decimals={decimals} />
        {suffix ? <small>{suffix}</small> : null}
      </b>
      <span>{label}</span>
    </div>
  )
}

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

export const zoneLabel = (cluster: string | null) => zoneName(cluster) ?? (cluster ? `Mapa ${cluster}` : 'Mapa desconhecido')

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
export function BattleItem({ b, index = 0, clock = false }: { b: BattleRow; index?: number; clock?: boolean }) {
  const guilds = b.summary.guilds
  return (
    <li style={{ ['--i' as string]: Math.min(index, 14) } as CSSProperties}>
      <Link href={`/batalhas/${b.id}`} className="brow">
        <ZoneMap cluster={b.cluster} />
        <span className="brow-where">
          <b>{zoneLabel(b.cluster)}</b>
          <small>{clock ? fmtTime(b.startAt) : fmtAgo(b.startAt)}</small>
        </span>
        <span className="brow-guilds">
          {guilds.length ? (
            <>
              {guilds.slice(0, 2).map((g, i) => (
                <span key={g.name} className="gchip">
                  {i ? <em>vs</em> : null}
                  <i>{initials(g.name)}</i>
                  <span>{g.name}</span>
                  <small>{g.players}</small>
                </span>
              ))}
              {guilds.length > 2 ? (
                <small
                  className="gmore"
                  title={guilds
                    .slice(2)
                    .map((g) => `${g.name} (${g.players})`)
                    .join(', ')}
                >
                  +{guilds.length - 2}
                </small>
              ) : null}
            </>
          ) : (
            <small>Sessões protegidas por senha</small>
          )}
        </span>
        <span className="brow-n">{fmtNumber(b.summary.players)}</span>
        <span className="brow-n hot">{fmtNumber(b.summary.kills)}</span>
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

/** The listing's column titles. */
export function BattleHeader() {
  return (
    <div className="brow brow-th" aria-hidden="true">
      <span />
      <span>Local</span>
      <span>Guildas</span>
      <span className="brow-n">Jogadores</span>
      <span className="brow-n">Abates</span>
      <span className="brow-n">Duração</span>
      <span className="brow-n">Fases</span>
      <span />
    </div>
  )
}

/** Battles under day headers ("Hoje", "Ontem", "sáb., 28 de nov."), each row with its time. */
export function BattleDays({ battles }: { battles: BattleRow[] }) {
  const days: { label: string; rows: BattleRow[] }[] = []
  for (const b of battles) {
    const label = dayLabel(b.startAt)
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
          </h3>
          <ol className="blist">
            {d.rows.map((b) => (
              <BattleItem key={b.id} b={b} index={i++} clock />
            ))}
          </ol>
        </section>
      ))}
    </>
  )
}
