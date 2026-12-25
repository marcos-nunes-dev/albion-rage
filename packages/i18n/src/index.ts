// Languages of the site and the report. Portuguese is the source: every text is written in Portuguese and
// that text is its own key (gettext style), so `t('en', 'Dano causado')` is "Damage dealt" and
// `t('pt', …)` returns the text as written. Values go in braces: t(lang, 'estava a {d} m', { d: 9.8 }).
// The dictionaries (dict/*.ts) map the Portuguese text to the English one; a text missing there stays in
// Portuguese (never blank). Sentences the analysis writes into stored reports are translated when shown
// (localize), by the same dictionaries plus patterns for the ones built from parts.

import { ANALYSIS, ANALYSIS_PATTERNS } from './dict/analysis'

export { HELD_WORDS } from './dict/analysis'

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
  // own keys only: a text like "constructor" is not the object's
  return fill(lang === 'en' && Object.hasOwn(EN, text) ? (EN[text] as string) : text, vars)
}

/** A translator bound to a language: `const tr = translator(lang); tr('Batalhas')`. */
export function translator(lang: Lang): (text: string, vars?: Record<string, string | number>) => string {
  return (text, vars) => t(lang, text, vars)
}

/** Separators the analysis joins a sentence's parts with, outermost first: each part is translated on its own. */
const LEVELS = [' · ', '; ', ': ']

/**
 * A sentence the analysis wrote (stored in Portuguese in the report): the whole text if the analysis'
 * dictionary has it or a pattern matches it, else each part (split on " · ", then "; ", then ": "), the
 * same way. A part nothing matches stays as it was. Only the analysis' dictionary is used here: a stored
 * report also holds values the page compares (statuses, kinds), never touched by the site's texts.
 */
export function localizeText(lang: Lang, text: string): string {
  if (lang === 'pt' || !text) return text
  return piece(text, 0)
}

function piece(text: string, level: number): string {
  const whole = Object.hasOwn(ANALYSIS, text) ? ANALYSIS[text] : undefined
  if (whole != null) return whole
  // the outermost separator first: a pattern never spans " · " (a sentence's independent parts)
  if (level === 0 && text.includes(LEVELS[0] as string))
    return text
      .split(LEVELS[0] as string)
      .map((p) => piece(p, 1))
      .join(LEVELS[0] as string)
  const one = pattern(text)
  if (one != null) return one
  for (let l = Math.max(level, 1); l < LEVELS.length; l++) {
    const sep = LEVELS[l] as string
    if (text.includes(sep))
      return text
        .split(sep)
        .map((p) => piece(p, l + 1))
        .join(sep)
  }
  return text
}

function pattern(text: string): string | null {
  for (const [re, to] of ANALYSIS_PATTERNS) {
    const m = re.exec(text)
    if (m) return typeof to === 'string' ? text.replace(re, to) : to(m, (s) => piece(s, 0))
  }
  return null
}

/** Keys of report objects whose strings are names (players, guilds, spells' ids…) or compared values, never translated. */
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
  // images (the zone's minimap as a data URI)
  'src',
  // values the page compares, in Portuguese: the weapon roles ("Cura", "Tanque / engage"); shown translated
  'role',
  'weaponRole',
])

/** Texts the analysis writes where a name goes (who downed someone when no player did): translated. */
const NOT_NAMES = new Set(['guarda/sangramento', 'mob/guarda'])

/**
 * A copy of a stored report (or any part of it) with the analysis' texts in the reader's language: every
 * string goes through localizeText, except the ones under keys that hold names (KEEP).
 */
export function localize<T>(lang: Lang, value: T): T {
  if (lang === 'pt') return value
  const walk = (v: unknown, key: string | null): unknown => {
    if (typeof v === 'string') return key != null && KEEP.has(key) && !NOT_NAMES.has(v) ? v : localizeText(lang, v)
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

export { guildLabel } from './web'
