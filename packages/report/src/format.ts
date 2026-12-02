// Formatting and escaping for the report's HTML.

export const pct = (v: number) => `${Math.round(v * 100)}%`
export const signed = (ms: number) =>
  `${ms > 0 ? '+' : ms < 0 ? '−' : ''}${Math.abs(ms) >= 1000 ? `${(Math.abs(ms) / 1000).toFixed(2)}s` : `${Math.round(Math.abs(ms))}ms`}`
// One clock for the whole report, the site's (lib/battles.ts): never the server's own zone (UTC on the
// host) for some times and the reader's for others.
export const TIME_ZONE = 'America/Sao_Paulo'
export const clock = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { timeZone: TIME_ZONE })
export const date = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: TIME_ZONE })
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
