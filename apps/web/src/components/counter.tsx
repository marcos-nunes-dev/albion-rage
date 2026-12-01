'use client'

// A number that counts up from zero when it appears (the server renders the final value).

import { useEffect, useRef, useState } from 'react'

export function Counter({ to, decimals = 0, ms = 1200 }: { to: number; decimals?: number; ms?: number }) {
  const [value, setValue] = useState(to)
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !to) return
    let frame = 0
    const start = performance.now()
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / ms)
      // ease out: fast first, settling at the end
      setValue(to * (1 - (1 - p) ** 3))
      if (p < 1) frame = requestAnimationFrame(tick)
    }
    setValue(0)
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [to, ms])
  return <span ref={ref}>{value.toLocaleString('pt-BR', { maximumFractionDigits: decimals, minimumFractionDigits: decimals })}</span>
}
