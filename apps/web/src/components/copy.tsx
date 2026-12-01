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
