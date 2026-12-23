// Drop timing against the anchor for both ways a comp builds its drop, and re-drop waves.

import { describe, expect, it } from 'vitest'
import {
  type AttackEvaluation,
  type AttackResult,
  assignWaves,
  type Burst,
  blameLateGroups,
  type CcHold,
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
    const rs = [result(c, 'a', 1000), result(c, 'p', 700), result(c, 'p', 1200, 'p2'), result(c, 'b', 1500), result(c, 'b', 4000, 'b2')]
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

  it('a CC is in sync by its press, not by its landing', () => {
    // 2026-12-23 audit: a Black Hole pressed 0,38 s after the opener's slam pulled 1,39 s after it and read
    // "fora de sincronia: 1.39s depois do primeiro"; one pressed 0,20 s before the slam read "730ms depois"
    const c = comp('end')
    const pressed = (castT: number, effectT: number, name: string) => ({ ...result(c, 'a', effectT, name), castT }) as AttackResult
    const rs = [pressed(0, 0, 'slam'), pressed(400, 1400, 'hole'), pressed(-200, 730, 'early'), pressed(2000, 3000, 'late')]
    gradeTiming(rs, 0, c, null)
    expect(rs.map((r) => r.status)).toEqual(['anchor', 'anchor', 'anchor', 'late'])
    expect(rs[3]?.issues[0]).toBe('Âncora fora de sincronia: 2.00s depois do primeiro')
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
  const drop = (c: Comp, pierce: number, bomb: number) => {
    const rs = [result(c, 'p', pierce), result(c, 'b', bomb), result(c, 'a', 3000)]
    gradeTiming(rs, 3000, c, null)
    return { results: rs } as unknown as AttackEvaluation
  }

  it('an inversion blames one side, never both: the group that landed after, with no history', () => {
    const c = comp('end')
    const one = drop(c, 1500, 500)
    expect(one.results.map((r) => r.status)).toEqual(['late', 'ok', 'anchor'])
  })

  it('blames the group that ran late, not the ones that kept their usual timing', () => {
    const c = comp('end')
    // drops 1 and 2: pierce at 0, bomb at +500; drop 3: pierce slipped to +1500, bomb still at +500 (now "before the pierce")
    const evals = [drop(c, 0, 500), drop(c, 0, 500), drop(c, 1500, 500)]
    blameLateGroups(evals, c)
    expect(evals[2]?.results.map((r) => r.status)).toEqual(['late', 'ok', 'anchor'])
    expect(evals[2]?.results[0]?.issues.join(' ')).toMatch(/Pierce atrasou/)
  })

  it('the group that ran early against its own timing carries the inversion, the other is not late', () => {
    const c = comp('end')
    // usual: pierce at 0, bomb at +1500; drop 3: the bomb came at -1000 (pierce on its usual 0)
    const evals = [drop(c, 0, 1500), drop(c, 0, 1500), drop(c, 0, -1000)]
    blameLateGroups(evals, c)
    expect(evals[2]?.results.map((r) => r.status)).toEqual(['ok', 'early', 'anchor'])
    expect(evals[2]?.results[1]?.issues.join(' ')).toMatch(/Bomba adiantou/)
  })

  it('a skill with a delay is ordered by its cast too: cast first, landed later is no inversion', () => {
    // 2026-12-10: a pierce cast before the bomb, its hit 0.8 s later: "after the bomb group" for both
    const c = comp('end')
    const pierce = { ...result(c, 'p', 1500), castT: 300 } as AttackResult
    const bomb = { ...result(c, 'b', 500), castT: 500 } as AttackResult
    const rs = [pierce, bomb, result(c, 'a', 3000)]
    gradeTiming(rs, 3000, c, null)
    expect(rs.map((r) => r.status)).toEqual(['ok', 'ok', 'anchor'])
  })
})

describe('chained CC', () => {
  const hold = (at: number, ms: number, displace = false, targets: string[] = []): CcHold => ({
    ms,
    until: at + ms,
    displace,
    targets: new Set(targets),
  })
  it('a CC landing while the first still holds is chained, not out of sync; two pulls must land together', () => {
    // 2026-12-10: a black hole 1.95 s after a 2.7 s stun read "fora de sincronia"
    const c = comp('end')
    const holds: Record<string, CcHold> = {
      stun: hold(2000, 2700),
      hole: hold(3950, 0, true),
      pull: hold(2000, 800, true),
      pull2: hold(2750, 800, true),
    }
    const rs = [result(c, 'a', 2000, 'stun'), result(c, 'a', 3950, 'hole'), result(c, 'a', 6000, 'late')]
    gradeTiming(rs, 2000, c, null, (r) => holds[r.player.name] ?? null)
    expect(rs.map((r) => r.status)).toEqual(['anchor', 'anchor', 'late'])
    expect(rs[1]?.issues[0]).toBe('encadeou o CC: caiu enquanto o de stun ainda segurava')
    // out of sync is counted from when the stun let go (4,7 s), never from the first CC
    expect(rs[2]?.issues[0]).toBe('Âncora fora de sincronia: 1.30s depois do fim do CC de stun')
    const pulls = [result(c, 'a', 2000, 'pull'), result(c, 'a', 2750, 'pull2')]
    gradeTiming(pulls, 2000, c, null, (r) => holds[r.player.name] ?? null)
    expect(pulls.map((r) => r.status)).toEqual(['anchor', 'late'])
  })

  it('a CC landing as the stun lets go (hits jitter, the enemy needs to react) chained it; under a second, with a gap', () => {
    // 2026-12-18 audit: a Black Hole 14 ms after a 2,7 s Groundbreaker stun ended read "fora de sincronia 2,95s"
    const c = comp('end')
    const enemies = ['e1', 'e2', 'e3', 'e4', 'e5', 'e6', 'e7', 'e8']
    const holds: Record<string, CcHold> = {
      stun: hold(2799, 2700, false, enemies),
      hole: hold(5513, 0, true, [...enemies.slice(0, 6), 'e9']),
      gap: hold(6100, 0, true, enemies),
      apart: hold(5513, 0, true, ['x1', 'x2', 'x3', 'x4']),
    }
    const rs = [result(c, 'a', 2799, 'stun'), result(c, 'a', 5513, 'hole')]
    gradeTiming(rs, 2799, c, null, (r) => holds[r.player.name] ?? null)
    expect(rs.map((r) => r.status)).toEqual(['anchor', 'anchor'])
    expect(rs[1]?.issues[0]).toBe('encadeou o CC: caiu enquanto o de stun ainda segurava')
    const gap = [result(c, 'a', 2799, 'stun'), result(c, 'a', 6100, 'gap')]
    gradeTiming(gap, 2799, c, null, (r) => holds[r.player.name] ?? null)
    expect(gap.map((r) => r.status)).toEqual(['anchor', 'anchor'])
    expect(gap[1]?.issues[0]).toBe('encadeou o CC: caiu 601ms depois do fim do de stun')
    // other enemies than the stun was seen holding: still the drop's pack (one recorder sees part of a CC's targets)
    const other = [result(c, 'a', 2799, 'stun'), result(c, 'a', 5513, 'apart')]
    gradeTiming(other, 2799, c, null, (r) => holds[r.player.name] ?? null)
    expect(other.map((r) => r.status)).toEqual(['anchor', 'anchor'])
    // ...on another pack: no chain of it
    const apart = [result(c, 'a', 2799, 'stun'), result(c, 'a', 5513, 'apart')]
    const away = (r: AttackResult) => (r.player.name === 'apart' ? { away: ['x1'], ofDrop: [] } : null)
    gradeTiming(apart, 2799, c, null, (r) => holds[r.player.name] ?? null, new Map(), away)
    expect(apart.map((r) => r.status)).toEqual(['anchor', 'otherPack'])
  })

  it("a CC that landed on a freeze's thaw holds them too: the next one as it lets go chained it", () => {
    // 2026-12-19 audit: an opener CC at 0, a Time Freeze, a stun on the thaw (judged by the freeze) at 5,4 s holding
    // 3 enemies 2,7 s, a Plague on the same 3 0,15 s after it let go read "fora de sincronia 5,39 s" from the opener
    const c = comp('end')
    const pack = ['e1', 'e2', 'e3']
    const holds: Record<string, CcHold> = {
      opener: hold(0, 1000, false, ['e4']),
      thaw: hold(5400, 2700, false, pack),
      plague: hold(8250, 1000, false, [...pack, 'e5']),
    }
    const setUp = new Map([
      ['thaw', { t: 5350, status: 'ok' as const, issue: 'caiu no fim do Congelar Tempo de Freezer: o drop conta dali' }],
    ])
    const rs = [result(c, 'a', 0, 'opener'), result(c, 'a', 5400, 'thaw'), result(c, 'a', 8250, 'plague')]
    gradeTiming(rs, 0, c, null, (r) => holds[r.player.name] ?? null, setUp)
    expect(rs.map((r) => r.status)).toEqual(['anchor', 'ok', 'anchor'])
    expect(rs[1]?.issues).toEqual(['caiu no fim do Congelar Tempo de Freezer: o drop conta dali'])
    expect(rs[2]?.issues[0]).toBe('encadeou o CC: caiu enquanto o de thaw ainda segurava')
    // a pick of its own on the thaw, apart from the drop, holds nothing of it
    const pick = new Map([['thaw', { t: 5350, status: 'pick' as const, issue: 'pick' }]])
    const picked = [result(c, 'a', 0, 'opener'), result(c, 'a', 5400, 'thaw'), result(c, 'a', 8250, 'plague')]
    gradeTiming(picked, 0, c, null, (r) => holds[r.player.name] ?? null, pick)
    expect(picked[2]?.status).toBe('late')
  })

  // a silence holds no one in place (they walk off): it never chains, it only covers the clap it opens
  const silence = (at: number, ms: number, targets: string[] = []): CcHold => ({
    ms: 0,
    until: at,
    displace: false,
    targets: new Set(targets),
    silence: { until: at + ms, label: 'Orbe Arcano' },
  })

  it('an Orb opens the clap: a stun landing in its silence is on time, not out of sync after the first', () => {
    const c = comp('end')
    const holds: Record<string, CcHold> = { orb: silence(0, 1680), stun: hold(1200, 2700), late: hold(2400, 2000) }
    const rs = [result(c, 'a', 0, 'orb'), result(c, 'a', 1200, 'stun')]
    gradeTiming(rs, 0, c, null, (r) => holds[r.player.name] ?? null)
    expect(rs.map((r) => r.status)).toEqual(['anchor', 'anchor'])
    expect(rs[1]?.issues).toEqual(['caiu no silêncio de orb (Orbe Arcano)'])
    // the stun now holds: the next CC chains on it, not on the silence
    const three = [result(c, 'a', 0, 'orb'), result(c, 'a', 1200, 'stun'), result(c, 'a', 2400, 'late')]
    gradeTiming(three, 0, c, null, (r) => holds[r.player.name] ?? null)
    expect(three[2]?.issues[0]).toBe('encadeou o CC: caiu enquanto o de stun ainda segurava')
    // after the silence ran out, with nothing holding them: out of sync after the first
    const after = [result(c, 'a', 0, 'orb'), result(c, 'a', 2500, 'stun')]
    gradeTiming(after, 0, c, null, (r) => holds[r.player.name] ?? null)
    expect(after[1]?.status).toBe('late')
    // 2026-12-19: Orb, a knockback in its silence, a pull 567 ms after the knockback: in sync with the knockback; a
    // second displacement 834 ms after it is out of sync from it, never "after the first" (the Orb)
    const knock: Record<string, CcHold> = {
      orb: silence(3098, 1680),
      knock: hold(4158, 600, true),
      hole: hold(4725, 0, true),
      split: hold(4992, 250, true),
    }
    const clap = [result(c, 'a', 3098, 'orb'), result(c, 'a', 4158, 'knock'), result(c, 'a', 4725, 'hole'), result(c, 'a', 4992, 'split')]
    gradeTiming(clap, 3098, c, null, (r) => knock[r.player.name] ?? null)
    expect(clap.map((r) => r.status)).toEqual(['anchor', 'anchor', 'anchor', 'late'])
    expect(clap[2]?.issues).toEqual([])
    expect(clap[3]?.issues[0]).toBe('Âncora fora de sincronia: 834ms depois do CC de knock')
  })

  it('once a stun let go, a silence still on them extends no chain: out of sync from the stun, the silence said', () => {
    // 2026-12-19 audit: a Plague 1,48 s after a stun ended, an Orb's silence (on the thaw) still on them
    const c = comp('end')
    const holds: Record<string, CcHold> = { stun: hold(0, 2700), orb: silence(3000, 1680), plague: hold(4180, 1000) }
    const rs = [result(c, 'a', 0, 'stun'), result(c, 'a', 3000, 'orb'), result(c, 'a', 4180, 'plague')]
    gradeTiming(rs, 0, c, null, (r) => holds[r.player.name] ?? null)
    expect(rs.map((r) => r.status)).toEqual(['anchor', 'anchor', 'late'])
    expect(rs[2]?.issues).toEqual([
      'Âncora fora de sincronia: 1.48s depois do fim do CC de stun',
      'inimigos ainda silenciados por orb (Orbe Arcano)',
    ])
  })
})

describe("a holding CC's group in the drop's order", () => {
  const c = parseComp({
    name: 't',
    attack: {
      anchorRole: 'cc',
      anchorMode: 'start',
      kiteAnchor: 'perma',
      roles: [
        { id: 'cc', label: 'CC', order: 1, match: { weapons: ['C'] } },
        { id: 'bomb', label: 'Bomba', order: 2, match: { weapons: ['B'] } },
        { id: 'perma', label: 'Perma', order: 3, match: { weapons: ['P'] } },
      ],
    },
  })
  const hold = (at: number, ms: number): CcHold => ({ ms, until: at + ms, displace: false, targets: new Set() })
  it('a skill landing while any of the group still held them chains into it: read by when each let go', () => {
    // the group's first crystal held 300 ms, the second 2 s: the bomb at +1,3 s landed inside the second one's stun
    // (one reading took the first's 300 ms from the group's median and read "caiu depois do grupo Perma")
    const holds: Record<string, CcHold> = { p1: hold(1000, 300), p2: hold(1400, 2000) }
    const rs = [result(c, 'cc', 0, 'cc'), result(c, 'perma', 1000, 'p1'), result(c, 'perma', 1400, 'p2'), result(c, 'bomb', 2500, 'b')]
    gradeTiming(rs, 0, c, null, (r) => holds[r.player.name] ?? null)
    expect(rs[3]?.status).toBe('ok')
    // after the last of them let go: late after the group
    const late = [
      result(c, 'cc', 0, 'cc'),
      result(c, 'perma', 1000, 'p1'),
      result(c, 'perma', 1400, 'p2'),
      result(c, 'bomb', 2500 + 1500, 'b'),
    ]
    gradeTiming(late, 0, c, null, (r) => holds[r.player.name] ?? null)
    expect(late[3]?.issues).toContain('caiu 2.80s depois do grupo Perma')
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
