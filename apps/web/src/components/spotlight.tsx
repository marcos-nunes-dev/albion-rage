'use client'

// The home's cards and windows catch a soft light where the pointer is (home.css: [the selector]::after,
// at --mx/--my). One listener for the page, one write a frame, only with a mouse.

import { useEffect } from 'react'

const LIT = '.bento-card, .feature-demo, #batalhas .window, .oss-term, .rx-panel'

export function Spotlight() {
  useEffect(() => {
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return
    let raf = 0
    let last: PointerEvent | null = null
    const paint = () => {
      raf = 0
      const e = last
      if (!e || !(e.target instanceof Element)) return
      // a panel inside a window lights both
      for (let el = e.target.closest<HTMLElement>(LIT); el; el = el.parentElement?.closest<HTMLElement>(LIT) ?? null) {
        const box = el.getBoundingClientRect()
        el.style.setProperty('--mx', `${e.clientX - box.left}px`)
        el.style.setProperty('--my', `${e.clientY - box.top}px`)
      }
    }
    const move = (e: PointerEvent) => {
      last = e
      if (!raf) raf = requestAnimationFrame(paint)
    }
    document.addEventListener('pointermove', move, { passive: true })
    return () => {
      document.removeEventListener('pointermove', move)
      cancelAnimationFrame(raf)
    }
  }, [])
  return null
}
