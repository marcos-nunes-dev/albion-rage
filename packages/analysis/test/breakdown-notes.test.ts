import { describe, expect, it } from 'vitest'
import { addPresence, type BreakdownPeers, finishBreakdowns, type PlayerBreakdown, presenceShare, type SlotBreakdown } from '../src'

// a player's breakdown with only what the notes read; each test sets what it is about
function bd(extra: Partial<PlayerBreakdown> = {}): PlayerBreakdown {
  return {
    role: 'Dano',
    guild: 'G',
    source: 'estimate',
    active: [[0, 300]],
    activeS: 300,
    dead: [],
    unseen: [],
    seenShare: 1,
    away: [],
    mounted: [],
    controlled: [],
    slots: [],
    autoAttack: { hits: 0, damage: 0, targets: 0, maxHit: 0, perMin: 0 },
    other: { hits: 0, damage: 0, healing: 0 },
    series: [],
    sliceSeconds: 2,
    totals: { damage: 30_000, healing: 0, overheal: 0, selfHealing: 0, taken: 10_000, ccS: 0, casts: 50, potions: 1, deaths: 0 },
    drops: null,
    engages: { hit: 0, reacted: 0, died: 0 },
    healedEngages: null,
    stops: null,
    dropOutput: null,
    setup: null,
    supportedEngages: null,
    kills: { took: 0, of: 0 },
    frontRank: null,
    average: null,
    deaths: [],
    lowHealth: [],
    quietPhases: { quiet: 0, of: 0 },
    rank: null,
    notes: [],
    ...extra,
  }
}
const slot = (extra: Partial<SlotBreakdown>): SlotBreakdown => ({
  key: 'Q',
  spell: 'SPELL',
  recastS: 5,
  uses: [],
  perMin: 5,
  idle: [],
  idleS: 0,
  held: false,
  situational: false,
  peers: null,
  damage: 1000,
  healing: 0,
  overheal: 0,
  ccS: 0,
  hits: 10,
  targets: 3,
  maxHit: 300,
  ...extra,
})
const peers = (weapons: Record<string, string> = {}): BreakdownPeers => ({
  playersInFight: 40,
  weaponOf: (name) => weapons[name] ?? null,
  weaponLabel: (name) => weapons[name] ?? null,
  spellLabel: (s) => s,
})
const texts = (b: PlayerBreakdown, tone?: string) => b.notes.filter((n) => !tone || n.tone === tone).map((n) => n.text)

