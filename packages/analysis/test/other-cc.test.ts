// 2026-12-20 audit: a tank's W pull on 5 (its area only on PBAOE_PULL_EFFECT in the game data) read "não usou o
// Salto, estava a 2 m". The CC job done with another skill of the weapon counts when it catches enough of the drop
// in an area; the caller's own declared key is their drop skill; the helmet's CC is said, the E is still asked.

import { createGameData, type Item } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import { type Burst, type Cast, type Engagement, evaluateEngagement, type MajorAction, type Player, parseComp, type World } from '../src'

const SPELLS: Record<number, [string, number, string]> = {
  1: ['GROUNDBREAKER2', 15, ''],
  2: ['MACELEAP', 25, ''],
  3: ['PBAOE_PULL', 15, ''],
  4: ['PBAOE_PULL_EFFECT', 0, ''],
  5: ['ELECTRICSHOCK', 20, ''],
}
const gd = createGameData({
  codes: { events: {}, operations: {} },
  spells: SPELLS,
  items: {},
  weaponSpells: {},
  spellEffects: {
    GROUNDBREAKER2: { t: 'ground', cc: [['stun', 2]] },
    MACELEAP: { t: 'ground', cc: [['stun', 1.5]] },
    PBAOE_PULL_EFFECT: { t: 'self', cc: [['pull', 0.5]] },
    ELECTRICSHOCK: { t: 'self', cc: [['stun', 1.2]] },
  },
  itemSpells: {},
  spellTree: { PBAOE_PULL_EFFECT: ['PBAOE_PULL'] },
  // the pull's area is on its effect only, as in the game's data
  spellAreas: { PBAOE_PULL_EFFECT: 7, ELECTRICSHOCK: 5 },
  meta: { version: 'test' } as never,
})

const comp = parseComp({
  attack: {
    anchorRole: 'cc',
    anchorMode: 'start',
    roles: [{ id: 'cc', label: 'CC / puxão', order: 1, match: { weapons: ['2H_HAMMER', '2H_MACE'] } }],
  },
})
const ccRole = comp.attack.roles[0] ?? null
const item = (base: string): Item => ({ index: 0, uniqueName: `T8_${base}`, name: base, base })
const DROP = 20_000

function player(name: string, friendly: boolean, loadout: number[] = [], weapon = 'X'): Player {
  return {
    name,
    guid: null,
    guild: friendly ? 'OURS' : 'THEM',
    alliance: '',
    equipment: [item(weapon)],
    loadout,
    attackRole: friendly && loadout.length ? ccRole : null,
    defenseRole: null,
    defenseRoles: [],
    answers: [],
    friendly,
    recorder: null,
    seen: Array.from({ length: 150 }, (_, i) => i * 1000 - 60_000),
    gearLog: [],
  }
}

// a fight of 10+ a side: a pick of 1 or 2 is no drop CC
const enemies = Array.from({ length: 10 }, (_, i) => player(`Foe${i + 1}`, false))
const allies = Array.from({ length: 9 }, (_, i) => player(`Ally${i + 1}`, true))
const tank = player('Tank1', true, [-1, -1, 1], '2H_HAMMER')
// Q none, W the pull, E the leap, armor none, head the Electric Shock
const mace = player('Player1', true, [-1, 3, 2, -1, 5], '2H_MACE')

const hit = (p: Player, target: Player, t: number, spell: number) =>
  ({
    t,
    kind: 'hit',
    spell,
    seq: 0,
    spellInfo: gd.spell(spell),
    casterEntity: { kind: 'player', player: p },
    targetEntity: { kind: 'player', player: target },
    targetObject: 7,
  }) as unknown as Cast
const cast = (p: Player, t: number, spell: number) =>
  ({
    t,
    kind: 'spell',
    spell,
    seq: 1,
    spellInfo: gd.spell(spell),
    casterEntity: { kind: 'player', player: p },
    target: null,
  }) as unknown as Cast
const on = (n: number, t: number, spell: number) => enemies.slice(0, n).map((e) => hit(mace, e, t, spell))

// every player of both sides traded a hit long before the drop: 11 a side fought
const exchange = [tank, mace, ...allies].map((p, i) => ({
  t: 1000,
  change: -100,
  causerEntity: { kind: 'player', player: p },
  targetEntity: { kind: 'player', player: enemies[i % enemies.length] },
  spellInfo: gd.spell(1),
  origin: 'spell',
}))

function world(casts: Cast[], extra: Partial<World> = {}): World {
  const all = [tank, mace, ...allies, ...enemies]
  const own = casts.filter((c) => c.kind === 'spell')
  return {
    battle: { events: [], start: 0, end: 80_000, recorders: [], own: new Map() },
    players: new Map(all.map((p) => [p.name, p])),
    // both sides fought (a fight's size is who dealt or took damage: otherCcMin)
    hits: exchange,
    casts: [...casts].sort((a, b) => a.t - b.t),
    pushes: [],
    marks: [],
    positions: new Map([['Player1', [{ t: DROP, position: [3, 0] as [number, number] }]]]),
    mounts: new Map(),
    spellsByPlayer: new Map(own.length ? [['Player1', own]] : []),
    cooldownUpdates: new Map(),
    boosts: new Map(),
    squad: new Set(),
    ...extra,
  } as unknown as World
}

