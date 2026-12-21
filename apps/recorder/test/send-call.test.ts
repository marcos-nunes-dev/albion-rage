// "Como foi o call?" and "Quem callou" when sending a fight: nothing picked until the sender chooses the style,
// who called is its own answer (never a mark of the style), and the window's request is checked in main before
// anything goes to the server.

import { describe, expect, it } from 'vitest'
import { callOf, callValue } from '../src/renderer/state'
import { validSendRequest } from '../src/shared/api'

describe('the call picked when sending a fight', () => {
  it('starts with nothing picked, and reads back each style', () => {
    expect(callValue({ call: null, caller: '', dropSlot: null })).toBe('')
    for (const value of ['call:count', 'call:brawl', 'call:unknown']) {
      const call = callOf(value)
      expect(callValue({ call, caller: '', dropSlot: null })).toBe(value)
    }
    // naming the caller does not change the style (A-16-5: a brawl has a shotcaller too)
    expect(callValue({ call: 'brawl', caller: 'Player1', dropSlot: null })).toBe('call:brawl')
    expect(callOf('p:Player1')).toBe(null)
    expect(callOf('')).toBe(null)
  })

  it('main sends only a complete, consistent choice', () => {
    expect(validSendRequest({ fightId: 'f', call: 'brawl', callers: [], dropSlot: null })).toBe(true)
    expect(validSendRequest({ fightId: 'f', call: 'count', callers: ['Player1'], dropSlot: 'Q' })).toBe(true)
    expect(validSendRequest({ fightId: 'f', call: 'unknown', callers: [], dropSlot: null })).toBe(true)
    // a caller with any style; a count with nobody named
    expect(validSendRequest({ fightId: 'f', call: 'brawl', callers: ['Player1'], dropSlot: null })).toBe(true)
    expect(validSendRequest({ fightId: 'f', call: 'unknown', callers: ['Player1'], dropSlot: null })).toBe(true)
    expect(validSendRequest({ fightId: 'f', call: 'count', callers: [], dropSlot: null })).toBe(true)
    // nothing picked, a call skill without a count or without a caller, a slot that is no slot
    expect(validSendRequest({ fightId: 'f', callers: [], dropSlot: null })).toBe(false)
    expect(validSendRequest({ fightId: 'f', call: 'brawl', callers: ['Player1'], dropSlot: 'Q' })).toBe(false)
    expect(validSendRequest({ fightId: 'f', call: 'count', callers: [], dropSlot: 'Q' })).toBe(false)
    expect(validSendRequest({ fightId: 'f', call: 'count', callers: ['Player1'], dropSlot: 'X' })).toBe(false)
    expect(validSendRequest(null)).toBe(false)
  })
})
