// Where things were in a phase: distances, angles, the drop's center, and why a distance could not be measured.

import type { Vec2 } from '@ang/albion'
import { minOf } from '../util'

/** A position seen this close to the engage's start is where the player was at it. */
export const ENGAGE_POSITION_MS = 3000

/** Why a distance could not be measured (call when distanceTo gave null): where the skills landed, or where the player was. */
export function unknownDistance(what: 'drop' | 'engage', points: Vec2[]): string {
  return !points.length ? `local do ${what} desconhecido (distância não medida)` : `distância do ${what} desconhecida (posição não vista)`
}

/** Distance from a position to the nearest point of the engage (null when either is unknown). */
export function distanceTo(points: Vec2[], at: Vec2 | null): number | null {
  if (!at || !points.length) return null
  return minOf(points.map((q) => distance(q, at)))
}

export function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1])
}

/** Distance from `p` to the segment from `a` to `b`. */
export function segmentDistance(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len2 = dx * dx + dy * dy
  const k = len2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2)) : 0
  return distance(p, [a[0] + dx * k, a[1] + dy * k])
}

/** Angle (degrees) at `from` between the directions to `a` and to `b`. */
export function angle(from: Vec2, a: Vec2, b: Vec2): number {
  const a1 = Math.atan2(a[1] - from[1], a[0] - from[0])
  const b1 = Math.atan2(b[1] - from[1], b[0] - from[0])
  const diff = Math.abs(a1 - b1) % (2 * Math.PI)
  return (Math.min(diff, 2 * Math.PI - diff) * 180) / Math.PI
}

/** Weiszfeld's algorithm: point minimizing the sum of distances (robust to one far-off aim). */
export function geometricMedian(points: Vec2[]): Vec2 {
  let x = points.reduce((s, p) => s + p[0], 0) / points.length
  let y = points.reduce((s, p) => s + p[1], 0) / points.length
  for (let i = 0; i < 50; i++) {
    let nx = 0
    let ny = 0
    let w = 0
    for (const p of points) {
      const d = Math.max(Math.hypot(p[0] - x, p[1] - y), 1e-6)
      nx += p[0] / d
      ny += p[1] / d
      w += 1 / d
    }
    x = nx / w
    y = ny / w
  }
  return [x, y]
}
