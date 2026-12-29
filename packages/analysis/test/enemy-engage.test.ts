import { createGameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import {
  computeMetrics,
  evaluateEngagement,
  findEngagements,
  majorActions,
  oneCastOneDefense,
  oneUseOneVerdict,
  parseComp,
  type World,
} from '../src'
import { heldWithAllies } from '../src/evaluate/common'
import { evaluateDefense } from '../src/evaluate/defense'

// Enemy engages seen only partly: casts without the damage (allies far from the recorder), ally
// deaths (Died reaches the recorder from anywhere), engage skills and the stragglers of a drop.

const SPELLS: Record<number, [string, number, string]> = {
  1: ['FROST_ULTIMATE', 0, ''],
  2: ['BLACKHOLE', 0, ''],
  3: ['POTION_MAXHP_P5', 0, ''],
  4: ['AUTOATTACK', 0, ''],
  5: ['FROST_ULTIMATE_EFFECT', 0, ''],
  6: ['DIVINE_JUMP', 15, ''],
  7: ['IMMUNEAREA', 15, ''],
  8: ['CASTBUBBLE', 15, ''],
  9: ['SHIELDBASH_TEST', 0, ''],
  10: ['STUN_TEST', 0, ''],
  11: ['SELF_CLEANSE', 20, ''],
  12: ['THROW_TEST', 0, ''],
  13: ['AREA_TEST', 0, ''],
  14: ['SILENCE_TEST', 0, ''],
  15: ['ROOT_TEST', 0, ''],
  16: ['ROOT_TEST_MOBS', 0, ''],
  17: ['TIME_FREEZE', 0, ''],
  18: ['CLEANSE_EFFECT', 0, ''],
  19: ['INVULNERABILITY', 30, ''],
  20: ['INVULNERABILITY#CHANNEL', 0, ''],
  21: ['FORCESHIELD', 40, ''],
  22: ['FORCESHIELD_EFFECT', 0, ''],
  23: ['HOLY_BEAM_TEST', 0, ''],
  24: ['HOLY_BEAM_TEST#CHANNEL', 0, ''],
}
const gd = createGameData({
  codes: { events: {}, operations: {} },
  spells: SPELLS,
  items: {},
  weaponSpells: {},
  spellEffects: {
    SHIELDBASH_TEST: { t: 'unit', cc: [['knockback', 1]] },
    STUN_TEST: { t: 'unit', cc: [['stun', 2]] },
    SILENCE_TEST: { t: 'unit', cc: [['silence', 5]] },
    ROOT_TEST: { t: 'unit', cc: [['root', 2.5]] },
    ROOT_TEST_MOBS: { t: 'unit', cc: [['root', 5]] },
    // the game data gives Time Freeze a stun: a stasis that makes its target invulnerable
    TIME_FREEZE: { t: 'unit', cc: [['stun', 2.5]] },
    // a shield on allies: the game sends no hit of it, only its effect on them (helpSource)
    FORCESHIELD: { t: 'area', cc: [], a: true },
    FORCESHIELD_EFFECT: { t: 'unit', cc: [], a: true },
  } as never,
  itemSpells: {},
  // a 26 m throw drawing a 6 m line (Tainted Steel) and a 5 m circle on the ground
  spellShapes: { THROW_TEST: ['line', 2, 6, 0], AREA_TEST: ['circle', 5, 0] },
  // Holy Fall moves its caster (a dash): a root stops it
  spellReach: { THROW_TEST: [26, 0, 0, 0], AREA_TEST: [11, 0, 0, 0], DIVINE_JUMP: [0, 12, 0, 0] },
  meta: { version: 'test' } as never,
})
const spell = (i: number) => gd.spell(i)
const comp = parseComp({ attack: { anchorRole: 'x', roles: [] }, detection: { burstMinPlayers: 4, burstWindowSeconds: 2.5 } })

function player(name: string, friendly: boolean, e: number) {
  return {
    name,
    guid: null,
    guild: friendly ? 'OURS' : 'THEM',
    alliance: '',
    equipment: [],
    loadout: [4, 4, e, -1, -1, -1, -1, -1, -1, -1, -1, -1, 3, -1],
    attackRole: null,
    defenseRole: null,
    defenseRoles: [],
    answers: [],
    friendly,
    recorder: null,
    seen: [0, 12_000, 30_000, 60_000],
    gearLog: [],
  }
}
type P = ReturnType<typeof player>

function world(opts: {
  enemies: P[]
  allies: P[]
  casts: [P, number, number][]
  deaths?: [P, number][]
  hits?: [P, P, number, number?, number?][]
}): World {
  const players = new Map([...opts.enemies, ...opts.allies].map((p) => [p.name, p]))
  const spellsByPlayer = new Map<string, unknown[]>()
  for (const [p, t, s] of opts.casts) {
    const list = spellsByPlayer.get(p.name) ?? []
    list.push({ t, kind: 'spell', spell: s, seq: null, spellInfo: spell(s) })
    spellsByPlayer.set(p.name, list)
  }
  return {
    players,
    spellsByPlayer,
    battle: { events: [], start: 0, end: 600_000 },
    casts: [],
    positions: new Map(),
    mounts: new Map(),
    pushes: [],
    // the drop's skill (spell 1) hurts someone once, far from the tested moments, as in any real fight:
    // a cast of it with no hit seen still counts (only skills that never hurt anyone are dropped)
    hits: [...(opts.hits ?? []), [opts.enemies[0], opts.allies[0], 900_000, 1] as [P, P, number, number?, number?]].map(
      ([causer, target, t, s = 2, change = -500]) => ({
        t,
        change,
        target: 0,
        causerEntity: { kind: 'player', player: causer },
        targetEntity: { kind: 'player', player: target },
        spellInfo: spell(s),
        origin: 'spell',
        healed: Math.max(0, change),
      }),
    ),
    marks: (opts.deaths ?? []).map(([p, t]) => ({
      t,
      type: 'death',
      victim: { kind: 'player', player: p },
      victimName: p.name,
      by: null,
      byName: '',
    })),
  } as unknown as World
}

const enemies = ['e1', 'e2', 'e3', 'e4', 'e5'].map((n) => player(n, false, 1))
const allies = ['a1', 'a2', 'a3'].map((n) => player(n, true, 1))
const [e1, e2, e3, e4] = enemies as [P, P, P, P]
const [a1, a2] = allies as [P, P]
const drop = (t: number): [P, number, number][] => [e1, e2, e3, e4].map((e, i) => [e, t + i * 300, 1])

describe('enemy engages', () => {
  it('seen only through casts: allies falling confirm it, and they show as hit', () => {
    const w = world({
      enemies,
      allies,
      casts: drop(10_000),
      deaths: [
        [a1, 11_500],
        [a2, 12_000],
      ],
    })
    const engagements = findEngagements(w, gd, comp)
    const phases = engagements.flatMap((e) => e.phases)
    expect(phases.map((p) => p.kind)).toEqual(['defense'])
    const [ev] = evaluateEngagement(engagements[0] as never, w, gd, comp)
    expect(ev?.defense?.survival.filter((s) => s.died && s.hit).map((s) => s.player.name)).toEqual(['a1', 'a2'])
  })

  it('casts with nothing on us (enemies fighting each other) are no engage', () => {
    const w = world({ enemies, allies, casts: drop(10_000), hits: [[e1, a1, 40_000]] })
    expect(findEngagements(w, gd, comp).flatMap((e) => e.phases)).toEqual([])
  })

  it('an engage skill weighs as two players in a group of 3+, not in a pair', () => {
    const casters = ['b1', 'b2'].map((n) => player(n, false, 2)) as [P, P]
    const third = player('b3', false, 1)
    const run = (who: P[]) => {
      const w = world({
        enemies: who,
        allies,
        casts: who.map((b, i): [P, number, number] => [b, 10_000 + i * 300, b === third ? 1 : 2]),
        hits: who.map((b, i): [P, P, number, number] => [b, allies[i % allies.length] as P, 10_400 + i * 300, b === third ? 1 : 2]),
      })
      return findEngagements(w, gd, comp).flatMap((e) => e.phases.map((p) => p.kind))
    }
    // 3 players, 2 with a black hole: 3 + 2 >= 4
    expect(run([...casters, third])).toEqual(['defense'])
    // 2 players with a black hole each: a pair is not a drop
    expect(run(casters)).toEqual([])
  })

  it("the drop's stragglers a few seconds later are the same drop; a later one is a new drop", () => {
    const deaths: [P, number][] = [
      [a1, 11_000],
      [a2, 14_000],
      [allies[2] as P, 26_000],
    ]
    const casts = [...drop(10_000), ...drop(13_500), ...drop(25_000)]
    const phases = findEngagements(world({ enemies, allies, casts, deaths }), gd, comp).flatMap((e) => e.phases)
    expect(phases.map((p) => [p.kind, p.start])).toEqual([
      ['defense', 10_000],
      ['defense', 25_000],
    ])
    expect(phases[0]?.end).toBeGreaterThan(14_000)
  })

  it('a reaction is read by the kit worn then: boots swapped later, a cast of the old boots is "shoes" (A-23-16)', () => {
    const slots = (boots: number) => [4, 4, 1, -1, -1, boots, -1, -1, -1, -1, -1, -1, 3, -1]
    // boots 7 until 30 s, then 8 (the last kit seen); the old boots' skill pressed in the engage
    const l = {
      ...player('Player1', true, 1),
      loadout: slots(8),
      gearLog: [
        { t: 0, equipment: [1], loadout: slots(7) },
        { t: 30_000, equipment: [1], loadout: slots(8) },
      ],
    } as unknown as P
    const w = world({ enemies, allies: [a1, l], casts: [...drop(10_000), [l, 10_800, 7]], hits: [[e1, l, 10_500, 1]] })
    const [ev] = evaluateEngagement(findEngagements(w, gd, comp)[0] as never, w, gd, comp)
    const s = ev?.defense?.survival.find((x) => x.player.name === 'Player1')
    expect(s?.actions.map((a) => [a.kind, a.spell])).toEqual([['shoes', 'IMMUNEAREA']])
  })

  it('potions long after the engage still count, but not past the death', () => {
    const a3 = allies[2] as P
    const casts: [P, number, number][] = [...drop(10_000), [a1, 22_000, 3], [a3, 25_000, 3]]
    const w = world({
      enemies,
      allies,
      casts,
      deaths: [
        [a1, 11_000],
        [a2, 11_500],
      ],
    })
    const [ev] = evaluateEngagement(findEngagements(w, gd, comp)[0] as never, w, gd, comp)
    const potions = (p: P) =>
      ev?.defense?.survival.find((s) => s.player.name === p.name)?.actions.filter((a) => a.kind === 'potion').length ?? 0
    // a1 died at 11 s: its potion at 22 s is after a respawn, not a reaction to this engage
    expect(potions(a1)).toBe(0)
    // a3 drank 14 s after the engage: late, but still the reaction to it
    expect(potions(a3)).toBe(1)
  })
})

describe('our drops', () => {
  const ours = ['o1', 'o2', 'o3', 'o4', 'o5', 'o6'].map((n) => player(n, true, 1)) as [P, P, P, P, P, P]
  const [o1, o2, o3, o4, o5] = ours
  // FROST_ULTIMATE hurts someone somewhere in the fight: a cast of it with no hit seen still counts
  const elsewhere: [P, P, number, number] = [o1, e4, 90_000, 1]

  it('a follow-up cast (X_EFFECT) is part of the use that started it, not another use', () => {
    const w = world({
      enemies,
      allies: ours,
      casts: [
        [o1, 10_000, 1],
        [o1, 10_500, 5],
      ],
      hits: [[o1, e1, 10_600, 5]],
    })
    const mine = majorActions(w, gd, comp).filter((a) => a.player === o1)
    expect(mine.map((a) => [a.spell, a.effectT])).toEqual([['FROST_ULTIMATE', 10_600]])
  })

  it('three of ours with an enemy killed is a drop, even with no hit seen', () => {
    const casts: [P, number, number][] = [o1, o2, o3].map((o, i) => [o, 10_000 + i * 300, 1])
    const w = world({ enemies, allies: ours, casts, hits: [elsewhere], deaths: [[e1, 11_000]] })
    expect(findEngagements(w, gd, comp).flatMap((e) => e.phases.map((p) => [p.kind, p.start]))).toEqual([['attack', 10_000]])
  })

  it("a healer's E that never hits an enemy is no drop", () => {
    const healers = ours.map((o) => ({ ...o, loadout: o.loadout.map((s, i) => (i === 2 ? 6 : s)) }))
    const casts: [P, number, number][] = healers.map((o, i) => [o, 10_000 + i * 200, 6])
    const w = world({ enemies, allies: healers, casts, deaths: [[e1, 11_000]] })
    expect(findEngagements(w, gd, comp).flatMap((e) => e.phases)).toEqual([])
  })

  it('both sides opening 2 s apart is a trade', () => {
    const casts: [P, number, number][] = [...drop(10_000), ...[o1, o2, o3, o4].map((o, i): [P, number, number] => [o, 12_000 + i * 200, 1])]
    const hits: [P, P, number, number][] = [
      [o1, e1, 12_100, 1],
      [o2, e2, 12_300, 1],
    ]
    const w = world({
      enemies,
      allies: ours,
      casts,
      hits,
      deaths: [
        [o5, 10_800],
        [ours[5], 11_000],
      ],
    })
    expect(findEngagements(w, gd, comp).flatMap((e) => e.phases.map((p) => p.kind))).toEqual(['trade'])
  })
})

describe('who helped hold an engage', () => {
  it('counts healing on the others, and for the dead only what came in the seconds before', () => {
    const a3 = allies[2] as P
    const hits: [P, P, number, number, number][] = [
      [a2, a1, 10_500, 1, 300], // a2 heals a1 before a1 dies: tried to save them
      [a2, a1, 11_500, 1, 200], // after the death: not help to a1, but still a2's healing
      [a3, a3, 10_600, 1, 400], // a3 healing itself is no help to the others
    ]
    const w = world({ enemies, allies, casts: drop(10_000), hits, deaths: [[a1, 11_000]] })
    const [ev] = evaluateEngagement(findEngagements(w, gd, comp)[0] as never, w, gd, comp)
    expect(ev?.defense?.help.helpers.map((h) => [h.player.name, h.healing])).toEqual([['a2', 500]])
    expect(ev?.defense?.help.received.get('a1')).toEqual([{ name: 'a2', healing: 300, spells: [] }])
  })
})

/** No defensive cast judged twice across the engages of a fight (one cast, one verdict: 2026-12-22 audit A-22-3). */
const castsJudgedTwice = (evaluated: ReturnType<typeof evaluateEngagement>) => {
  const seen = new Set<string>()
  const twice: string[] = []
  for (const ev of evaluated)
    for (const r of ev.defense?.results ?? []) {
      if (r.castT == null) continue
      const key = `${r.player.name}|${r.castT}`
      if (seen.has(key)) twice.push(key)
      seen.add(key)
    }
  return twice
}

describe('a defensive cast is judged once, on what it was (2026-12-22 audit)', () => {
  const hf = parseComp({
    attack: { anchorRole: 'x', roles: [] },
    defense: {
      roles: [
        { id: 'hf', label: 'Queda Santa', match: { weapons: ['X'] }, drop: { slots: ['E'], spells: ['DIVINE_JUMP'] }, windowMs: [0, 3000] },
      ],
    },
  }).defense.roles[0]
  const seen = Array.from({ length: 51 }, (_, i) => i * 1000 - 20_000)

  it("a skill's seq-0 sub-effect is no press of its own: the cast 5.5 s before means on cooldown, never early (A-22-3)", () => {
    const healer = { ...player('Player1', true, 6), defenseRoles: [hf], seen } as P
    const w = world({
      enemies,
      allies: [a1, healer],
      casts: [...drop(10_000), [healer, 4_460, 6], [healer, 5_060, 6]],
      hits: [[e1, a1, 10_500, 1]],
      deaths: [[a1, 11_000]],
    })
    // the real cast (seq 2) and its effect the game sends with seq 0, 0.6 s later
    const [cast, effect] = (w.spellsByPlayer.get('Player1') ?? []) as { seq: number | null }[]
    ;(cast as { seq: number }).seq = 2
    ;(effect as { seq: number }).seq = 0
    Object.assign(w, { cooldownUpdates: new Map(), boosts: new Map() })
    const pos = w.positions as Map<string, { t: number; position: [number, number] }[]>
    pos.set('a1', [{ t: 10_500, position: [0, 0] }])
    pos.set('Player1', [{ t: 10_000, position: [4, 0] }])
    const evaluated = evaluateEngagement(findEngagements(w, gd, comp)[0] as never, w, gd, comp)
    const r = evaluated[0]?.defense?.results.find((x) => x.player.name === 'Player1')
    expect(r?.status).toBe('cooldown')
    expect(castsJudgedTwice(evaluated)).toEqual([])
  })

  it('a max-health potion wearing off is no health lost: the personal defensive is not due (A-22-5)', () => {
    const dragon = parseComp({
      attack: { anchorRole: 'x', roles: [] },
      defense: {
        roles: [
          { id: 'own', label: 'own', match: { weapons: ['X'] }, drop: { slots: ['E'], spells: ['IMMUNEAREA'] }, windowMs: [0, 3000] },
        ],
      },
    }).defense.roles[0]
    const b = { ...player('Player2', true, 7), defenseRoles: [dragon], seen } as P
    // autoattacks before this engage took them to 3468 of 7119 (potion up); in it, one hit of 60 shows 681 of 2438
    // (the potion has worn off): never "perdeu 116% em 3 s"
    const w = world({
      enemies,
      allies: [b],
      casts: drop(10_000),
      hits: [
        [e1, b, 8_000, 4, -3600],
        [e2, b, 10_700, 1, -60],
      ],
    })
    for (const [t, health, max] of [
      [8_000, 3468, 7119],
      [10_700, 681, 2438],
    ] as const) {
      const hit = w.hits.find((h) => h.t === t) as { target: number; newHealth?: number; max: number | null }
      hit.target = 7
      hit.newHealth = health
      hit.max = max
    }
    const [ev] = evaluateEngagement(findEngagements(w, gd, comp)[0] as never, w, gd, comp)
    const r = ev?.defense?.results.find((x) => x.player.name === 'Player2')
    expect(r?.status).toBe('calm')
  })
})

describe('defenders far from the engage', () => {
  it('a defender who did not react and was out of reach is "far", not a fault; one in reach did not react', () => {
    const role = parseComp({
      attack: { anchorRole: 'x', roles: [] },
      defense: {
        roles: [
          {
            id: 'hf',
            label: 'Queda Santa',
            match: { weapons: ['X'] },
            drop: { slots: ['E'], spells: ['DIVINE_JUMP'] },
            windowMs: [0, 3000],
          },
        ],
      },
    }).defense.roles[0]
    // watched through the seconds before (its skill sure to be ready): not reacting is a fault
    const near = { ...player('near', true, 6), defenseRoles: [role], seen: Array.from({ length: 51 }, (_, i) => i * 1000 - 20_000) } as P
    const far = { ...player('far', true, 1), defenseRoles: [role] } as P
    // a1 dies beside them: real harm near the one in reach (a group defensive is due only then, Marcos 2026-12-21)
    const w = world({ enemies, allies: [a1, near, far], casts: drop(10_000), hits: [[e1, a1, 10_500, 1]], deaths: [[a1, 11_000]] })
    // where everyone was: the hit ally at the origin, one defender 5 m away, the other 40 m
    ;(w.positions as Map<string, { t: number; position: [number, number] }[]>).set('a1', [
      { t: 10_500, position: [0, 0] },
      { t: 11_000, position: [0, 0] },
    ])
    ;(w.positions as Map<string, { t: number; position: [number, number] }[]>).set('near', [{ t: 10_000, position: [5, 0] }])
    ;(w.positions as Map<string, { t: number; position: [number, number] }[]>).set('far', [{ t: 10_000, position: [40, 0] }])
    const [ev] = evaluateEngagement(findEngagements(w, gd, comp)[0] as never, w, gd, comp)
    expect(ev?.defense?.results.map((r) => [r.player.name, r.status])).toEqual([
      ['near', 'notUsed'],
      ['far', 'far'],
    ])
  })

  it('a defensive is timed from where their dive landed, never from the poke that opened the burst (decision 18)', () => {
    const role = parseComp({
      attack: { anchorRole: 'x', roles: [] },
      defense: {
        roles: [
          {
            id: 'hf',
            label: 'Queda Santa',
            match: { weapons: ['X'] },
            drop: { slots: ['E'], spells: ['DIVINE_JUMP'] },
            windowMs: [0, 3000],
          },
        ],
      },
    }).defense.roles[0]
    const seen = Array.from({ length: 51 }, (_, i) => i * 1000 - 20_000)
    const near = { ...player('near', true, 6), defenseRoles: [role], seen } as P
    const [b1, b2, b3] = ['b1', 'b2', 'b3'].map((n) => player(n, false, 2)) as [P, P, P]
    // a poke at 10 s (two frosts), their black holes landing at 14 s; the Hallowfall 1.5 s after the landing
    const w = world({
      enemies: [e1, e2, b1, b2, b3],
      allies: [a1, near],
      casts: [
        [e1, 10_000, 1],
        [e2, 11_500, 1],
        [b1, 13_000, 2],
        [b2, 13_200, 2],
        [b3, 13_400, 2],
        [near, 15_500, 6],
      ],
      hits: [
        [e1, a1, 10_200, 1],
        [e2, a1, 11_700, 1],
        [b1, a1, 14_000, 2],
        [b2, a1, 14_100, 2],
        [b3, a1, 14_200, 2],
      ],
    })
    ;(w.positions as Map<string, { t: number; position: [number, number] }[]>).set('a1', [{ t: 14_000, position: [0, 0] }])
    ;(w.positions as Map<string, { t: number; position: [number, number] }[]>).set('near', [{ t: 14_000, position: [5, 0] }])
    const engagements = findEngagements(w, gd, comp)
    const burst = engagements.flatMap((e) => e.phases).find((p) => p.theirs)?.theirs
    expect(burst?.start).toBe(10_000)
    expect(burst?.landedAt).toBe(14_000)
    const [ev] = evaluateEngagement(engagements[0] as never, w, gd, comp)
    expect(ev?.defense?.enemyLanded).toBe(14_000)
    expect(ev?.defense?.results.map((r) => [r.player.name, r.status, r.offsetMs])).toEqual([['near', 'ok', 1500]])
  })

  it('a group defensive is due only with real harm near them: an ally down far away is that ally (Marcos, 2026-12-21)', () => {
    const role = parseComp({
      attack: { anchorRole: 'x', roles: [] },
      defense: {
        roles: [
          {
            id: 'hf',
            label: 'Queda Santa',
            match: { weapons: ['X'] },
            drop: { slots: ['E'], spells: ['DIVINE_JUMP'] },
            windowMs: [0, 3000],
          },
        ],
      },
    }).defense.roles[0]
    const seen = Array.from({ length: 51 }, (_, i) => i * 1000 - 20_000)
    const run = (at: [number, number]) => {
      const near = { ...player('near', true, 6), defenseRoles: [role], seen } as P
      // a2 struck beside them (the engage reached them), a1 struck and killed at `at`
      const w = world({
        enemies,
        allies: [a1, a2, near],
        casts: drop(10_000),
        hits: [
          [e1, a1, 10_500, 1],
          [e2, a2, 10_600, 1],
        ],
        deaths: [[a1, 11_000]],
      })
      const pos = w.positions as Map<string, { t: number; position: [number, number] }[]>
      pos.set('a2', [{ t: 10_600, position: [2, 0] }])
      pos.set('a1', [
        { t: 10_500, position: at },
        { t: 11_000, position: at },
      ])
      pos.set('near', [{ t: 10_000, position: [0, 0] }])
      const [ev] = evaluateEngagement(findEngagements(w, gd, comp)[0] as never, w, gd, comp)
      return ev?.defense?.results.find((r) => r.player.name === 'near')
    }
    // the ally died beside them: not used
    expect(run([5, 0])?.status).toBe('notUsed')
    // 30 m away (out of the Hallowfall's reach): nothing near them called for it
    const far = run([30, 0])
    expect(far?.status).toBe('calm')
    expect(far?.issues[0]).toMatch(/^engage fraco perto dele/)
  })

  it('dead before the engage: dead in every job, not "reacted before the engage" with a cast from before dying', () => {
    // 2026-12-10: a healer dead 5 s before, "Morto" as Hallowfall and "Antes do engage" for the cowl's cleanse
    const role = parseComp({
      attack: { anchorRole: 'x', roles: [] },
      defense: {
        roles: [
          {
            id: 'hf',
            label: 'Queda Santa',
            match: { weapons: ['X'] },
            drop: { slots: ['E'], spells: ['DIVINE_JUMP'] },
            windowMs: [0, 3000],
          },
        ],
      },
    }).defense.roles[0]
    const dead = { ...player('dead', true, 6), defenseRoles: [role], seen: Array.from({ length: 51 }, (_, i) => i * 1000 - 20_000) } as P
    const w = world({
      enemies,
      allies: [a1, dead],
      casts: [...drop(10_000), [dead, 6000, 6]],
      deaths: [[dead, 6200]],
      hits: [[e1, a1, 10_500, 1]],
    })
    ;(w.positions as Map<string, { t: number; position: [number, number] }[]>).set('a1', [{ t: 10_500, position: [0, 0] }])
    ;(w.positions as Map<string, { t: number; position: [number, number] }[]>).set('dead', [{ t: 6000, position: [5, 0] }])
    const [ev] = evaluateEngagement(findEngagements(w, gd, comp)[0] as never, w, gd, comp)
    expect(ev?.defense?.results.find((r) => r.player.name === 'dead')?.status).toBe('dead')
  })

  it('killed 0,9 s into the engage, before the time to react: out of the grade, said', () => {
    // 2026-12-18 audit: two Wind Wall wearers dead at +0,9 s and +1,0 s read "não reagiu ao engage"
    const role = parseComp({
      attack: { anchorRole: 'x', roles: [] },
      defense: {
        roles: [
          {
            id: 'hf',
            label: 'Queda Santa',
            match: { weapons: ['X'] },
            drop: { slots: ['E'], spells: ['DIVINE_JUMP'] },
            windowMs: [-1000, 1500],
          },
        ],
      },
    }).defense.roles[0]
    const quick = { ...player('quick', true, 6), defenseRoles: [role], seen: Array.from({ length: 51 }, (_, i) => i * 1000 - 20_000) } as P
    const w = world({ enemies, allies: [a1, quick], casts: drop(10_000), deaths: [[quick, 10_900]], hits: [[e1, a1, 10_500, 1]] })
    ;(w.positions as Map<string, { t: number; position: [number, number] }[]>).set('a1', [{ t: 10_500, position: [0, 0] }])
    ;(w.positions as Map<string, { t: number; position: [number, number] }[]>).set('quick', [{ t: 10_000, position: [5, 0] }])
    const [ev] = evaluateEngagement(findEngagements(w, gd, comp)[0] as never, w, gd, comp)
    const r = ev?.defense?.results.find((x) => x.player.name === 'quick')
    expect([r?.status, r?.issues[0]]).toEqual(['dead', expect.stringMatching(/^morreu \+0\.\ds do engage$/)])
  })

  it('an engage that put no one in danger (health seen, nobody under half): holding the defensive was right', () => {
    const role = parseComp({
      attack: { anchorRole: 'x', roles: [] },
      defense: {
        roles: [
          {
            id: 'hf',
            label: 'Queda Santa',
            match: { weapons: ['X'] },
            drop: { slots: ['E'], spells: ['DIVINE_JUMP'] },
            windowMs: [0, 3000],
          },
        ],
      },
    }).defense.roles[0]
    const near = { ...player('near', true, 6), defenseRoles: [role], seen: Array.from({ length: 51 }, (_, i) => i * 1000 - 20_000) } as P
    const statusWith = (healthAfter: number, died = false) => {
      const w = world({
        enemies,
        allies: [a1, near],
        casts: drop(10_000),
        hits: [[e1, a1, 10_500, 1]],
        ...(died ? { deaths: [[a1, 11_000]] as [P, number][] } : {}),
      })
      ;(w.positions as Map<string, { t: number; position: [number, number] }[]>).set('a1', [{ t: 10_500, position: [0, 0] }])
      ;(w.positions as Map<string, { t: number; position: [number, number] }[]>).set('near', [{ t: 10_000, position: [5, 0] }])
      // the hit ally's health after the hit, out of 1000
      const hit = w.hits.find((h) => h.t === 10_500) as { target: number; newHealth?: number; max: number | null }
      hit.target = 7
      hit.newHealth = healthAfter
      // the ally's max health when the hit landed (buildWorld takes it from the hitPoints events)
      hit.max = 1000
      const [ev] = evaluateEngagement(findEngagements(w, gd, comp)[0] as never, w, gd, comp)
      return ev?.defense?.results.find((r) => r.player.name === 'near')?.status
    }
    expect(statusWith(900)).toBe('calm')
    // one ally under 70% near them is no real harm yet (one of ours down, or 3 under 70%: albion-expert, 2026-12-21)
    expect(statusWith(600)).toBe('calm')
    expect(statusWith(600, true)).toBe('notUsed')
  })

  it("a personal defensive answers its wearer's own reason, never another ally's danger (2026-12-21 audit A-21-1)", () => {
    const roleOf = (spell: string) =>
      parseComp({
        attack: { anchorRole: 'x', roles: [] },
        defense: {
          roles: [{ id: 'own', label: 'own', match: { weapons: ['X'] }, drop: { slots: ['E'], spells: [spell] }, windowMs: [0, 3000] }],
        },
      }).defense.roles[0]
    // A (Player1) dropped to 24%; B (Player2, the personal defensive ready) took one hit of 500 down to `bHealth`
    const statusOf = (bSpell: number, bName: string, bHealth: number, knocked = false, ccSpell = 9, cleansedAfter?: number) => {
      const seen = Array.from({ length: 51 }, (_, i) => i * 1000 - 20_000)
      const b = { ...player('Player2', true, bSpell), defenseRoles: [roleOf(bName)], seen } as P
      const a = { ...player('Player1', true, 7), defenseRoles: [roleOf('IMMUNEAREA')], seen } as P
      const w = world({
        enemies,
        allies: [a, b],
        casts: drop(10_000),
        hits: [
          [e1, a, 10_500, 1],
          [e2, b, 10_700, 1],
        ],
      })
      for (const [t, health] of [
        [10_500, 240],
        [10_700, bHealth],
      ] as const) {
        const hit = w.hits.find((h) => h.t === t) as { target: number; newHealth?: number; max: number | null }
        hit.target = 7
        hit.newHealth = health
        hit.max = 1000
      }
      if (knocked)
        (w.casts as unknown[]).push({
          t: 10_900,
          kind: 'hit',
          spellInfo: gd.spell(ccSpell),
          casterEntity: { kind: 'player', player: e3 },
          targetEntity: { kind: 'player', player: b },
        })
      // another ally's cleanse taking it off them (the game's CLEANSE_EFFECT)
      if (cleansedAfter != null)
        (w.casts as unknown[]).push({
          t: 10_900 + cleansedAfter,
          kind: 'hit',
          spellInfo: gd.spell(18),
          casterEntity: { kind: 'player', player: a },
          targetEntity: { kind: 'player', player: b },
        })
      const [ev] = evaluateEngagement(findEngagements(w, gd, comp)[0] as never, w, gd, comp)
      const r = (name: string) => ev?.defense?.results.find((x) => x.player.name === name)
      return { a: r('Player1')?.status, b: r('Player2')?.status, bIssue: r('Player2')?.issues[0] }
    }
    // Dragonslayer: another ally's near-death and a hit leaving them at 83% (or 60%): not due
    const weak = statusOf(7, 'IMMUNEAREA', 830)
    expect(weak.a).toBe('notUsed')
    expect(weak.b).toBe('calm')
    expect(weak.bIssue).toMatch(/^engage fraco para ele/)
    expect(statusOf(7, 'IMMUNEAREA', 600).b).toBe('calm')
    // a burst: 50% lost at once, ending under half
    const burst = statusOf(7, 'IMMUNEAREA', 400)
    expect(burst.b).toBe('notUsed')
    expect(burst.bIssue).toMatch(/^perdeu 50% da vida em 3.00s e não se protegeu/)
    // Purity: health alone never makes it due; a knockback on them does
    expect(statusOf(8, 'CASTBUBBLE', 100).b).toBe('calm')
    const knocked = statusOf(8, 'CASTBUBBLE', 830, true)
    expect(knocked.b).toBe('notUsed')
    expect(knocked.bIssue).toMatch(/^levou o CC de e3 (.+) e não se protegeu/)
    // their Time Freeze on them (a stun in the game data) froze them invulnerable: nothing for Purity to answer (99b3e8fa)
    expect(statusOf(8, 'CASTBUBBLE', 830, true, 17).b).toBe('calm')
    // a stun: owed when it held them FREE_MIN_MS (2 s), never when another's cleanse took it off 0,6 s in, nor in its own
    // tick (2026-12-28 review: Purity "levou o CC e não se protegeu" for a 1 s stun cleansed at 0,67 s)
    expect(statusOf(8, 'CASTBUBBLE', 830, true, 10).b).toBe('notUsed')
    const freed = statusOf(8, 'CASTBUBBLE', 830, true, 10, 600)
    expect([freed.b, freed.bIssue]).toEqual([
      'calm',
      'o CC deles nele soltou em menos de 1,5 s (acabou, ou outro limpou antes): nada a responder; segurar para o próximo estava certo',
    ])
    expect(statusOf(8, 'CASTBUBBLE', 830, true, 10, 0).b).toBe('calm')
  })

  it('a defender whose position nobody saw and the engage never hit is unplaced, however much of the group it caught', () => {
    const role = parseComp({
      attack: { anchorRole: 'x', roles: [] },
      defense: {
        roles: [
          {
            id: 'hf',
            label: 'Queda Santa',
            match: { weapons: ['X'] },
            drop: { slots: ['E'], spells: ['DIVINE_JUMP'] },
            windowMs: [0, 3000],
          },
        ],
      },
    }).defense.roles[0]
    const watched = Array.from({ length: 51 }, (_, i) => i * 1000 - 20_000)
    const unseen = { ...player('unseen', true, 6), defenseRoles: [role], seen: watched } as P
    const group = ['g1', 'g2', 'g3', 'g4'].map((n) => player(n, true, 1))
    const statusOf = (hit: P[]) => {
      const w = world({
        enemies,
        allies: [unseen, ...group],
        casts: drop(10_000),
        hits: hit.map((a, i) => [e1, a, 10_500 + i, 1] as [P, P, number, number]),
      })
      const [ev] = evaluateEngagement(findEngagements(w, gd, comp)[0] as never, w, gd, comp)
      return ev?.defense?.results.find((r) => r.player.name === 'unseen')?.status
    }
    expect(statusOf(group.slice(0, 1))).toBe('unplaced') // 1 of 5: one flank, seen but not placed
    // 3 of 5: still nothing places them nor hit them (albion-expert, 2026-12-21: unplaced whatever share it caught)
    expect(statusOf(group.slice(0, 3))).toBe('unplaced')
  })

  it('help counts only on the allies the engage hit', () => {
    const a3 = allies[2] as P
    const hits: [P, P, number, number, number][] = [
      [e1, a1, 10_400, 1, -500], // the engage hits a1 only
      [a2, a1, 10_500, 1, 300], // a2 heals a1: help
      [a2, a3, 10_600, 1, 300], // a2 heals a3, untouched by the engage: not help to hold it
    ]
    const w = world({ enemies, allies, casts: drop(10_000), hits })
    const [ev] = evaluateEngagement(findEngagements(w, gd, comp)[0] as never, w, gd, comp)
    expect(ev?.defense?.help.helpers.map((h) => [h.player.name, h.healing])).toEqual([['a2', 300]])
  })
})

describe('attackers far from the drop', () => {
  it('an attacker who did not take part and was out of reach is "far", not a fault', () => {
    const c = parseComp({ attack: { anchorRole: 'dps', roles: [{ id: 'dps', label: 'Dano', order: 1, match: { weapons: ['X'] } }] } })
    const role = c.attack.roles[0]
    const ours = ['o1', 'o2', 'o3', 'o4', 'away'].map((n) => ({ ...player(n, true, 1), attackRole: role }) as unknown as P)
    const w = world({
      enemies,
      allies: ours,
      casts: ours.slice(0, 4).map((o, i): [P, number, number] => [o, 10_000 + i * 200, 1]),
      hits: ours.slice(0, 4).map((o, i): [P, P, number, number] => [o, enemies[i] as P, 10_100 + i * 200, 1]),
    })
    // the drop aimed at the origin; 'away' was 60 m from it
    for (const list of w.spellsByPlayer.values()) for (const cast of list as { target?: [number, number] }[]) cast.target = [0, 0]
    ;(w.positions as Map<string, { t: number; position: [number, number] }[]>).set('away', [{ t: 10_000, position: [60, 0] }])
    const [ev] = evaluateEngagement(findEngagements(w, gd, c)[0] as never, w, gd, c)
    expect(ev?.attack?.results.find((r) => r.player.name === 'away')?.status).toBe('far')
  })
})

describe('enemy attack breakdown', () => {
  it('lists the skills in the order they landed and what killed each of our dead', () => {
    const casts: [P, number, number][] = drop(10_000)
    // the drop's FROST_ULTIMATE (spell 1) of e2 and e1 lands; e3 and e4 are only seen casting
    const hits: [P, P, number, number][] = [
      [e2, a1, 10_500, 1],
      [e1, a1, 10_900, 1],
      [e1, a2, 11_000, 1],
    ]
    const w = world({ enemies, allies, casts, hits, deaths: [[a1, 11_200]] })
    const [ev] = evaluateEngagement(findEngagements(w, gd, comp)[0] as never, w, gd, comp)
    const a = ev?.defense?.attack
    // landed skills at their first hit, the casts with no hit seen at their cast time
    expect(a?.sequence.map((e) => [e.player.name, e.t, e.damage, e.allies])).toEqual([
      ['e2', 10_500, 500, 1],
      ['e3', 10_600, 0, 0],
      ['e1', 10_900, 1000, 2],
      ['e4', 10_900, 0, 0],
    ])
    expect(a?.byEnemy.map((e) => [e.player.name, e.damage])).toEqual([
      ['e1', 1000],
      ['e2', 500],
    ])
    expect(a?.deaths.map((d) => [d.name, d.sources.map((s) => [s.name, s.damage])])).toEqual([
      [
        'a1',
        [
          ['e2', 500],
          ['e1', 500],
        ],
      ],
    ])
  })
})

describe('spell display names', () => {
  const named = createGameData({
    codes: { events: {}, operations: {} },
    spells: SPELLS,
    items: {},
    weaponSpells: {},
    spellEffects: {},
    itemSpells: {},
    meta: { version: 'test' } as never,
    spellNames: { FROST_ULTIMATE: 'Cristal de Gelo', DIVINE_JUMP: 'Intervenção Divina' },
  })
  it('child spells take the name of their parent; unknown ones keep the id', () => {
    expect(named.spellLabel('FROST_ULTIMATE')).toBe('Cristal de Gelo')
    expect(named.spellLabel('FROST_ULTIMATE_EFFECT')).toBe('Cristal de Gelo')
    expect(named.spellLabel('DIVINE_JUMP_COOLDOWN_REDUCTION')).toBe('Intervenção Divina')
    expect(named.spellLabel('POTION_MAXHP_P5')).toBe('POTION_MAXHP_P5')
  })
})

describe('a far defender who came later in the engage (arrivedLate)', () => {
  it('is "far", and the issue says when they arrived and used the skill', () => {
    const role = parseComp({
      attack: { anchorRole: 'x', roles: [] },
      defense: {
        roles: [
          {
            id: 'hf',
            label: 'Queda Santa',
            match: { weapons: ['X'] },
            drop: { slots: ['E'], spells: ['DIVINE_JUMP'] },
            windowMs: [0, 3000],
          },
        ],
      },
    }).defense.roles[0]
    const far = { ...player('far', true, 6), defenseRoles: [role] } as P
    // a long engage (its stragglers 3.5 s later, with a2 falling, are the same drop): past 14 s, its effects
    // to ~20 s; the defender 40 m away uses the skill at 19 s, 9 s after it opened
    const w = world({
      enemies,
      allies: [a1, a2, far],
      casts: [...drop(10_000), ...drop(13_500), [far, 19_000, 6]],
      deaths: [
        [a1, 11_000],
        [a2, 14_000],
      ],
    })
    ;(w.positions as Map<string, { t: number; position: [number, number] }[]>).set('a1', [{ t: 10_500, position: [0, 0] }])
    ;(w.positions as Map<string, { t: number; position: [number, number] }[]>).set('far', [{ t: 10_000, position: [40, 0] }])
    const [ev] = evaluateEngagement(findEngagements(w, gd, comp)[0] as never, w, gd, comp)
    const r = ev?.defense?.results.find((x) => x.player.name === 'far')
    expect(r?.status).toBe('far')
    expect(r?.issues[0]).toMatch(
      /^estava a 40 m do engage \(alcance (?:desconhecido, )?~\d+ m\): não tinha como ajudar · chegou e usou DIVINE_JUMP aos \+9\.0s$/,
    )
  })

  // 2026-12-13/14 audits: ~95 defenses cast 6-16 s into the engage read "não usou"
  it('in reach and used 9 s in: late, never "did not use"', () => {
    const role = parseComp({
      attack: { anchorRole: 'x', roles: [] },
      defense: {
        roles: [
          {
            id: 'hf',
            label: 'Queda Santa',
            match: { weapons: ['X'] },
            drop: { slots: ['E'], spells: ['DIVINE_JUMP'] },
            windowMs: [0, 3000],
          },
        ],
      },
    }).defense.roles[0]
    // watched the whole time: the skill was ready when the engage opened
    const near = { ...player('near', true, 6), defenseRoles: [role], seen: Array.from({ length: 200 }, (_, i) => i * 500 - 60_000) } as P
    const w = world({
      enemies,
      allies: [a1, a2, near],
      casts: [...drop(10_000), ...drop(13_500), [near, 19_000, 6]],
      deaths: [
        [a1, 11_000],
        [a2, 14_000],
      ],
    })
    ;(w.positions as Map<string, { t: number; position: [number, number] }[]>).set('a1', [{ t: 10_500, position: [0, 0] }])
    ;(w.positions as Map<string, { t: number; position: [number, number] }[]>).set('near', [{ t: 10_000, position: [3, 0] }])
    const [ev] = evaluateEngagement(findEngagements(w, gd, comp)[0] as never, w, gd, comp)
    const r = ev?.defense?.results.find((x) => x.player.name === 'near')
    expect(r?.status).toBe('late')
    // timed from the harm near them that made it owed (a1 down 1 s in: 2026-12-29 audit A-29-2)
    expect(r?.issues[0]).toBe('reagiu 8.00s depois do estrago perto dele (+1.00s do engage)')
  })
})

describe('who stopped the engage with CC (engageStoppers)', () => {
  // BLACKHOLE (spell 2) holds whoever it hits
  const ccData = createGameData({
    codes: { events: {}, operations: {} },
    spells: SPELLS,
    items: {},
    weaponSpells: {},
    spellEffects: { BLACKHOLE: { t: 'ground', cc: [['stun', 2]] } } as never,
    itemSpells: {},
    meta: { version: 'test' } as never,
  })
  // the engage hits a1 at 10.5 s; `stop`: a hit of ours on an enemy
  const stoppersOf = (stop: [P, P, number, number]) => {
    const hits = [[e1, a1, 10_500, 1] as [P, P, number, number], stop].sort((x, y) => x[2] - y[2])
    const w = world({ enemies, allies, casts: drop(10_000), hits })
    const [ev] = evaluateEngagement(findEngagements(w, ccData, comp)[0] as never, w, ccData, comp)
    return ev?.defense?.stoppers.did.map((d) => [d.player.name, d.spell, d.enemies])
  }

  it('a CC of ours on the enemies opening it, while it opened, is a stop', () => {
    expect(stoppersOf([a1, e1, 10_200, 2])).toEqual([['a1', 'BLACKHOLE', ['e1']]])
  })

  it('not on an enemy who did not open it, nor seconds after it opened, nor a skill that holds no one', () => {
    const e5 = enemies[4] as P
    expect(stoppersOf([a1, e5, 10_200, 2])).toEqual([])
    expect(stoppersOf([a1, e1, 14_500, 2])).toEqual([])
    expect(stoppersOf([a1, e1, 10_200, 4])).toEqual([])
  })
})

// "nós × eles" (Marcos, 2026-12-22): enemies fighting each other (a third party in another enemy's fight) never feed
// our data: their engage on another enemy opens no defense of ours, their kills of each other are no kills of "eles".
describe('enemies fighting each other', () => {
  const others = ['f1', 'f2', 'f3', 'f4'].map((n) => ({ ...player(n, false, 1), guild: 'OTHER' }))
  const engageOnOthers = (t: number): [P, P, number, number][] =>
    [e1, e2, e3, e4].map((e, i) => [e, others[i] as P, t + i * 300 + 200, 1] as [P, P, number, number])

  it('their engage landing on another enemy is no engage on us, even when one of its skills also caught one of ours', () => {
    // e1's skill caught a1 too; e2-e4's landed only on the other guild
    const w = world({
      enemies: [...enemies, ...others],
      allies,
      casts: drop(10_000),
      hits: [...engageOnOthers(10_000).slice(1), [e1, a1, 10_200, 1]],
    })
    expect(findEngagements(w, gd, comp).flatMap((e) => e.phases)).toEqual([])
  })

  it('the same engage landing on us is one', () => {
    const w = world({
      enemies,
      allies,
      casts: drop(10_000),
      hits: [e1, e2, e3, e4].map((e, i): [P, P, number, number] => [e, allies[i % allies.length] as P, 10_200 + i * 300, 1]),
    })
    expect(findEngagements(w, gd, comp).flatMap((e) => e.phases.map((p) => p.kind))).toEqual(['defense'])
  })

  it('an enemy killing another enemy is no kill of theirs; the victim still died', () => {
    const f1 = others[0] as P
    const w = world({ enemies: [...enemies, ...others], allies, casts: [] })
    ;(w as unknown as { marks: unknown[] }).marks = [
      {
        t: 5_000,
        type: 'death',
        victim: { kind: 'player', player: f1 },
        victimName: f1.name,
        by: { kind: 'player', player: e1 },
        byName: e1.name,
      },
      {
        t: 6_000,
        type: 'death',
        victim: { kind: 'player', player: a1 },
        victimName: a1.name,
        by: { kind: 'player', player: e1 },
        byName: e1.name,
      },
    ]
    const m = computeMetrics(w, gd, 5_000)
    expect(m.get(e1.name)?.kills).toBe(1)
    expect(m.get(f1.name)?.deaths).toBe(1)
  })
})

describe('a defender judged where they stood at each moment (2026-12-22 review)', () => {
  const hfRole = parseComp({
    attack: { anchorRole: 'x', roles: [] },
    defense: {
      roles: [
        { id: 'hf', label: 'Queda Santa', match: { weapons: ['X'] }, drop: { slots: ['E'], spells: ['DIVINE_JUMP'] }, windowMs: [0, 3000] },
      ],
    },
  }).defense.roles[0]
  const cleanseRole = parseComp({
    attack: { anchorRole: 'x', roles: [] },
    defense: {
      roles: [
        {
          id: 'cl',
          label: 'Capuz',
          match: { spells: ['SELF_CLEANSE'] },
          drop: { slots: [], spells: ['SELF_CLEANSE'] },
          windowMs: [0, 3500],
          answersCc: true,
        },
      ],
    },
  }).defense.roles[0]
  const seen = Array.from({ length: 61 }, (_, i) => i * 1000 - 20_000)
  const stun = (by: P, on: P, t: number) => ({
    t,
    kind: 'hit',
    spellInfo: spell(10),
    casterEntity: { kind: 'player', player: by },
    targetEntity: { kind: 'player', player: on },
  })

  it('an ally down near where the defender stood seconds before, not where they were then: no harm near them', () => {
    const run = (moved: boolean) => {
      const d = { ...player('d', true, 6), defenseRoles: [hfRole], seen } as P
      const w = world({
        enemies,
        allies: [a1, a2, d],
        casts: drop(10_000),
        hits: [
          [e1, a1, 10_500, 1],
          [e2, a2, 10_600, 1],
        ],
        deaths: [[a1, 12_500]],
      })
      const pos = w.positions as Map<string, { t: number; position: [number, number] }[]>
      pos.set('a2', [{ t: 10_600, position: [2, 0] }])
      pos.set('a1', [{ t: 12_500, position: [5, 0] }])
      pos.set('d', [{ t: 10_000, position: [0, 0] }, ...(moved ? [{ t: 12_400, position: [40, 0] as [number, number] }] : [])])
      const [ev] = evaluateEngagement(findEngagements(w, gd, comp)[0] as never, w, gd, comp)
      return ev?.defense?.results.find((r) => r.player.name === 'd')?.status
    }
    expect(run(false)).toBe('notUsed')
    // 40 m away when the ally fell (seen there): the fall was nowhere near them
    expect(run(true)).toBe('calm')
  })

  // 2026-12-29 audit A-29-2: "reagiu 8,49 s depois do engage" for the dive that hurt seconds in, the silence on them not
  // said: late from when it was owed, free from then, and what held them meanwhile said with it
  it('a late group defensive: timed from when the harm near them made it owed, its CC meanwhile said', () => {
    const run = (ccAt: number | null, useAt: number, cc = 14) => {
      const d = { ...player('d', true, 6), defenseRoles: [hfRole], seen } as P
      const w = world({
        enemies,
        allies: [a1, a2, d],
        casts: [...drop(10_000), [d, useAt, 6]],
        hits: [
          [e1, a1, 10_500, 1, -100],
          [e2, a2, 10_600, 1, -100],
        ],
        deaths: [[a1, 13_000]],
      })
      if (ccAt != null) (w as unknown as { casts: unknown[] }).casts = [{ ...stun(e3, d, ccAt), spellInfo: spell(cc) }]
      const pos = w.positions as Map<string, { t: number; position: [number, number] }[]>
      pos.set('a2', [{ t: 10_600, position: [2, 0] }])
      pos.set('a1', [{ t: 13_000, position: [5, 0] }])
      pos.set('d', [{ t: 10_000, position: [0, 0] }])
      const [ev] = evaluateEngagement(findEngagements(w, gd, comp)[0] as never, w, gd, comp)
      const r = ev?.defense?.results.find((x) => x.player.name === 'd')
      return `${r?.status} ${r?.issues.join(' | ') ?? ''}`
    }
    // the harm near them 3 s in (a1 down), the Holy Fall 4,5 s after it: late from that harm
    expect(run(null, 17_500)).toBe('late reagiu 4.50s depois do estrago perto dele (+3.00s do engage)')
    // silenced 0,2 s after it until their cast: free at the engage's opening, never after it was owed: no lateness
    expect(run(13_200, 16_500)).toMatch(/^usedLater /)
    // stunned 2 s of it, free 1,5 s before: late, with the stun said
    expect(run(14_500, 16_800, 10)).toBe(
      'late reagiu 3.80s depois do estrago perto dele (+3.00s do engage) · atordoado por STUN_TEST de e3 de +4.5s a +6.5s do engage',
    )
  })

  // 2026-12-29 audit A-29-1: their own channel of another defensive kept them from this one (control.ts unableOn
  // `channels`), the one "could act" rule; a channel only on themselves never does
  it('channeling another defensive of theirs on an ally through the engage: could not, never "não usou"', () => {
    const chRole = parseComp({
      attack: { anchorRole: 'x', roles: [] },
      defense: {
        roles: [
          {
            id: 'ch',
            label: 'Raio',
            match: { spells: ['INVULNERABILITY'] },
            drop: { slots: [], spells: ['INVULNERABILITY'] },
            windowMs: [-500, 800],
          },
        ],
      },
    }).defense.roles[0]
    const run = (beamOn: P | null, beam = 19) => {
      const d = { ...player('d', true, 6), defenseRoles: [hfRole, chRole], seen } as P
      const w = world({
        enemies,
        allies: [a1, a2, d],
        casts: [...drop(10_000), [d, 9_800, beam]],
        hits: [
          [e1, a1, 10_500, 1],
          [e2, a2, 10_600, 1],
        ],
        deaths: [[a1, 12_500]],
      })
      const me = { kind: 'player', player: d }
      ;(w as unknown as { casts: unknown[] }).casts = [
        { t: 9_800, kind: 'spell', seq: 7, spellInfo: spell(beam), casterEntity: me, targetEntity: null },
        ...(beamOn
          ? [{ t: 9_900, kind: 'hit', spellInfo: spell(beam + 1), casterEntity: me, targetEntity: { kind: 'player', player: beamOn } }]
          : []),
        { t: 16_000, kind: 'channelEnd', spellInfo: null, casterEntity: me, targetEntity: null },
      ]
      const pos = w.positions as Map<string, { t: number; position: [number, number] }[]>
      pos.set('a2', [{ t: 10_600, position: [2, 0] }])
      pos.set('a1', [{ t: 12_500, position: [5, 0] }])
      pos.set('d', [{ t: 10_000, position: [0, 0] }])
      const [ev] = evaluateEngagement(findEngagements(w, gd, comp)[0] as never, w, gd, comp)
      const r = ev?.defense?.results.find((x) => x.player.name === 'd' && x.role.id === 'hf')
      return `${r?.status} ${r?.issues[0] ?? ''}`
    }
    expect(run(a2)).toBe('controlled estava canalizando INVULNERABILITY no engage')
    expect(run(null)).toMatch(/^notUsed /)
    // a heal's beam on an ally (no defensive job of theirs, a Luz Sagrada): a choice, never an excuse nor a rename
    // (620ef403 #16 review: "estava canalizando Luz Sagrada" for the Névoa of a stunned healer)
    expect(run(a2, 23)).toMatch(/^notUsed /)
    expect(run(a2, 23)).not.toMatch(/canalizando/)
  })

  // 2026-12-24 audit A-24-8: a healer rooted, then held, as the dive reached them read "não usou" Holy Fall (a dash)
  it('rooted as the dive reached them: a jump could not be used, "under CC"', () => {
    const d = { ...player('d', true, 6), defenseRoles: [hfRole], seen } as P
    const w = world({
      enemies,
      allies: [a1, a2, d],
      casts: drop(10_000),
      hits: [
        [e1, a1, 10_500, 1],
        [e2, a2, 10_600, 1],
      ],
      deaths: [[a1, 12_500]],
    })
    ;(w as unknown as { casts: unknown[] }).casts = [
      { ...stun(e1, d, 10_700), spellInfo: spell(15) },
      { ...stun(e2, d, 13_100), spellInfo: spell(15) },
    ]
    const pos = w.positions as Map<string, { t: number; position: [number, number] }[]>
    pos.set('a2', [{ t: 10_600, position: [2, 0] }])
    pos.set('a1', [{ t: 12_500, position: [5, 0] }])
    pos.set('d', [{ t: 10_000, position: [0, 0] }])
    const [ev] = evaluateEngagement(findEngagements(w, gd, comp)[0] as never, w, gd, comp)
    const r = ev?.defense?.results.find((x) => x.player.name === 'd')
    expect([r?.status, r?.issues[0]]).toEqual(['controlled', 'estava enraizado por ROOT_TEST de e1 no engage'])
  })

  // 2026-12-28 audit A-28-5: an ally fell beside the healer 2,3 s before the engage's period ended; the Holy Fall 0,14 s
  // after it read "não usou"
  it('a group defensive used past the engage, within the time it had from the harm that made it owed: never "não usou"', () => {
    const run = (after: number | null) => {
      const d = { ...player('d', true, 6), defenseRoles: [hfRole], seen } as P
      const build = (own: [P, number, number][]) =>
        world({ enemies, allies: [a1, a2, d], casts: [...drop(10_000), ...own], hits: [[e1, a2, 10_500, 1]], deaths: [] })
      const burst = findEngagements(build([]), gd, comp)[0]?.phases.find((p) => p.theirs)?.theirs as { end: number }
      // the engage's period: its end and ENGAGE_AFTER_MS (6 s)
      const until = burst.end + 6000
      const w = build(after == null ? [] : [[d, until + after, 6]])
      ;(w as unknown as { marks: unknown[] }).marks = [
        { t: until - 2300, type: 'death', victim: { kind: 'player', player: a1 }, victimName: 'a1', by: null, byName: '' },
      ]
      const pos = w.positions as Map<string, { t: number; position: [number, number] }[]>
      pos.set('d', [
        { t: 10_000, position: [0, 0] },
        { t: until - 2300, position: [0, 0] },
      ])
      pos.set('a1', [{ t: until - 2300, position: [3, 0] }])
      const phase = findEngagements(w, gd, comp)[0]?.phases.find((p) => p.theirs)?.theirs as never
      return evaluateDefense(phase, [a1, a2, d], [a1, a2, d], w, gd, comp, null).results.find((r) => r.player.name === 'd')
    }
    expect(run(null)?.status).toBe('notUsed')
    const used = run(140)
    expect(used?.status).toBe('ok')
    expect(used?.issues[0]).toMatch(/^usou 2\.44s depois do estrago perto dele/)
    // a beat past the time it had from then (3 s): late; well past it, not this engage's use
    expect(run(1000)?.status).toBe('late')
    expect(run(2500)?.status).toBe('notUsed')
  })

  // albion-expert review of A-28-5: in a dense brawl the next engage's period opens a second after this one's harm; a
  // Holy Fall 2,8 s after the harm, already in it, read "não usou, pronta" here
  it('a dense brawl: a use in the next engage within the time it had answers this harm, unless the next harm came first', () => {
    const run = (nextHarm: boolean) => {
      const d = { ...player('d', true, 6), defenseRoles: [hfRole], seen } as P
      const build = (own: [P, number, number][]) =>
        world({ enemies, allies: [a1, a2, d], casts: [...drop(10_000), ...own], hits: [[e1, a2, 10_500, 1]], deaths: [] })
      const end = (findEngagements(build([]), gd, comp)[0]?.phases.find((p) => p.theirs)?.theirs?.end ?? 0) as number
      // their next engage 4 s after this one's end: this period ends 1 s before it
      const next = end + 4000
      const w = build([[d, end + 4200, 6]])
      const death = (who: P, t: number) => ({
        t,
        type: 'death',
        victim: { kind: 'player', player: who },
        victimName: who.name,
        by: null,
        byName: '',
      })
      ;(w as unknown as { marks: unknown[] }).marks = [death(a1, end + 1400), ...(nextHarm ? [death(a2, end + 4100)] : [])]
      const pos = w.positions as Map<string, { t: number; position: [number, number] }[]>
      pos.set('d', [
        { t: 10_000, position: [0, 0] },
        { t: end + 1400, position: [0, 0] },
        { t: end + 4100, position: [0, 0] },
      ])
      pos.set('a1', [{ t: end + 1400, position: [3, 0] }])
      pos.set('a2', [{ t: end + 4100, position: [3, 0] }])
      const phase = findEngagements(w, gd, comp)[0]?.phases.find((p) => p.theirs)?.theirs as never
      return evaluateDefense(phase, [a1, a2, d], [a1, a2, d], w, gd, comp, next).results.find((r) => r.player.name === 'd')
    }
    const own = run(false)
    expect([own?.status, own?.issues[0]]).toEqual(['ok', 'usou 2.80s depois do estrago perto dele (+2.30s do engage)'])
    // one of ours fell beside them in the next engage before it: that one's answer, judged there
    const theirs = run(true)
    expect(theirs?.status).toBe('usedLater')
    expect(theirs?.issues[0]).toMatch(/depois, no engage seguinte \(julgado lá\)$/)
  })

  // 2026-12-28 audit A-28-10: silenced 1,6 s before the allies' 0,8 s stun, casting through it, read "silenciado enquanto
  // os aliados estavam presos"
  it('held "while the allies were" only by a CC on them while an ally was held', () => {
    const d = { ...player('d', true, 11), seen } as P
    const w = world({ enemies, allies: [a1, d], casts: [[d, 2000, 4]] })
    ;(w as unknown as { casts: unknown[] }).casts = [{ ...stun(e1, d, 1000), spellInfo: spell(14) }]
    // their silence on the cleanser 1-2 s (its own cast ended it), the ally stunned 3-3,8 s
    expect(heldWithAllies(d as never, [[3000, 3800]], 0, 6000, w, gd)).toBeNull()
    // the ally stunned 1,5-2,3 s, inside the silence: held while they were
    expect(heldWithAllies(d as never, [[1500, 2300]], 0, 6000, w, gd)?.issue).toBe(
      'estava silenciado por SILENCE_TEST de e1 enquanto os aliados estavam presos',
    )
  })

  it('a cleanse is owed for their CC on two allies in reach then, far ones say far, never one on a corpse', () => {
    const a3 = allies[2] as P
    const run = (at: [number, number], deadFirst = false) => {
      const d = { ...player('d', true, 11), defenseRoles: [cleanseRole], seen } as P
      const w = world({
        enemies,
        allies: [a1, a2, a3, d],
        casts: drop(10_000),
        hits: [
          [e1, a1, 10_500, 1],
          [e2, a2, 10_600, 1],
        ],
        deaths: deadFirst
          ? [
              [a1, 10_650],
              [a3, 10_650],
            ]
          : [],
      })
      ;(w as unknown as { casts: unknown[] }).casts = [stun(e1, a1, 10_700), stun(e2, a3, 10_750)]
      const pos = w.positions as Map<string, { t: number; position: [number, number] }[]>
      pos.set('a1', [{ t: 10_700, position: at }])
      pos.set('a3', [{ t: 10_750, position: at }])
      pos.set('a2', [{ t: 10_600, position: [30, 0] }])
      pos.set('d', [{ t: 10_000, position: [0, 0] }])
      const [ev] = evaluateEngagement(findEngagements(w, gd, comp)[0] as never, w, gd, comp)
      return ev?.defense?.results.find((r) => r.player.name === 'd')
    }
    expect(run([3, 0])?.status).toBe('notUsed')
    // the held ally 30 m off when stunned (each where they stood then): out of the cowl's reach
    expect(run([30, 0])?.status).toBe('far')
    // a stun on a corpse (dead 50 ms before): nothing to clean, no cleanse asked
    expect(run([3, 0], true)).toBeUndefined()
  })

  it('placed by a skill that struck them only inside an area that tells where: never the aim of a 26 m throw (A-23-3)', () => {
    const run = (skill: number, deathAt: [number, number] = [0, 0]) => {
      const d = { ...player('d', true, 6), defenseRoles: [{ ...hfRole, reachMeters: 16 }], seen } as P
      // their only hit on the defender, aimed 3 m from where a1 dies (a Hallowfall reaching 16 m); the defender never seen
      const w = world({ enemies, allies: [a1, d], casts: drop(10_000), hits: [[e1, d, 10_800, skill]], deaths: [[a1, 11_000]] })
      ;(w as unknown as { casts: unknown[] }).casts = [
        {
          t: 10_700,
          kind: 'spell',
          spellInfo: spell(skill),
          target: [3, 0],
          casterEntity: { kind: 'player', player: e1 },
          targetEntity: null,
        },
      ]
      ;(w.positions as Map<string, { t: number; position: [number, number] }[]>).set('a1', [{ t: 11_000, position: deathAt }])
      const [ev] = evaluateEngagement(findEngagements(w, gd, comp)[0] as never, w, gd, comp)
      return ev?.defense?.results.find((r) => r.player.name === 'd')
    }
    // a throw: they were anywhere on its 26 m
    const thrown = run(12)
    expect([thrown?.status, thrown?.issues[0]]).toEqual([
      'unplaced',
      'posição não vista: não dá para saber se o engage fez estrago perto dele',
    ])
    // a 5 m circle on the ground: inside it, beside the ally who died
    expect(run(13)?.status).toBe('notUsed')
    // the death 12 m off its aim: within the 16 m reach of its middle, not surely of them (anywhere in its 5 m): calm
    expect(run(13, [15, 0])?.status).toBe('calm')
  })

  describe('a cleanse is owed only when their CC took the group (Marcos, 2026-12-23: A-23-7, A-23-8)', () => {
    const longCleanse = { ...cleanseRole, windowMs: [0, 6000] as [number, number] } as typeof cleanseRole
    const SILENCE = 14
    const ROOT = 15
    type Held = [spell: number, on: 'd' | 'a1' | 'a2', at: number]
    /**
     * The cleanser `d` at the origin, a1 5 m and a2 4 m off. `ccs`: their CC on us, ms after their engage's last moment
     * (its end); `acts`: when (same clock) the cleanser cast something else, ending a silence on them.
     */
    const run = (ccs: Held[], acts: number[] = [], dropAction: number | null = null, cleansed: [on: 'a1' | 'a2', at: number][] = []) => {
      const d = { ...player('d', true, 11), defenseRoles: [longCleanse], seen } as P
      const build = (own: number[]) =>
        world({
          enemies,
          allies: [a1, a2, d],
          casts: [...drop(10_000), ...own.map((t): [P, number, number] => [d, t, 4])],
          hits: [
            [e1, a1, 10_500, 1],
            [e2, a2, 10_600, 1],
          ],
        })
      const end = (findEngagements(build([]), gd, comp)[0]?.phases.find((p) => p.theirs)?.theirs?.end ?? 0) as number
      const w = build(acts.map((t) => end + t))
      const on = { d, a1, a2 }
      ;(w as unknown as { casts: unknown[] }).casts = [
        ...ccs.map(([s, who, t]) => ({ ...stun(e1, on[who], end + t), spellInfo: spell(s) })),
        // another ally's cleanse taking their CC off them (the game's CLEANSE_EFFECT)
        ...cleansed.map(([who, t]) => ({ ...stun(allies[2] as P, on[who], end + t), spellInfo: spell(18) })),
      ].sort((x, y) => x.t - y.t)
      const pos = w.positions as Map<string, { t: number; position: [number, number] }[]>
      pos.set('d', [{ t: 10_000, position: [0, 0] }])
      pos.set(
        'a1',
        Array.from({ length: 12 }, (_, i) => ({ t: 9_000 + i * 1000, position: [5, 0] as [number, number] })),
      )
      pos.set(
        'a2',
        Array.from({ length: 12 }, (_, i) => ({ t: 9_000 + i * 1000, position: [4, 0] as [number, number] })),
      )
      if (dropAction != null) {
        // their CC while the cleanser was doing their part of our drop (busy): never asked of them
        const burst = findEngagements(w, gd, comp)[0]?.phases.find((p) => p.theirs)?.theirs as never
        const ourDrop = { start: end - 1000, end: end + 3000, actions: [{ player: { name: 'd' }, castT: end + dropAction }] }
        return evaluateDefense(burst, [a1, a2, d], [a1, a2, d], w, gd, comp, null, new Set(), [ourDrop]).results.find(
          (r) => r.player.name === 'd',
        )
      }
      const [ev] = evaluateEngagement(findEngagements(w, gd, comp)[0] as never, w, gd, comp)
      return ev?.defense?.results.find((r) => r.player.name === 'd')
    }

    it('their CC on two allies while the cleanser did their part of our drop: not asked', () => {
      const two: Held[] = [
        [ROOT, 'a1', -400],
        [ROOT, 'a2', -300],
      ]
      expect(run(two, [], null)?.status).toBe('notUsed')
      expect(run(two, [], -600)?.status).toBe('calm')
    })

    it('a 0,8 s silence on the cleanser alone, or with one ally rooted: calm', () => {
      expect(run([[SILENCE, 'd', -500]], [300])?.status).toBe('calm')
      expect(
        run(
          [
            [SILENCE, 'd', -500],
            [ROOT, 'a1', -400],
          ],
          [300],
        )?.status,
      ).toBe('calm')
    })

    it('rooted 2,5 s themselves with an ally rooted 5 m off, or two allies rooted: not used', () => {
      expect(
        run([
          [ROOT, 'd', -500],
          [ROOT, 'a1', -400],
        ])?.status,
      ).toBe('notUsed')
      expect(
        run([
          [ROOT, 'a1', -400],
          [ROOT, 'a2', -300],
        ])?.status,
      ).toBe('notUsed')
    })

    // 2026-12-24 audit A-24-2/3: the same Orb silenced the cleanser and the allies, the cleanser freed last; stunned,
    // then held while the group was: no time to cleanse them, said with their CC, whatever the health
    it('held while the allies were: under CC, never "não usou"', () => {
      const same = run([
        [SILENCE, 'a1', -400],
        [SILENCE, 'a2', -400],
        [SILENCE, 'd', -400],
      ])
      expect(same?.status).toBe('controlled')
      expect(same?.issues[0]).toMatch(/^estava silenciado por /)
      // silenced 3,3 s with the ally rooted 2,5 s inside it: free only once nobody was held
      const inside = run(
        [
          [SILENCE, 'd', -500],
          [ROOT, 'a1', -400],
        ],
        [2800],
      )
      expect([inside?.status, inside?.issues[0]]).toEqual([
        'controlled',
        'estava silenciado por SILENCE_TEST de e1 enquanto os aliados estavam presos',
      ])
      // freed 0,9 s into the allies' 2,5 s roots, 1,6 s with them still held: it could
      expect(
        run(
          [
            [SILENCE, 'd', -500],
            [ROOT, 'a1', -400],
            [ROOT, 'a2', -400],
          ],
          [500],
        )?.status,
      ).toBe('notUsed')
    })

    // 2026-12-24 audit: the Orb's mob silence (3.36 s) shown on a player beside the players' 1.68 s one; how long it
    // held them is unknown, so it never makes a cleanse owed
    it('an effect the game data puts on mobs never makes a cleanse owed', () => {
      const two: Held[] = [
        [ROOT, 'a1', -400],
        [16, 'a2', -300],
      ]
      expect(run(two)?.status).not.toBe('notUsed')
      expect(
        run([
          [ROOT, 'a1', -400],
          [ROOT, 'a2', -300],
        ])?.status,
      ).toBe('notUsed')
    })

    it('a cleanse owed on a later push counts only the pushes after their first CC: never a negative time (A-23-10)', () => {
      const d = { ...player('d', true, 11), defenseRoles: [cleanseRole], seen } as P
      const w = world({
        enemies,
        allies: [a1, a2, d],
        casts: drop(10_000),
        hits: [
          [e1, a1, 10_500, 1],
          [e2, a2, 10_600, 1],
        ],
      })
      const burst = findEngagements(w, gd, comp)[0]?.phases.find((p) => p.theirs)?.theirs as { pushes?: number[]; end: number }
      // their roots on both from 10,7 s; a push of their dive 0,5 s before it, another 5 s after
      ;(w as unknown as { casts: unknown[] }).casts = [
        { ...stun(e1, a1, 10_700), spellInfo: spell(15) },
        { ...stun(e2, a2, 10_800), spellInfo: spell(15) },
      ]
      burst.pushes = [10_200, 15_700]
      const pos = w.positions as Map<string, { t: number; position: [number, number] }[]>
      pos.set('d', [{ t: 10_000, position: [0, 0] }])
      pos.set('a1', [{ t: 10_700, position: [5, 0] }])
      pos.set('a2', [{ t: 10_800, position: [4, 0] }])
      const r = evaluateDefense(burst as never, [a1, a2, d], [a1, a2, d], w, gd, comp, null).results.find((x) => x.player.name === 'd')
      expect(r?.status).toBe('notUsed')
      expect(r?.issues[0]).not.toMatch(/\+-/)
    })

    // 2026-12-24 audit A-24-9: "limpou o CC de 12.46s depois do engage", a root 4 s after it ended that opened the next
    it('a cleanse answering a CC seconds after the engage ended is never credited to it', () => {
      const runLate = (rootAfterEnd: number, cleanseAfterEnd: number, otherCleansed = false) => {
        const d = { ...player('d', true, 11), defenseRoles: [cleanseRole], seen } as P
        const build = (own: [P, number, number][]) =>
          world({
            enemies,
            allies: [a1, a2, d],
            casts: [...drop(10_000), ...own],
            hits: [
              [e1, a1, 10_500, 1],
              [e2, a2, 10_600, 1],
            ],
          })
        const end = (findEngagements(build([]), gd, comp)[0]?.phases.find((p) => p.theirs)?.theirs?.end ?? 0) as number
        const w = build([[d, end + cleanseAfterEnd, 11]])
        const burst = findEngagements(w, gd, comp)[0]?.phases.find((p) => p.theirs)?.theirs as never
        ;(w as unknown as { casts: unknown[] }).casts = [
          { ...stun(e1, a1, end - 400), spellInfo: spell(15) },
          { ...stun(e2, a2, end - 300), spellInfo: spell(15) },
          { ...stun(e1, a1, end + rootAfterEnd), spellInfo: spell(15) },
          // another ally's cleanse taking the engage's own roots off both 0,2 s in
          ...(otherCleansed
            ? [
                { ...stun(allies[2] as P, a1, end - 200), spellInfo: spell(18) },
                { ...stun(allies[2] as P, a2, end - 200), spellInfo: spell(18) },
              ]
            : []),
        ].sort((x, y) => x.t - y.t)
        const pos = w.positions as Map<string, { t: number; position: [number, number] }[]>
        pos.set('d', [{ t: 10_000, position: [0, 0] }])
        for (const a of ['a1', 'a2'])
          pos.set(
            a,
            Array.from({ length: 20 }, (_, i) => ({ t: 9_000 + i * 1000, position: [4, 0] as [number, number] })),
          )
        const r = evaluateDefense(burst, [a1, a2, d], [a1, a2, d], w, gd, comp, null).results.find((x) => x.player.name === 'd')
        return `${r?.status} ${r?.issues[0] ?? ''}`
      }
      // late for their first CC, on time for one still in the engage: it answered that one
      expect(runLate(800, 3600)).toMatch(/^ok limpou o CC de /)
      // the engage's own roots held both 2,5 s and nobody cleansed them: a cleanse of the next CC leaves that miss standing
      // (albion-expert review of A-28-6), never neutral
      expect(runLate(2500, 5000)).toMatch(/^late /)
      // the own roots another ally took off: the next CC's, neither credited nor late here (2026-12-28 audit A-28-6:
      // "atrasado 9,95 s" for the best cleanse)
      expect(runLate(2500, 5000, true)).toMatch(/^usedLater limpou o CC seguinte deles, de /)
    })

    // 2026-12-28 audit A-28-2: a 1 s stun on three, another cleanser took it off 0,67 s in; the second cleanser read "não usou"
    it('the group freed before FREE_MIN_MS (another cleanse, one in its own tick too): nothing to cleanse, said so', () => {
      const two: Held[] = [
        [10, 'a1', -400],
        [10, 'a2', -400],
      ]
      // held their whole 2 s: owed
      expect(run(two)?.status).toBe('notUsed')
      // another ally cleansed both 0,6 s in: no time to see it and press
      const freed = run(two, [], null, [
        ['a1', 200],
        ['a2', 200],
      ])
      expect([freed?.status, freed?.issues[0]]).toEqual([
        'calm',
        'o CC deles soltou os aliados em menos de 1,5 s (acabou, ou outro limpou antes): não dava tempo de limpar',
      ])
      // the cleanse in the stun's own tick: it never held them
      expect(
        run(two, [], null, [
          ['a1', -400],
          ['a2', -400],
        ])?.status,
      ).toBe('calm')
      // one of the two held on: one ally held is that ally's
      // …and the text says so, never "soltou os aliados em menos de 1,5 s" (albion-expert review of f454 #4)
      const one = run(two, [], null, [['a1', 200]])
      expect([one?.status, one?.issues[0]]).toEqual([
        'calm',
        'só a2 ficou preso 1,5 s+ ao alcance dele; o resto soltou antes (acabou, ou outro limpou)',
      ])
    })

    it("their CC 1,5 s after their engage ended is not this engage's: no cleanse asked", () => {
      expect(
        run([
          [ROOT, 'a1', 1500],
          [ROOT, 'a2', 1600],
        ])?.status,
      ).not.toBe('notUsed')
    })
  })

  // 2026-12-29 audit A-29-1 (albion-expert): "limpeza atrasada 7,88 s" while she channeled her Raio Protetor, the CC wholly
  // inside it; "não usou" while her Judicante's shield was on the held. Her own other defensive answered it
  describe("a cleanse owed while the cleanser's own other defensive answered it (A-29-1)", () => {
    const roles = parseComp({
      attack: { anchorRole: 'x', roles: [] },
      defense: {
        roles: [
          {
            id: 'cl',
            label: 'Limpeza',
            match: { spells: ['SELF_CLEANSE'] },
            drop: { slots: [], spells: ['SELF_CLEANSE'] },
            windowMs: [0, 3500],
            answersCc: true,
          },
          {
            id: 'ch',
            label: 'Raio',
            match: { spells: ['INVULNERABILITY'] },
            drop: { slots: [], spells: ['INVULNERABILITY'] },
            windowMs: [-500, 800],
          },
          {
            id: 'fs',
            label: 'Escudo',
            match: { spells: ['FORCESHIELD'] },
            drop: { slots: [], spells: ['FORCESHIELD'] },
            windowMs: [-500, 800],
          },
        ],
      },
    }).defense.roles
    const extra = ['a4', 'a5', 'a6'].map((n) => player(n, true, 1))
    type Own = { channel?: [from: number, to: number, on: string[]]; shield?: [at: number, on: string[]]; cleanse?: number }
    /**
     * The cleanser `d` (cleanse, channel and shield jobs) at the origin, the allies 4 m off. `held`: allies their 2,5 s
     * root took, at `rootAt` ms after their engage's end; `own`: d's channel (cast to its end, the allies its beam
     * reached), shield (when, the allies its effect showed on) and cleanse, ms after the same end.
     */
    const run = (held: string[], own: Own, rootAt = -400, again: number | null = null, cc = 15) => {
      const d = { ...player('d', true, 11), defenseRoles: roles, seen } as P
      const crowd = [a1, a2, allies[2] as P, ...extra]
      const build = () =>
        world({
          enemies,
          allies: [...crowd, d],
          casts: drop(10_000),
          hits: [
            [e1, a1, 10_500, 1],
            [e2, a2, 10_600, 1],
          ],
        })
      const end = (findEngagements(build(), gd, comp)[0]?.phases.find((x) => x.theirs)?.theirs?.end ?? 0) as number
      const w = build()
      const by = new Map([...crowd, d].map((x) => [x.name, x]))
      const as = (who: P) => ({ kind: 'player', player: who })
      const cast = (t: number, s: number, kind = 'spell', on: P | null = null) => ({
        t: end + t,
        kind,
        seq: kind === 'spell' ? 7 : null,
        spellInfo: s > 0 ? spell(s) : null,
        casterEntity: as(d),
        targetEntity: on ? as(on) : null,
        target: [0, 0],
      })
      const mine: ReturnType<typeof cast>[] = []
      if (own.channel) {
        const [a, b, on] = own.channel
        mine.push(cast(a, 19), ...on.map((n) => cast(a + 100, 20, 'hit', by.get(n) as P)), cast(b, 0, 'channelEnd'))
      }
      if (own.shield) mine.push(cast(own.shield[0], 21), cast(own.shield[0] + 150, 21, 'area'))
      if (own.cleanse != null) mine.push(cast(own.cleanse, 11))
      ;(w as unknown as { casts: unknown[] }).casts = [
        ...held.map((n) => ({ ...stun(e1, by.get(n) as P, end + rootAt), spellInfo: spell(cc) })),
        // a second root chained on them (`again`)
        ...(again == null ? [] : held.map((n) => ({ ...stun(e2, by.get(n) as P, end + again), spellInfo: spell(15) }))),
        ...mine,
      ].sort((x, y) => x.t - y.t)
      ;(w.spellsByPlayer as Map<string, unknown[]>).set(
        'd',
        mine.filter((c) => c.kind === 'spell'),
      )
      const shield = own.shield
      Object.assign(w, {
        gains: (shield?.[1] ?? []).map((n) => ({ t: end + (shield as [number, string[]])[0] + 250, target: by.get(n), spell: spell(22) })),
      })
      const pos = w.positions as Map<string, { t: number; position: [number, number] }[]>
      pos.set('d', [{ t: 10_000, position: [0, 0] }])
      for (const x of crowd)
        pos.set(
          x.name,
          Array.from({ length: 20 }, (_, i) => ({ t: 9_000 + i * 1000, position: [4, 0] as [number, number] })),
        )
      const burst = findEngagements(w, gd, comp)[0]?.phases.find((x) => x.theirs)?.theirs as never
      const r = evaluateDefense(burst, [...crowd, d], [...crowd, d], w, gd, comp, null).results.find(
        (x) => x.player.name === 'd' && x.role.id === 'cl',
      )
      return `${r?.status} ${r?.issues.join(' | ') ?? ''}`
    }
    const two = ['a1', 'a2']

    it('owed and not used, nothing of theirs on it: not used (the control)', () => {
      expect(run(two, {})).toMatch(/^notUsed /)
      expect(run(two, { cleanse: 6000 })).toMatch(/^late /)
    })

    it('their CC wholly inside their channel on an ally: no fault, never late nor "não usou"', () => {
      expect(run(two, { channel: [-1000, 5000, ['a1']] })).toBe('calm canalizando INVULNERABILITY durante o CC')
      expect(run(two, { channel: [-1000, 5000, ['a1']], cleanse: 7000 })).toBe('usedLater canalizando INVULNERABILITY durante o CC')
    })

    it('a channel only on themselves (a Meditação) is a choice: still theirs', () => {
      expect(run(two, { channel: [-1000, 5000, []] })).toMatch(/^notUsed /)
    })

    it('their channel started with the group already held: still theirs, said (the cleanse is instant)', () => {
      expect(run(two, { channel: [300, 5000, ['a1']] })).toMatch(
        /^notUsed .* · começou o INVULNERABILITY com 2 já presos, sem limpar antes/,
      )
    })

    it('their CC outlasting the channel: timed from its end, owed again only when 2+ stay held 1,5 s after it', () => {
      // their 5 s silences on to +4,6 s, the channel over at +1 s: 3,6 s held after it, owed from then; the cleanse 4,6 s
      // after their CC (late from it) but 3,2 s after the channel: on time; 5 s after it: late, said
      expect(run(two, { channel: [-1000, 1000, ['a1']], cleanse: 4200 }, -400, null, 14)).toBe(
        'ok usou 3.20s depois do fim do INVULNERABILITY',
      )
      expect(run(two, { cleanse: 4200 }, -400, null, 14)).toMatch(/^late /)
      expect(run(two, { channel: [-1000, 1000, ['a1']], cleanse: 6000 }, -400, null, 14)).toMatch(/^late .* · INVULNERABILITY até /)
      // a second root chained on them is a newer CC: a cleanse on time for it is that credit, never taken by the channel
      expect(run(two, { channel: [-1000, 1500, ['a1']], cleanse: 3300 }, -400, 900)).toMatch(/^ok limpou o CC de /)
      // over at +1,2 s: 0,9 s held after it, nothing owed any more
      expect(run(two, { channel: [-1000, 1200, ['a1']] })).toBe('calm canalizando INVULNERABILITY durante o CC')
    })

    it('a big group held outside their beam: maybe, never late', () => {
      const five = ['a1', 'a2', 'a3', 'a4', 'a5']
      expect(run(five, { channel: [-1000, 5000, ['a6']], cleanse: 7000 })).toBe(
        'maybeCooldown canalizando INVULNERABILITY; 5 presos fora do escudo',
      )
      // the beam on one of them: it answered the CC
      expect(run(five, { channel: [-1000, 5000, ['a1']] })).toBe('calm canalizando INVULNERABILITY durante o CC')
    })

    it('their group shield on the held while held: answered; on none of them, only on themselves, or after the CC: still theirs', () => {
      expect(run(two, { shield: [200, ['a1', 'a3']] })).toBe('calm respondeu com FORCESHIELD nos presos')
      expect(run(two, { shield: [200, ['a3']] })).toMatch(/^notUsed /)
      expect(run(two, { shield: [200, ['d']] })).toMatch(/^notUsed /)
      expect(run(two, { shield: [2500, ['a1']] })).toMatch(/^notUsed /)
    })
  })

  it('surely on cooldown and nobody saw where they were: "cooldown", never "posição não vista" (A-23-17)', () => {
    const d = { ...player('d', true, 6), defenseRoles: [hfRole], seen } as P
    // their Hallowfall (15 s recast) 7 s before the engage; never placed, never hit
    const w = world({
      enemies,
      allies: [a1, d],
      casts: [...drop(10_000), [d, 3_000, 6]],
      hits: [[e1, a1, 10_500, 1]],
      deaths: [[a1, 11_000]],
    })
    ;(w.positions as Map<string, { t: number; position: [number, number] }[]>).set('a1', [{ t: 11_000, position: [0, 0] }])
    Object.assign(w, { cooldownUpdates: new Map(), boosts: new Map() })
    const [ev] = evaluateEngagement(findEngagements(w, gd, comp)[0] as never, w, gd, comp)
    expect(ev?.defense?.results.find((x) => x.player.name === 'd')?.status).toBe('cooldown')
  })

  it('"no hit of theirs on them" only when the engage never hit them (A-23-3)', () => {
    const d = { ...player('d', true, 6), defenseRoles: [hfRole], seen } as P
    // struck 4.5 s after the landing, past the 3 s window: unplaced, never "nenhum acerto deles nele"
    const w = world({ enemies, allies: [a1, d], casts: drop(10_000), hits: [[e1, d, 14_500, 12]], deaths: [[a1, 11_000]] })
    ;(w.positions as Map<string, { t: number; position: [number, number] }[]>).set('a1', [{ t: 11_000, position: [0, 0] }])
    const [ev] = evaluateEngagement(findEngagements(w, gd, comp)[0] as never, w, gd, comp)
    const r = ev?.defense?.results.find((x) => x.player.name === 'd')
    expect([r?.status, r?.issues[0]]).toEqual([
      'unplaced',
      'posição não vista e nenhum acerto deles nele na janela: não dá para saber se estava perto',
    ])
  })
})

describe('one use, one verdict across engages (2026-12-22 review)', () => {
  const r = (name: string, status: string, castT: number | null) =>
    ({ player: { name }, role: { id: 'hf' }, status, castT, offsetMs: null, spell: null, issues: [], cooldown: null }) as never
  const ev = (start: number, results: unknown[]) => ({ phase: {}, attack: null, defense: { enemyStart: start, results } }) as never
  it('a not-used whose next use the very next engage judged late gives the verdict there', () => {
    const first = r('p', 'notUsed', null)
    const second = r('p', 'late', 23_000)
    oneUseOneVerdict([ev(0, [first]), ev(15_000, [second])], () => ({ t: 23_000, spell: 'X' }))
    expect((first as { status: string }).status).toBe('usedLater')
    expect((second as { status: string }).status).toBe('late')
  })
  // dense brawl (albion-expert review of A-28-5): pressed after this engage landed, on time for the next one: used for it,
  // never "on cooldown" here
  it('one cast on time in two engages, pressed after the first landed: the next one keeps it, here "used for the next"', () => {
    const first = Object.assign(r('p', 'ok', 18_000) as object, { spell: 'X' }) as never
    const second = r('p', 'ok', 18_000)
    oneCastOneDefense([ev(10_000, [first]), ev(16_000, [second])])
    const f = first as { status: string; issues: string[] }
    expect([f.status, f.issues[0]]).toEqual(['usedLater', 'usou X 8.00s depois, no engage seguinte (julgado lá)'])
    expect((second as { status: string }).status).toBe('ok')
  })
  it('judged engages later, or on time there: this engage keeps its own verdict', () => {
    const first = r('p', 'notUsed', null)
    oneUseOneVerdict([ev(0, [first]), ev(15_000, []), ev(30_000, [r('p', 'late', 33_000)])], () => ({ t: 33_000, spell: 'X' }))
    expect((first as { status: string }).status).toBe('notUsed')
    const again = r('p', 'notUsed', null)
    oneUseOneVerdict([ev(0, [again]), ev(15_000, [r('p', 'ok', 16_000)])], () => ({ t: 16_000, spell: 'X' }))
    expect((again as { status: string }).status).toBe('notUsed')
  })
})
