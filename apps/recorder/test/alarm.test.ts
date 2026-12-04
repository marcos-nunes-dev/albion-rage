import { describe, expect, it } from 'vitest'
import { alarm } from '../src/renderer/lib/alarm'

describe('the map-unknown alarm', () => {
  it('rings when it starts, again every interval while it lasts, and anew after it stopped', () => {
    let t = 0
    let rings = 0
    const check = alarm(
      300_000,
      () => rings++,
      () => t,
    )
    check(false)
    expect(rings).toBe(0)
    check(true) // the app starts recording without the map
    expect(rings).toBe(1)
    t = 60_000
    check(true) // a state update a minute later: quiet
    expect(rings).toBe(1)
    t = 300_000
    check(true) // 5 min: again
    expect(rings).toBe(2)
    t = 310_000
    check(false) // the player changed map
    check(true) // later, opened inside a map again
    expect(rings).toBe(3)
  })
})