describe('a death', () => {
  it('is a fault only when the defensives could have been pressed', () => {
    const all = {
      cc: bd({ dead: [[100, 300]], deaths: [{ t: 100, ready: ['R'], controlled: true, fallS: 6 }] }),
      burst: bd({ dead: [[120, 300]], deaths: [{ t: 120, ready: ['R'], controlled: false, fallS: 1.2 }] }),
      slow: bd({ dead: [[140, 300]], deaths: [{ t: 140, ready: ['R'], controlled: false, fallS: 8 }] }),
    }
    finishBreakdowns(all, peers())
    expect(texts(all.cc, 'bad')).toEqual([])
    expect(texts(all.cc, 'info').some((x) => x.includes('sob CC'))).toBe(true)
    expect(texts(all.burst, 'bad')).toEqual([])
    expect(texts(all.burst, 'info').some((x) => x.includes('rajada'))).toBe(true)
    expect(texts(all.slow, 'bad')[0]).toContain('caiu de 70% de vida em 8 s')
  })

  // a player barely seen: what happened before the death is unknown, so it is a fact, not a fault
  it('is never a fault for a player barely seen', () => {
    const all = {
      me: bd({ seenShare: 0.3, dead: [[140, 300]], deaths: [{ t: 140, ready: ['R'], controlled: false, fallS: 8 }] }),
      other: bd(),
    }
    finishBreakdowns(all, peers())
    expect(texts(all.me, 'bad')).toEqual([])
    expect(texts(all.me, 'info').some((x) => x.includes('caiu de 70% de vida em 8 s'))).toBe(true)
  })

  // SEC-10: a fall only the other side's single recording told could be made up: a fact, never a fault
  it('is never a fault when only one recording of the other side saw it', () => {
    const all = {
      me: bd({ dead: [[140, 300]], deaths: [{ t: 140, ready: ['R'], controlled: false, fallS: 8, uncorroborated: true }] }),
      other: bd(),
    }
    finishBreakdowns(all, peers())
    expect(texts(all.me, 'bad')).toEqual([])
    expect(texts(all.me, 'info').some((x) => x.includes('só uma gravação do outro lado'))).toBe(true)
  })

  // R-01: what one recorder of the player's own side alone saw is a fault only on their own session's page
  it("is a fault on a battle's public report only when two accounts saw it", () => {
    const fell = () => ({
      me: bd({
        dead: [[140, 300]],
        deaths: [{ t: 140, ready: ['R'], controlled: false, fallS: 8, ownSideOnly: true as const }],
        lowHealth: [{ t: 100, pct: 20, ownSideOnly: true as const }],
      }),
      both: bd({ dead: [[140, 300]], deaths: [{ t: 140, ready: ['R'], controlled: false, fallS: 8 }], lowHealth: [{ t: 100, pct: 20 }] }),
    })
    const session = fell()
    finishBreakdowns(session, peers())
    expect(texts(session.me, 'bad')).toHaveLength(1)
    expect(texts(session.me, 'warn').some((x) => x.includes('poção pronta'))).toBe(true)
    const pub = fell()
    finishBreakdowns(pub, { ...peers(), ownSideCorroborates: false })
    expect(texts(pub.me, 'bad')).toEqual([])
    expect(texts(pub.me, 'warn').some((x) => x.includes('poção pronta'))).toBe(false)
    expect(texts(pub.me, 'info').some((x) => x.includes('só uma conta gravou a queda'))).toBe(true)
    // seen by two accounts: a fault everywhere
    expect(texts(pub.both, 'bad')).toHaveLength(1)
    expect(texts(pub.both, 'warn').some((x) => x.includes('poção pronta'))).toBe(true)
  })

  it('among the first of ours, early in the fight, is a positioning question', () => {
    const all = {
      first: bd({ dead: [[20, 300]], deaths: [{ t: 20, ready: [] }] }),
      late: bd({ dead: [[250, 300]], deaths: [{ t: 250, ready: [] }] }),
      alive: bd(),
    }
    finishBreakdowns(all, peers())
    expect(all.first.earlyDeath).toEqual({ at: 20, order: 1 })
    expect(texts(all.first, 'warn').some((x) => x.includes('primeiro dos nossos'))).toBe(true)
    expect(all.late.earlyDeath).toBeNull()
  })
})

// Marcos, 2026-12-10: seen in 40–70% of the fight, only what is judged inside the time seen stays a fault
describe('a player seen in part of the fight', () => {
  it('keeps the graded drops and a death with a defensive ready as faults; the rest is said, not held against them', () => {
    const half = (extra: Partial<PlayerBreakdown>) =>
      bd({
        role: 'Cura',
        seenShare: 0.55,
        healedEngages: { of: 6, healed: 1, average: 900 },
        away: [[200, 260]],
        drops: { graded: 4, good: 1, late: 3, early: 0, notUsed: 0, missed: 0, excused: 0 },
        dead: [[140, 300]],
        deaths: [{ t: 140, ready: ['R'], controlled: false, fallS: 8 }],
        ...extra,
      })
    const all = { Half1: half({}), Whole1: half({ seenShare: 0.95 }), other: bd() }
    finishBreakdowns(all, peers())
    const h = all.Half1
    // judged in sight: still faults
    expect(texts(h, 'warn').some((x) => x.startsWith('Drops: certo em 1 de 4'))).toBe(true)
    expect(texts(h, 'bad').some((x) => x.includes('caiu de 70% de vida em 8 s'))).toBe(true)
    expect(h.tones?.drops).toBe('warn')
    // leaning on the time unseen: information
    expect(texts(h, 'info').some((x) => x.startsWith('Engages inimigos que pegaram'))).toBe(true)
    expect(texts(h, 'info').some((x) => x.includes('longe da ação'))).toBe(true)
    expect(texts(h, 'warn').filter((x) => !x.startsWith('Drops:'))).toEqual([])
    expect(h.tones?.away ?? null).toBeNull()
    expect(h.notes[0]?.text).toBe(
      'Visto em 55% da luta: o que fez longe de quem gravava não aparece, então dano, cura e acertos podem estar abaixo do real; só drops e mortes com defensiva pronta contam como erro.',
    )
    // the same player seen well: all of it is a fault
    expect(texts(all.Whole1, 'warn').some((x) => x.startsWith('Engages inimigos que pegaram'))).toBe(true)
    expect(all.Whole1.tones?.away).toBe('warn')
  })
})

