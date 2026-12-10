// The site's texts only, for components that run in the browser: importing the package's index there
// would ship every dictionary (the game's names, the analysis' sentences) in the page's JavaScript.

import { WEB } from './dict/web'

export type Lang = 'pt' | 'en'

/** A site text in the reader's language (the Portuguese text is the key; see index.ts). */
export function translator(lang: Lang): (text: string, vars?: Record<string, string | number>) => string {
  return (text, vars) => {
    const s = lang === 'en' ? (WEB[text] ?? text) : text
    return vars ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in vars ? String(vars[k]) : all)) : s
  }
}

/** A length as the site and the report write it: "12m03s" (the same in both languages). */
export const duration = (seconds: number): string => {
  const s = Math.max(0, Math.round(seconds))
  return `${Math.floor(s / 60)}m${String(s % 60).padStart(2, '0')}s`
}

/** A guild's name as shown: the stored "(sem guilda)" (players with no guild) in the reader's language. */
export function guildLabel(name: string, lang: Lang): string {
  return name === '(sem guilda)' ? translator(lang)('(sem guilda)') : name
}
