// A defensive used after its window on their engage (albion-expert, 2026-12-21): each gate on its own. No unfair blame,
// and a real late stays late.
import { describe, expect, it } from 'vitest'
import { reactionIssue } from '../src/evaluate/defense'
import { isCall, judgeLateUse, type LateFacts } from '../src/evaluate/late-use'

/** A late use with everything against them: 6 s after the engage, ready, placed, free, harm near them. */
const late = (more: Partial<LateFacts> = {}): LateFacts => ({
  offsetMs: 6000,
  windowMs: [0, 3000],
  ready: { status: 'notUsed', issue: 'não usou X' },
  danger: true,
  placed: true,
  inReach: true,
  free: true,
  inOurDrop: false,
  harmNear: true,
  fellNear: false,
  synced: false,
  cleanse: false,
  unknownWhere: 'distância do engage desconhecida (posição não vista)',
  ...more,
})
const reaction = (ms: number) => `reagiu ${ms / 1000}s depois`
const judge = (more: Partial<LateFacts> = {}) => judgeLateUse(late(more), reaction)

describe('a late use of a defensive', () => {
  it('everything against them: late', () => {
    expect(judge()).toEqual({ status: 'late', offsetMs: 6000, issues: ['reagiu 6s depois'], gate: 'late' })
  })

  it('a cleanse on time for a newer CC near them: on time for that one', () => {
    expect(judge({ cleanse: true, cleansedNewerMs: 5000 })).toMatchObject({ status: 'ok', offsetMs: 1000 })
  })

  // 2026-12-28 audit A-28-6: credit shorter than the late call read the best cleanse "atrasado 9,95 s"
  it("a cleanse on time for a CC after the engage's own: the next CC's, never late here", () => {
    expect(judge({ cleanse: true, cleansedNextMs: 5000 })).toMatchObject({
      status: 'usedLater',
      issues: ['limpou o CC seguinte deles, de 5.00s depois do 1º CC deles'],
      gate: 'cleanse-next',
    })
  })

  // 2026-12-28 audit A-28-5: owed only when the harm near them came, seconds after the window
  it('owed only after the window: on time within its length of when it was owed, late past it', () => {
    expect(judge({ owedMs: 4000 })).toMatchObject({ status: 'ok', offsetMs: 2000, gate: 'owed' })
    // OWED_WINDOW_MS from it, never the role's shorter window (uma-verdade review: 2 s after the harm read late on a 1 s window)
    expect(judge({ owedMs: 3500, offsetMs: 5500, windowMs: [0, 1000] }).gate).toBe('owed')
    expect(judge({ owedMs: 2500 }).status).toBe('late')
    expect(judge({ owedMs: 2000, offsetMs: 6000 }).status).toBe('late')
  })

  // 2026-12-29 audit A-29-2: "reagiu 8,49 s depois do engage" for a dive that only hurt 3,9 s in: late from when it was
  // owed, as the 'owed' gate credits from, never from the engage
  it('late past the time it had from the harm that made it owed: timed and said from that harm', () => {
    expect(judge({ owedMs: 2500 })).toEqual({
      status: 'late',
      offsetMs: 3500,
      issues: ['reagiu 3.50s depois do estrago perto dele (+2.50s do engage)'],
      gate: 'late',
    })
    // owed as the engage opened: from the engage, as before
    expect(judge({ owedMs: 0 }).issues).toEqual(['reagiu 6s depois'])
  })

  // 2026-12-29 audit A-29-4: a cleanse is timed from their first CC, and its texts say so (never "do engage")
  it("a cleanse's texts name the moment it is timed from: their first CC", () => {
    expect(judge({ cleanse: true, danger: false }).issues).toEqual(['usou 6.00s depois do 1º CC deles'])
    expect(judge({ danger: false }).issues).toEqual(['usou 6.00s depois do engage'])
  })

  describe('on time for a later push of their dive', () => {
    it('the first push did no harm anywhere: the push it answered', () => {
      expect(judge({ push: { n: 2, harmAnywhere: false, harmNear: null } })).toMatchObject({
        status: 'ok',
        issues: ['na 2ª investida deles'],
      })
    })
    it('it did harm, and nothing places them: no credit, no blame', () => {
      expect(judge({ push: { n: 2, harmAnywhere: true, harmNear: null } })).toMatchObject({
        status: 'usedLater',
        issues: ['na 2ª investida deles'],
      })
    })
    it('it did harm near them: the late answer to the first', () => {
      expect(judge({ push: { n: 2, harmAnywhere: true, harmNear: true } }).status).toBe('late')
    })
  })

  it('not surely ready at the window end: said as such, never late', () => {
    expect(judge({ ready: { status: 'maybeCooldown', issue: 'talvez' } }).status).toBe('maybeCooldown')
  })

  it('no one in danger: no blame', () => {
    expect(judge({ danger: false }).status).toBe('usedLater')
  })

  it('not placed (no position, not struck in the window): unplaced', () => {
    expect(judge({ placed: false }).status).toBe('unplaced')
  })

  it('out of reach or held most of the window: no blame', () => {
    expect(judge({ inReach: false }).status).toBe('usedLater')
    expect(judge({ free: false }).status).toBe('usedLater')
  })

  // albion-expert, 2026-12-26: held by their CC only ever spares the lateness, never a credit another gate gives
  it('held from when it was owed never takes away a credit: the call, the skill back', () => {
    expect(judge({ free: false, synced: true }).status).toBe('ok')
    expect(judge({ free: false, backMs: 2500, offsetMs: 5000 }).status).toBe('ok')
  })

  it("in our drop: the drop's, unless it answered their harm near them first", () => {
    expect(judge({ inOurDrop: true })).toMatchObject({ status: 'usedLater', issues: ['usou 6.00s depois do engage, no nosso drop'] })
    expect(judge({ inOurDrop: true, answeredHarmMs: 5160 })).toMatchObject({ status: 'ok', offsetMs: 840 })
  })

  it('no harm near them before it: no blame', () => {
    expect(judge({ harmNear: false }).status).toBe('usedLater')
  })

  it('back only inside the window: on time when used within the window of coming back, else late from it', () => {
    expect(judge({ backMs: 2500, offsetMs: 5000 }).status).toBe('ok')
    expect(judge({ backMs: 2500, offsetMs: 6000 })).toMatchObject({
      status: 'late',
      issues: ['reagiu 6s depois · a skill voltou 2.50s depois do engage'],
    })
  })

  it('past 10 s: late only when one of ours went down near them', () => {
    expect(judge({ offsetMs: 12_000 }).status).toBe('usedLater')
    expect(judge({ offsetMs: 12_000, fellNear: true }).status).toBe('late')
  })

  it('with the call: on time with it; never for a cleanse, never past 10 s without someone down', () => {
    expect(judge({ synced: true }).status).toBe('ok')
    expect(judge({ synced: true, cleanse: true }).status).toBe('late')
    expect(judge({ synced: true, offsetMs: 12_000 }).status).toBe('usedLater')
  })
})

