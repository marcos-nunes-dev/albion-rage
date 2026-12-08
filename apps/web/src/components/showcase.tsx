'use client'

// Screenshots of a report (the demo's invented fight, current style), one at a time: a list of what each
// shows on the left, the picture in a window on the right. Advances on its own, pauses on hover.

import { type Lang, translator } from '@ang/i18n/web'
import { useEffect, useState } from 'react'

const SHOTS = [
  {
    src: '/shots/guildas.jpg',
    w: 2688,
    h: 960,
    title: 'Aliança por aliança',
    text: 'Quem estava na luta, guilda por guilda: abates, dano, cura e CC. E o nosso lado contra cada aliança ou guilda, separado.',
  },
  {
    src: '/shots/ritmo.jpg',
    w: 2658,
    h: 1070,
    title: 'Ritmo da luta',
    text: 'Cada ataque, defesa, abate e morte na linha do tempo, com o dano causado e recebido segundo a segundo.',
  },
  {
    src: '/shots/drop.jpg',
    w: 1984,
    h: 998,
    title: 'O drop, skill a skill',
    text: 'Quem soltou o quê e quando, contado a partir da primeira skill, jogador por jogador.',
  },
  {
    src: '/shots/miras.jpg',
    w: 600,
    h: 712,
    title: 'Miras e inimigos',
    text: 'Onde cada skill caiu sobre o mapa real da zona, a área de cada uma e os inimigos em volta.',
  },
  {
    src: '/shots/ordem.jpg',
    w: 2616,
    h: 878,
    title: 'Ordem das skills',
    text: 'A sequência completa: momento, função no drop, inimigos atingidos, dano e distância do centro do drop.',
  },
]

const EVERY_MS = 7000

export function Showcase({ lang }: { lang: Lang }) {
  const t = translator(lang)
  const [on, setOn] = useState(0)
  const [paused, setPaused] = useState(false)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `on` restarts the timer whenever the shot changes (a click too)
  useEffect(() => {
    if (paused || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timer = setTimeout(() => setOn((i) => (i + 1) % SHOTS.length), EVERY_MS)
    return () => clearTimeout(timer)
  }, [on, paused])

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: hover only pauses the slideshow
    <div className="showcase" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <ol className="show-list">
        {SHOTS.map((s, i) => (
          <li key={s.src}>
            <button type="button" className={i === on ? 'on' : undefined} onClick={() => setOn(i)} aria-pressed={i === on}>
              <span className="fig-label">0{i + 1}</span>
              <b>{t(s.title)}</b>
              <span className="show-text">{t(s.text)}</span>
              {i === on ? <i className={`show-progress${paused ? ' paused' : ''}`} style={{ animationDuration: `${EVERY_MS}ms` }} /> : null}
            </button>
          </li>
        ))}
      </ol>
      <div className="window show-frame">
        {SHOTS.map((s, i) => (
          // biome-ignore lint/performance/noImgElement: static screenshots served as they are
          <img
            key={s.src}
            src={s.src}
            width={s.w}
            height={s.h}
            alt={t('{title}: captura de um relatório real', { title: t(s.title) })}
            className={i === on ? 'on' : undefined}
            loading={i ? 'lazy' : 'eager'}
          />
        ))}
      </div>
    </div>
  )
}
