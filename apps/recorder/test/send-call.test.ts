// "Como foi o call?" when sending a fight: nothing picked until the sender chooses, and the window's request is
// checked in main before anything goes to the server.

import { describe, expect, it } from 'vitest'
import { callOf, callValue } from '../src/renderer/state'
import { validSendRequest } from '../src/shared/api'

describe('the call picked when sending a fight', () => {
  it('starts with nothing picked, and reads back each choice', () => {
    expect(callValue({ call: null, caller: '', dropSlot: null })).toBe('')
    for (const value of ['call:brawl', 'call:unknown', 'p:Player1', 'p:call:brawl']) {
      const d = { ...callOf(value), dropSlot: null }
      expect(callValue(d)).toBe(value)
    }
    // a player named like a choice is still a player
    expect(callOf('p:call:brawl')).toEqual({ call: 'count', caller: 'call:brawl' })
    expect(callOf('')).toEqual({ call: null, caller: '' })
  })

  it('main sends only a complete, consistent choice', () => {
    expect(validSendRequest({ fightId: 'f', call: 'brawl', callers: [], dropSlot: null })).toBe(true)
    expect(validSendRequest({ fightId: 'f', call: 'count', callers: ['Player1'], dropSlot: 'Q' })).toBe(true)
    expect(validSendRequest({ fightId: 'f', call: 'unknown', callers: [], dropSlot: null })).toBe(true)
    // nothing picked, a caller without "count", "count" without a caller, a slot that is no slot
    expect(validSendRequest({ fightId: 'f', callers: [], dropSlot: null })).toBe(false)
    expect(validSendRequest({ fightId: 'f', call: 'brawl', callers: ['Player1'], dropSlot: null })).toBe(false)
    expect(validSendRequest({ fightId: 'f', call: 'count', callers: [], dropSlot: null })).toBe(false)
    expect(validSendRequest({ fightId: 'f', call: 'count', callers: ['Player1'], dropSlot: 'X' })).toBe(false)
    expect(validSendRequest(null)).toBe(false)
  })
})
