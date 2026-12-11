'use client'

// Plays a piece of the home once it scrolls into view: adds "on" to it (its CSS animates from there). Without
// this script, or with reduced motion, the piece just shows as it is.

import { type ReactNode, useEffect, useRef, useState } from 'react'

export function InView({ className, children }: { className: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<'' | ' armed' | ' armed on'>('')
  useEffect(() => {
    const el = ref.current
    if (!el || !('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    setState(' armed')
    const seen = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return
        setState(' armed on')
        seen.disconnect()
      },
      { threshold: 0.35 },
    )
    seen.observe(el)
    return () => seen.disconnect()
  }, [])
  return (
    <div ref={ref} className={`${className}${state}`}>
      {children}
    </div>
  )
}
