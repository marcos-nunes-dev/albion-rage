'use client'

// A code with a copy button ("Copiado" for a moment after the click).

import { type Lang, translator } from '@ang/i18n/web'
import { useState } from 'react'

export function CopyCode({ code, lang = 'pt' }: { code: string; lang?: Lang }) {
  const t = translator(lang)
  const [done, setDone] = useState(false)
  return (
    <button
      type="button"
      className={`code-big${done ? ' copied' : ''}`}
      title={t('Copiar o código')}
      onClick={() => {
        void navigator.clipboard?.writeText(code).then(() => {
          setDone(true)
          setTimeout(() => setDone(false), 1600)
        })
      }}
    >
      <span>{code}</span>
      <small>{done ? t('Copiado ✓') : t('Clique para copiar')}</small>
    </button>
  )
}

/** A name to paste somewhere else (the author's Discord): click to copy, "copiado" for a moment. */
export function CopyText({ text, label, lang = 'pt' }: { text: string; label?: string; lang?: Lang }) {
  const t = translator(lang)
  const [done, setDone] = useState(false)
  return (
    <button
      type="button"
      className={`copy-text${done ? ' copied' : ''}`}
      title={t('Copiar {text}', { text })}
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setDone(true)
          setTimeout(() => setDone(false), 1600)
        })
      }}
    >
      {label ?? text}
      <small>{done ? t('copiado ✓') : t('copiar')}</small>
    </button>
  )
}