function judge(w: World) {
  const opening = {
    player: tank,
    side: 'ours',
    castT: DROP,
    effectT: DROP + 300,
    spell: 'GROUNDBREAKER2',
    cast: { target: [5, 0] },
    targets: new Set([7]),
    engage: false,
  } as unknown as MajorAction
  const burst = { side: 'ours', start: DROP, end: DROP + 6000, actions: [opening] } as unknown as Burst
  const engagement = {
    start: DROP,
    end: DROP + 6000,
    phases: [{ kind: 'attack', start: DROP, end: DROP + 6000, ours: burst, theirs: null, call: true, wave: 1 }],
  } as unknown as Engagement
  const [ev] = evaluateEngagement(engagement, w, gd, comp)
  const r = ev?.attack?.results.find((x) => x.player.name === 'Player1')
  return { status: r?.status, text: r?.issues.join(' ; ') ?? '' }
}

describe('the CC job done with another skill of the weapon', () => {
  it("a W pull on 5 whose area the data has only on its effect: the drop's CC, timed (never 'não usou')", () => {
    const r = judge(world(on(5, DROP + 400, 4)))
    expect(r.status).toBe('anchor')
    expect(r.text).toMatch(/^CC com PBAOE_PULL no drop \(não a E\)/)
  })

  it('a pull on 2 of a fight of 10 a side is a pick, not the drop: the E is still asked', () => {
    const r = judge(world(on(2, DROP + 400, 4)))
    expect(r.status).toBe('notUsed')
  })

  it("the caller's own declared key (W) is their drop skill: no '(não a E)'", () => {
    const r = judge(world(on(5, DROP + 400, 4), { dropSlots: new Map([['Player1', { slot: 1, spell: 'PBAOE_PULL' }]]) }))
    expect(r.status).toBe('anchor')
    expect(r.text).toMatch(/^CC com PBAOE_PULL no drop(?! \(não a E\))/)
  })
})

describe("the helmet's CC in the drop", () => {
  it('the E ready and unused: still "não usou", said it opened with the helmet', () => {
    const r = judge(world(on(5, DROP + 400, 5)))
    expect(r.status).toBe('notUsed')
    expect(r.text).toMatch(/^abriu com o capacete \(ELECTRICSHOCK em 5\) · não usou a skill de drop/)
  })

  it("the E on cooldown: excused, the helmet said first (accuracy measures the E's job only)", () => {
    const r = judge(world([cast(mace, DROP - 5000, 2), ...on(5, DROP + 400, 5)]))
    expect(r.status).toBe('cooldown')
    expect(r.text).toMatch(/^CC com o capacete \(ELECTRICSHOCK em 5\) · skill em recarga/)
  })

  it('on 2 enemies: not the opening, nothing said', () => {
    const r = judge(world(on(2, DROP + 400, 5)))
    expect(r.status).toBe('notUsed')
    expect(r.text).not.toMatch(/capacete/)
  })
})

describe('another weapon skill landing late is a follow-up, not the drop use', () => {
  // the drop's CC: a 2 s stun at +300 ms; the W pull lands 1,6 s after it let go
  const late = DROP + 300 + 2000 + 1600

  it('the E ready: "não usou" with what they did, never "fora de sincronia"', () => {
    const r = judge(world(on(5, late, 4)))
    expect(r.status).toBe('notUsed')
    expect(r.text).toMatch(/^não usou a skill de drop \(MACELEAP\).* · entrou com PBAOE_PULL em 5, 1\.60s depois do fim do CC de Tank1$/)
  })

  it('the E on cooldown: excused, it followed up', () => {
    const r = judge(world([cast(mace, DROP - 5000, 2), ...on(5, late, 4)]))
    expect(r.status).toBe('cooldown')
    expect(r.text).toMatch(/^seguiu com PBAOE_PULL em 5 · skill em recarga/)
  })

  it('the key they declared stays timed: late is late', () => {
    const r = judge(world(on(5, late, 4), { dropSlots: new Map([['Player1', { slot: 1, spell: 'PBAOE_PULL' }]]) }))
    expect(r.status).toBe('late')
  })

  // 2026-12-20 review: the declared key drove ccInDrop only; the verdict's text, its cooldown and its reach read the E
  it('the declared key unused: "não usou" names it, not the E', () => {
    const declared = { ...mace, declaredDrop: { slot: 1, spell: 'PBAOE_PULL' } }
    const all = [tank, declared, ...allies, ...enemies]
    const r = judge(
      world([], {
        players: new Map(all.map((p) => [p.name, p])),
        dropSlots: new Map([['Player1', { slot: 1, spell: 'PBAOE_PULL' }]]),
      }),
    )
    expect(r.status).toBe('notUsed')
    expect(r.text).toMatch(/^não usou a skill de drop \(PBAOE_PULL\)/)
  })

  it('a declaration lapses when the slot holds another skill (another weapon)', () => {
    const r = judge(world(on(2, DROP + 400, 4), { dropSlots: new Map([['Player1', { slot: 1, spell: 'OTHER_WEAPON_W' }]]) }))
    expect(r.status).toBe('notUsed')
  })
})
