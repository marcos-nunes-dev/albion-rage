'use client'

// The language switch in the header: PT | EN. Keeps the choice (cookie) and redraws the page in it.

import type { Lang } from '@ang/i18n/web'
import { useRouter } from 'next/navigation'
import { useTransition } from 'react'
import { setLang } from './actions'

const OPTIONS: { lang: Lang; label: string; title: string }[] = [
  { lang: 'pt', label: 'PT', title: 'Português' },
  { lang: 'en', label: 'EN', title: 'English' },
]

export function LangSwitch({ lang }: { lang: Lang }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  return (
    // biome-ignore lint/a11y/useSemanticElements: a pair of toggle buttons, not a form fieldset
    <div className="lang-switch" role="group" aria-label={lang === 'en' ? 'Language' : 'Idioma'} data-pending={pending || undefined}>
      {OPTIONS.map((o) => (
        <button
          key={o.lang}
          type="button"
          title={o.title}
          lang={o.lang === 'en' ? 'en' : 'pt-BR'}
          aria-pressed={o.lang === lang}
          disabled={pending}
          onClick={() =>
            o.lang !== lang &&
            start(async () => {
              await setLang(o.lang)
              router.refresh()
            })
          }
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
