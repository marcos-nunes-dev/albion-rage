// The reader's language on the server: their choice (the lang cookie, set by the switch in the header),
// else what their browser asks for. Every page and route reads it here; texts go through `t`.

import 'server-only'
import { LANG_COOKIE, type Lang, langFromHeader, parseLang, translator } from '@ang/i18n'
import { cookies, headers } from 'next/headers'

export async function getLang(): Promise<Lang> {
  const chosen = parseLang((await cookies()).get(LANG_COOKIE)?.value)
  return chosen ?? langFromHeader((await headers()).get('accept-language'))
}

/** The language and its translator: `const { lang, t } = await i18n(); t('Batalhas')`. */
export async function i18n(): Promise<{ lang: Lang; t: ReturnType<typeof translator> }> {
  const lang = await getLang()
  return { lang, t: translator(lang) }
}
