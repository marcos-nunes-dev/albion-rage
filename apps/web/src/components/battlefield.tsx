'use client'

// The home backdrop's fight: two zergs on the zone map. Each player wanders on their own around their
// zerg; the zergs close in, players drop skills (a cast line, then the area opening on the ground), the
// ones caught may die (an X that fades out) and a new player walks in from the back. Loops forever.
// Pauses off screen; draws one still frame for reduced motion.

import { useEffect, useRef } from 'react'

const SIZE = 920
const SCALE = 2
const COLORS = ['232 232 232', '255 84 112'] as const
const HOME = [
  [250, 280],
  [690, 660],
] as const
const FRONT = [
  [425, 420],
  [515, 520],
] as const
const PER_TEAM = [24, 22] as const
const CYCLE = 18
const DEAD_FOR = 2.6
const RESPAWN_AFTER = 1.2

interface Unit {
  team: 0 | 1
  x: number
  y: number
  vx: number
  vy: number
  ox: number
  oy: number
  retarget: number
  cooldown: number
  speed: number
  born: number
  dead: number | null
}

interface Fx {
  kind: 'cast' | 'area' | 'death'
  team: 0 | 1
  x: number
  y: number
  fx: number
  fy: number
  r: number
  t0: number
  dur: number
  resolved?: boolean
}

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** 0 apart, 1 fighting: close in, hold, pull back. */
const engagement = (t: number) => {
  const c = (t % CYCLE) / CYCLE
  return smooth(0.05, 0.35, c) * (1 - smooth(0.72, 0.95, c))
}

function center(team: 0 | 1, t: number): [number, number] {
  const e = engagement(t)
  const h = HOME[team]
  const f = FRONT[team]
  // the whole zerg sways a little, so the fight line moves
  const sway = Math.sin(t * 0.4 + team * 2) * 25
  return [h[0] + (f[0] - h[0]) * e + sway, h[1] + (f[1] - h[1]) * e - sway * 0.6]
}

function spawn(team: 0 | 1, t: number, atHome: boolean): Unit {
  const [cx, cy] = atHome ? HOME[team] : center(team, t)
  const a = Math.random() * Math.PI * 2
  const r = Math.sqrt(Math.random()) * 70
  // newcomers walk in from behind the zerg
  const back = atHome ? (team === 0 ? -60 : 60) : 0
  return {
    team,
    x: cx + Math.cos(a) * r + back,
    y: cy + Math.sin(a) * r + back,
    vx: 0,
    vy: 0,
    ox: Math.cos(a) * r,
    oy: Math.sin(a) * r,
    retarget: t + Math.random() * 2,
    cooldown: t + 1 + Math.random() * 4,
    speed: 0.7 + Math.random() * 0.6,
    born: t,
    dead: null,
  }
}

function step(units: Unit[], fx: Fx[], t: number, dt: number) {
  const e = engagement(t)
  for (const u of units) {
    if (u.dead !== null) continue
    if (t > u.retarget) {
      // a new spot around the zerg: players never stand still in a ZvZ
      const a = Math.random() * Math.PI * 2
      const r = Math.sqrt(Math.random()) * (80 - e * 25)
      u.ox = Math.cos(a) * r
      u.oy = Math.sin(a) * r
      u.retarget = t + 0.8 + Math.random() * 2.2
    }
    const [cx, cy] = center(u.team, t)
    const ax = (cx + u.ox - u.x) * 2.2 - u.vx * 2.4
    const ay = (cy + u.oy - u.y) * 2.2 - u.vy * 2.4
    u.vx += ax * dt
    u.vy += ay * dt
    const sp = Math.hypot(u.vx, u.vy)
    const max = 70 * u.speed
    if (sp > max) {
      u.vx *= max / sp
      u.vy *= max / sp
    }
    u.x += u.vx * dt
    u.y += u.vy * dt

    // drop a skill on the nearest enemy when the zergs are close
    if (e > 0.25 && t > u.cooldown) {
      u.cooldown = t + 1.5 + Math.random() * (5 - e * 3)
      let best: Unit | null = null
      let bestD = 260
      for (const o of units) {
        if (o.team === u.team || o.dead !== null) continue
        const d = Math.hypot(o.x - u.x, o.y - u.y)
        if (d < bestD) {
          best = o
          bestD = d
        }
      }
      if (best) {
        const tx = best.x + (Math.random() - 0.5) * 30
        const ty = best.y + (Math.random() - 0.5) * 30
        fx.push({ kind: 'cast', team: u.team, x: u.x, y: u.y, fx: tx, fy: ty, r: 0, t0: t, dur: 0.35 })
        fx.push({ kind: 'area', team: u.team, x: tx, y: ty, fx: tx, fy: ty, r: 26 + Math.random() * 30, t0: t + 0.3, dur: 1.3 })
      }
    }
  }

  // areas land: whoever is inside may fall
  for (const f of fx) {
    if (f.kind !== 'area' || f.resolved || t < f.t0) continue
    f.resolved = true
    for (const o of units) {
      if (o.team === f.team || o.dead !== null) continue
      if (Math.hypot(o.x - f.x, o.y - f.y) < f.r && Math.random() < 0.3) {
        o.dead = t
        fx.push({ kind: 'death', team: o.team, x: o.x, y: o.y, fx: o.x, fy: o.y, r: 0, t0: t, dur: 0.9 })
      }
    }
  }

  // the fallen fade out; a new player walks in
  for (let i = units.length - 1; i >= 0; i--) {
    const u = units[i]
    if (u && u.dead !== null && t - u.dead > DEAD_FOR + RESPAWN_AFTER) {
      units.splice(i, 1)
      units.push(spawn(u.team, t, true))
    }
  }
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i]
    if (f && t > f.t0 + f.dur) fx.splice(i, 1)
  }
}

