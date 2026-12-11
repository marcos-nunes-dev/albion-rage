// The home's "more recorders, more of the fight" picture (components/recorders-net.tsx): it opens close on
// one player recording and three players around them, then pulls back over the whole fight while the
// guild's other recorders open the app, each lighting the players around it. Pure and fixed (a seeded
// layout): the server counts what each recorder adds, the browser only draws it.

export const NET_WIDTH = 1600
export const NET_HEIGHT = 720
export const NET_CENTER: [number, number] = [800, 360]
/** How far a recorder sees, as the game shows players around the camera. */
export const NET_SIGHT = 330
/** When the camera starts pulling back (ms), and how long each new recorder waits after the one before. */
export const NET_INTRO_MS = 3600
export const NET_RECORDER_MS = 900
/** How fast the light spreads from a recorder to the players it sees (px of the picture per ms). */
const SPREAD = 0.55

export interface NetNode {
  x: number
  y: number
  ours: boolean
  /** The recorder that sees it first (index in NET_RECORDERS); -1: no recorder does (no data). */
  by: number
  /** When it lights up (ms from the start); the intro's players are lit from the start. */
  at: number
  /** One of the intro's three players (named, with what the app read from them). */
  intro?: number
  /** Its size on the picture (players differ, as in a real zerg's spread). */
  size: number
}

/** The recorders: you in the middle, then the others in the order they open the app. */
export const NET_RECORDERS: [number, number][] = [NET_CENTER, [330, 200], [1270, 180], [500, 590], [1180, 570], [120, 470]]

/** When each recorder opens the app (ms from the start). */
export const recorderAt = (i: number) => (i === 0 ? 0 : NET_INTRO_MS + 400 + (i - 1) * NET_RECORDER_MS)

/** The intro's three players, around you (as in a drop: two of ours, one of theirs). */
const INTRO: [number, number, boolean][] = [
  [560, 390, true],
  [1010, 250, true],
  [1010, 520, false],
]

function seeded(seed: number) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}

const dist = (a: [number, number], b: { x: number; y: number }) => Math.hypot(a[0] - b.x, a[1] - b.y)

function build(): NetNode[] {
  const rand = seeded(20261211)
  const nodes: NetNode[] = INTRO.map(([x, y, ours], i) => ({ x, y, ours, by: 0, at: 0, intro: i, size: 44 }))
  const step = 96
  for (let y = 30; y < NET_HEIGHT - 10; y += step * 0.86)
    for (let x = 20 + (Math.round(y / step) % 2) * (step / 2); x < NET_WIDTH - 10; x += step) {
      const p = { x: Math.round(x + (rand() - 0.5) * 50), y: Math.round(y + (rand() - 0.5) * 40) }
      if (rand() < 0.1) continue
      // room around you, the intro's players and the other recorders
      if (dist(NET_CENTER, p) < 130) continue
      if ([...NET_RECORDERS, ...INTRO.map(([ix, iy]) => [ix, iy] as [number, number])].some((r) => dist(r, p) < 75)) continue
      // a recorder sees the player when it is in sight; the first one to open the app lights it
      const by = NET_RECORDERS.findIndex((r) => dist(r, p) <= NET_SIGHT)
      const at = by < 0 ? -1 : Math.max(NET_INTRO_MS, recorderAt(by)) + dist(NET_RECORDERS[by] as [number, number], p) / SPREAD
      nodes.push({ ...p, ours: p.x < NET_WIDTH * 0.5 + (rand() - 0.5) * 300, by, at: Math.round(at), size: Math.round(20 + rand() * 16) })
    }
  return nodes
}

export const NET_NODES: NetNode[] = build()

/** The dotted links: each player to its two nearest (players or recorders), once each. */
export const NET_LINKS: { a: [number, number]; b: [number, number]; at: number }[] = (() => {
  const points = [
    ...NET_RECORDERS.map((r, i) => ({ x: r[0], y: r[1], at: recorderAt(i) })),
    ...NET_NODES.map((n) => ({ x: n.x, y: n.y, at: n.at })),
  ]
  const seen = new Set<string>()
  // you and the intro's three players, linked from the start (as close as the camera opens)
  const out: { a: [number, number]; b: [number, number]; at: number }[] = INTRO.map(([x, y]) => ({ a: NET_CENTER, b: [x, y], at: 0 }))
  for (const p of points) {
    const near = points
      .filter((q) => q !== p)
      .map((q) => ({ q, d: Math.hypot(q.x - p.x, q.y - p.y) }))
      .filter(({ d }) => d < 160)
      .sort((u, v) => u.d - v.d)
      .slice(0, 2)
    for (const { q } of near) {
      const key =
        [p.x, p.y, q.x, q.y].join(',') < [q.x, q.y, p.x, p.y].join(',') ? `${p.x},${p.y}-${q.x},${q.y}` : `${q.x},${q.y}-${p.x},${p.y}`
      if (seen.has(key)) continue
      seen.add(key)
      // a link shows once both ends are lit (a dark end: never)
      const at = p.at < 0 || q.at < 0 ? -1 : Math.max(p.at, q.at)
      out.push({ a: [p.x, p.y], b: [q.x, q.y], at })
    }
  }
  return out
})()

/** What each recorder adds: how many players are seen once it is on, as a share of the fight. */
export function netCoverage(): { recorders: number; share: number; at: number }[] {
  const total = NET_NODES.length + NET_RECORDERS.length
  return NET_RECORDERS.map((_, i) => {
    const seen = NET_NODES.filter((n) => n.by >= 0 && n.by <= i).length + i + 1
    return { recorders: i + 1, share: Math.round((seen / total) * 100), at: recorderAt(i) }
  })
}
