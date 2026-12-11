'use client'

// The home backdrop's fight: two zergs on a real zone map laid flat (turned like the game camera). Each
// player is their weapon's icon lying on the map like its tiles, edged in their side's colour; the skills' areas
// lie on the ground with them. It plays as a ZvZ goes: the zergs walk in as blobs and dance at range, then one side's
// tanks dash in and open their CC, the zerg collapses and drops its areas together, who is caught falls,
// the other side kites out, and the fallen walk back in from behind. The sides take turns engaging.
// Pauses off screen; one still frame for reduced motion and on phones.

import { useEffect, useRef } from 'react'

/** The map's own size (its canvas units). */
const SIZE = 920
const SCALE = 2
const COLORS = ['236 236 236', '255 84 112'] as const
const HOME = [
  [270, 340],
  [750, 330],
] as const
const CYCLE = 17
const DEAD_FOR = 2.8
const BACK_AFTER = 3.2
const ICON = 'https://render.albiononline.com/v1/item/'

type Role = 'tank' | 'dps' | 'heal' | 'support'
/** A ZvZ party's shape: who stands where, the weapons the zergs really bring. */
const COMP: [Role, string][] = [
  ['tank', 'T8_2H_MACE'],
  ['tank', 'T8_2H_POLEHAMMER'],
  ['tank', 'T6_MAIN_ROCKMACE_KEEPER'],
  ['support', 'T8_MAIN_ARCANESTAFF_UNDEAD'],
  ['support', 'T6_2H_ARCANESTAFF_HELL'],
  ['support', 'T6_MAIN_CURSEDSTAFF_UNDEAD'],
  ['dps', 'T6_2H_ICECRYSTAL_UNDEAD'],
  ['dps', 'T8_2H_LONGBOW'],
  ['dps', 'T6_2H_FIRE_RINGPAIR_AVALON'],
  ['dps', 'T6_2H_AXE_AVALON'],
  ['dps', 'T8_2H_KNUCKLES_SET3'],
  ['dps', 'T6_2H_DUALSCIMITAR_UNDEAD'],
  ['dps', 'T8_2H_BOW_HELL'],
  ['dps', 'T6_2H_HARPOON_HELL'],
  ['heal', 'T6_MAIN_HOLYSTAFF_AVALON'],
  ['heal', 'T6_2H_NATURESTAFF_KEEPER'],
  ['heal', 'T8_2H_WILDSTAFF'],
]
/** How far toward the enemy each job stands in the blob (tanks ahead, healers behind). */
const DEPTH: Record<Role, number> = { tank: 70, support: 22, dps: -6, heal: -72 }

interface Unit {
  team: 0 | 1
  role: Role
  weapon: string
  x: number
  y: number
  /** Their spot in the blob: along the line to the enemy, and across it. */
  fwd: number
  side: number
  speed: number
  born: number
  dead: number | null
  stunned: number
  dash: number
  /** Where they last clicked to walk, when they click again, and how late they read the call. */
  /** Their pace and heading, eased: they speed up, turn and slow down instead of snapping. */
  vx: number
  vy: number
  gx: number
  gy: number
  click: number
  lag: number
}

interface Fx {
  kind: 'cc' | 'drop' | 'poke' | 'heal'
  team: 0 | 1
  x: number
  y: number
  r: number
  /** When the area shows (its indicator), and when it goes off. */
  t0: number
  hit: number
  dur: number
  done?: boolean
}

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const rand = (a: number, b: number) => a + Math.random() * (b - a)

/** This cycle's engaging side, and where in the cycle we are (0–1). */
const phase = (t: number) => ({ c: (t % CYCLE) / CYCLE, engager: (Math.floor(t / CYCLE) % 2) as 0 | 1 })

