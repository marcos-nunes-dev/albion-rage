'use client'

// Reloads the page every few seconds: a screen waiting for the server (a fight just sent, still being
// analyzed) shows the result by itself.

import { useEffect } from 'react'

export function Reload({ everyMs = 15_000 }: { everyMs?: number }) {
  useEffect(() => {
    const timer = setTimeout(() => window.location.reload(), everyMs)
    return () => clearTimeout(timer)
  }, [everyMs])
  return null
}
