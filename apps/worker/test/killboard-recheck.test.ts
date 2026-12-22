// A confirmed battle a session joins later: checked again only when its new deaths pass 20% of those the
// killboard accounted for; the seal and the list are never taken away by it (Marcos, 2026-12-22).

import { describe, expect, it } from 'vitest'
import { afterRecheck, planRecheck, RECHECK_MAX, recheckNeeded, type Verification } from '../src/killboard'

const NOW = Date.parse('2026-12-22T20:00:00Z')
const confirmed = (over: Partial<Verification> = {}): Verification => ({
  region: 'americas',
  checked: 8,
  confirmed: 8,
  byGuild: 0,
  battles: [{ id: 77, fame: 5_000_000, kills: 20, players: 60, start: '2026-12-22T19:00:00Z' }],
  fame: 5_000_000,
  kills: 20,
  attributed: 20,
  deaths: 20,
  since: '2026-12-22T19:05:00Z',
  verified: true,
  relevant: true,
  reason: null,
  at: '2026-12-22T19:10:00Z',
  recheck: { pending: true, since: '2026-12-22T19:55:00Z', count: 0 },
  ...over,
})
const answer = (over: Partial<Verification>): Verification => ({ ...confirmed(), recheck: undefined, ...over })

describe('when a confirmed battle is checked again', () => {
  it('new deaths up to 20% of those accounted for: no call to the API', () => {
    expect(recheckNeeded(4, 20)).toBe(false)
    expect(planRecheck(confirmed(), 24)).toEqual({ call: false, newDeaths: 4, result: 'skipped' })
  })
  it('more than 20%: checked again (the seal is not touched while it waits)', () => {
    expect(planRecheck(confirmed(), 25)).toEqual({ call: true, newDeaths: 5 })
    const after = afterRecheck(confirmed(), { call: false, newDeaths: 2, result: 'skipped' }, null, 22, NOW)
    expect(after.verification.verified).toBe(true)
    expect(after.recheck).toMatchObject({ pending: false, result: 'skipped' })
  })
  it('battles confirmed before deaths were kept: counted against the deaths the killboard accounted for', () =>
    expect(planRecheck(confirmed({ deaths: undefined }), 30)).toMatchObject({ call: true, newDeaths: 10 }))
  it('RECHECK_MAX checks at most: sessions joined one after another do not spend calls without end', () =>
    expect(planRecheck(confirmed({ recheck: { pending: true, since: '', count: RECHECK_MAX } }), 60)).toEqual({
      call: false,
      newDeaths: 40,
      result: 'capped',
    }))
})

describe('what a check again leaves', () => {
  const plan = { call: true, newDeaths: 10 }
  it('the new deaths confirmed: the seal kept and the numbers count every session', () => {
    const v = answer({ attributed: 29, deaths: undefined, kills: 30, fame: 7_000_000, since: undefined })
    const after = afterRecheck(confirmed(), plan, v, 30, NOW)
    expect(after.verification).toMatchObject({ verified: true, attributed: 29, deaths: 30, kills: 30, since: '2026-12-22T19:05:00Z' })
    expect(after.recheck).toMatchObject({ pending: false, count: 1, result: 'ok' })
    expect(after.verifyAt).toBeNull()
  })
  it('not on the killboard: the first seal and numbers stay, checked again later until the cap, then failed', () => {
    const v = answer({ verified: false, reason: 'mortes gravadas que o killboard não tem', attributed: 20 })
    const first = afterRecheck(confirmed(), plan, v, 30, NOW)
    expect(first.verification).toMatchObject({ verified: true, attributed: 20, deaths: 20 })
    expect(first.recheck).toMatchObject({ pending: true, count: 1, result: 'failed' })
    expect(Date.parse(first.verifyAt as string) - NOW).toBe(30 * 60_000)
    const last = afterRecheck(confirmed({ recheck: { pending: true, since: '', count: RECHECK_MAX - 1 } }), plan, v, 30, NOW)
    expect(last.recheck).toMatchObject({ pending: false, count: RECHECK_MAX, result: 'failed' })
    expect(last.verifyAt).toBeNull()
  })
  it('the killboard down: no check used, waited for, never unlisted; given up after 48 h with the seal as it was', () => {
    const down = answer({ verified: false, unavailable: true, reason: 'killboard indisponível' })
    const wait = afterRecheck(confirmed(), plan, down, 30, NOW)
    expect(wait.recheck).toMatchObject({ pending: true, count: 0 })
    expect(wait.verifyAt).not.toBeNull()
    expect(wait.verification.verified).toBe(true)
    const late = afterRecheck(confirmed(), plan, down, 30, Date.parse('2026-12-25T00:00:00Z'))
    expect(late.recheck).toMatchObject({ pending: false, count: 0, result: 'unavailable' })
    expect(late.verification.verified).toBe(true)
  })
})
