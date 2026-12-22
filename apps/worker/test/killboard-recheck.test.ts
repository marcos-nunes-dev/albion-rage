// A confirmed battle a session joins later: checked again only when its new deaths pass 20% of those the
// killboard accounted for; the seal and the list are never taken away by it (Marcos, 2026-12-22). Deaths that
// stay unchecked are said on the page, and that notice only goes with a check that passed.

import { describe, expect, it } from 'vitest'
import { afterRecheck, planRecheck, RECHECK_MAX, type Recheck, recheckNeeded, type Verification } from '../src/killboard'

const NOW = Date.parse('2026-12-22T20:00:00Z')
const SINCE = '2026-12-22T19:55:00Z'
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
  recheck: { pending: true, since: SINCE, count: 0 },
  ...over,
})
/** The battle as recheckBattles hands it over: this check already counted. */
const counted = (count: number, over: Partial<Recheck> = {}, v: Partial<Verification> = {}) =>
  confirmed({ ...v, recheck: { pending: true, since: SINCE, count, ...over } })
const answer = (over: Partial<Verification>): Verification => ({ ...confirmed(), recheck: undefined, ...over })
const plan = { call: true, newDeaths: 10 }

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
    expect(planRecheck(counted(RECHECK_MAX), 60)).toEqual({ call: false, newDeaths: 40, result: 'capped' }))
})

describe('what a check again leaves', () => {
  it('the new deaths confirmed in the same official fight: the seal kept, numbers for every session, relevance as it was', () => {
    const v = answer({ attributed: 29, deaths: undefined, kills: 30, fame: 7_000_000, since: undefined })
    const after = afterRecheck(counted(1, { unconfirmed: true }), plan, v, 30, NOW)
    expect(after.verification).toMatchObject({ verified: true, attributed: 29, deaths: 30, kills: 30, since: '2026-12-22T19:05:00Z' })
    expect(after.recheck).toMatchObject({ pending: false, count: 1, result: 'ok', unconfirmed: false })
    expect(after.verifyAt).toBeNull()
  })
  it('confirmed by another official battle (a bigger fight at the same time): failed, the first numbers stay', () => {
    const v = answer({ battles: [{ id: 999, fame: 90_000_000, kills: 300, players: 500, start: '2026-12-22T18:50:00Z' }], kills: 300 })
    const after = afterRecheck(counted(1), plan, v, 30, NOW)
    expect(after.verification).toMatchObject({ kills: 20, fame: 5_000_000, battles: [{ id: 77 }] })
    expect(after.recheck).toMatchObject({ result: 'failed' })
  })
  it('a check again never makes a battle relevant for the list', () => {
    const v = answer({ relevant: true, kills: 30 })
    expect(afterRecheck(counted(1, {}, { relevant: false }), plan, v, 30, NOW).verification.relevant).toBe(false)
  })
  it('not on the killboard: the first seal and numbers stay, checked again later until the cap, then unconfirmed', () => {
    const v = answer({ verified: false, reason: 'mortes gravadas que o killboard não tem', attributed: 20 })
    const first = afterRecheck(counted(1), plan, v, 30, NOW)
    expect(first.verification).toMatchObject({ verified: true, attributed: 20, deaths: 20 })
    expect(first.recheck).toMatchObject({ pending: true, count: 1, result: 'failed' })
    expect(first.recheck.unconfirmed).toBeFalsy()
    expect(Date.parse(first.verifyAt as string) - NOW).toBe(30 * 60_000)
    const last = afterRecheck(counted(RECHECK_MAX), plan, v, 30, NOW)
    expect(last.recheck).toMatchObject({ pending: false, count: RECHECK_MAX, result: 'failed', unconfirmed: true })
    expect(last.verifyAt).toBeNull()
  })
  it('capped with enough new deaths: unconfirmed', () => {
    const p = planRecheck(counted(RECHECK_MAX), 60)
    expect(afterRecheck(counted(RECHECK_MAX), p, null, 60, NOW).recheck).toMatchObject({ result: 'capped', unconfirmed: true })
  })
  it('a final failure, a session joining again, then capped: the deaths stay unconfirmed', () => {
    const failed = afterRecheck(counted(RECHECK_MAX), plan, answer({ verified: false }), 30, NOW).recheck
    // linkBattles keeps the rest of the recheck when it marks the battle again
    const rejoined = confirmed({ recheck: { ...failed, pending: true, since: SINCE, count: failed.count } })
    const p = planRecheck(rejoined, 40)
    expect(afterRecheck(rejoined, p, null, 40, NOW).recheck.unconfirmed).toBe(true)
    // too few new deaths now: skipped, still unconfirmed
    const few = afterRecheck(rejoined, { call: false, newDeaths: 1, result: 'skipped' }, null, 21, NOW)
    expect(few.recheck.unconfirmed).toBe(true)
  })
  it('the killboard down: the check given back, waited for, never unlisted; given up after 48 h, unconfirmed', () => {
    const down = answer({ verified: false, unavailable: true, reason: 'killboard indisponível' })
    const wait = afterRecheck(counted(1), plan, down, 30, NOW)
    expect(wait.recheck).toMatchObject({ pending: true, count: 0 })
    expect(wait.verifyAt).not.toBeNull()
    expect(wait.verification.verified).toBe(true)
    const late = afterRecheck(counted(1), plan, down, 30, Date.parse('2026-12-25T00:00:00Z'))
    expect(late.recheck).toMatchObject({ pending: false, count: 0, result: 'unavailable', unconfirmed: true })
    expect(late.verification.verified).toBe(true)
  })
})
