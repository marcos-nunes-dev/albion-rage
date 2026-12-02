// Formatting and escaping for the report's HTML.

import { type Lang, LOCALE, TIME_ZONE as ZONES } from '@ang/i18n'

export const pct = (v: number) => `${Math.round(v * 100)}%`
export const signed = (ms: number) =>
  `${ms > 0 ? '+' : ms < 0 ? '−' : ''}${Math.abs(ms) >= 1000 ? `${(Math.abs(ms) / 1000).toFixed(2)}s` : `${Math.round(Math.abs(ms))}ms`}`
// One clock for the whole report, per language (@ang/i18n): Brasília in Portuguese like the site
// (lib/battles.ts), the game's server time (UTC) in English. Never the server's own zone for some
// times and the reader's for others.
export const TIME_ZONE = 'America/Sao_Paulo'
export const clock = (iso: string, lang: Lang = 'pt') =>
  new Date(iso).toLocaleTimeString(LOCALE[lang], lang === 'en' ? { timeZone: ZONES[lang], hourCycle: 'h23' } : { timeZone: ZONES[lang] })
export const date = (iso: string, lang: Lang = 'pt') => new Date(iso).toLocaleDateString(LOCALE[lang], { timeZone: ZONES[lang] })
export const duration = (seconds: number) => {
  const s = Math.max(0, Math.round(seconds))
  return `${Math.floor(s / 60)}m${String(s % 60).padStart(2, '0')}s`
}
const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

export function esc(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c)
}

/** JSON safe to inline in a <script> element. */
export function json(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c')
}
