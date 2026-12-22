// 2026-12-22 audit: what counts as a use of our drop skill and what it landed.
// - the bow's W proc on the W itself or on the Q read as the E (a phantom use, a phase made of a proc);
// - a Black Hole that only pulled (the enemy died in the pull: no hit) read "não acertou nenhum inimigo";
// - a drop skill started on a target that died and let go: a player-aimed skill is no miss; a ground one still is.
import { createGameData, type Item } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import { parseComp } from '../src/comp'
import { cutCast, cutIssue, cutKind } from '../src/evaluate/common'
import { majorActions } from '../src/phases'
import { ofSkill, useSpellTree } from '../src/util'
import { type Cast, dropSpells, type Player, type World } from '../src/world'

const SPELLS: Record<number, [string, number, string]> = {
  1: ['DEADLYSHOT', 3, ''],
  2: ['BURNINGARROWS', 20, 'buff'],
  3: ['HELL_ARROW', 25, ''],
  4: ['HELL_ARROW_DAMAGE', 0, ''],
  5: ['BURNINGARROWS_EFFECT', 0, ''],
  6: ['DEADLYSHOT_EFFECT', 0, ''],
  7: ['BLACKHOLE', 30, ''],
  8: ['BLACKHOLE_EFFECT', 0, ''],
  9: ['QUICK_STUN', 20, ''],
  10: ['GROUND_PULL', 20, ''],
}
const gd = createGameData({
  codes: { events: {}, operations: {} },
  spells: SPELLS,
  items: {},
  weaponSpells: {},
  spellEffects: {
    QUICK_STUN: { t: 'unit', cc: [['stun', 1]] },
    GROUND_PULL: { t: 'direction', cc: [['pull', 0]] },
    BLACKHOLE_EFFECT: { t: 'ground', cc: [['pull', 0]] },
  },
  itemSpells: {},
  // the game's tree hangs the W's proc under the Q's and the E's arrows too
  spellTree: { BURNINGARROWS_EFFECT: ['DEADLYSHOT_EFFECT', 'HELL_ARROW_DAMAGE', 'BURNINGARROWS'], BLACKHOLE_EFFECT: ['BLACKHOLE'] },
  meta: { version: 'test' } as never,
})
useSpellTree(gd)

const comp = parseComp({
  attack: {
    anchorRole: 'cc',
    anchorMode: 'start',
    roles: [
      { id: 'ranged', label: 'Ranged', order: 1, match: { weapons: ['BOW'] } },
      { id: 'cc', label: 'CC', order: 2, match: { weapons: ['CURSE'] } },
    ],
  },
  defense: { roles: [] },
})
const role = (id: string) => comp.attack.roles.find((r) => r.id === id) ?? null
const item = (base: string): Item => ({ index: 0, uniqueName: `T8_${base}`, name: base, base })

function player(name: string, friendly: boolean, roleId: string | null, loadout: number[] = [], weapon = 'X'): Player {
  return {
    name,
    guid: null,
    guild: friendly ? 'OURS' : 'THEM',
    alliance: '',
    equipment: [item(weapon)],
    loadout,
    attackRole: roleId ? role(roleId) : null,
    defenseRole: null,
    defenseRoles: [],
    answers: [],
    friendly,
    recorder: null,
    seen: [0],
    gearLog: [],
  } as unknown as Player
}

const archer = player('Player1', true, 'ranged', [1, 2, 3], 'BOW')
const caller = player('Player2', true, 'cc', [-1, -1, 7], 'CURSE')
const foe = player('Foe1', false, null)
const foe2 = player('Foe2', false, null)
const as = (p: Player) => ({ kind: 'player', player: p }) as const

const cast = (p: Player, t: number, spell: number, kind = 'spell', extra: object = {}) =>
  ({
    t,
    kind,
    spell,
    seq: kind === 'spell' || kind === 'start' ? 1 : 0,
    spellInfo: gd.spell(spell),
    casterEntity: as(p),
    target: null,
    ...extra,
  }) as unknown as Cast
const hit = (p: Player, target: Player, t: number, spell: number) => ({
  t,
  change: -500,
  target: target === foe ? 101 : 102,
  causerEntity: as(p),
  targetEntity: as(target),
  spellInfo: gd.spell(spell),
})

function world(casts: Cast[], extra: Partial<World> = {}): World {
  const players = [archer, caller, foe, foe2]
  const sorted = [...casts].sort((a, b) => a.t - b.t)
  const byPlayer = new Map<string, Cast[]>()
  for (const c of sorted)
    if (c.kind === 'spell' && c.casterEntity?.kind === 'player') {
      const list = byPlayer.get(c.casterEntity.player.name) ?? []
      list.push(c)
      byPlayer.set(c.casterEntity.player.name, list)
    }
  return {
    battle: { events: [], start: 0, end: 80_000, recorders: [], own: new Map() },
    players: new Map(players.map((p) => [p.name, p])),
    hits: [],
    casts: sorted,
    pushes: [],
    marks: [],
    positions: new Map(),
    mounts: new Map(),
    spellsByPlayer: byPlayer,
    cooldownUpdates: new Map(),
    boosts: new Map(),
    squad: new Set(),
    ...extra,
  } as unknown as World
}

