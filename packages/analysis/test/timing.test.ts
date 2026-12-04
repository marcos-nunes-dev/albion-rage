// Drop timing against the anchor for both ways a comp builds its drop, and re-drop waves.

import { describe, expect, it } from 'vitest'
import {
  type AttackEvaluation,
  type AttackResult,
  assignWaves,
  type Burst,
  blameLateGroups,
  type Comp,
  gradeTiming,
  kiteDrop,
  type Phase,
  parseComp,
} from '../src'

const comp = (mode: 'end' | 'start', windowMs?: [number, number]): Comp =>
  parseComp({
    name: 't',
    attack: {
      anchorRole: 'a',
      anchorMode: mode,
      roles: [
        { id: 'p', label: 'Pierce', order: 1, match: { weapons: ['X'] }, ...(windowMs ? { windowMs } : {}) },
        { id: 'b', label: 'Bomba', order: 2, match: { weapons: ['Y'] } },
        { id: 'a', label: 'Âncora', order: 3, match: { weapons: ['Z'] } },
      ],
    },
  })

const result = (c: Comp, roleId: string, effectT: number, name = roleId): AttackResult =>
  ({
    player: { name },
    role: c.attack.roles.find((r) => r.id === roleId),
    status: 'ok',
    effectT,
    issues: [],
    behind: null,
  }) as unknown as AttackResult

describe('gradeTiming', () => {
  it("'end' (kite): everything lands at least the deadline before the anchor", () => {
    const c = comp('end')
    const rs = [result(c, 'p', 0), result(c, 'b', 900), result(c, 'b', 1700, 'b2'), result(c, 'a', 2000)]
    gradeTiming(rs, 2000, c, null)
    expect(rs.map((r) => r.status)).toEqual(['ok', 'ok', 'late', 'anchor'])
  })

  it("'start' (clap): the anchor opens; landing before it is early, after the follow window late", () => {
    const c = comp('start')
    const rs = [result(c, 'a', 1000), result(c, 'p', 800), result(c, 'p', 1200, 'p2'), result(c, 'b', 1500), result(c, 'b', 4000, 'b2')]
    gradeTiming(rs, 1000, c, null)
    expect(rs.map((r) => r.status)).toEqual(['anchor', 'early', 'ok', 'ok', 'late'])
    expect(rs[1]?.issues[0]).toMatch(/ANTES da âncora/)
  })

  it("a role's own window overrides the mode", () => {
    const c = comp('start', [-2000, 0])
    const rs = [result(c, 'a', 1000), result(c, 'p', 0), result(c, 'p', 1500, 'p2')]
    gradeTiming(rs, 1000, c, null)
    expect(rs.map((r) => r.status)).toEqual(['anchor', 'ok', 'late'])
  })

  it('anchor players out of sync are late (no longer ungraded)', () => {
    const c = comp('end')
    const rs = [result(c, 'a', 2000), result(c, 'a', 2300, 'a2'), result(c, 'a', 3200, 'a3')]
    gradeTiming(rs, 2000, c, null)
    expect(rs.map((r) => r.status)).toEqual(['anchor', 'anchor', 'late'])
  })
})

describe('assignWaves', () => {
  const burst = (start: number, end: number) => ({ start, end }) as Burst
  const phase = (ours: Burst | null) => ({ ours, wave: null }) as unknown as Phase
  it('chains our bursts within the gap; enemy-only phases have no wave', () => {
    const phases = [phase(burst(0, 2000)), phase(null), phase(burst(8000, 9000)), phase(burst(30_000, 31_000))]
    assignWaves(phases, 12_000)
    expect(phases.map((p) => p.wave)).toEqual([1, null, 2, 1])
  })
})

describe('blameLateGroups', () => {
  it('blames the group that ran late, not the ones that kept their usual timing', () => {
    const c = comp('end')
    // drops 1 and 2: pierce at 0, bomb at +500; drop 3: pierce slipped to +1500, bomb still at +500 (now "before the pierce")
    const drop = (pierce: number, bomb: number) => {
      const rs = [result(c, 'p', pierce), result(c, 'b', bomb), result(c, 'a', 3000)]
      gradeTiming(rs, 3000, c, null)
      return { results: rs } as unknown as AttackEvaluation
    }
    const evals = [drop(0, 500), drop(0, 500), drop(1500, 500)]
    // before the pass: the pierce is late (after the bomb) and the bomb 'out of order'
    expect(evals[2]?.results.map((r) => r.status)).toEqual(['late', 'early', 'anchor'])
    blameLateGroups(evals, c)
    expect(evals[2]?.results.map((r) => r.status)).toEqual(['late', 'ok', 'anchor'])
    expect(evals[2]?.results[1]?.issues[0]).toMatch(/Pierce atrasou/)
  })
})

describe('kiteDrop', () => {
  // the generic comp's shape: the pull opens the drop; a drop with no pull that the Perma closes is a kite
  const c = parseComp({
    name: 't',
    attack: {
      anchorRole: 'cc',
      anchorMode: 'start',
      kiteAnchor: 'perma',
      roles: [
        { id: 'pierce', label: 'Pierce', order: 1, match: { weapons: ['X'] } },
        { id: 'cc', label: 'CC', order: 2, match: { weapons: ['C'] } },
        { id: 'perma', label: 'Perma', order: 4, match: { weapons: ['P'] } },
      ],
    },
  })
  const burst = (...hits: [string, number | null][]): Burst =>
    ({
      actions: hits.map(([role, effectT]) => ({ player: { attackRole: c.attack.roles.find((r) => r.id === role) }, effectT })),
    }) as unknown as Burst
  it('no pull, the Perma last: a kite', () => expect(kiteDrop(burst(['pierce', 100], ['perma', 900]), c)).toBe(true))
  it('a pull landed: graded against it', () => expect(kiteDrop(burst(['cc', 50], ['pierce', 100], ['perma', 900]), c)).toBe(false))
  it('a pull that missed does not count', () => expect(kiteDrop(burst(['cc', null], ['pierce', 100], ['perma', 900]), c)).toBe(true))
  it('the Perma first (an opener, not a close): not a kite', () => expect(kiteDrop(burst(['perma', 50], ['pierce', 100]), c)).toBe(false))
  it('the Perma alone: not a kite', () => expect(kiteDrop(burst(['perma', 900]), c)).toBe(false))
  it('no Perma: not a kite', () => expect(kiteDrop(burst(['pierce', 100]), c)).toBe(false))
  it('a comp without kiteAnchor never is', () =>
    expect(kiteDrop(burst(['pierce', 100], ['perma', 900]), { ...c, attack: { ...c.attack, kiteAnchor: undefined } })).toBe(false))
})
