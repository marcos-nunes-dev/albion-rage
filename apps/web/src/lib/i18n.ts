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

/**
 * A report's language: ?lang= first (the report runs in a sandboxed frame and fetches its tabs from
 * there: no cookie goes with those requests), else the reader's.
 */
export async function reportLang(request: Request): Promise<Lang> {
  return parseLang(new URL(request.url).searchParams.get('lang')) ?? (await getLang())
}

/**
 * For a cached response in the reader's language: without ?lang= it came from their cookie or browser,
 * and a shared cache must not hand one reader's language to the next.
 */
export const langVary = (request: Request): Record<string, string> =>
  new URL(request.url).searchParams.has('lang') ? {} : { Vary: 'Cookie, Accept-Language' }
