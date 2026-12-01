'use client'

// A code with a copy button ("Copiado" for a moment after the click).

import { useState } from 'react'

export function CopyCode({ code }: { code: string }) {
  const [done, setDone] = useState(false)
  return (
    <button
      type="button"
      className={`code-big${done ? ' copied' : ''}`}
      title="Copiar o código"
      onClick={() => {
        void navigator.clipboard?.writeText(code).then(() => {
          setDone(true)
          setTimeout(() => setDone(false), 1600)
        })
      }}
    >
      <span>{code}</span>
      <small>{done ? 'Copiado ✓' : 'Clique para copiar'}</small>
    </button>
  )
}

/** A name to paste somewhere else (the author's Discord): click to copy, "copiado" for a moment. */
export function CopyText({ text, label }: { text: string; label?: string }) {
  const [done, setDone] = useState(false)
  return (
    <button
      type="button"
      className={`copy-text${done ? ' copied' : ''}`}
      title={`Copiar ${text}`}
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setDone(true)
          setTimeout(() => setDone(false), 1600)
        })
      }}
    >
      {label ?? text}
      <small>{done ? 'copiado ✓' : 'copiar'}</small>
    </button>
  )
}
