// Isometric line drawings (the "FIG" illustrations): boxes projected at 30°, drawn back to front so
// nearer faces hide farther ones. Pure SVG, computed on the server.

export interface Box {
  x: number
  y: number
  z: number
  w: number
  d: number
  h: number
  /** drawn in the accent color */
  hot?: boolean
  /** dotted edges: a ghost of a box */
  ghost?: boolean
}

const C = Math.cos(Math.PI / 6)
const S = Math.sin(Math.PI / 6)
const proj = (x: number, y: number, z: number): [number, number] => [(x - y) * C, (x + y) * S - z]

const face = (pts: [number, number, number][]) =>
  `M${pts
    .map((p) =>
      proj(...p)
        .map((v) => v.toFixed(1))
        .join(' '),
    )
    .join('L')}Z`

function faces(b: Box): string[] {
  const { x, y, z, w, d, h } = b
  const X = x + w
  const Y = y + d
  const Z = z + h
  return [
    face([
      [X, y, z],
      [X, Y, z],
      [X, Y, Z],
      [X, y, Z],
    ]),
    face([
      [x, Y, z],
      [X, Y, z],
      [X, Y, Z],
      [x, Y, Z],
    ]),
    face([
      [x, y, Z],
      [X, y, Z],
      [X, Y, Z],
      [x, Y, Z],
    ]),
  ]
}

export function Iso({ boxes, label }: { boxes: Box[]; label: string }) {
  const ordered = [...boxes].sort((a, b) => a.x + a.w + a.y + a.d + a.z - (b.x + b.w + b.y + b.d + b.z))
  const corners = boxes.flatMap((b) =>
    [0, 1].flatMap((i) => [0, 1].flatMap((j) => [0, 1].map((k) => proj(b.x + i * b.w, b.y + j * b.d, b.z + k * b.h)))),
  )
  const xs = corners.map((c) => c[0])
  const ys = corners.map((c) => c[1])
  const pad = 4
  const minX = Math.min(...xs) - pad
  const minY = Math.min(...ys) - pad
  const vb = `${minX.toFixed(1)} ${minY.toFixed(1)} ${(Math.max(...xs) - minX + pad).toFixed(1)} ${(Math.max(...ys) - minY + pad).toFixed(1)}`
  return (
    <svg className="iso" viewBox={vb} role="img" aria-label={label}>
      {ordered.map((b) => (
        <g key={`${b.x}:${b.y}:${b.z}`} className={b.hot ? 'hot' : b.ghost ? 'ghost' : undefined}>
          {faces(b).map((d, i) => (
            <path key={d} d={d} className={`f${i}`} />
          ))}
        </g>
      ))}
    </svg>
  )
}

/** Recordings: thin layers stacked, one of them live. */
export const FIG_RECORD: Box[] = [0, 1, 2, 3, 4].map((i) => ({ x: 0, y: 0, z: i * 14, w: 100, d: 100, h: 7, hot: i === 4 }))

/** Many points of view joining into one. */
export const FIG_JOIN: Box[] = [
  { x: 0, y: 70, z: 0, w: 40, d: 40, h: 40, ghost: true },
  { x: 70, y: 0, z: 0, w: 40, d: 40, h: 40, ghost: true },
  { x: 0, y: 0, z: 0, w: 40, d: 40, h: 40 },
  { x: 70, y: 70, z: 0, w: 40, d: 40, h: 40 },
  { x: 35, y: 35, z: 56, w: 40, d: 40, h: 40, hot: true },
]

/** The analysis: a timeline of plates of different heights. */
export const FIG_ANALYZE: Box[] = [22, 34, 48, 30, 70, 92, 60, 40, 26, 18].map((h, i) => ({
  x: i * 13,
  y: 0,
  z: 0,
  w: 4,
  d: 70,
  h,
  hot: i === 5,
}))
