'use client'

// The sandboxed report grows to its content (it posts its height), so the page has a single scroll.

import { useEffect, useRef, useState } from 'react'

export function ReportFrame({ src, title }: { src: string; title: string }) {
  const ref = useRef<HTMLIFrameElement>(null)
  const [height, setHeight] = useState<number | null>(null)
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      // only our own iframe (sandboxed: its origin is "null", so match the window)
      if (e.source !== ref.current?.contentWindow) return
      const h = (e.data as { type?: string; height?: number } | null)?.height
      if ((e.data as { type?: string })?.type === 'ang-report-height' && typeof h === 'number' && h > 0) setHeight(Math.min(h, 60_000))
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])
  return (
    <iframe
      ref={ref}
      className="report-frame"
      src={src}
      title={title}
      // the report runs its charts but never sees the site's cookies or page
      sandbox="allow-scripts allow-popups"
      // the engage map's full-screen button
      allow="fullscreen"
      style={height ? { height } : undefined}
      scrolling={height ? 'no' : 'auto'}
    />
  )
}
