// A confirmed battle a session joins later: checked again only when its new deaths pass 20% of those the
// killboard accounted for; the seal and the list are never taken away by it (Marcos, 2026-12-22). Deaths that
// stay unchecked are said on the page, and that notice only goes with a check that passed.

import { describe, expect, it } from 'vitest'
import type { FightLine } from '../src/battles'
import {
  afterRecheck,
  mergeDeaths,
  planRecheck,
  RECHECK_MAX,
  type Recheck,
  recheckNeeded,
  recordedFight,
  type Verification,
} from '../src/killboard'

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

describe("the sessions' deaths, each recorder PC on its own clock", () => {
  const T0 = Date.parse('2026-12-23T01:00:00Z')
  const iso = (ms: number) => new Date(ms).toISOString()
  /** 50 deaths 7 s apart; the 3rd falls 14.99 s into a 30 s bucket (a recorder 1 s ahead crosses its edge). */
  const real = Array.from({ length: 50 }, (_, i) => ({
    victim: `Player${i % 40}`,
    by: `Enemy${i % 7}`,
    t: i === 2 ? Math.ceil(T0 / 30_000) * 30_000 + 14_990 : T0 + i * 7_000,
  }))
  const seen = (shiftMs: number, list = real): FightLine['deaths'] =>
    list.map((d) => ({ victim: d.victim, by: d.by, at: iso(d.t + shiftMs) }))
  const line = (deaths: FightLine['deaths']): FightLine => ({ durationSeconds: 600, phases: 3, players: [], deaths })

  it('the same 50 deaths, one recorder 19 s behind and one 1 s ahead: 50 deaths, and the check again is skipped', () => {
    const f = recordedFight(
      { server: 'live01', start_at: iso(T0), end_at: iso(T0 + 600_000) },
      [
        { sessionId: 's1', fight: line(seen(0)) },
        { sessionId: 's2', fight: line(seen(-19_070)) },
        { sessionId: 's3', fight: line(seen(1_000)) },
      ],
      [
        { session_id: 's1', user_id: 'u1' },
        { session_id: 's2', user_id: 'u2' },
        { session_id: 's3', user_id: 'u3' },
      ],
    )
    expect(f.deaths).toHaveLength(50)
    expect(f.deaths.every((d) => d.accounts?.length === 3)).toBe(true)
    // the battle was confirmed with the first session's 50 deaths: the later ones bring none
    expect(planRecheck(confirmed({ deaths: 50, attributed: 50 }), f.deaths.length)).toEqual({
      call: false,
      newDeaths: 0,
      result: 'skipped',
    })
  })

  it('a victim who dies twice, 90 s apart, is two deaths, whichever recorder saw them', () => {
    const twice = [
      { victim: 'Player1', by: 'Enemy1', t: T0 },
      { victim: 'Player1', by: 'Enemy2', t: T0 + 90_000 },
      { victim: 'Player2', by: 'Enemy1', t: T0 + 30_000 },
    ]
    expect(mergeDeaths([{ accounts: ['u1'], deaths: seen(0, twice) }])).toHaveLength(3)
    expect(
      mergeDeaths([
        { accounts: ['u1'], deaths: seen(0, twice) },
        { accounts: ['u2'], deaths: seen(-19_000, twice) },
      ]),
    ).toHaveLength(3)
    // each recorder saw only one of them: still two (the second is 90 s after the first on the shared clock)
    expect(
      mergeDeaths([
        { accounts: ['u1'], deaths: seen(0, [twice[0], twice[2]] as typeof twice) },
        { accounts: ['u2'], deaths: seen(-19_000, [twice[1], twice[2]] as typeof twice) },
      ]).filter((d) => d.victim === 'Player1'),
    ).toHaveLength(2)
  })

  it('two deaths of one session are never one, however close', () => {
    const close = [
      { victim: 'Player1', by: 'Enemy1', t: T0 },
      { victim: 'Player1', by: 'Enemy1', t: T0 + 2_000 },
    ]
    const merged = mergeDeaths([
      { accounts: ['u1'], deaths: seen(0, close) },
      { accounts: ['u2'], deaths: seen(0, close) },
    ])
    expect(merged).toHaveLength(2)
    expect(merged.every((d) => d.accounts?.length === 2)).toBe(true)
  })

  it('a death only the late recorder saw is put on the shared clock', () => {
    const extra = [...real.slice(0, 10), { victim: 'Player99', by: 'Enemy1', t: T0 + 100_000 }]
    const merged = mergeDeaths([
      { accounts: ['u1'], deaths: seen(0, real.slice(0, 20)) },
      { accounts: ['u2'], deaths: seen(-19_000, extra) },
    ])
    expect(merged).toHaveLength(21)
    expect(merged.find((d) => d.victim === 'Player99')?.at).toBe(iso(T0 + 100_000))
  })
})