describe("a proc is its own skill's, or the last skill that carried it", () => {
  it('the W proc right after the W itself, no Q nor E between: never the E (5375 #67)', () => {
    const w = world([cast(archer, 10_000, 2), cast(archer, 13_200, 3)])
    expect(ofSkill(archer, 'BURNINGARROWS_EFFECT', 'HELL_ARROW', w, 11_500)).toBe(false)
    const uses = majorActions({ ...w, hits: [hit(archer, foe, 11_500, 5)] } as unknown as World, gd, comp).filter(
      (a) => a.player === archer,
    )
    // the E at 13.2 s, no phantom use at the proc's 11.5 s
    expect(uses.map((a) => a.castT)).toEqual([13_200])
  })

  it("a proc after the Q that followed an Arrow Rain is the Q's (c396 #1): the E landed nothing", () => {
    const w = world([cast(archer, 10_000, 3), cast(archer, 12_100, 1)])
    expect(ofSkill(archer, 'BURNINGARROWS_EFFECT', 'HELL_ARROW', w, 12_400)).toBe(false)
    const uses = majorActions({ ...w, hits: [hit(archer, foe, 12_400, 5)] } as unknown as World, gd, comp).filter(
      (a) => a.player === archer,
    )
    expect(uses).toHaveLength(1)
    expect(uses[0]?.effectT).toBeNull()
  })

  it("a proc on the E's own arrow is the E landing; with no use of the E in the moments before it, never the E's", () => {
    const w = world([cast(archer, 10_000, 3)])
    expect(ofSkill(archer, 'BURNINGARROWS_EFFECT', 'HELL_ARROW', w, 10_400)).toBe(true)
    // (2026-12-22: a proc on an auto-attack, no cast around it, made a phantom Arrow Rain)
    expect(ofSkill(archer, 'BURNINGARROWS_EFFECT', 'HELL_ARROW', world([]), 10_400)).toBe(false)
    expect(ofSkill(archer, 'BURNINGARROWS_EFFECT', 'HELL_ARROW', w, 18_000)).toBe(false)
    // a charged skill's CastSpell event comes a moment after its first hit
    expect(ofSkill(archer, 'BURNINGARROWS_EFFECT', 'HELL_ARROW', w, 9_940)).toBe(true)
  })

  it("a charged skill's hit before its CastSpell event is that use's, not a second use", () => {
    const w = world([cast(caller, 10_060, 7)], {
      hits: [hit(caller, foe, 10_000, 8)] as unknown as World['hits'],
    })
    const uses = majorActions(w, gd, comp).filter((a) => a.player === caller)
    expect(uses.map((a) => a.castT)).toEqual([10_060])
    expect(uses[0]?.effectT).toBe(10_000)
  })
})

describe('a pull is a landing', () => {
  // b82c #3: BLACKHOLE pulled an enemy who died in the pull, no hit at all
  it('a Black Hole with only a ForcedMovement on an enemy landed then', () => {
    const w = world([cast(caller, 10_000, 7)], {
      pushes: [
        {
          t: 10_900,
          objectId: 101,
          spell: 8,
          spellInfo: gd.spell(8),
          casterEntity: as(caller),
          movedEntity: as(foe),
          from: [0, 0],
          to: [1, 1],
          endTick: null,
          caster: 2,
        },
      ] as unknown as World['pushes'],
    })
    const [use] = majorActions(w, gd, comp).filter((a) => a.player === caller)
    expect(use?.effectT).toBe(10_900)
    expect(use?.targets.size).toBe(1)
  })
})

describe('a drop skill let go as its target died', () => {
  const drop = dropSpells(caller, { drop: { slots: [], spells: ['QUICK_STUN', 'GROUND_PULL'], any: false } } as never, gd)
  const death = (t: number) => ({ t, type: 'death', victim: as(foe), victimName: 'Foe1' })

  it('aimed at a player who died around it: no miss ("o alvo morreu")', () => {
    const w = world([cast(caller, 10_000, 9, 'start', { targetEntity: as(foe) }), cast(caller, 10_600, 10)], {
      marks: [death(10_020)] as unknown as World['marks'],
    })
    const broken = cutCast(caller, drop, 9_000, 14_000, w, gd)
    expect(broken && cutKind(broken, 14_000)).toBe('interrupted')
    expect(broken && cutIssue(broken, gd)).toBe('começou QUICK_STUN e cancelou: o alvo (Foe1) morreu')
  })

  it('aimed at the ground where an enemy fell, another alive in the aim: still a miss, said as it is (b82c #3)', () => {
    const aimAt = (who: Player, t: number, at: [number, number]) =>
      ({
        t,
        kind: 'hit',
        spell: 1,
        seq: 0,
        spellInfo: gd.spell(1),
        casterEntity: as(archer),
        targetEntity: as(who),
        target: at,
      }) as unknown as Cast
    const w = world(
      [
        cast(caller, 10_000, 10, 'start', { target: [0, 0] }),
        cast(caller, 10_600, 1),
        cast(caller, 11_000, 10, 'start', { target: [0, 0] }),
        cast(caller, 11_500, 1),
        aimAt(foe, 9_900, [1, 0]),
        aimAt(foe2, 10_100, [1.5, 0.5]),
      ],
      { marks: [death(9_977)] as unknown as World['marks'] },
    )
    const broken = cutCast(caller, drop, 9_000, 14_000, w, gd)
    expect(broken && cutKind(broken, 14_000)).toBe('cancelled')
    expect(broken && cutIssue(broken, gd)).toBe('começou GROUND_PULL onde Foe1 caiu e cancelou 2×; Foe2 vivo na mira')
  })
})