describe('the call (A-18-8)', () => {
  it('needs max(minTogether − 1, 2) other players, one of them near', () => {
    expect(isCall([{ name: 'P2', near: true }], 2)).toBe(false)
    expect(
      isCall(
        [
          { name: 'P2', near: true },
          { name: 'P3', near: false },
        ],
        2,
      ),
    ).toBe(true)
    expect(
      isCall(
        [
          { name: 'P2', near: false },
          { name: 'P3', near: null },
        ],
        2,
      ),
    ).toBe(false)
    // one player with two defensives is one partner
    expect(
      isCall(
        [
          { name: 'P2', near: true },
          { name: 'P2', near: true },
        ],
        2,
      ),
    ).toBe(false)
  })
})

// 2026-12-29 audit A-29-4: "reagiu 4,94 s antes do engage" for a cleanse pressed 1,15 s into it, the 4,94 s to their first CC
describe('"reagiu N antes/depois", from the moment it is timed from', () => {
  const role = (answersCc: boolean) => ({ windowMs: [0, 3500], answersCc }) as never
  it('a cleanse: from their first CC; early, nobody of ours held then', () => {
    expect(reactionIssue(-4940, role(true))).toBe('reagiu 4.94s antes do 1º CC deles (nenhum aliado preso; janela 0…3500ms)')
    expect(reactionIssue(7880, role(true))).toBe('reagiu 7.88s depois do 1º CC deles (janela 0…3500ms)')
  })
  it('any other defensive: from the engage', () => {
    expect(reactionIssue(-4940, role(false))).toBe('reagiu 4.94s antes do engage (janela 0…3500ms)')
  })
})
