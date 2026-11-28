// Tiny HTML helpers for the string-rendered views (patched into the DOM by morphdom).

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

export function esc(v: unknown): string {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c] ?? c)
}

/** Joins optional fragments (false/null/undefined render nothing). */
export function join(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join('')
}

export const when = (cond: unknown, html: string | (() => string)): string => (cond ? (typeof html === 'function' ? html() : html) : '')

export const clock = (t: number) => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

export const ago = (ms: number | null) =>
  ms == null ? '—' : ms < 2000 ? 'agora' : ms < 60_000 ? `${Math.round(ms / 1000)}s` : `${Math.round(ms / 60_000)}min`

export const norm = (v: string) =>
  v
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()

/** data-* attributes from an object (values escaped). */
export function data(attrs: Record<string, string | number | null | undefined>): string {
  return Object.entries(attrs)
    .filter(([, v]) => v != null)
    .map(([k, v]) => ` data-${k}="${esc(v)}"`)
    .join('')
}
