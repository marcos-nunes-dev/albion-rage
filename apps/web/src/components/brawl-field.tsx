'use client'

// The brawl card's fight (the home's "no count too"): both sides mixed in one melee on a floor laid flat,
// each player their weapon's icon edged in the card's colours (ours blue, theirs orange). Our hits land on
// them (a flash and the number rising), their healers pulse and their heal numbers rise back, and every few
// seconds we close on one of them (the focus ring) until they fall and walk back in. What the card measures,
// played: our damage against their healing, and the focus. Decorative only (lib/fight-canvas).

import { useEffect, useRef } from 'react'
import { drawToken, loadIcons, play, rand, type Walker, walk } from '../lib/fight-canvas'

const W = 720
const H = 300
const SCALE = 2
const OURS = '62 166 255'
const THEIRS = '255 122 69'
const SIDES: { weapons: string[]; healers: string[] }[] = [
  {
    weapons: [
      'T8_2H_MACE',
      'T6_2H_AXE_AVALON',
      'T8_2H_KNUCKLES_SET3',
      'T6_2H_DUALSCIMITAR_UNDEAD',
      'T6_2H_ICECRYSTAL_UNDEAD',
      'T8_2H_BOW_HELL',
    ],
    healers: ['T6_MAIN_HOLYSTAFF_AVALON', 'T8_2H_WILDSTAFF'],
  },
  {
    weapons: [
      'T8_2H_POLEHAMMER',
      'T6_2H_HARPOON_HELL',
      'T6_2H_FIRE_RINGPAIR_AVALON',
      'T8_2H_LONGBOW',
      'T6_MAIN_CURSEDSTAFF_UNDEAD',
      'T6_MAIN_ROCKMACE_KEEPER',
    ],
    healers: ['T6_2H_NATURESTAFF_KEEPER', 'T5_2H_HOLYSTAFF_CRYSTAL'],
  },
]
const DEAD_FOR = 2
const BACK_AFTER = 2.2

interface Player extends Walker {
  team: 0 | 1
  weapon: string
  healer: boolean
  born: number
  dead: number | null
  click: number
}

/** A hit or a heal: where it shows (on its player), its number, when. */
interface Pop {
  on: Player
  heal: boolean
  n: number
  t0: number
  dx: number
}

interface Pulse {
  x: number
  y: number
  t0: number
}

/** Somewhere in the melee: both sides over the same ground, each a little toward its own edge. */
function roam(p: Player) {
  p.gx = W / 2 + (p.team === 0 ? -45 : 45) + rand(-185, 185)
  p.gy = H / 2 + rand(-95, 95)
}

function spawn(team: 0 | 1, weapon: string, healer: boolean, t: number, walkIn: boolean): Player {
  const p: Player = { team, weapon, healer, x: 0, y: 0, vx: 0, vy: 0, gx: 0, gy: 0, born: t, dead: null, click: t + rand(0, 1) }
  roam(p)
  // the fallen walk back in from their side's edge
  p.x = walkIn ? (team === 0 ? -20 : W + 20) : p.gx
  p.y = p.gy
  return p
}

