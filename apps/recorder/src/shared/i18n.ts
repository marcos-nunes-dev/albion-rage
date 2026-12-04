// The app's language, one per process (the window, the main process): set from the settings (or the
// system's language), read by every text through t(). The Portuguese text is the key (@ang/i18n/recorder),
// as on the site.

import { type Lang, LOCALE, translator } from '@ang/i18n/recorder'

export type { Lang }

let current: Lang = 'pt'
let tr = translator(current)

export function setLang(lang: Lang): void {
  if (lang === current) return
  current = lang
  tr = translator(lang)
}

export const lang = (): Lang => current

/** A text in the app's language; {name} placeholders filled from vars. */
export const t = (text: string, vars?: Record<string, string | number>): string => tr(text, vars)

/** Numbers and dates in the app's language. */
export const locale = (): string => LOCALE[current]

/** A size on disk: "1,4 GB" / "1.4 GB", "320 MB". */
export const sizeText = (bytes: number): string =>
  bytes >= 1e9
    ? `${(bytes / 1e9).toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })} GB`
    : `${Math.round(bytes / 1e6).toLocaleString(locale())} MB`

/**
 * Messages built with values inside (an error's cause, a code, a role's name): the Portuguese template.
 * They travel and are compared in Portuguese (the main process matches "já está na sessão", the window
 * "senha"), so they are translated only when shown (message()). {x} is a message itself (translated
 * too); any other placeholder is a value kept as it is (a name the player typed).
 */
export const MESSAGE_TEMPLATES = [
  'Falha ao atualizar: {x}',
  'Falha no login: {x}',
  'A captura parou (código {x}). Reiniciando…',
  'Não foi possível iniciar a captura ({x}).',
  'Não foi possível iniciar o login: {x}',
  'assinatura inválida: {x}',
  // the comp editor's checks (@ang/analysis checkComp)
  'Função "{label}": escolha ao menos uma arma.',
  'Reação "{label}": escolha ao menos um item.',
  'Função "{label}": {field} inválido.',
  'Reação "{label}": {field} inválido.',
  '"{label}": a janela começa depois de terminar.',
] as const

const PATTERNS = MESSAGE_TEMPLATES.map((tpl) => {
  const names = [...tpl.matchAll(/\{(\w+)\}/g)].map((m) => m[1] as string)
  const body = tpl.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\w+\}/g, '(.*?)')
  return { tpl, names, re: new RegExp(`^${body}$`, 's') }
})

/** A message from the main process or the server (an error, a note) in the app's language. */
export function message(text: string | null | undefined): string {
  if (!text) return ''
  const whole = t(text)
  if (whole !== text || current === 'pt') return whole
  for (const { tpl, names, re } of PATTERNS) {
    const m = re.exec(text)
    if (m) return t(tpl, Object.fromEntries(names.map((k, i) => [k, k === 'x' ? message(m[i + 1]) : (m[i + 1] as string)])))
  }
  return text
}
