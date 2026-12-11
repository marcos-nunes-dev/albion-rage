// Small presentational pieces shared by the site's pages.

import { logoSvg, worksWithItems } from '@ang/brand'
import type { ReactNode } from 'react'

export function Logo({ size = 24 }: { size?: number }) {
  // biome-ignore lint/security/noDangerouslySetInnerHtml: static brand SVG
  return <span className="logo" style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: logoSvg(size) }} />
}

/** What the app records with (@ang/brand works-with): one small faded line of logos, `lead` = "Funciona com" translated. */
export function WorksWith({ lead }: { lead: string }) {
  return (
    <p className="works-with">
      <span className="works-lead">{lead}</span>
      {/* biome-ignore lint/security/noDangerouslySetInnerHtml: static brand SVGs and names */}
      <span className="works-items" dangerouslySetInnerHTML={{ __html: worksWithItems() }} />
    </p>
  )
}

export type Tone = 'good' | 'warn' | 'bad' | 'info' | 'neutral' | 'primary'

export function Pill({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`pill tone-${tone}`}>{children}</span>
}

/** A stable hue per guild name (identity only; never meaning). */
export function hue(name: string): number {
  let h = 0
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360
  return h
}
