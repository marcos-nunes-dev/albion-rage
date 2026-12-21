// 2026-12-20 audit: one battle, four sessions, each naming the same caller; the caller's own session said "W" and
// another sender's said "E" for him. The last session's setup won, and his W casts were no calls in two fights.

import { describe, expect, it } from 'vitest'
import { mergeCallers, ownCallers } from '../src'

describe("a caller's setup across sessions", () => {
  it("own: one of the session's files was recorded by the caller (never what the stored setup said)", () => {
    const stored = [
      { name: 'Player1', dropSlot: 'W' as const, own: false },
      { name: 'Player2', dropSlot: 'E' as const, own: true },
    ]
    expect(ownCallers(stored, ['Player1', null]).map((c) => c.own)).toEqual([true, false])
  })

  it("the caller's own setup wins over another sender's word on them, whatever the order", () => {
    const theirs = ownCallers([{ name: 'Player1', dropSlot: 'W' }], ['Player1'])
    const other = ownCallers([{ name: 'Player1', dropSlot: 'E' }], ['Player9'])
    expect(mergeCallers([theirs, other])).toEqual([{ name: 'Player1', dropSlot: 'W', own: true }])
    expect(mergeCallers([other, theirs])).toEqual([{ name: 'Player1', dropSlot: 'W', own: true }])
  })

  it('nobody recorded their own: the last session says it', () => {
    const a = ownCallers([{ name: 'Player1', dropSlot: 'Q' }], [])
    const b = ownCallers([{ name: 'Player1', dropSlot: 'E' }], [])
    expect(mergeCallers([a, b])[0]?.dropSlot).toBe('E')
  })
})
