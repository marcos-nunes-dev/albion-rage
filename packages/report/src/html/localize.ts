// The render's context (Ctx): the reader's language, the side the report is written for and the spells'
// names; the report in that language (prepare), and the page script's texts in it.

import type { BattleReport, Perspective } from '@ang/analysis'
import { EN, type Lang, LOCALE, localize, t } from '@ang/i18n'
import { CLIENT_JS } from '../client'
import { clock as clockOf, date as dateOf, signed as signedOf } from '../format'

/** English names from the game: spells by unique name, items by base name ("2H_KNUCKLES_SET3"). */
export interface ReportNames {
  spells?: Record<string, string>
  items?: Record<string, string>
}

/**
 * One render's reader and report: the language, the side it is written for and the spells' names, with
 * the texts, times and numbers in that language. Made once per render and passed down (no module state:
 * two renders at once, a page in Portuguese and a tab in English, never see each other's).
 */
export interface Ctx {
  lang: Lang
  /** The side the report is written for, when several sides recorded. */
  side: Perspective | null
  /** Display names of the report's spells, in the reader's language. */
  spellNames: Record<string, string>
  /** A text in the report's language (the Portuguese text is the key: @ang/i18n). */
  L: (text: string, vars?: Record<string, string | number>) => string
  /** Times and numbers in the report's language (English: UTC, the game's server time). */
  clock: (iso: string) => string
  signed: (ms: number) => string
  date: (iso: string) => string
  num: (v: number) => string
  spellName: (id: string | null | undefined) => string
}

function contextOf(lang: Lang, spellNames: Record<string, string>, side: Perspective | null): Ctx {
  return {
    lang,
    side,
    spellNames,
    L: (text, vars) => t(lang, text, vars),
    clock: (iso) => clockOf(iso, lang),
    signed: (ms) => signedOf(ms, lang),
    date: (iso) => dateOf(iso, lang),
    num: (v) => v.toLocaleString(LOCALE[lang]),
    spellName: (id) => (id ? (spellNames[id] ?? id) : '—'),
  }
}

/**
 * The report in the reader's language, and the render's context (Ctx): in English, the analysis' stored
 * sentences translated (localize), the spell names and each player's weapon from the game's English names.
 */
export function prepare(report: BattleReport, options: { lang?: Lang; names?: ReportNames }): { report: BattleReport; c: Ctx } {
  const lang = options.lang ?? 'pt'
  if (lang === 'pt') return { report, c: contextOf(lang, report.spellNames ?? {}, sideOf(report)) }
  // the site renders the same report again and again (its page, then each card and player's page opened):
  // translated once per report, language and names (a report is never changed once read)
  const kept = translated.get(report)?.get(lang)
  if (kept && kept.names === options.names) return kept.prepared
  const prepared = translate(report, lang, options.names)
  const byLang = translated.get(report) ?? new Map()
  byLang.set(lang, { names: options.names, prepared })
  translated.set(report, byLang)
  return prepared
}

const translated = new WeakMap<BattleReport, Map<Lang, { names: ReportNames | undefined; prepared: { report: BattleReport; c: Ctx } }>>()

function translate(report: BattleReport, lang: Lang, names: ReportNames | undefined): { report: BattleReport; c: Ctx } {
  const out = localize(lang, report)
  const spellNames = englishSpells(report.spellNames ?? {}, names?.spells)
  const items = names?.items
  let itemNames = report.itemNames
  if (items) {
    for (const b of out.battles)
      for (const p of b.players) {
        const english = p.weaponId ? englishItem(p.weaponId, items) : null
        if (english) p.weapon = english
      }
    itemNames = Object.fromEntries(Object.entries(report.itemNames ?? {}).map(([id, pt]) => [id, englishItem(id, items) ?? pt]))
  }
  return { report: { ...out, spellNames, ...(itemNames ? { itemNames } : {}) }, c: contextOf(lang, spellNames, sideOf(out)) }
}

/** Several sides recorded: the report is one side's reading, and says whose everywhere "we" would mislead. */
const sideOf = (report: BattleReport): Perspective | null =>
  report.perspective && report.perspective.sides.length > 1 ? report.perspective : null

/** The English name of each spell the report names (child spells take their parent's: X_EFFECT → X). */
export function englishSpells(portuguese: Record<string, string>, english: Record<string, string> | undefined): Record<string, string> {
  if (!english) return portuguese
  const of = (id: string): string | null => {
    if (id === 'AUTO_ATTACK') return 'Basic attack'
    for (let key = id.split('#')[0] as string; key; key = key.slice(0, Math.max(0, key.lastIndexOf('_')))) {
      const name = english[key]
      if (name) return name
    }
    return null
  }
  return Object.fromEntries(Object.entries(portuguese).map(([id, pt]) => [id, of(id) ?? pt]))
}

/** "T8_2H_KNUCKLES_SET3@2" → "Spiked Gauntlets 8.2" (base name + tier.enchant, as the game shows it). */
export function englishItem(uniqueName: string, items: Record<string, string>): string | null {
  const base = uniqueName.replace(/^T\d+_/, '').replace(/@\d+$/, '')
  const name = items[base]
  if (!name) return null
  const tier = /^T(\d)_/.exec(uniqueName)?.[1]
  const enchant = /@(\d)$/.exec(uniqueName)?.[1] ?? '0'
  return tier ? `${name} ${tier}.${enchant}` : name
}

/** The page script's texts in English: the dictionary's entries for every L('…') in client.ts. */
let clientKeys: string[] | null = null

export function clientTexts(lang: Lang): Record<string, string> | null {
  if (lang === 'pt') return null
  clientKeys ??= [...CLIENT_JS.matchAll(/\bL\('((?:[^'\\]|\\.)*)'/g)].map((m) => (m[1] as string).replace(/\\(.)/g, '$1'))
  return Object.fromEntries(clientKeys.flatMap((k) => (EN[k] != null ? [[k, EN[k] as string]] : [])))
}