describe('the drop skill', () => {
  it('is not blamed for its rhythm with a count (held for the call): only in a brawl', () => {
    const e = slot({ key: 'E', held: true, perMin: 0.5 })
    const all = {
      me: bd({ slots: [e] }),
      other1: bd({ slots: [slot({ key: 'E', held: true, perMin: 2 })] }),
      other2: bd({ slots: [slot({ key: 'E', held: true, perMin: 2 })] }),
    }
    finishBreakdowns(all, peers({ me: 'X', other1: 'X', other2: 'X' }))
    const rhythm = all.me.notes.find((n) => n.text.includes('usos/min'))
    expect(rhythm?.topic).toBe('brawl')
  })
})

describe('what a caller asks', () => {
  it('says the numbers are partial when the player was only partly seen', () => {
    const all = { me: bd({ seenShare: 0.6 }), other: bd() }
    finishBreakdowns(all, peers())
    expect(all.me.notes[0]?.text).toContain('Visto em 60% da luta')
    expect(texts(all.other).some((x) => x.includes('Visto em'))).toBe(false)
  })

  // came late: the time before they showed up is not "far from the recorders"
  it('says when a late arrival came instead of "far from the recorders"', () => {
    const all = { barely: bd({ seenShare: 0.28, arrived: 110 }), partly: bd({ seenShare: 0.6, arrived: 65 }), far: bd({ seenShare: 0.28 }) }
    finishBreakdowns(all, peers())
    expect(all.barely.notes[0]?.text).toBe(
      'Chegou aos 1:50: visto só a partir dali (28% da luta), então os números dele são parciais e nada aqui conta como erro.',
    )
    expect(all.partly.notes[0]?.text).toBe(
      'Chegou aos 1:05: visto só a partir dali (60% da luta), então dano, cura e acertos contam só dali em diante; só drops e mortes com defensiva pronta contam como erro.',
    )
    expect(all.far.notes[0]?.text).toContain('(longe de quem gravava)')
    expect(texts(all.barely).some((x) => x.includes('longe de quem gravava'))).toBe(false)
  })

  it('points at a damage dealer mounted or away in the middle of the fight', () => {
    const all = {
      me: bd({
        mounted: [[100, 160]],
        away: [[200, 260]],
      }),
      other: bd(),
    }
    finishBreakdowns(all, peers())
    expect(texts(all.me, 'warn').some((x) => x.includes('60 s montado'))).toBe(true)
    expect(texts(all.me, 'warn').some((x) => x.includes('60 s longe da ação'))).toBe(true)
  })

  it('points at a backline player under far more CC than the same role', () => {
    const all = {
      me: bd({ controlled: [[10, 40]] }),
      a: bd({ controlled: [[10, 15]] }),
      b: bd({ controlled: [[10, 15]] }),
    }
    finishBreakdowns(all, peers())
    expect(texts(all.me, 'warn').some((x) => x.includes('sob CC') && x.includes('posição exposta'))).toBe(true)
    expect(texts(all.a, 'warn').some((x) => x.includes('posição exposta'))).toBe(false)
  })

  it('ranks against the same weapon when three or more fought with it', () => {
    const all = {
      me: bd({ totals: { ...bd().totals, damage: 60_000 } }),
      a: bd(),
      b: bd(),
      c: bd({ totals: { ...bd().totals, damage: 90_000 } }),
    }
    finishBreakdowns(all, peers({ me: 'Arco', a: 'Arco', b: 'Arco', c: 'Prisma' }))
    expect(all.me.rank).toMatchObject({ place: 1, of: 3, weapon: true })
    expect(texts(all.me).some((x) => x.includes('1º de 3 com Arco'))).toBe(true)
    // the only one with its weapon: against the role
    expect(all.c.rank).toMatchObject({ place: 1, of: 4 })
    expect(all.c.rank?.weapon).toBeUndefined()
  })
})