/** Where each zerg's blob is: walk in, dance at range, the engager collapses, the other kites out. */
function center(team: 0 | 1, t: number): [number, number] {
  const { c, engager } = phase(t)
  const h = HOME[team]
  const o = HOME[team === 0 ? 1 : 0]
  const dx = o[0] - h[0]
  const dy = o[1] - h[1]
  // from home to range (a third of the way), then the engager runs into them and the engaged gives ground
  const range = smooth(0.04, 0.3, c) * (1 - smooth(0.74, 0.97, c)) * 0.26
  const engaging = team === engager
  const collapse = engaging ? smooth(0.42, 0.5, c) * (1 - smooth(0.6, 0.8, c)) * 0.22 : 0
  const kite = engaging ? 0 : smooth(0.5, 0.64, c) * (1 - smooth(0.74, 0.95, c)) * -0.16
  const f = range + collapse + kite
  // both blobs dance sideways while they hold at range
  const dance = Math.sin(t * 0.9) * 34 * smooth(0.2, 0.32, c) * (1 - smooth(0.42, 0.5, c))
  const len = Math.hypot(dx, dy)
  return [h[0] + dx * f - (dy / len) * dance, h[1] + dy * f + (dx / len) * dance]
}

function spot(u: Unit, t: number): [number, number] {
  const [cx, cy] = center(u.team, t)
  const o = HOME[u.team === 0 ? 1 : 0]
  const h = HOME[u.team]
  const len = Math.hypot(o[0] - h[0], o[1] - h[1])
  const fx = (o[0] - h[0]) / len
  const fy = (o[1] - h[1]) / len
  return [cx + fx * u.fwd - fy * u.side, cy + fy * u.fwd + fx * u.side]
}

function spawn(team: 0 | 1, i: number, t: number, walkIn: boolean): Unit {
  const [role, weapon] = COMP[i % COMP.length] as [Role, string]
  const u: Unit = {
    team,
    role,
    weapon,
    x: 0,
    y: 0,
    fwd: DEPTH[role] + rand(-24, 24),
    side: rand(-95, 95),
    speed: rand(88, 100),
    born: t,
    dead: null,
    stunned: 0,
    dash: 0,
    vx: 0,
    vy: 0,
    gx: 0,
    gy: 0,
    click: t + rand(0, 1.2),
    lag: rand(0, 0.9),
  }
  const [sx, sy] = spot(u, t)
  // the fallen walk back in from behind their side
  const back = walkIn ? (team === 0 ? -170 : 170) : 0
  u.x = sx + back
  u.y = sy
  u.gx = u.x
  u.gy = u.y
  return u
}

const enemyCenter = (team: 0 | 1, t: number) => center(team === 0 ? 1 : 0, t)