export function BrawlField() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0)
    const icons = loadIcons(SIDES.flatMap((s) => [...s.weapons, ...s.healers]))

    const players: Player[] = []
    SIDES.forEach((side, team) => {
      for (const w of side.weapons) players.push(spawn(team as 0 | 1, w, false, -1, false))
      for (const w of side.healers) players.push(spawn(team as 0 | 1, w, true, -1, false))
    })
    const pops: Pop[] = []
    const pulses: Pulse[] = []
    let focus: Player | null = null
    let focusSince = 0
    let nextFocus = 2
    let nextHit = 0
    const nextHeal = new Map<Player, number>()
    const alive = (team: 0 | 1) => players.filter((p) => p.team === team && p.dead === null)

    const step = (t: number, dt: number) => {
      // every few seconds we pick one of them, often a healer, and close on them
      if (!focus && t > nextFocus) {
        const them = alive(1)
        const healers = them.filter((p) => p.healer)
        const pool = Math.random() < 0.5 && healers.length ? healers : them
        focus = pool[Math.floor(Math.random() * pool.length)] ?? null
        focusSince = t
      }
      if (focus && (focus.dead !== null || t - focusSince > 2.4)) {
        if (focus.dead === null) {
          focus.dead = t
        }
        focus = null
        nextFocus = t + rand(2.5, 4)
      }

      // our hits: on the focus when there is one, otherwise on whoever is near
      if (t > nextHit) {
        nextHit = t + rand(0.16, 0.34)
        const ours = alive(0)
        const by = ours[Math.floor(Math.random() * ours.length)]
        if (by) {
          let on: Player | null = focus && Math.random() < 0.45 ? focus : null
          if (!on) {
            let best = 170
            for (const o of alive(1)) {
              const d = Math.hypot(o.x - by.x, o.y - by.y)
              if (d < best) {
                best = d
                on = o
              }
            }
          }
          if (on) pops.push({ on, heal: false, n: Math.round(rand(180, 1400)), t0: t, dx: rand(-18, 18) })
        }
      }
      // their healers pulse, and the heal rises on whoever is around them
      for (const h of alive(1).filter((p) => p.healer)) {
        const at = nextHeal.get(h) ?? t + rand(0.3, 1.2)
        nextHeal.set(h, at)
        if (t < at) continue
        nextHeal.set(h, t + rand(0.9, 1.5))
        pulses.push({ x: h.x, y: h.y, t0: t })
        for (const o of alive(1))
          if (Math.hypot(o.x - h.x, o.y - h.y) < 80 && Math.random() < 0.6)
            pops.push({ on: o, heal: true, n: Math.round(rand(300, 1100)), t0: t, dx: rand(-10, 10) })
      }

      for (const p of players) {
        if (p.dead !== null) continue
        if (t > p.click) {
          // on the focus: ours close in around them; otherwise each one roams the melee on their own beat
          if (focus && p.team === 0 && Math.random() < 0.75) {
            p.gx = focus.x + rand(-80, 80)
            p.gy = focus.y + rand(-60, 60)
          } else roam(p)
          p.click = t + rand(0.5, 1.4)
        }
        walk(p, p === focus ? 70 : 85, dt)
      }

      for (let i = players.length - 1; i >= 0; i--) {
        const p = players[i]
        if (p && p.dead !== null && t - p.dead > DEAD_FOR + BACK_AFTER) players[i] = spawn(p.team, p.weapon, p.healer, t, true)
      }
      for (let i = pops.length - 1; i >= 0; i--) if (t - (pops[i]?.t0 ?? 0) > 0.9) pops.splice(i, 1)
      for (let i = pulses.length - 1; i >= 0; i--) if (t - (pulses[i]?.t0 ?? 0) > 0.8) pulses.splice(i, 1)
    }

    const draw = (t: number) => {
      ctx.clearRect(0, 0, W, H)
      for (const u of pulses) {
        const p = (t - u.t0) / 0.8
        ctx.strokeStyle = `rgb(${THEIRS} / ${0.5 * (1 - p)})`
        ctx.fillStyle = `rgb(${THEIRS} / ${0.08 * (1 - p)})`
        ctx.lineWidth = 1.5
        ctx.beginPath()
        ctx.arc(u.x, u.y, 18 + p * 62, 0, Math.PI * 2)
        ctx.fill()
        ctx.stroke()
      }
      if (focus) {
        // the focus: a dashed ring turning around them
        ctx.save()
        ctx.strokeStyle = 'rgb(255 255 255 / 0.75)'
        ctx.lineWidth = 1.5
        ctx.setLineDash([5, 5])
        ctx.lineDashOffset = -t * 30
        ctx.beginPath()
        ctx.arc(focus.x, focus.y, 24, 0, Math.PI * 2)
        ctx.stroke()
        ctx.restore()
      }
      for (const p of players) {
        const fade = p.dead !== null ? 1 - Math.min(1, (t - p.dead) / DEAD_FOR) : Math.min(1, (t - p.born) / 0.6)
        if (fade <= 0) continue
        ctx.save()
        ctx.globalAlpha = fade
        drawToken(ctx, p.x, p.y, p.dead !== null ? 22 : 26, icons.get(p.weapon), p.team === 0 ? OURS : THEIRS, p.dead !== null)
        ctx.restore()
      }
      // the numbers, as the game floats them: ours in blue on them, their heals in orange
      ctx.font = '600 11px Inter, system-ui, sans-serif'
      ctx.textAlign = 'center'
      for (const n of pops) {
        const p = (t - n.t0) / 0.9
        const c = n.heal ? THEIRS : OURS
        if (!n.heal && p < 0.3) {
          ctx.strokeStyle = `rgb(${c} / ${0.8 * (1 - p / 0.3)})`
          ctx.lineWidth = 1.5
          ctx.beginPath()
          ctx.arc(n.on.x, n.on.y, 10 + p * 30, 0, Math.PI * 2)
          ctx.stroke()
        }
        ctx.fillStyle = `rgb(${c} / ${1 - p * p})`
        ctx.fillText(`${n.heal ? '+' : ''}${n.n}`, n.on.x + n.dx, n.on.y - 20 - p * 26)
      }
    }

    return play(canvas, icons, step, draw, 4.4)
  }, [])
  return (
    <div className="brawl-field" aria-hidden="true">
      <div className="brawl-plane">
        <canvas ref={ref} width={W * SCALE} height={H * SCALE} />
      </div>
    </div>
  )
}