function draw(ctx: CanvasRenderingContext2D, units: Unit[], fx: Fx[], t: number) {
  ctx.clearRect(0, 0, SIZE, SIZE)
  for (const f of fx) {
    const p = (t - f.t0) / f.dur
    if (p < 0) continue
    const c = COLORS[f.team]
    if (f.kind === 'cast') {
      const a = 1 - p
      ctx.strokeStyle = `rgb(${c} / ${0.55 * a})`
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(f.x, f.y)
      ctx.lineTo(f.x + (f.fx - f.x) * Math.min(1, p * 2), f.y + (f.fy - f.y) * Math.min(1, p * 2))
      ctx.stroke()
    } else if (f.kind === 'area') {
      // opens fast, then fades
      const open = 1 - (1 - Math.min(1, p * 4)) ** 3
      const a = 1 - smooth(0.35, 1, p)
      ctx.fillStyle = `rgb(${c} / ${0.13 * a})`
      ctx.strokeStyle = `rgb(${c} / ${0.75 * a})`
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.arc(f.x, f.y, f.r * open, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    } else {
      ctx.strokeStyle = `rgb(255 84 112 / ${1 - p})`
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.arc(f.x, f.y, 6 + p * 26, 0, Math.PI * 2)
      ctx.stroke()
    }
  }
  for (const u of units) {
    const c = COLORS[u.team]
    if (u.dead !== null) {
      const a = 1 - Math.min(1, (t - u.dead) / DEAD_FOR)
      if (a <= 0) continue
      const s = 6
      ctx.strokeStyle = `rgb(${c} / ${a})`
      ctx.lineWidth = 2.2
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(u.x - s, u.y - s)
      ctx.lineTo(u.x + s, u.y + s)
      ctx.moveTo(u.x + s, u.y - s)
      ctx.lineTo(u.x - s, u.y + s)
      ctx.stroke()
      continue
    }
    const a = Math.min(1, (t - u.born) / 1)
    ctx.fillStyle = `rgb(${c} / ${0.18 * a})`
    ctx.beginPath()
    ctx.arc(u.x, u.y, 11, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = `rgb(${c} / ${a})`
    ctx.beginPath()
    ctx.arc(u.x, u.y, 5.5, 0, Math.PI * 2)
    ctx.fill()
  }
}

export function Battlefield() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0)
    const units: Unit[] = []
    const fx: Fx[] = []
    for (const team of [0, 1] as const) for (let i = 0; i < PER_TEAM[team]; i++) units.push({ ...spawn(team, 0, false), born: -1 })

    // phones too: an endless animation under a 3D-turned, masked layer is what a phone's browser gave up
    // on when the screen turned (the page crashed in landscape)
    if (window.matchMedia('(prefers-reduced-motion: reduce), (max-width: 900px), (pointer: coarse)').matches) {
      // one still frame mid-fight
      for (let t = 0; t < CYCLE * 0.5; t += 1 / 30) step(units, fx, t, 1 / 30)
      draw(ctx, units, fx, CYCLE * 0.5)
      return
    }

    let frame = 0
    let visible = true
    let last = performance.now()
    let t = 0
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      t += dt
      step(units, fx, t, dt)
      draw(ctx, units, fx, t)
      frame = requestAnimationFrame(tick)
    }
    const io = new IntersectionObserver(([entry]) => {
      const on = !!entry?.isIntersecting
      if (on === visible) return
      visible = on
      cancelAnimationFrame(frame)
      if (on) {
        last = performance.now()
        frame = requestAnimationFrame(tick)
      }
    })
    io.observe(canvas)
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      io.disconnect()
    }
  }, [])
  return <canvas ref={ref} className="battlefield" width={SIZE * SCALE} height={SIZE * SCALE} />
}