function step(units: Unit[], fx: Fx[], t: number, dt: number, prevC: number) {
  const { c, engager } = phase(t)
  const crossed = (at: number) => prevC < at && c >= at
  const alive = (team: 0 | 1, role?: Role) => units.filter((u) => u.team === team && u.dead === null && (!role || u.role === role))
  const target = engager === 0 ? 1 : 0

  // the engage: the tanks dash in and open their CC on the enemy blob
  if (crossed(0.42)) {
    const [ex, ey] = enemyCenter(engager, t)
    for (const u of alive(engager, 'tank')) u.dash = t + 0.35
    fx.push({ kind: 'cc', team: engager, x: ex + rand(-15, 15), y: ey + rand(-15, 15), r: 105, t0: t + 0.2, hit: t + 0.55, dur: 1.4 })
  }
  // the drop: the damage lands together, a beat after the CC
  if (crossed(0.47)) {
    const [ex, ey] = enemyCenter(engager, t)
    const dps = alive(engager, 'dps').length + alive(engager, 'support').length
    for (let i = 0; i < Math.max(3, Math.round(dps * 0.7)); i++) {
      const a = rand(0, Math.PI * 2)
      const r = Math.sqrt(Math.random()) * 75
      fx.push({
        kind: 'drop',
        team: engager,
        x: ex + Math.cos(a) * r,
        y: ey + Math.sin(a) * r,
        r: rand(34, 52),
        t0: t + rand(0, 0.15),
        hit: t + rand(0.55, 0.75),
        dur: 1.6,
      })
    }
  }
  // the engaged side's healers answer
  if (crossed(0.53))
    for (const u of alive(target, 'heal')) fx.push({ kind: 'heal', team: target, x: u.x, y: u.y, r: 70, t0: t, hit: t, dur: 1.2 })
  // pokes while they hold at range
  if (c > 0.24 && c < 0.4 && Math.random() < dt * 2.2) {
    const team = (Math.random() < 0.5 ? 0 : 1) as 0 | 1
    const [ex, ey] = enemyCenter(team, t)
    fx.push({ kind: 'poke', team, x: ex + rand(-70, 70), y: ey + rand(-70, 70), r: rand(18, 26), t0: t, hit: t + 0.45, dur: 0.9 })
  }

  for (const u of units) {
    if (u.dead !== null) continue
    if (t < u.stunned) {
      // caught: they stop where they are
      u.vx = 0
      u.vy = 0
      continue
    }
    let speed = u.speed
    if (t < u.dash) {
      ;[u.gx, u.gy] = enemyCenter(u.team, t)
      speed = 360
    } else if (t > u.click) {
      // each one on their own beat: they read the call a little late, click near their spot in the blob (never
      // quite on it), and sometimes stand still a moment (casting, looking at the map) before the next click
      const [sx, sy] = spot(u, t - u.lag)
      const a = rand(0, Math.PI * 2)
      const r = rand(0, 20)
      if (Math.random() < 0.12) {
        u.gx = u.x
        u.gy = u.y
      } else {
        u.gx = sx + Math.cos(a) * r
        u.gy = sy + Math.sin(a) * r
      }
      u.click = t + rand(0.6, 1.9)
    }
    // click to move: toward the click at their pace, easing into the turn and slowing as they arrive
    const dx = u.gx - u.x
    const dy = u.gy - u.y
    const d = Math.hypot(dx, dy)
    const want = d > 0.5 ? Math.min(speed, d * 3) / d : 0
    const ease = 1 - Math.exp(-dt * (t < u.dash ? 14 : 5))
    u.vx += (dx * want - u.vx) * ease
    u.vy += (dy * want - u.vy) * ease
    u.x += u.vx * dt
    u.y += u.vy * dt
  }

  // areas go off: the CC holds who it caught, the drop takes some of them
  for (const f of fx) {
    if (f.done || t < f.hit || f.kind === 'heal') continue
    f.done = true
    for (const o of units) {
      if (o.team === f.team || o.dead !== null || Math.hypot(o.x - f.x, o.y - f.y) > f.r) continue
      if (f.kind === 'cc') o.stunned = t + 1.1
      else if (f.kind === 'drop' && Math.random() < 0.32) o.dead = t
    }
  }

  // the fallen fade out; a while later they walk back in
  for (let i = units.length - 1; i >= 0; i--) {
    const u = units[i]
    if (u && u.dead !== null && t - u.dead > DEAD_FOR + BACK_AFTER)
      units[i] = spawn(
        u.team,
        COMP.findIndex(([, w]) => w === u.weapon),
        t,
        true,
      )
  }
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i]
    if (f && t > f.hit + f.dur) fx.splice(i, 1)
  }
}

