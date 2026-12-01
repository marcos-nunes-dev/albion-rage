// The home's backdrop: a real Albion zone map laid flat in perspective (turned 45° like the game
// camera), two zergs closing in on each other, and fight pings where they meet. Decorative only.

import type { CSSProperties } from 'react'

// deterministic "random" so the server and the browser draw the same thing
const rand = (seed: number) => {
  const x = Math.sin(seed * 9301 + 49297) * 233280
  return x - Math.floor(x)
}

const zerg = (seed: number, n: number) =>
  Array.from({ length: n }, (_, i) => {
    const a = rand(seed + i) * Math.PI * 2
    const r = Math.sqrt(rand(seed + i + 100)) * 34
    return { x: Math.cos(a) * r, y: Math.sin(a) * r, d: rand(seed + i + 200) * 2 }
  })

const OURS = zerg(1, 26)
const THEIRS = zerg(7, 22)
const PINGS = [
  { x: 49, y: 47, d: 0 },
  { x: 53, y: 51, d: 1.3 },
  { x: 46, y: 53, d: 2.1 },
  { x: 55, y: 45, d: 3.4 },
]

export function HeroBackdrop({ cluster }: { cluster: string | null }) {
  return (
    <div className="hero-bg" aria-hidden="true">
      <div className="hero-plane">
        {cluster ? (
          // biome-ignore lint/performance/noImgElement: a static map served by the site itself
          <img src={`/mapas/${cluster}`} alt="" />
        ) : null}
        <div className="hero-grid" />
        <div className="zerg ours">
          {OURS.map((p) => (
            <i key={`${p.x}:${p.y}`} style={{ left: `${p.x}px`, top: `${p.y}px`, animationDelay: `${p.d}s` } as CSSProperties} />
          ))}
        </div>
        <div className="zerg theirs">
          {THEIRS.map((p) => (
            <i key={`${p.x}:${p.y}`} style={{ left: `${p.x}px`, top: `${p.y}px`, animationDelay: `${p.d}s` } as CSSProperties} />
          ))}
        </div>
        {PINGS.map((p) => (
          <span
            key={`${p.x}:${p.y}`}
            className="ping"
            style={{ left: `${p.x}%`, top: `${p.y}%`, animationDelay: `${p.d}s` } as CSSProperties}
          />
        ))}
        <div className="hero-scan" />
      </div>
    </div>
  )
}
