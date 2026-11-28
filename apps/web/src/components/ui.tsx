// Small presentational pieces shared by the site's pages.

import { logoSvg } from '@ang/brand'
import type { ReactNode } from 'react'
import type { GuildLine } from '../lib/battles'

export function Logo({ size = 24 }: { size?: number }) {
  // biome-ignore lint/security/noDangerouslySetInnerHtml: static brand SVG
  return <span className="logo" style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: logoSvg(size) }} />
}

export type Tone = 'good' | 'warn' | 'bad' | 'info' | 'neutral' | 'primary'

export function Pill({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`pill tone-${tone}`}>{children}</span>
}

export function Stat({ value, label, tone = 'neutral' }: { value: ReactNode; label: string; tone?: Tone }) {
  return (
    <div className={`stat tone-${tone}`}>
      <b>{value}</b>
      <span>{label}</span>
    </div>
  )
}

/** The guilds of a battle, biggest first, with how many players each brought. */
export function Guilds({ guilds, max = 4 }: { guilds: GuildLine[]; max?: number }) {
  if (!guilds.length) return <span className="muted">—</span>
  return (
    <span className="guilds">
      {guilds.slice(0, max).map((g) => (
        <span key={g.name} className="guild">
          <span className="guild-mark" style={{ ['--h' as string]: hue(g.name) }}>
            {g.name.slice(0, 1)}
          </span>
          <b>{g.name}</b>
          <span className="muted">{g.players}</span>
        </span>
      ))}
      {guilds.length > max ? <span className="muted">+{guilds.length - max}</span> : null}
    </span>
  )
}

/** A stable hue per guild name (identity only; never meaning). */
export function hue(name: string): number {
  let h = 0
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360
  return h
}
