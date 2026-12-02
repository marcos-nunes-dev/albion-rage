// Languages of the site and the report. Portuguese is the source: every text is written in Portuguese and
// that text is its own key (gettext style), so `t('en', 'Dano causado')` is "Damage dealt" and
// `t('pt', …)` returns the text as written. Values go in braces: t(lang, 'estava a {d} m', { d: 9.8 }).
// The dictionaries (dict/*.ts) map the Portuguese text to the English one; a text missing there stays in
// Portuguese (never blank). Sentences the analysis writes into stored reports are translated when shown
// (localize), by the same dictionaries plus patterns for the ones built from parts.

import { ANALYSIS, ANALYSIS_PATTERNS } from './dict/analysis'
import { CLIENT } from './dict/client'
import { REPORT } from './dict/report'
import { WEB } from './dict/web'

export type Lang = 'pt' | 'en'
export const LANGS: readonly Lang[] = ['pt', 'en']
/** The cookie that keeps the reader's choice. */
export const LANG_COOKIE = 'lang'

/** 'pt' | 'en' from anything (a cookie, a query); else null. */
export function parseLang(value: unknown): Lang | null {
  return value === 'pt' || value === 'en' ? value : null
}

/** The language a browser asks for (Accept-Language): Portuguese for Portuguese, English for any other. */
export function langFromHeader(header: string | null | undefined): Lang {
  const first = (header ?? '').split(',')[0]?.trim().toLowerCase() ?? ''
  return !first || first.startsWith('pt') ? 'pt' : 'en'
}

/** Number and date formats of each language. */
export const LOCALE: Record<Lang, string> = { pt: 'pt-BR', en: 'en-US' }
/** The clock each language reads times in: Brasília for Portuguese, the game's server time (UTC) for English. */
export const TIME_ZONE: Record<Lang, string> = { pt: 'America/Sao_Paulo', en: 'UTC' }

/** Every Portuguese → English text. */
export const EN: Record<string, string> = { ...ANALYSIS, ...CLIENT, ...REPORT, ...WEB }

/** {name} placeholders filled from `vars`. */
export function fill(text: string, vars?: Record<string, string | number>): string {
  return vars ? text.replace(/\{(\w+)\}/g, (all, k: string) => (k in vars ? String(vars[k]) : all)) : text
}

/** A text in the reader's language (the Portuguese text is the key). */
export function t(lang: Lang, text: string, vars?: Record<string, string | number>): string {
  return fill(lang === 'en' ? (EN[text] ?? text) : text, vars)
}

/** A translator bound to a language: `const tr = translator(lang); tr('Batalhas')`. */
export function translator(lang: Lang): (text: string, vars?: Record<string, string | number>) => string {
  return (text, vars) => t(lang, text, vars)
}

/** Separators the analysis joins a sentence's parts with: each part is translated on its own. */
const PARTS = /( · |; |: (?=[a-zà-ú]))/

/**
 * A sentence the analysis wrote (stored in Portuguese in the report): the whole text if the dictionary has
 * it, else each part (split on " · ", "; "…), each by the dictionary or a pattern. A part nothing matches
 * stays as it was.
 */
export function localizeText(lang: Lang, text: string): string {
  if (lang === 'pt' || !text) return text
  const whole = EN[text]
  if (whole != null) return whole
  const one = pattern(text)
  if (one != null) return one
  if (!PARTS.test(text)) return text
  return text
    .split(PARTS)
    .map((part, i) => (i % 2 === 1 ? part : (EN[part] ?? pattern(part) ?? part)))
    .join('')
}

function pattern(text: string): string | null {
  for (const [re, to] of ANALYSIS_PATTERNS) {
    const m = re.exec(text)
    if (m) return typeof to === 'string' ? text.replace(re, to) : to(m, (s) => localizeText('en', s))
  }
  return null
}

/** Keys of report objects whose strings are names (players, guilds, spells' ids…), never translated. */
const KEEP = new Set([
  'name',
  'guild',
  'alliance',
  'key',
  'victim',
  'by',
  'byName',
  'victimName',
  'spell',
  'weaponId',
  'id',
  'battleKey',
  'server',
  'cluster',
  'at',
  'start',
  'end',
  'clock',
  'color',
  'recorders',
  'weapon',
  'clusterName',
])

/**
 * A copy of a stored report (or any part of it) with the analysis' texts in the reader's language: every
 * string goes through localizeText, except the ones under keys that hold names (KEEP).
 */
export function localize<T>(lang: Lang, value: T): T {
  if (lang === 'pt') return value
  const walk = (v: unknown, key: string | null): unknown => {
    if (typeof v === 'string') return key != null && KEEP.has(key) ? v : localizeText(lang, v)
    if (Array.isArray(v)) return v.map((x) => walk(x, key))
    if (v && typeof v === 'object') {
      const out: Record<string, unknown> = {}
      for (const [k, x] of Object.entries(v)) out[k] = walk(x, k)
      return out
    }
    return v
  }
  return walk(value, null) as T
}
