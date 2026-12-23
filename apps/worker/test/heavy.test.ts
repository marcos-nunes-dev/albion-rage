import { describe, expect, it } from 'vitest'
import { heavy } from '../src/heavy'

describe('one heavy job at a time (a session analysis and a battle rebuild never together)', () => {
  it('runs them one after the other, in order, and a failure never holds the line', async () => {
    let running = 0
    let peak = 0
    const order: string[] = []
    const job =
      (name: string, fail = false) =>
      async () => {
        running++
        peak = Math.max(peak, running)
        await new Promise((r) => setTimeout(r, 5))
        order.push(name)
        running--
        if (fail) throw new Error(name)
        return name
      }
    const results = await Promise.allSettled([heavy(job('a')), heavy(job('b', true)), heavy(job('c'))])
    expect(peak).toBe(1)
    expect(order).toEqual(['a', 'b', 'c'])
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected', 'fulfilled'])
  })
})
