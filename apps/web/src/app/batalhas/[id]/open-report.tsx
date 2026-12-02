'use client'

// Opens the battle's report (a large, self-contained page) while this screen keeps animating: the
// browser shows it until the report paints. Not ready yet: checks again every few seconds.

import { type Lang, translator } from '@ang/i18n/web'
import { useEffect, useState } from 'react'

const STEPS = ['Baixando as gravações', 'Juntando os pontos de vista', 'Montando drops e defesas', 'Desenhando os mapas']

export function OpenReport({ href, ready, lang = 'pt' }: { href: string; ready: boolean; lang?: Lang }) {
  const t = translator(lang)
  const [step, setStep] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 900)
    // the report replaces this page in the history: "back" returns to the list
    if (ready) requestAnimationFrame(() => window.location.replace(href))
    else {
      const retry = setTimeout(() => window.location.reload(), 15_000)
      return () => {
        clearInterval(timer)
        clearTimeout(retry)
      }
    }
    return () => clearInterval(timer)
  }, [href, ready])
  if (!ready) return null
  return (
    <>
      <b>{t('Abrindo o relatório')}</b>
      <div className="progress" style={{ ['--p' as string]: (step + 1) / STEPS.length }} />
      <ol className="load-steps" aria-live="polite">
        {STEPS.map((s, i) => (
          <li key={s} className={i < step ? 'done' : i === step ? 'now' : ''}>
            <i />
            {t(s)}
          </li>
        ))}
      </ol>
    </>
  )
}
