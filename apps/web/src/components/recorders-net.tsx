'use client'

// "More recorders, more of the fight" (lib/recorders-net.ts): it opens close on you recording and three
// players around you, what the app read from each in a bubble; then the camera pulls back over the whole
// fight while the guild's other recorders open the app, each lighting the players around it, linked by
// dotted lines; who nobody saw stays dark. Plays once in view; without the script or with reduced motion it
// shows the whole fight at once.

import { type CSSProperties, useEffect, useRef, useState } from 'react'
import {
  NET_CENTER,
  NET_HEIGHT,
  NET_INTRO_MS,
  NET_LINKS,
  NET_NODES,
  NET_RECORDERS,
  NET_WIDTH,
  netCoverage,
  recorderAt,
} from '../lib/recorders-net'

const css = (vars: Record<string, string | number>) => vars as CSSProperties
const RENDER = 'https://render.albiononline.com/v1/item/'

export interface NetIntro {
  name: string
  weaponId: string
  /** What the app read from them, already in the reader's language. */
  said: string
}

export function RecordersNet({
  intro,
  you,
  weapons,
  counter,
  legend,
}: {
  intro: NetIntro[]
  you: string
  /** Weapons the other players fight with (a real fight's), in turn. */
  weapons: string[]
  /** Each recorder's counter ("3 gravadores · 61% da luta vista"), already in the reader's language. */
  counter: string[]
  legend: [string, string, string]
}) {
  const ref = useRef<HTMLDivElement>(null)
  // '': the whole fight (no script, reduced motion); armed: close on you, waiting; armed play: running
  const [state, setState] = useState<'' | 'armed' | 'armed play'>('')
  const [on, setOn] = useState(NET_RECORDERS.length)
  useEffect(() => {
    const el = ref.current
    if (!el || !('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    // already in view as the page opens (a link to it): just show it
    const box = el.getBoundingClientRect()
    if (box.top < window.innerHeight && box.bottom > 0) return
    setState('armed')
    setOn(1)
    const timers: ReturnType<typeof setTimeout>[] = []
    const seen = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return
        seen.disconnect()
        setState('armed play')
        netCoverage().forEach((c, i) => {
          if (i) timers.push(setTimeout(() => setOn(c.recorders), c.at))
        })
      },
      { rootMargin: '0px 0px -35% 0px' },
    )
    seen.observe(el)
    return () => {
      seen.disconnect()
      for (const t of timers) clearTimeout(t)
    }
  }, [])

  const [cx, cy] = NET_CENTER
  return (
    <div ref={ref} className={`net ${state}`} style={css({ '--intro': `${NET_INTRO_MS}ms` })}>
      <svg viewBox={`0 0 ${NET_WIDTH} ${NET_HEIGHT}`} role="img" aria-label={counter[counter.length - 1]}>
        <defs>
          <clipPath id="net-round" clipPathUnits="objectBoundingBox">
            <circle cx="0.5" cy="0.5" r="0.5" />
          </clipPath>
        </defs>
        <g className="net-cam" style={css({ transformOrigin: `${cx}px ${cy}px` })}>
          {NET_LINKS.map((l) => (
            <line
              key={`${l.a.join()}-${l.b.join()}`}
              className={`net-link${l.at < 0 ? ' dark' : ''}${l.at === 0 ? ' first' : ''}`}
              x1={l.a[0]}
              y1={l.a[1]}
              x2={l.b[0]}
              y2={l.b[1]}
              style={css({ '--at': `${Math.max(0, l.at)}ms` })}
            />
          ))}
          {NET_NODES.map((n, i) => {
            const first = n.intro != null ? intro[n.intro] : undefined
            const size = n.size
            return (
              <g
                key={`${n.x}-${n.y}`}
                className={`net-node ${n.ours ? 'ours' : 'theirs'}${n.at < 0 ? ' dark' : ''}${first ? ' first' : ''}`}
                style={css({ '--at': `${Math.max(0, n.at)}ms` })}
                transform={`translate(${n.x} ${n.y})`}
              >
                <g className="net-body">
                  <circle r={size / 2 + 3} className="net-ring" />
                  <image
                    href={`${RENDER}${encodeURIComponent(first?.weaponId ?? weapons[i % weapons.length] ?? '')}.png?size=64`}
                    x={-size / 2}
                    y={-size / 2}
                    width={size}
                    height={size}
                    clipPath="url(#net-round)"
                  />
                  {first ? (
                    <>
                      <text className="net-name" y={size / 2 + 22}>
                        {first.name}
                      </text>
                      <foreignObject
                        className="net-bubble"
                        x={-130}
                        y={-size / 2 - 66}
                        width={260}
                        height={52}
                        style={css({ '--i': n.intro ?? 0 })}
                      >
                        <p>{first.said}</p>
                      </foreignObject>
                    </>
                  ) : null}
                </g>
              </g>
            )
          })}
          {NET_RECORDERS.map(([x, y], i) => (
            <g
              key={`r${x}-${y}`}
              className={`net-rec${i === 0 ? ' you' : ''}`}
              style={css({ '--at': `${recorderAt(i)}ms` })}
              transform={`translate(${x} ${y}) scale(${i === 0 ? 1.6 : 1})`}
            >
              <g className="net-body">
                <circle r={30} className="net-pulse" />
                <rect x={-21} y={-21} width={42} height={42} rx={11} className="net-app" />
                <path d="M3.8 -9.5 L-5.3 2.7 L0.5 2.7 L-2.4 9 L6.6 -2.9 L0.8 -2.9 Z" className="net-bolt" transform="scale(1.4)" />
                {i === 0 ? (
                  <text className="net-name" y={40}>
                    {you}
                  </text>
                ) : null}
              </g>
            </g>
          ))}
        </g>
      </svg>
      <div className="net-count" aria-live="polite">
        <b>{counter[on - 1]}</b>
        <span>
          <i className="net-key ours" /> {legend[0]}
        </span>
        <span>
          <i className="net-key theirs" /> {legend[1]}
        </span>
        <span>
          <i className="net-key dim" /> {legend[2]}
        </span>
      </div>
    </div>
  )
}