describe("a healer's overheal", () => {
  const healer = (overheal: number, extra: Partial<PlayerBreakdown> = {}) =>
    bd({ role: 'Cura', totals: { ...bd().totals, damage: 0, healing: 25_000, overheal }, ...extra })
  // a channeled heal on the Q overheals by design (Kielzze, 75% with a Wild Staff); 0 deaths of ours: nothing
  // to blame (Trizfei, 71%) (2026-12-10 audit)
  it('is a fault only past the same weapon and with allies dying while it spilled over', () => {
    const all = {
      calm: healer(75_000, { overhealFalls: 0 }),
      fell: healer(75_000, { overhealFalls: 2 }),
      a: healer(20_000),
      b: healer(25_000),
      alone: healer(75_000, { overhealFalls: 6 }),
    }
    finishBreakdowns(all, peers({ calm: 'Sagrado', fell: 'Sagrado', a: 'Sagrado', b: 'Sagrado', alone: 'Selvagem' }))
    expect(texts(all.calm, 'warn')).toEqual([])
    expect(texts(all.calm, 'info').some((x) => x.includes('75% da cura foi overheal, sem aliado morrendo'))).toBe(true)
    expect(all.calm.tones?.overheal).toBeNull()
    expect(texts(all.fell, 'warn').some((x) => x.includes('2 aliados morreram'))).toBe(true)
    expect(all.fell.tones?.overheal).toBe('warn')
    // nobody else with the weapon: context, whatever happened around
    expect(texts(all.alone, 'warn')).toEqual([])
  })

  it('like the others with the same weapon is context', () => {
    const all = { me: healer(75_000, { overhealFalls: 3 }), a: healer(70_000), b: healer(80_000) }
    finishBreakdowns(all, peers({ me: 'Selvagem', a: 'Selvagem', b: 'Selvagem' }))
    expect(all.me.overhealPeer).toBe(0.75)
    expect(texts(all.me, 'warn')).toEqual([])
    expect(texts(all.me, 'info').some((x) => x.includes('como os outros com a mesma arma'))).toBe(true)
  })
})

describe('a weapon nobody saw', () => {
  // the user's decision (2026-12-10): no role guessed, out of every average, ranking and comparison
  it('is in no average, no ranking and no comparison, its own or the others', () => {
    const all = {
      unseen: bd({ role: 'Arma não vista', totals: { ...bd().totals, damage: 900_000, taken: 900_000 } }),
      a: bd(),
      b: bd(),
      c: bd({ totals: { ...bd().totals, damage: 60_000 } }),
    }
    finishBreakdowns(all, peers())
    expect(all.unseen.average).toBeNull()
    expect(all.unseen.rank).toBeNull()
    expect(all.a.average?.players).toBe(3)
    expect(all.a.average?.damagePerMin).toBe(Math.round((40_000 / 5) * 100) / 100)
    expect(all.c.rank).toMatchObject({ place: 1, of: 3 })
  })
})

describe('little fighting time', () => {
  it('is said, and the player is not compared', () => {
    const all = { me: bd({ activeS: 40, active: [[0, 40]] }), a: bd(), b: bd(), c: bd() }
    finishBreakdowns(all, peers())
    expect(all.me.notes[0]?.text).toContain('Esteve na luta só 40 s')
    expect(all.me.rank).toBeNull()
    // no average to read their numbers against either (the page shows no ▲▼)
    expect(all.me.average).toBeNull()
  })
})