/** The skills' areas, on the ground: the indicator first, then it goes off and fades. */
function drawGround(ctx: CanvasRenderingContext2D, fx: Fx[], t: number) {
  ctx.clearRect(0, 0, SIZE, SIZE)
  for (const f of fx) {
    if (t < f.t0) continue
    const c = f.kind === 'heal' ? '120 220 160' : COLORS[f.team]
    ctx.lineWidth = 1.5
    if (t < f.hit) {
      // the indicator: its outline, filling up to the moment it goes off
      const p = (t - f.t0) / (f.hit - f.t0)
      ctx.strokeStyle = `rgb(${c} / 0.55)`
      ctx.fillStyle = `rgb(${c} / 0.07)`
      ctx.beginPath()
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = `rgb(${c} / 0.16)`
      ctx.beginPath()
      ctx.arc(f.x, f.y, f.r * p, 0, Math.PI * 2)
      ctx.fill()
      continue
    }
    const p = (t - f.hit) / f.dur
    const a = 1 - smooth(0, 1, p)
    const grow = f.kind === 'heal' ? 0.4 + 0.6 * smooth(0, 0.5, p) : 1 + p * 0.08
    ctx.fillStyle = `rgb(${c} / ${(f.kind === 'heal' ? 0.1 : 0.3) * a})`
    ctx.strokeStyle = `rgb(${c} / ${0.8 * a})`
    ctx.beginPath()
    ctx.arc(f.x, f.y, f.r * grow, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
  }
}

/** The players, lying on the map like its tiles: their weapon's icon, a rounded square edged in their side's colour. */
function drawUnits(ctx: CanvasRenderingContext2D, units: Unit[], t: number, icons: Map<string, HTMLImageElement>) {
  for (const u of units) {
    const fade = u.dead !== null ? 1 - Math.min(1, (t - u.dead) / DEAD_FOR) : Math.min(1, (t - u.born) / 0.8)
    if (fade <= 0) continue
    const s = u.dead !== null ? 22 : 26
    const x = u.x - s / 2
    const y = u.y - s / 2
    ctx.save()
    ctx.globalAlpha = fade
    ctx.beginPath()
    ctx.roundRect(x, y, s, s, 6)
    ctx.fillStyle = 'rgb(12 13 15 / 0.92)'
    ctx.fill()
    const img = icons.get(u.weapon)
    if (img?.complete && img.naturalWidth) {
      ctx.save()
      ctx.clip()
      if (u.dead !== null) ctx.filter = 'grayscale(1) brightness(0.55)'
      // the game's icons have a margin: drawn a little larger, cut by the square
      const m = s * 0.18
      ctx.drawImage(img, x - m, y - m, s + 2 * m, s + 2 * m)
      ctx.restore()
    }
    ctx.lineWidth = 1.6
    ctx.strokeStyle = u.dead !== null ? 'rgb(120 120 120 / 0.5)' : `rgb(${COLORS[u.team]} / 0.6)`
    ctx.stroke()
    // held by a CC: a ring turning around them
    if (u.dead === null && t < u.stunned) {
      ctx.strokeStyle = 'rgb(255 214 102 / 0.85)'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.arc(u.x, u.y, s * 0.8, t * 6, t * 6 + Math.PI * 1.3)
      ctx.stroke()
    }
    ctx.restore()
  }
}

export function Battlefield({ cluster }: { cluster: string | null }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0)

    const icons = new Map<string, HTMLImageElement>()
    for (const [, w] of COMP) {
      const img = new Image()
      img.decoding = 'async'
      img.src = `${ICON}${w}.png?size=64`
      icons.set(w, img)
    }
    const frame = (units: Unit[], fx: Fx[], t: number) => {
      drawGround(ctx, fx, t)
      drawUnits(ctx, units, t, icons)
    }

    const units: Unit[] = []
    const fx: Fx[] = []
    for (const team of [0, 1] as const)
      for (let i = 0; i < COMP.length + (team ? 0 : 2); i++) units.push({ ...spawn(team, i, 0, false), born: -1 })

    // phones too: an endless animation under a 3D-turned, masked layer is what a phone's browser gave up
    // on when the screen turned (the page crashed in landscape)
    if (window.matchMedia('(prefers-reduced-motion: reduce), (max-width: 900px), (pointer: coarse)').matches) {
      // one still frame mid-drop, drawn again as the icons come in
      let prev = 0
      for (let t = 0; t < CYCLE * 0.49; t += 1 / 30) {
        step(units, fx, t, 1 / 30, prev)
        prev = phase(t).c
      }
      const still = () => frame(units, fx, CYCLE * 0.49)
      still()
      for (const img of icons.values()) img.addEventListener('load', still, { once: true })
      return
    }

    let raf = 0
    let visible = true
    let last = performance.now()
    let t = 0
    let prev = 0
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      t += dt
      step(units, fx, t, dt, prev)
      prev = phase(t).c
      frame(units, fx, t)
      raf = requestAnimationFrame(tick)
    }
    const io = new IntersectionObserver(([entry]) => {
      const on = !!entry?.isIntersecting
      if (on === visible) return
      visible = on
      cancelAnimationFrame(raf)
      if (on) {
        last = performance.now()
        raf = requestAnimationFrame(tick)
      }
    })
    io.observe(canvas)
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      io.disconnect()
    }
  }, [])
  return (
    <div className="hero-plane">
      {cluster ? (
        // biome-ignore lint/performance/noImgElement: a static map served by the site itself
        <img src={`/mapas/${cluster}`} alt="" />
      ) : null}
      <div className="hero-grid" />
      <canvas ref={ref} className="battlefield" width={SIZE * SCALE} height={SIZE * SCALE} />
      <div className="hero-scan" />
    </div>
  )
}
