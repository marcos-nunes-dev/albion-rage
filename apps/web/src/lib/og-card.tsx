// The link previews' pictures (a battle's, several battles'): their colors, frame and table, and the
// pictures already drawn. 1200 × 630, the size every chat app shows large.

import type { ReactNode } from 'react'

export const C = {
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

export const OG_SIZE = { width: 1200, height: 630 }

/**
 * The pictures drawn, by everything they show: a link shared in a guild's Discord is previewed by every
 * client that shows it, and each drew the same picture again. One budget for every kind of preview
 * (globalThis: each route is bundled apart); the least recently used go past IMAGES_BYTES.
 */
const IMAGES_BYTES = 40 * 1024 * 1024
const shared = globalThis as typeof globalThis & { __angOgImages?: { images: Map<string, Buffer>; bytes: number } }
shared.__angOgImages ??= { images: new Map(), bytes: 0 }
const kept = shared.__angOgImages

export function keptImage(key: string): Buffer | null {
  const png = kept.images.get(key)
  if (!png) return null
  kept.images.delete(key)
  kept.images.set(key, png)
  return png
}

export function keepImage(key: string, png: Buffer): void {
  const before = kept.images.get(key)
  if (before) kept.bytes -= before.length
  kept.images.delete(key)
  kept.images.set(key, png)
  kept.bytes += png.length
  for (const [k, v] of kept.images) {
    if (kept.bytes <= IMAGES_BYTES) break
    kept.images.delete(k)
    kept.bytes -= v.length
  }
}

// previews are fetched once per link and version (?v=): cache them
export const IMAGE_HEADERS = {
  'Content-Type': 'image/png',
  'Cache-Control': 'public, max-age=600, s-maxage=3600, stale-while-revalidate=86400',
}

export const pngResponse = (png: Buffer) => new Response(new Uint8Array(png), { headers: IMAGE_HEADERS })

export const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text)

export function Logo() {
  return (
    <svg width="34" height="34" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill={C.primary} />
      <path d="M19.8 6.5 9.2 19.2h6.1l-3.1 6.3 10.6-12.7h-6.1Z" fill={C.bg} />
    </svg>
  )
}

/**
 * The card: the brand and a label on top (a corner note on the right), the title, a line of facts, and the
 * body in a panel.
 */
export function OgFrame({
  label,
  corner,
  title,
  facts,
  children,
}: {
  label: string | null
  corner?: ReactNode
  title: string
  facts: string[]
  children: ReactNode
}) {
  return (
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
        {corner ?? null}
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
        {children}
      </div>
    </div>
  )
}

/** A table: the first column wide, the others numbers on the right. */
export function Table({
  head,
  rows,
  foot,
}: {
  head: string[]
  rows: { key: string; cells: ReactNode[]; colors?: (string | undefined)[] }[]
  /** A line under the rows (what was left out). */
  foot?: string | null
}) {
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
      {foot ? <span style={{ display: 'flex', marginTop: 8, fontSize: 19, color: C.text3 }}>{foot}</span> : null}
    </div>
  )
}