describe("the guild's average", () => {
  it('leaves out who was barely seen and whose hits never reached the recordings', () => {
    const all = {
      a: bd({ slots: [slot({})] }),
      b: bd(),
      partly: bd({ seenShare: 0.5, totals: { ...bd().totals, damage: 0 } }),
      // casts the same damaging skill others hit with, and nothing of it was seen
      blind: bd({ slots: [slot({ damage: 0, uses: Array(25).fill(10) })], totals: { ...bd().totals, damage: 0, casts: 40 } }),
    }
    finishBreakdowns(all, peers())
    expect(all.a.average?.players).toBe(2)
    expect(all.a.average?.damagePerMin).toBe(6000)
  })
})

// the page's tiles read these tones and nothing else (no cut of their own in the page's script)
describe("the page's tones", () => {
  it('are written for every judged number, the stop only for the front line', () => {
    const all = {
      healer: bd({ role: 'Cura', healedEngages: { of: 5, healed: 4, average: 100 } }),
      support: bd({ role: 'Suporte', supportedEngages: { of: 4, helped: 1, allies: 2 }, stops: { did: 1, could: 2 } }),
      dps: bd({ stops: { did: 0, could: 3 } }),
    }
    finishBreakdowns(all, peers())
    expect(all.healer.tones?.healedEngages).toBe('good')
    expect(all.support.tones?.supportedEngages).toBe('warn')
    expect(all.support.tones?.stops).toBe('warn')
    // a damage dealer's stops are shown, never judged
    expect(all.dps.tones?.stops).toBeNull()
    // every key there, null when not judged: the page tells a report from before them by `rank`
    expect(all.dps.tones && 'rank' in all.dps.tones).toBe(true)
  })

  it('reads presence against our median in a big fight, against fixed bars otherwise', () => {
    const all = {
      low: bd({ presence: { share: 0.2, median: 0.5 } }),
      high: bd({ presence: { share: 0.8, median: 0.5 } }),
      small: bd({ presence: { share: 0.3, median: null } }),
      fine: bd({ presence: { share: 0.62, median: null } }),
    }
    finishBreakdowns(all, peers())
    expect(all.low.tones?.presence).toBe('warn')
    expect(all.high.tones?.presence).toBe('good')
    expect(all.small.tones?.presence).toBe('warn')
    expect(all.fine.tones?.presence).toBe('good')
  })
})

describe('presence', () => {
  // 5 s slices; the fight 0–40 s; seen in slices 0..7, hit in 0..3, dead from 20 s on (slices 4..7 do not count)
  const series = {
    sliceSeconds: 5,
    seen: { A: [0, 1, 2, 3, 4, 5, 6, 7], B: [0, 1, 2, 3] },
    players: { A: [0, 1, 2, 3].map((s) => [s, 100]), B: [[0, 100]] },
  }
  it('is the share of the slices seen alive in which the player hit an enemy', () => {
    expect(presenceShare(series, [[0, 40]], 'A', { dead: [[20, 40]], unseen: [] })).toBe(1)
    expect(presenceShare(series, [[0, 40]], 'A', { dead: [], unseen: [] })).toBe(0.5)
    expect(presenceShare(series, [[0, 40]], 'B', undefined)).toBe(0.25)
  })
  it('is written on the breakdowns, with no median in a small fight', () => {
    const all = { A: bd({ dead: [[20, 40]] }), B: bd() }
    addPresence(all, { series, fight: [[0, 40]], style: { players: {} } as never }, ['A', 'B'])
    expect(all.A.presence).toEqual({ share: 1, median: null })
    expect(all.B.presence).toEqual({ share: 0.25, median: null })
    // no brawl reading: nothing
    addPresence(all, { series, fight: [[0, 40]], style: null }, ['A', 'B'])
    expect(all.A.presence).toBeUndefined()
  })
})
