// Tiny HTML helpers for the string-rendered views (patched into the DOM by morphdom).

import { locale, t } from '../../shared/i18n'

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

export function esc(v: unknown): string {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c] ?? c)
}

/** Joins optional fragments (false/null/undefined render nothing). */
export function join(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join('')
}

/** The message of an error from the main process, without Electron's "Error invoking remote method" prefix. */
export const errorText = (error: unknown): string =>
  String((error as Error)?.message ?? error).replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '')

export const when = (cond: unknown, html: string | (() => string)): string => (cond ? (typeof html === 'function' ? html() : html) : '')

export const clock = (t: number) => new Date(t).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })

export const ago = (ms: number | null) =>
  ms == null ? '—' : ms < 2000 ? t('agora') : ms < 60_000 ? `${Math.round(ms / 1000)}s` : `${Math.round(ms / 60_000)}min`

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
