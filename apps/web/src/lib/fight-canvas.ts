// What the home's little fights on canvas share (components/battlefield.tsx, the hero's ZvZ;
// components/brawl-field.tsx, the brawl card): a player drawn as their weapon's icon edged in their side's
// colour, a click-to-move walk that eases, and the loop that plays only on screen (one still frame for
// reduced motion and on phones). Browser only.

export const rand = (a: number, b: number) => a + Math.random() * (b - a)

export const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

const ICON = 'https://render.albiononline.com/v1/item/'

/** The weapons' icons, loaded once each (the game's render service, as the report shows them). */
export function loadIcons(ids: Iterable<string>): Map<string, HTMLImageElement> {
  const icons = new Map<string, HTMLImageElement>()
  for (const id of ids) {
    if (icons.has(id)) continue
    const img = new Image()
    img.decoding = 'async'
    img.src = `${ICON}${id}.png?size=64`
    icons.set(id, img)
  }
  return icons
}

/** A player: their weapon's icon in a rounded square, edged in their side's colour (grey once fallen). */
export function drawToken(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  img: HTMLImageElement | undefined,
  rgb: string,
  fallen: boolean,
) {
  const left = x - size / 2
  const top = y - size / 2
  ctx.beginPath()
  ctx.roundRect(left, top, size, size, size * 0.23)
  ctx.fillStyle = 'rgb(12 13 15 / 0.92)'
  ctx.fill()
  if (img?.complete && img.naturalWidth) {
    ctx.save()
    ctx.clip()
    if (fallen) ctx.filter = 'grayscale(1) brightness(0.55)'
    // the game's icons have a margin: drawn a little larger, cut by the square
    const m = size * 0.18
    ctx.drawImage(img, left - m, top - m, size + 2 * m, size + 2 * m)
    ctx.restore()
  }
  ctx.lineWidth = 1.6
  ctx.strokeStyle = fallen ? 'rgb(120 120 120 / 0.5)' : `rgb(${rgb} / 0.6)`
  ctx.stroke()
}

/** Someone walking where they clicked: their pace eases into turns and slows as they arrive. */
export interface Walker {
  x: number
  y: number
  vx: number
  vy: number
  gx: number
  gy: number
}

export function walk(w: Walker, speed: number, dt: number, snap = 5) {
  const dx = w.gx - w.x
  const dy = w.gy - w.y
  const d = Math.hypot(dx, dy)
  const want = d > 0.5 ? Math.min(speed, d * 3) / d : 0
  const ease = 1 - Math.exp(-dt * snap)
  w.vx += (dx * want - w.vx) * ease
  w.vy += (dy * want - w.vy) * ease
  w.x += w.vx * dt
  w.y += w.vy * dt
}

/**
 * Plays a fight on a canvas while it is on screen. On phones and for reduced motion, one still frame at
 * `stillAt` seconds, drawn again as the icons come in (an endless animation under a 3D-turned, masked layer
 * is what a phone's browser gave up on when the screen turned: the page crashed in landscape).
 */
export function play(
  canvas: HTMLCanvasElement,
  icons: Map<string, HTMLImageElement>,
  step: (t: number, dt: number) => void,
  draw: (t: number) => void,
  stillAt: number,
): () => void {
  if (window.matchMedia('(prefers-reduced-motion: reduce), (max-width: 900px), (pointer: coarse)').matches) {
    for (let t = 0; t < stillAt; t += 1 / 30) step(t, 1 / 30)
    const still = () => draw(stillAt)
    still()
    for (const img of icons.values()) img.addEventListener('load', still, { once: true })
    return () => {}
  }
  let raf = 0
  let visible = true
  let last = performance.now()
  let t = 0
  const tick = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    t += dt
    step(t, dt)
    draw(t)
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
}
