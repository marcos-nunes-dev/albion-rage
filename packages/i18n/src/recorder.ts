// The recorder app's texts only (apps/recorder, its window and its main process): the package's index
// would bring every dictionary (the game's names, the analysis' sentences) into the app's bundle.

import { RECORDER } from './dict/recorder'

export type Lang = 'pt' | 'en'

/** An app text in the player's language (the Portuguese text is the key, as on the site). */
export function translator(lang: Lang): (text: string, vars?: Record<string, string | number>) => string {
  return (text, vars) => {
    const s = lang === 'en' ? (RECORDER[text] ?? text) : text
    return vars ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in vars ? String(vars[k]) : all)) : s
  }
}

/** The language of a system locale ("pt-BR", "en-US"…): Portuguese for Portuguese, English for the rest. */
export const langOfLocale = (locale: string | null | undefined): Lang => (locale?.toLowerCase().startsWith('pt') ? 'pt' : 'en')

/** Numbers and dates in the player's language. */
export const LOCALE: Record<Lang, string> = { pt: 'pt-BR', en: 'en-US' }
