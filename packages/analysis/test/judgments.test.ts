// Unfair judgments found by the 2026-12-10 audit, each as a minimal case: who cannot be blamed for not
// dropping (dead, riding in, supporting, CC done with another skill), what is no use of the E (a stack a Q
// leaves), when the drop starts (not at a tank's lone pull), multi-stage cooldowns, hits out of view, a
// weapon swapped mid-fight, CC counted once per use and who downed someone when no player did.

import type { AlbionEvent, RecordingSegment } from '@ang/albion'
import { createGameData, type Item } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import {
  armedAt,
  type Burst,
  buildWorld,
  type Cast,
  ccHolds,
  cooldownAt,
  covered,
  type Engagement,
  evaluateEngagement,
  isDropSpell,
  isOwnDropCast,
  judgeDrops,
  type MajorAction,
  MOB_KILLER,
  mergeSegments,
  NO_PLAYER_KILLER,
  NOT_GRADED,
  ownedByOther,
  type PhaseEvaluation,
  type Player,
  parseComp,
  type World,
} from '../src'
import { heldForBigger } from '../src/evaluate'
import { evaluateAttack } from '../src/evaluate/attack'
import { setLateGate } from '../src/evaluate/defense'
import { loadoutOwner } from '../src/util'

const SPELLS: Record<number, [string, number, string]> = {
  1: ['GROUNDBREAKER2', 15, ''],
  2: ['CURSEULTIMATE', 30, ''],
  3: ['FIRE_METEOR', 30, ''],
  4: ['HEROICSTRIKE2', 3, ''],
  5: ['HEROIC_STACK', 0, 'buff'],
  6: ['MAJESTIC_SMASH', 20, ''],
  7: ['MAJESTIC_SMASH_END', 0, ''],
  8: ['MACE_CRYSTAL_FRAGMENT_STORM', 1.5, ''],
  9: ['MACE_CRYSTAL_FRAGMENT_STORM_MULTI1', 1.5, ''],
  10: ['MACE_CRYSTAL_FRAGMENT_STORM_MULTI2', 20, ''],
  11: ['CHARGE_ROOT', 15, ''],
  12: ['CHARGE_ROOT_EFFECT', 0, ''],
  13: ['SHRIEKMACE', 15, ''],
  14: ['CLEANSESPEED2', 10, ''],
  15: ['ARCANEORB2', 15, ''],
  16: ['MULTISHOT2', 3, ''],
  17: ['BURNINGARROWS', 20, 'buff'],
  18: ['HELL_ARROW', 25, ''],
  19: ['HELL_ARROW_DAMAGE', 0, ''],
  20: ['TIME_FREEZE', 25, ''],
  21: ['CLEANSE_EFFECT', 0, ''],
  22: ['SHAPESHIFT_HUMAN', 0, ''],
  23: ['SHAPESHIFT_ROCK_ELEMENTAL', 25, ''],
  24: ['SPAWN_BUFFIMMUNITY_ONDEATH', 0, ''],
  25: ['HIDEOUT_EXIT_ON_RESPAWN', 0, ''],
  26: ['SHAPESHIFT_WEREWOLF_TO_HUMAN', 0, ''],
  27: ['SHAPE_W_AREA_PULL', 10, ''],
  28: ['SHAPE_W_AREA_PULL_EFFECT', 0, ''],
  29: ['CURSE_CONE', 20, ''],
  30: ['ARCANEORB2_EFFECT', 0, ''],
  31: ['QUICK_STUN', 0, ''],
  32: ['TIME_FREEZE_EFFECT', 0, ''],
  33: ['BLADE_AREA', 15, ''],
  34: ['PUMMELING_STRIKES', 15, ''],
}
const gd = createGameData({
  codes: { events: {}, operations: {} },
  spells: SPELLS,
  items: { 1: ['T8_2H_HAMMER', 'Hammer'], 2: ['T8_2H_ARCANESTAFF', 'Great Arcane'], 3: ['T8_2H_DUALMACE_AVALON', 'Oathkeepers'] },
  weaponSpells: {},
  spellEffects: {
    GROUNDBREAKER2: { t: 'ground', cc: [['stun', 2]] },
    CHARGE_ROOT_EFFECT: {
      t: 'self',
      cc: [
        ['root', 2.56],
        ['root', 5.11],
      ],
    },
    CLEANSESPEED2: { t: 'ground', a: true },
    SHAPE_W_AREA_PULL_EFFECT: { t: 'ground', cc: [['pull', 0]] },
    CURSE_CONE: { t: 'direction', cc: [['root', 0.6]] },
    QUICK_STUN: { t: 'unit', cc: [['stun', 0.3]] },
    TIME_FREEZE_EFFECT: { t: 'unit', cc: [['stun', 2.5]], nc: true },
    // its silence on players and on mobs, listed together (spells.xml)
    ARCANEORB2_EFFECT: {
      t: 'unit',
      cc: [
        ['silence', 1.68],
        ['silence', 3.36],
      ],
    },
  },
  itemSpells: {},
  spellTree: {
    // the stack every sword's Q (and its E's end) leaves: not the E
    HEROIC_STACK: ['HEROICSTRIKE2_EFFECT', 'MAJESTIC_SMASH_END', 'BLADE_AREA_END'],
    CHARGE_ROOT_EFFECT: ['CHARGE_ROOT'],
    SHAPE_W_AREA_PULL_EFFECT: ['SHAPE_W_AREA_PULL'],
    MACE_CRYSTAL_FRAGMENT_STORM_MULTI1: ['MACE_CRYSTAL_FRAGMENT_STORM'],
    MACE_CRYSTAL_FRAGMENT_STORM_MULTI2: ['MACE_CRYSTAL_FRAGMENT_STORM_MULTI1'],
    // the bow's W sets off its E's damage in the game's tree: still another skill
    BURNINGARROWS: ['MULTISHOT2_EFFECT', 'HELL_ARROW_DAMAGE'],
  },
  spellAreas: { CHARGE_ROOT: 6 },
  // a blade circle of 15 m (2026-12-28 audit A-28-4)
  spellShapes: { BLADE_AREA: ['circle', 15, 0] },
  // its cast time (spells.xml castingtime 0.5, hitdelay 0)
  castDelays: { PUMMELING_STRIKES: 0.5 },
  // the Golem's form (transformations.xml): a transform is known by its form, not by its name
  forms: { SHAPESHIFT_ROCK_ELEMENTAL: { time: 18, spells: ['ROCK_ELEMENTAL_STONE_THROW', 'ROCK_ELEMENTAL_SPLITTING_EARTH'] } },
  meta: { version: 'test' } as never,
})

const comp = parseComp({
  attack: {
    anchorRole: 'cc',
    anchorMode: 'start',
    roles: [
      { id: 'pierce', label: 'Pierce', order: 1, match: { weapons: ['P'] }, windowMs: [-2500, 1500] },
      { id: 'cc', label: 'CC / puxão', order: 2, match: { weapons: ['2H_HAMMER', '2H_ARCANESTAFF'] } },
      { id: 'burst', label: 'Burst (AoE)', order: 3, match: { weapons: ['B'] } },
    ],
  },
  defense: {
    roles: [
      {
        id: 'oath',
        label: 'Guardiões do Juramento (escudo)',
        match: { weapons: ['2H_DUALMACE_AVALON'] },
        drop: { slots: ['E'] },
        windowMs: [-1500, 1000],
      },
    ],
  },
})
const role = (id: string) => comp.attack.roles.find((r) => r.id === id) ?? null
const item = (base: string): Item => ({ index: 0, uniqueName: `T8_${base}`, name: base, base })

const DROP = 20_000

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
    // watched the whole time: their skills' cooldowns are known
    seen: Array.from({ length: 150 }, (_, i) => i * 1000 - 60_000),
    gearLog: [],
  }
}

const enemy = player('Foe1', false, null)

/** A world with just what the drop's judgment reads. */
function world(players: Player[], extra: Partial<World> = {}): World {
  const all = [...players, enemy]
  return {
    battle: { events: [], start: 0, end: 80_000, recorders: [], own: new Map() },
    players: new Map(all.map((p) => [p.name, p])),
    hits: [],
    casts: [],
    pushes: [],
    marks: [],
    positions: new Map(),
    mounts: new Map(),
    spellsByPlayer: new Map(),
    cooldownUpdates: new Map(),
    boosts: new Map(),
    squad: new Set(),
    ...extra,
  } as unknown as World
}

const spellCast = (p: Player, t: number, spell: number, seq = 1) =>
  ({
    t,
    kind: 'spell',
    spell,
    seq,
    spellInfo: gd.spell(spell),
    casterEntity: { kind: 'player', player: p },
    target: null,
  }) as unknown as Cast
const hitCast = (p: Player, target: Player, t: number, spell: number) =>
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

const action = (p: Player, castT: number, effectT: number | null, spell: string, target: [number, number] | null = null): MajorAction =>
  ({
    player: p,
    side: 'ours',
    castT,
    effectT,
    spell,
    cast: target ? { target } : null,
    targets: new Set(effectT == null ? [] : [7]),
    engage: false,
  }) as unknown as MajorAction

/** Our drop opening at DROP, with these uses, judged over these players. */
function judge(w: World, actions: MajorAction[], end = DROP + 6000) {
  const burst = { side: 'ours', start: DROP, end, actions } as unknown as Burst
  const engagement = {
    start: DROP,
    end,
    phases: [{ kind: 'attack', start: DROP, end, ours: burst, theirs: null, call: true, wave: 1 }],
  } as unknown as Engagement
  const [ev] = evaluateEngagement(engagement, w, gd, comp)
  return ev?.attack as NonNullable<NonNullable<typeof ev>['attack']>
}
const statusOf = (a: ReturnType<typeof judge>, name: string) => a.results.find((r) => r.player.name === name)?.status

// a drop that happened: the tank opens, a pierce follows
const tank = player('Tank1', true, 'cc', [-1, -1, 1], '2H_HAMMER')
const pierce = player('Pierce1', true, 'pierce', [-1, -1, 2], 'P')
const opening = () => [action(tank, DROP, DROP + 300, 'GROUNDBREAKER2'), action(pierce, DROP + 200, DROP + 500, 'CURSEULTIMATE')]

describe('nobody is blamed for a drop they could not be in', () => {
  it('dead and not back: "dead", not "did not use" (back with a new character: judged again)', () => {
    const dead = player('Player1', true, 'burst', [-1, -1, 3], 'B')
    const back = player('Player2', true, 'burst', [-1, -1, 3], 'B')
    const death = (p: Player, t: number) => ({
      t,
      type: 'death',
      victim: { kind: 'player', player: p },
      victimName: p.name,
      by: null,
      byName: 'Foe1',
    })
    const w = world([tank, pierce, dead, back], {
      marks: [death(dead, 5000), death(back, 5000)] as World['marks'],
      appearances: new Map([['Player2', [12_000]]]),
    })
    const a = judge(w, opening())
    expect(statusOf(a, 'Player1')).toBe('dead')
    expect(a.results.find((r) => r.player.name === 'Player1')?.issues[0]).toBe('estava morto (morreu 15s antes)')
    expect(statusOf(a, 'Player2')).toBe('unplaced') // judged again (no position seen: not graded)
  })

  it('the respawn\'s own casts are no "back in the fight"', () => {
    // 2026-12-10: SPAWN_BUFFIMMUNITY_ONDEATH and HIDEOUT_EXIT_ON_RESPAWN (seq 0) right after a respawn read as back
    const dead = player('Player14', true, 'burst', [-1, -1, 3], 'B')
    const w = world([tank, pierce, dead], {
      marks: [{ t: 5000, type: 'death', victim: { kind: 'player', player: dead }, victimName: dead.name, by: null, byName: 'Foe1' }],
      spellsByPlayer: new Map([
        ['Player14', [spellCast(dead, 19_500, 25, 0), spellCast(dead, 19_500, 24, 0), spellCast(dead, 19_600, 24)]],
      ]),
    } as Partial<World>)
    expect(statusOf(judge(w, opening()), 'Player14')).toBe('dead')
  })

  it('a recorder sees itself only while recording', () => {
    const segment: RecordingSegment = {
      meta: {
        format: 'ang-segment',
        version: 1,
        recorder: { name: 'Rec1', guid: null, objectId: 1 },
        appVersion: 'test',
        gameDataVersion: 'test',
        server: 'srv',
        cluster: '0309',
        start: 1000,
        end: 9000,
        clock: { offset: 1000, samples: 1, jitter: 0 },
        stats: { messages: 0, events: 2, anomalies: {}, retransmissions: 0, fragmentsDropped: 0, decodeErrors: 0 },
      },
      events: [100, 5000].map(
        (tick) =>
          ({
            ts: tick + 1000,
            tick,
            type: 'character',
            objectId: 5,
            guid: null,
            name: 'Foe1',
            guild: 'THEM',
            alliance: '',
            equipment: [],
            loadout: [],
          }) as AlbionEvent,
      ),
      raw: [],
    }
    const comp = parseComp({ guilds: ['OURS'], attack: { anchorRole: 'x', roles: [] } })
    // a whole recording (it has what only a whole one keeps: someone else's presence)
    const whole = { ...segment, events: [...segment.events, { ts: 2000, tick: 1000, type: 'presence', objectId: 5 } as AlbionEvent] }
    const w = buildWorld(mergeSegments([whole])[0] as never, gd, comp)
    const rec = w.players.get('Rec1') as Player
    expect(covered(w, rec, 4000, 3000)).toBe(true)
    // the recording stopped at 5 s: at 60 s nobody saw the recorder
    expect(covered(w, rec, 60_000, 3000)).toBe(false)
    // a light copy has none of the others' events about it: it does not see itself, as in "visto" (presence.ts)
    const light = buildWorld(mergeSegments([segment])[0] as never, gd, comp)
    expect(light.battle.recorders[0]?.light).toBe(true)
    expect(covered(light, light.players.get('Rec1') as Player, 4000, 3000)).toBe(false)
  })

  it('still on the mount: "mounted", not "did not use · could have made it"', () => {
    const rider = player('Player3', true, 'burst', [-1, -1, 3], 'B')
    const w = world([tank, pierce, rider], { mounts: new Map([['Player3', [{ t: 1000, mounted: true }]]]) })
    expect(statusOf(judge(w, opening()), 'Player3')).toBe('mounted')
    // a skill cast since mounting: off the mount (a dismount no recorder saw), judged
    const w2 = world([tank, pierce, rider], {
      mounts: new Map([['Player3', [{ t: 1000, mounted: true }]]]),
      spellsByPlayer: new Map([['Player3', [spellCast(rider, 15_000, 4)]]]),
    })
    expect(statusOf(judge(w2, opening()), 'Player3')).not.toBe('mounted')
  })

  it('did not use it, but nobody saw where they were: "unplaced", out of the grade; in reach: "did not use"', () => {
    // 2026-12-10: 34 of 54 "Não usou" in a fight were players whose position no recorder saw
    const rec = { ...player('Rec4', true, null), recorder: 0 }
    const unseen = player('Player16', true, 'burst', [-1, -1, 3], 'B')
    const near = player('Player17', true, 'burst', [-1, -1, 3], 'B')
    const w = world([tank, rec, unseen, near], {
      positions: new Map([
        ['Rec4', [{ t: DROP, position: [0, 0] }]],
        ['Player17', [{ t: DROP, position: [3, 0] }]],
      ]),
    })
    const a = judge(w, [action(tank, DROP, DROP + 300, 'GROUNDBREAKER2', [5, 0])])
    expect(statusOf(a, 'Player16')).toBe('unplaced')
    expect(statusOf(a, 'Player17')).toBe('notUsed')
    expect(a.graded).toBe(1)
  })

  it("a weapon no recorder saw is never judged in a drop (the user's decision)", () => {
    const blind = { ...player('Player18', true, null), equipment: [] }
    expect(statusOf(judge(world([tank, pierce, blind]), opening()), 'Player18')).toBeUndefined()
  })

  it('mounted long ago and out of every view since: "not seen", never "riding in"', () => {
    // 2026-12-10: "Montado (chegando na luta)" in four drops for a player no recorder saw
    // seen around the fight (12 s), not at the drop (20 s)
    const rider = { ...player('Player15', true, 'burst', [-1, -1, 3], 'B'), seen: [0, 1000, 12_000] }
    const w = world([tank, pierce, rider], { mounts: new Map([['Player15', [{ t: 1000, mounted: true }]]]) })
    expect(statusOf(judge(w, opening()), 'Player15')).toBe('uncovered')
  })

  it('a support weapon cleansing allies in the drop is doing its job', () => {
    const arcane = player('Player4', true, 'cc', [-1, 14, 15], '2H_ARCANESTAFF')
    const ally = player('Player5', true, null)
    const other = player('Player12', true, null)
    const w = world([tank, pierce, arcane, ally, other], {
      casts: [hitCast(arcane, ally, DROP + 400, 14), hitCast(arcane, other, DROP + 400, 14)],
    })
    const a = judge(w, opening())
    expect(statusOf(a, 'Player4')).toBe('support')
    expect(a.results.find((r) => r.player.name === 'Player4')?.issues[0]).toMatch(/^fez suporte no drop: .+ em 2 aliados$/)
  })

  it('one ally shielded is no support job, unless the cleanse took something off them', () => {
    // 2026-12-10: an Earthrune read "fez suporte" in 14 drops for a buff on one ally
    const arcane = player('Player4', true, 'cc', [-1, 14, 15], '2H_ARCANESTAFF')
    const ally = player('Player5', true, null)
    const one = world([tank, pierce, arcane, ally], { casts: [hitCast(arcane, ally, DROP + 400, 14)] })
    expect(statusOf(judge(one, opening()), 'Player4')).toBeUndefined()
    const served = world([tank, pierce, arcane, ally], {
      casts: [hitCast(arcane, ally, DROP + 400, 14), hitCast(arcane, ally, DROP + 420, 21)],
    })
    expect(statusOf(judge(served, opening()), 'Player4')).toBe('support')
  })

  it('a support weapon is never "did not use" its E in a drop (judged only when it used it)', () => {
    const arcane = player('Player11', true, 'cc', [-1, 14, 15], '2H_ARCANESTAFF')
    expect(statusOf(judge(world([tank, pierce, arcane]), opening()), 'Player11')).toBeUndefined()
  })

  it('the CC job done with the W (a Heavy Mace root in the drop) counts', () => {
    const mace = player('Player6', true, 'cc', [-1, 11, 13], '2H_HAMMER')
    const w = world([tank, pierce, mace], { casts: [hitCast(mace, enemy, DROP + 600, 12)] })
    const a = judge(w, opening())
    // timed with the drop's CCs like the E (2026-12-20): on time, the drop's own CC
    expect(statusOf(a, 'Player6')).toBe('anchor')
    expect(a.results.find((r) => r.player.name === 'Player6')?.issues[0]).toMatch(/^CC com .+ no drop \(não a E\)$/)
  })

  it("names the E in the loadout, never the comp role's generic skill", () => {
    const shaped = parseComp({
      attack: {
        anchorRole: 'cc',
        roles: [{ id: 'cc', label: 'CC', order: 1, match: { weapons: ['X'] }, drop: { slots: ['E'], spells: ['SHAPESHIFT'] } }],
      },
    })
    const p = { ...player('Player7', true, null, [-1, -1, 15]), attackRole: shaped.attack.roles[0] ?? null }
    const burst = {
      side: 'ours',
      start: DROP,
      end: DROP + 6000,
      actions: [action(tank, DROP, DROP + 300, 'GROUNDBREAKER2')],
    } as unknown as Burst
    const engagement = {
      start: DROP,
      end: DROP + 6000,
      phases: [{ kind: 'attack', start: DROP, end: DROP + 6000, ours: burst, theirs: null, call: true }],
    }
    const [ev] = evaluateEngagement(engagement as never, world([tank, p]), gd, shaped)
    const issue = ev?.attack?.results.find((r) => r.player.name === 'Player7')?.issues[0] ?? ''
    expect(issue).toMatch(/^não usou a skill de drop \(ARCANEORB2\)/)
  })
})

describe('what is a use of the E', () => {
  it("a sword's Q leaves Heroic Charge: no use of the Kingmaker's E", () => {
    const sword = player('Player8', true, 'burst', [4, -1, 6], 'B')
    const w = world([tank, pierce, sword], {
      spellsByPlayer: new Map([['Player8', [spellCast(sword, DROP + 300, 4), spellCast(sword, DROP + 350, 5)]]]),
    })
    const drop = { indices: new Set([6]), prefixes: ['MAJESTIC_SMASH'], names: ['MAJESTIC_SMASH'], any: false }
    expect(isOwnDropCast(gd.spell(5), drop, gd)).toBe(false)
    expect(isOwnDropCast(gd.spell(6), drop, gd)).toBe(true)
    expect(isOwnDropCast(gd.spell(7), drop, gd)).toBe(true)
    expect(statusOf(judge(w, opening()), 'Player8')).toBe('unplaced') // did not use it (no position seen: not graded)
  })

  it('the free return to human form is no use of a transform E (the comp names SHAPESHIFT)', () => {
    const drop = { indices: new Set<number>(), prefixes: ['SHAPESHIFT', 'ROCK_ELEMENTAL_SPLITTING_EARTH'], names: [], any: false }
    expect(isOwnDropCast(gd.spell(22), drop, gd)).toBe(false)
    expect(isOwnDropCast(gd.spell(26), drop, gd)).toBe(false)
    expect(isDropSpell(gd.spell(22), drop)).toBe(false)
    expect(isOwnDropCast(gd.spell(23), drop, gd)).toBe(true)
    expect(isDropSpell(gd.spell(23), drop)).toBe(true)
  })

  // 2026-12-21 audit: the W proc (BURNINGARROWS_EFFECT) riding the Q's arrow 4.3 s after the drop read as the E, "atrasado"
  it("the bow's W proc on any arrow is the W's, never a use of the E", () => {
    const drop = {
      indices: new Set([18]),
      prefixes: ['HELL_ARROW'],
      names: ['HELL_ARROW'],
      others: ['DEADLYSHOT', 'BURNINGARROWS'],
      any: false,
    }
    expect(ownedByOther('BURNINGARROWS_EFFECT', drop)).toBe(true)
    expect(ownedByOther('HELL_ARROW_DAMAGE', drop)).toBe(false)
    expect(loadoutOwner(['DEADLYSHOT', 'BURNINGARROWS', 'HELL_ARROW'], 'BURNINGARROWS_EFFECT', 'HELL_ARROW')).toBe('BURNINGARROWS')
    expect(loadoutOwner(['DEADLYSHOT', 'BURNINGARROWS', 'HELL_ARROW'], 'HELL_ARROW_DAMAGE', 'HELL_ARROW')).toBe('HELL_ARROW')
  })

  it("the bow's W (Burning Arrows) is not its E, though the game's tree links them", () => {
    const drop = { indices: new Set([18]), prefixes: ['HELL_ARROW'], names: ['HELL_ARROW'], any: false }
    expect(isOwnDropCast(gd.spell(17), drop, gd)).toBe(false)
  })

  it("a multi-stage skill is on its last stage's cooldown, not the 1.5 s of its first", () => {
    const crystal = player('Player9', true, 'burst', [-1, -1, 8], 'B')
    const w = world([crystal], { spellsByPlayer: new Map([['Player9', [spellCast(crystal, 10_000, 8)]]]) })
    const E = { drop: { slots: ['E' as const], spells: [], any: false } }
    expect(cooldownAt(crystal, E, 14_000, w, gd, 3000).state).toBe('cooldown')
    // the last stage seen: its own 20 s
    const w2 = world([crystal], {
      spellsByPlayer: new Map([
        ['Player9', [spellCast(crystal, 10_000, 8), spellCast(crystal, 11_000, 9), spellCast(crystal, 12_000, 10)]],
      ]),
    })
    expect(cooldownAt(crystal, E, 30_000, w2, gd, 3000).state).toBe('maybe')
    expect(cooldownAt(crystal, E, 33_000, w2, gd, 3000).state).toBe('ready')
  })
})

describe('when the drop starts', () => {
  it('a tank pulling alone long before the bulk does not make the bulk late', () => {
    // 2026-12-10: the pull at 0.35 s, the other seven between 3.96 and 4.37 s: all read "late"
    const names = ['A', 'B', 'C', 'D', 'E', 'F', 'G']
    const group = names.map((n, i) => player(`Player${n}`, true, i % 2 ? 'pierce' : 'burst', [-1, -1, i % 2 ? 2 : 3], i % 2 ? 'P' : 'B'))
    const second = player('PlayerH', true, 'cc', [-1, -1, 1], '2H_HAMMER')
    const actions = [
      action(tank, DROP, DROP + 350, 'GROUNDBREAKER2'),
      action(second, DROP + 3700, DROP + 3960, 'GROUNDBREAKER2'),
      ...group.map((p, i) => action(p, DROP + 3800, DROP + 4000 + i * 60, i % 2 ? 'CURSEULTIMATE' : 'FIRE_METEOR')),
    ]
    const a = judge(world([tank, second, ...group]), actions)
    expect(a.results.filter((r) => r.status === 'late').map((r) => r.player.name)).toEqual([])
    expect(a.earlyOpen?.player.name).toBe('Tank1')
    expect(a.earlyOpen?.leadMs).toBe(3610)
    expect(a.results.find((r) => r.player.name === 'Tank1')?.issues).toContain('abriu 3.61s antes do grosso do drop')
  })

  it('a tank opening with the group stays the anchor', () => {
    const group = ['I', 'J', 'K'].map((n) => player(`Player${n}`, true, 'burst', [-1, -1, 3], 'B'))
    const actions = [
      action(tank, DROP, DROP + 350, 'GROUNDBREAKER2'),
      ...group.map((p, i) => action(p, DROP + 500, DROP + 900 + i * 100, 'FIRE_METEOR')),
    ]
    const a = judge(world([tank, ...group]), actions)
    expect(a.earlyOpen).toBeUndefined()
    expect(a.anchor).toBe(DROP + 350)
  })
})

describe('only drops are judged (judgeDrops)', () => {
  // 2026-12-10: 3 E over 7 s with no anchor, or CCs spread over 10 s, judged as drops: 8-11 "Não usou" each
  const evaluate = (call: boolean | 'E', actions = opening()) => {
    const burst = { side: 'ours', start: DROP, end: DROP + 6000, actions } as unknown as Burst
    const engagement = {
      start: DROP,
      end: DROP + 6000,
      phases: [
        {
          kind: 'attack',
          start: DROP,
          end: DROP + 6000,
          ours: burst,
          theirs: null,
          call: call ? { t: DROP - 1000, by: 'Tank1', source: 'slot', kind: 'attack', confirms: call !== 'E' } : null,
          wave: 1,
        },
      ],
    } as unknown as Engagement
    const idle = player('Player19', true, 'burst', [-1, -1, 3], 'B')
    return evaluateEngagement(engagement, world([tank, pierce, idle]), gd, comp)
  }

  it('a burst that was no synced drop (and no call): nobody judged, its damage stays', () => {
    const evs = evaluate(false)
    judgeDrops(evs, new Map(), null, false, 'cc')
    expect(evs[0]?.attack).toMatchObject({ burst: true, results: [], graded: 0 })
    expect(evs[0]?.attack?.sequence.length).toBe(2)
  })

  it('a synced drop is judged and keeps who dropped together; a call is judged even unsynced', () => {
    const evs = evaluate(false)
    judgeDrops(evs, new Map([[evs[0] as never, new Set(['Tank1', 'Pierce1'])]]), null, false, 'cc')
    expect(evs[0]?.attack?.burst).toBeUndefined()
    expect(evs[0]?.attack?.synced).toEqual(['Pierce1', 'Tank1'])
    expect(evs[0]?.attack?.results.length).toBeGreaterThan(0)
    const called = evaluate(true)
    judgeDrops(called, new Map(), null, false, 'cc')
    expect(called[0]?.attack?.burst).toBeUndefined()
    // the caller's E is no call on its own: an unsynced burst with it judges nobody (2026-12-12)
    const onE = evaluate('E')
    judgeDrops(onE, new Map(), null, false, 'cc')
    expect(onE[0]?.attack?.burst).toBe(true)
  })

  it('a fight too small to read judges no burst on the style alone', () => {
    const evs = evaluate(false)
    judgeDrops(evs, new Map([[evs[0] as never, new Set(['Tank1', 'Pierce1'])]]), null, true, 'cc')
    expect(evs[0]?.attack?.burst).toBe(true)
  })

  it("another guild's synced drop is not our group's: 2 of the group in it, or a CC of the group", () => {
    const evs = evaluate(false)
    const users = new Map([[evs[0] as never, new Set(['Tank1', 'Pierce1'])]])
    judgeDrops(evs, users, new Set(['Pierce1', 'Player19']), false, 'cc')
    expect(evs[0]?.attack?.otherGroup).toBe(true)
    // the group's CC opening it on a pack makes it the group's; one loose CC on one enemy does not (2026-12-10)
    const withCc = evaluate(false)
    const opener = withCc[0]?.phase.ours?.actions.find((x) => x.player.name === 'Tank1')
    if (opener) opener.targets = new Set([7, 8, 9])
    judgeDrops(withCc, new Map([[withCc[0] as never, new Set(['Tank1', 'Pierce1'])]]), new Set(['Tank1']), false, 'cc')
    expect(withCc[0]?.attack?.otherGroup).toBeUndefined()
    const loose = evaluate(false)
    judgeDrops(loose, new Map([[loose[0] as never, new Set(['Tank1', 'Pierce1'])]]), new Set(['Tank1']), false, 'cc')
    expect(loose[0]?.attack?.otherGroup).toBe(true)
  })

  it("the drop's anchor is a CC of the judged group, never another guild's", () => {
    // 2026-12-10: another guild's tank opened "our" drop and our players read early/late against it
    const theirTank = { ...player('Tank2', true, 'cc', [-1, -1, 1], '2H_HAMMER'), guild: 'OTHER' }
    const actions = [action(theirTank, DROP, DROP + 100, 'GROUNDBREAKER2'), ...opening()]
    const burst = { side: 'ours', start: DROP, end: DROP + 6000, actions } as unknown as Burst
    const engagement = {
      start: DROP,
      end: DROP + 6000,
      phases: [{ kind: 'attack', start: DROP, end: DROP + 6000, ours: burst, theirs: null, call: true, wave: 1 }],
    } as unknown as Engagement
    const [ev] = evaluateEngagement(engagement, world([tank, pierce, theirTank]), gd, comp, new Set(['Tank1', 'Pierce1']))
    expect(ev?.attack?.anchor).toBe(DROP + 300)
  })
})

describe("the Great Arcane's Time Freeze", () => {
  // 2026-12-10: a Great Arcane's freeze read as the drop's CC (and its anchor), when it shields the enemies from it
  const freezer = player('Player13', true, null, [-1, -1, 20], '2H_ARCANESTAFF')
  const hitOn = (target: number) => ({ ...hitCast(freezer, enemy, DROP + 400, 20), targetObject: target }) as Cast

  // our drop skills landing on the frozen while frozen (the freeze lasts 2.5 s): wasted on invulnerable enemies
  const onFrozen = (p: Player, t: number, spell: number) => hitCast(p, enemy, t, spell)

  it('an error only when our drop skills landed on the frozen while frozen, never its CC', () => {
    const a = judge(world([tank, pierce, freezer], { casts: [hitOn(7), onFrozen(pierce, DROP + 1200, 2)] }), opening())
    expect(statusOf(a, 'Player13')).toBe('missed')
    expect(a.results.find((r) => r.player.name === 'Player13')?.issues[0]).toBe(
      'usou TIME_FREEZE no nosso drop: 1 inimigo ficou invulnerável ao drop',
    )
    expect(a.anchor).toBe(DROP + 300)
    // nothing of ours on them while frozen: no error (nothing was wasted), shown apart out of the grade
    const clean = judge(world([tank, pierce, freezer], { casts: [hitOn(7)] }), opening())
    expect(statusOf(clean, 'Player13')).toBe('froze')
    expect(clean.graded).toBe(1)
  })

  // 2026-12-10: a Meteor 300 ms after the thaw read "atrasado 7,7 s" and the freeze "Usou e errou"
  it('the set-up of the drop when the bulk of our skills landed as they thawed: on time, timed from the thaw', () => {
    const [b1, b2] = ['Player20', 'Player28'].map((n) => player(n, true, 'burst', [-1, -1, 3], 'B')) as [Player, Player]
    const thaw = DROP + 400 + 2500
    const a = judge(
      world([tank, pierce, freezer, b1, b2], { casts: [hitOn(7), onFrozen(b1, thaw + 300, 3), onFrozen(b2, thaw + 400, 3)] }),
      [...opening(), action(b1, thaw - 500, thaw + 300, 'FIRE_METEOR'), action(b2, thaw - 400, thaw + 400, 'FIRE_METEOR')],
    )
    expect(statusOf(a, 'Player13')).toBe('ok')
    expect(statusOf(a, 'Player20')).toBe('ok')
    expect(a.results.find((r) => r.player.name === 'Player20')?.issues[0]).toMatch(/^caiu no fim do .+ de Player13: o drop conta dali$/)
  })

  // 2026-12-10: 2 Meteors on 1 enemy frozen 5 s after the drop opened (the drop landed at 0-2 s) made it 4/8 read 7/11
  it('a few skills at the thaw, the bulk of the drop landed before: a pick apart, out of the drop and its grade', () => {
    const bomb = player('Player20', true, 'burst', [-1, -1, 3], 'B')
    const thaw = DROP + 400 + 2500
    const a = judge(world([tank, pierce, freezer, bomb], { casts: [hitOn(7), onFrozen(bomb, thaw + 300, 3)] }), [
      ...opening(),
      action(bomb, thaw - 500, thaw + 300, 'FIRE_METEOR'),
    ])
    expect(statusOf(a, 'Player13')).toBe('pick')
    expect(a.results.find((r) => r.player.name === 'Player13')?.issues[0]).toBe(
      'TIME_FREEZE em 1 inimigo, 100ms depois do drop abrir: pick à parte, fora do drop',
    )
    expect(statusOf(a, 'Player20')).toBe('pick')
    expect(a.results.find((r) => r.player.name === 'Player20')?.issues[0]).toBe(
      'caiu no fim do TIME_FREEZE de Player13: pick à parte, fora do drop',
    )
    // only the tank and the pierce are graded
    expect(a.graded).toBe(1)
  })

  // 2026-12-10: a Meteor at the thaw on 4 of the Cataclysm's targets, inside the drop's bulk, read "Pick à parte"
  it("a use at the thaw inside the drop's bulk, on the drop's enemies, is the drop's: on time, never a pick", () => {
    // the pierce hit Foe1 as the drop opened, then Foe1 was frozen; the bulk fell on Foe2, the Meteor on both at the thaw
    const thaw = DROP + 600 + 2500
    const foe2 = player('Foe2', false, null)
    const [b1, b2, b3] = ['Player44', 'Player45', 'Player46'].map((n) => player(n, true, 'burst', [-1, -1, 3], 'B')) as [
      Player,
      Player,
      Player,
    ]
    const meteor = player('Player47', true, 'burst', [-1, -1, 3], 'B')
    const bulk = [b1, b2, b3].map((b, i) => action(b, thaw - 1200 + i * 200, thaw - 700 + i * 200, 'FIRE_METEOR'))
    const w = world([tank, pierce, freezer, b1, b2, b3, meteor, foe2], {
      casts: [
        hitCast(pierce, enemy, DROP + 500, 2),
        { ...hitCast(freezer, enemy, DROP + 600, 20), targetObject: 7 } as Cast,
        ...bulk.map((x) => hitCast(x.player, foe2, x.effectT as number, 3)),
        onFrozen(meteor, thaw + 100, 3),
        hitCast(meteor, foe2, thaw + 100, 3),
      ],
    })
    const a = judge(w, [...opening(), ...bulk, action(meteor, thaw - 900, thaw + 100, 'FIRE_METEOR')])
    expect(statusOf(a, 'Player47')).toBe('ok')
    expect(a.results.find((r) => r.player.name === 'Player47')?.issues[0]).toBe('caiu no fim do TIME_FREEZE de Player13, no grosso do drop')
    expect(statusOf(a, 'Player13')).toBe('froze')
    expect(a.results.find((r) => r.player.name === 'Player13')?.issues[0]).toBe(
      'TIME_FREEZE em 1 inimigo, 300ms depois do drop abrir: o grosso do drop caiu neles no degelo',
    )
  })

  // 2026-12-10: the whole drop landed while 5 were frozen, on others; one hit of another guild at the thaw read
  // "preparou o drop"
  it("another guild's hit at the thaw prepares nothing of our drop", () => {
    const other = { ...player('Player29', true, 'burst', [-1, -1, 3], 'B'), guild: 'ALLY' }
    const thaw = DROP + 400 + 2500
    const actions = [...opening(), action(other, thaw - 500, thaw + 300, 'FIRE_METEOR')]
    const burst = { side: 'ours', start: DROP, end: DROP + 6000, actions } as unknown as Burst
    const engagement = {
      start: DROP,
      end: DROP + 6000,
      phases: [{ kind: 'attack', start: DROP, end: DROP + 6000, ours: burst, theirs: null, call: true, wave: 1 }],
    } as unknown as Engagement
    const w = world([tank, pierce, freezer, other], { casts: [hitOn(7), onFrozen(other, thaw + 300, 3)] })
    const [ev] = evaluateEngagement(engagement, w, gd, comp, new Set(['Tank1', 'Pierce1', 'Player13']))
    expect(ev?.attack?.results.find((r) => r.player.name === 'Player13')?.status).toBe('froze')
  })

  // 500 in all was a couple of auto attacks: now 500 a frozen head, 1500 at least (2026-12-10)
  it('a defense when the frozen were hitting us: not part of the drop', () => {
    const hurt = (t: number) =>
      ({
        t,
        change: -800,
        spellInfo: gd.spell(4),
        causerEntity: { kind: 'player', player: enemy },
        targetEntity: { kind: 'player', player: tank },
      }) as unknown as World['hits'][number]
    const w = world([tank, pierce, freezer], {
      casts: [hitOn(7), onFrozen(pierce, DROP + 1200, 2)],
      hits: [hurt(DROP - 1500), hurt(DROP - 1000)],
    })
    expect(statusOf(judge(w, opening()), 'Player13')).toBeUndefined()
  })

  it('a couple of hits from the frozen is no engage of theirs: still judged in the drop', () => {
    const poke = (t: number) =>
      ({
        t,
        change: -300,
        spellInfo: gd.spell(4),
        causerEntity: { kind: 'player', player: enemy },
        targetEntity: { kind: 'player', player: tank },
      }) as unknown as World['hits'][number]
    const w = world([tank, pierce, freezer], {
      casts: [hitOn(7), onFrozen(pierce, DROP + 1200, 2)],
      hits: [poke(DROP - 1500), poke(DROP - 1000)],
    })
    expect(statusOf(judge(w, opening()), 'Player13')).toBe('missed')
  })

  // 2026-12-10: the freeze's CastHit landed on 6; 3 of them got no freeze effect and kept taking our damage, yet our
  // skills on them read "landed on the frozen"; and a hit with damage on a frozen one is no waste either
  it('frozen is who got its effect; a waste is a hit that did nothing on them, never one that did damage', () => {
    const resisted = player('Foe3', false, null)
    const gain = (target: Player, t: number) => ({ t, target, spell: gd.spell(20) })
    const dmg = (p: Player, target: Player, t: number, change: number) =>
      ({
        t,
        change,
        spellInfo: gd.spell(2),
        causerEntity: { kind: 'player', player: p },
        targetEntity: { kind: 'player', player: target },
      }) as unknown as World['hits'][number]
    const casts = [hitOn(7), { ...hitCast(freezer, resisted, DROP + 400, 20), targetObject: 9 } as Cast]
    // on the one who resisted (no effect), even the CastHit: no waste
    const onResisted = world([tank, pierce, freezer, resisted], {
      casts: [...casts, hitCast(pierce, resisted, DROP + 1200, 2)],
      hits: [dmg(pierce, resisted, DROP + 1200, -400)],
      gains: [gain(enemy, DROP + 400)],
    })
    expect(statusOf(judge(onResisted, opening()), 'Player13')).toBe('froze')
    // on the frozen one with damage (not invulnerable then): no waste
    const hurtFrozen = world([tank, pierce, freezer, resisted], {
      hits: [dmg(pierce, enemy, DROP + 1200, -400)],
      casts,
      gains: [gain(enemy, DROP + 400)],
    })
    expect(statusOf(judge(hurtFrozen, opening()), 'Player13')).toBe('froze')
    // on the frozen one for nothing (change 0): wasted
    const zero = world([tank, pierce, freezer, resisted], {
      hits: [dmg(pierce, enemy, DROP + 1200, 0)],
      casts,
      gains: [gain(enemy, DROP + 400)],
    })
    const a = judge(zero, opening())
    expect(statusOf(a, 'Player13')).toBe('missed')
    expect(a.results.find((r) => r.player.name === 'Player13')?.targets).toBe(1)
  })

  // a cast is worth one engage: a freeze in the window of their engage is its defense, judged there
  it('cast in the window of their engage: its defense, never judged again in our drop', () => {
    const { defense } = parseComp({
      attack: { anchorRole: 'cc', roles: [] },
      defense: {
        roles: [{ id: 'tf', label: 'TF', match: { weapons: ['2H_ARCANESTAFF'] }, drop: { slots: ['E'] }, windowMs: [-2500, 1500] }],
      },
    })
    const arcane: Player = { ...freezer, defenseRoles: defense.roles }
    const actions = opening()
    const burst = { side: 'ours', start: DROP, end: DROP + 6000, actions } as unknown as Burst
    const theirs = { side: 'theirs', start: DROP + 1000, end: DROP + 6000, actions: [] } as unknown as Burst
    const engagement = {
      start: DROP,
      end: DROP + 6000,
      phases: [
        { kind: 'attack', start: DROP, end: DROP + 6000, ours: burst, theirs: null, call: true, wave: 1 },
        { kind: 'defense', start: DROP + 1000, end: DROP + 6000, ours: null, theirs, call: null, wave: 1 },
      ],
    } as unknown as Engagement
    const cast = { ...spellCast(arcane, DROP + 200, 20), casterEntity: { kind: 'player', player: arcane } } as Cast
    const w = world([tank, pierce, arcane], {
      casts: [hitOn(7), onFrozen(pierce, DROP + 1200, 2)],
      spellsByPlayer: new Map([['Player13', [cast]]]),
    })
    const [ev] = evaluateEngagement(engagement, w, gd, comp)
    expect(ev?.attack?.results.find((r) => r.player.name === 'Player13')).toBeUndefined()
  })

  it('on enemies the drop never touched (their divers): shown apart, never judged in our drop', () => {
    const a = judge(world([tank, pierce, freezer], { casts: [hitOn(8)] }), opening())
    expect(statusOf(a, 'Player13')).toBe('froze')
    expect(a.graded).toBe(1)
  })

  // 2026-12-10: a freeze on 5 enemies 1,2 s into our drop, nothing of the group on them: not in the drop (nothing came
  // of it) and not in the engage 6 s later (any E of anyone at the thaw made it "of our drop" there): shown nowhere
  it('every freeze shows once: in our drop when it fell in its first seconds, whatever came of it; never in an engage too', () => {
    const { defense } = parseComp({
      attack: { anchorRole: 'cc', roles: [] },
      defense: {
        roles: [{ id: 'tf', label: 'TF', match: { weapons: ['2H_ARCANESTAFF'] }, drop: { slots: ['E'] }, windowMs: [-2500, 1500] }],
      },
    })
    const arcane: Player = { ...freezer, defenseRoles: defense.roles }
    const other = { ...player('Player43', true, 'burst', [-1, -1, 3], 'B'), guild: 'ALLY' }
    const burst = { side: 'ours', start: DROP, end: DROP + 4000, actions: opening() } as unknown as Burst
    const theirs = { side: 'theirs', start: DROP + 6500, end: DROP + 9000, actions: [] } as unknown as Burst
    const engagement = {
      start: DROP,
      end: DROP + 9000,
      phases: [
        { kind: 'attack', start: DROP, end: DROP + 4000, ours: burst, theirs: null, call: true, wave: 1 },
        { kind: 'defense', start: DROP + 6500, end: DROP + 9000, ours: null, theirs, call: null, wave: 1 },
      ],
    } as unknown as Engagement
    const cast = { ...spellCast(arcane, DROP + 200, 20), casterEntity: { kind: 'player', player: arcane } } as Cast
    // another guild's E on the frozen as they thawed: nothing of our group
    const w = world([tank, pierce, arcane, other], {
      casts: [{ ...hitOn(7), casterEntity: { kind: 'player', player: arcane } } as Cast, hitCast(other, enemy, DROP + 3000, 3)],
      spellsByPlayer: new Map([['Player13', [cast]]]),
    })
    const [drop, engage] = evaluateEngagement(engagement, w, gd, comp, new Set(['Tank1', 'Pierce1', 'Player13']))
    const row = drop?.attack?.results.find((r) => r.player.name === 'Player13')
    expect(row?.status).toBe('froze')
    expect(row?.castT).toBe(DROP + 200)
    expect(row?.issues[0]).toBe('TIME_FREEZE em 1 inimigo, 100ms depois do drop abrir: ninguém do grupo caiu neles no degelo')
    expect(engage?.defense?.results.find((r) => r.player.name === 'Player13' && r.role.id === 'tf')).toBeUndefined()
  })
})

describe("our drop's time", () => {
  const bomb = (n: number) => player(`Bomb${n}`, true, 'burst', [-1, -1, 3], 'B')

  // 2026-12-10: four burst skills at 0,4–1,2 s and the CC at 3,6 s read the four "adiantado 2,5 s"
  it('the bulk landed before the first CC: the drop counts from the bulk and the CC is the late one', () => {
    const [b1, b2, b3] = [bomb(1), bomb(2), bomb(3)]
    const a = judge(world([tank, b1, b2, b3]), [
      action(b1, DROP, DROP + 400, 'FIRE_METEOR'),
      action(b2, DROP + 500, DROP + 1000, 'FIRE_METEOR'),
      action(b3, DROP + 600, DROP + 1200, 'FIRE_METEOR'),
      action(tank, DROP + 3000, DROP + 3600, 'GROUNDBREAKER2'),
    ])
    expect(a.anchor).toBe(DROP + 400)
    for (const b of [b1, b2, b3]) expect(statusOf(a, b.name)).toBe('ok')
    expect(statusOf(a, 'Tank1')).toBe('late')
    expect(a.results.find((r) => r.player.name === 'Tank1')?.issues[0]).toMatch(/depois do grosso do drop$/)
  })

  // 2026-12-10: six skills cast at the point in 1,1 s, the CCs 5,5 s later 21 m away: only one of the six hit, it read
  // "adiantado 4,80 s", the others "errou" and the CCs "Âncora" with no note
  it('the bulk counts the skills cast at the point, hitting or not: the CC is the late one', () => {
    const [b1, b2, b3, b4, b5] = [1, 2, 3, 4, 5].map((i) => player(`Player6${i}`, true, 'burst', [-1, -1, 3], 'B')) as [
      Player,
      Player,
      Player,
      Player,
      Player,
    ]
    const a = judge(world([tank, pierce, b1, b2, b3, b4, b5]), [
      action(pierce, DROP + 200, DROP + 700, 'CURSEULTIMATE', [1, 0]),
      action(b1, DROP, null, 'FIRE_METEOR', [0, 1]),
      action(b2, DROP + 500, null, 'FIRE_METEOR', [2, 0]),
      action(b3, DROP + 900, null, 'FIRE_METEOR', [0, 2]),
      // cast with the bulk, missed; a second one landed with the CC
      action(b4, DROP + 1000, null, 'FIRE_METEOR', [1, 1]),
      action(b4, DROP + 5200, DROP + 5600, 'FIRE_METEOR', [20, 0]),
      // cast far from the point, missed: no part of the bulk
      action(b5, DROP + 800, null, 'FIRE_METEOR', [40, 0]),
      action(tank, DROP + 5000, DROP + 5500, 'GROUNDBREAKER2', [21, 0]),
    ])
    expect(a.anchor).toBe(DROP)
    expect(statusOf(a, 'Pierce1')).toBe('ok')
    expect(statusOf(a, 'Tank1')).toBe('late')
    // (pressed 5,0 s after the bulk: a CC's sync is by its press, 2026-12-23)
    expect(a.results.find((r) => r.player.name === 'Tank1')?.issues[0]).toBe('CC / puxão fora de sincronia: 5.00s depois do grosso do drop')
    for (const b of [b1, b2, b3]) expect(statusOf(a, b.name)).toBe('missed')
    // went in with the bulk: its later hit is no late drop
    expect(statusOf(a, 'Player64')).toBe('ok')
    expect(a.results.find((r) => r.player.name === 'Player64')?.issues).toEqual(['soltou com o grosso do drop e acertou 5.60s depois'])
  })

  /** A hit of p's skill on target at t (the damage that names who a skill hit). */
  const hurt = (p: Player, target: Player, t: number, spell: number) =>
    ({
      t,
      change: -300,
      spellInfo: gd.spell(spell),
      causerEntity: { kind: 'player', player: p },
      targetEntity: { kind: 'player', player: target },
    }) as unknown as World['hits'][number]

  // 2026-12-10: the peel CCs of a 12 s burst, landing on their engage that opened 5,7 s in, read "Usou (atrasado)";
  // and a slam 3,8 s in on 4 enemies, none of them their divers, was left out of the drop with no line at all
  it('a long burst of ours that runs into their engage: who hit their divers peeled it (shown apart), the others are late', () => {
    const peeler = bomb(4)
    const late = bomb(5)
    const diver = player('Foe2', false, null)
    const actions = [
      ...opening(),
      action(peeler, DROP + 5500, DROP + 6200, 'FIRE_METEOR'),
      action(late, DROP + 5600, DROP + 6400, 'FIRE_METEOR'),
    ]
    const burst = { side: 'ours', start: DROP, end: DROP + 12_000, actions } as unknown as Burst
    const theirs = {
      side: 'theirs',
      start: DROP + 5700,
      end: DROP + 12_000,
      // Foe1 dived too, but our drop had hit them: hitting them is still the drop's
      actions: [diver, enemy].map((p) => ({
        player: p,
        side: 'theirs',
        castT: DROP + 5700,
        effectT: DROP + 5800,
        spell: 'X',
        targets: new Set(),
      })),
    } as unknown as Burst
    const engagement = {
      start: DROP,
      end: DROP + 12_000,
      phases: [
        { kind: 'attack', start: DROP, end: DROP + 12_000, ours: burst, theirs: null, call: true, wave: 1 },
        { kind: 'defense', start: DROP + 5700, end: DROP + 12_000, ours: null, theirs, call: null, wave: 1 },
      ],
    } as unknown as Engagement
    const w = world([tank, pierce, peeler, late, diver], {
      hits: [hurt(pierce, enemy, DROP + 500, 2), hurt(peeler, diver, DROP + 6200, 3), hurt(late, enemy, DROP + 6400, 3)],
    })
    const [ev] = evaluateEngagement(engagement, w, gd, comp)
    const row = (name: string) => ev?.attack?.results.find((r) => r.player.name === name)
    expect(row('Bomb4')?.status).toBe('peel')
    expect(row('Bomb4')?.issues[0]).toBe('usou FIRE_METEOR 500ms depois do engage deles abrir, em 1 inimigo que entrou (Foe2)')
    expect(row('Bomb5')?.status).toBe('late')
    expect(row('Pierce1')?.status).toBe('ok')
    expect(ev?.attack?.graded).toBe(2)
  })
})

describe('who was at the drop', () => {
  const hit = (p: Player, t: number, origin: string, spell = 4) =>
    ({
      t,
      change: -100,
      origin,
      spellInfo: gd.spell(spell),
      causerEntity: { kind: 'player', player: p },
      targetEntity: { kind: 'player', player: enemy },
    }) as unknown as World['hits'][number]

  // 2026-12-10: one curse tick 5,5 s in, a direct hit 8,8 s in, read "acertou X, alvo do drop: estava perto"
  it('proved only by a direct hit on a drop target as it opened, never a DoT tick nor a hit seconds later', () => {
    const rec = { ...player('Rec5', true, null), recorder: 0 }
    const [dot, later, close] = ['Player24', 'Player25', 'Player26'].map((n) => player(n, true, 'burst', [-1, -1, 3], 'B')) as [
      Player,
      Player,
      Player,
    ]
    const w = world([tank, rec, dot, later, close], {
      positions: new Map([['Rec5', [{ t: DROP, position: [0, 0] }]]]),
      hits: [
        hit(tank, DROP + 300, 'spell', 1),
        hit(close, DROP + 800, 'melee'),
        hit(dot, DROP + 1000, 'dot'),
        hit(later, DROP + 5000, 'spell'),
      ],
    })
    const a = judge(w, [action(tank, DROP, DROP + 300, 'GROUNDBREAKER2', [5, 0])])
    expect(statusOf(a, 'Player24')).toBe('unplaced')
    expect(statusOf(a, 'Player25')).toBe('unplaced')
    expect(statusOf(a, 'Player26')).toBe('notUsed')
    expect(a.results.find((r) => r.player.name === 'Player26')?.issues[0]).toMatch(
      /acertou Foe1, alvo do drop, durante o drop: estava perto$/,
    )
  })

  // 2026-12-10: a Searing Flame on a diver whom only a setup stun of someone in the drop had hit read "acertou X, alvo
  // do drop: estava perto"
  it('a target of the drop is one its skills hit, never one only a setup skill or an auto attack touched', () => {
    const diver = player('Foe5', false, null)
    const flame = player('Player55', true, 'burst', [-1, -1, 3], 'B')
    const hurt = (p: Player, target: Player, t: number, spell: number) =>
      ({
        t,
        change: -100,
        origin: 'spell',
        spellInfo: gd.spell(spell),
        causerEntity: { kind: 'player', player: p },
        targetEntity: { kind: 'player', player: target },
      }) as unknown as World['hits'][number]
    const w = world([tank, flame, diver], {
      // the tank's drop skill on Foe1, its setup stun (another skill) on the diver; the flame on the diver
      hits: [hurt(tank, enemy, DROP + 300, 1), hurt(tank, diver, DROP + 400, 13), hurt(flame, diver, DROP + 800, 4)],
    })
    const a = judge(w, [action(tank, DROP, DROP + 300, 'GROUNDBREAKER2', [5, 0])])
    expect(statusOf(a, 'Player55')).toBe('unplaced')
    // on the drop's own target: close, proven
    const on = world([tank, flame, diver], { hits: [hurt(tank, enemy, DROP + 300, 1), hurt(flame, enemy, DROP + 800, 4)] })
    expect(statusOf(judge(on, [action(tank, DROP, DROP + 300, 'GROUNDBREAKER2', [5, 0])]), 'Player55')).toBe('notUsed')
  })

  // 2026-12-10: an Armor Piercer thrown at the point as the drop opened, on no one: "não usou · estava perto" said
  // nothing of it (the caller hears "I threw the pierce")
  it('did not use the drop skill: the W thrown in the drop that hit no one is said', () => {
    const rec = { ...player('Rec7', true, null), recorder: 0 }
    const thrower = player('Player57', true, 'burst', [-1, 16, 3], 'B')
    const w = world([tank, rec, thrower], {
      positions: new Map([['Rec7', [{ t: DROP, position: [0, 0] }]]]),
      // the W, aimed at the point, hit no one; a Q on the drop's target proves they were there; the W did damage once
      casts: [{ ...spellCast(thrower, DROP + 200, 16), target: [3, 0] } as Cast],
      hits: [hit(thrower, DROP - 30_000, 'spell', 16), hit(tank, DROP + 300, 'spell', 1), hit(thrower, DROP + 800, 'melee', 13)],
      spellsByPlayer: new Map([['Player57', [{ ...spellCast(thrower, DROP + 200, 16), target: [3, 0] } as Cast]]]),
    })
    const a = judge(w, [action(tank, DROP, DROP + 300, 'GROUNDBREAKER2', [5, 0])])
    expect(statusOf(a, 'Player57')).toBe('notUsed')
    expect(a.results.find((r) => r.player.name === 'Player57')?.issues[0]).toMatch(
      / · usou MULTISHOT2 0\.1s antes da primeira skill do drop: não acertou nenhum inimigo · acertou Foe1, alvo do drop, durante o drop: estava perto$/,
    )
  })

  // 2026-12-10: a freeze opened the drop 1,8 s before its bulk; a Frost Lance on 3 of its targets inside the bulk
  // (2,3 s after the freeze) read "posição não vista"
  it("counted from the drop's bulk, not only its first skill: a direct hit inside the bulk proves it", () => {
    const rec = { ...player('Rec6', true, null), recorder: 0 }
    const freezer = player('Player30', true, null, [-1, -1, 20], '2H_ARCANESTAFF')
    const [b1, b2] = ['Player31', 'Player32'].map((n) => player(n, true, 'burst', [-1, -1, 3], 'B')) as [Player, Player]
    const lance = player('Player33', true, 'burst', [-1, -1, 3], 'B')
    const w = world([tank, rec, freezer, b1, b2, lance], {
      positions: new Map([['Rec6', [{ t: DROP, position: [0, 0] }]]]),
      hits: [hit(tank, DROP + 2300, 'spell', 1), hit(lance, DROP + 2800, 'area'), hit(lance, DROP + 6500, 'spell')],
    })
    const a = judge(w, [
      action(freezer, DROP, DROP + 500, 'TIME_FREEZE'),
      action(tank, DROP + 2000, DROP + 2300, 'GROUNDBREAKER2', [5, 0]),
      action(b1, DROP + 2200, DROP + 2700, 'FIRE_METEOR', [5, 0]),
      action(b2, DROP + 2300, DROP + 3000, 'FIRE_METEOR', [5, 0]),
    ])
    expect(statusOf(a, 'Player33')).toBe('notUsed')
    expect(a.results.find((r) => r.player.name === 'Player33')?.issues[0]).toMatch(
      /acertou Foe1, alvo do drop, durante o drop: estava perto$/,
    )
  })

  // 2026-12-10: a Golem's W pull on 3 enemies as the drop opened read "não usou a Transformação · estava perto"
  it('a transform\'s form skill with CC is the CC job done, never "did not use"', () => {
    const golem = player('Player27', true, 'cc', [-1, 27, 23], 'G')
    const a = judge(world([tank, golem], { casts: [hitCast(golem, enemy, DROP + 250, 28)] }), [
      action(tank, DROP, DROP + 300, 'GROUNDBREAKER2'),
    ])
    expect(statusOf(a, 'Player27')).toBe('anchor')
    // the transformation is the E: never '(não a E)' (2026-12-10)
    expect(a.results.find((r) => r.player.name === 'Player27')?.issues[0]).toBe('CC com SHAPE_W_AREA_PULL no drop')
  })
})

// 2026-12-13/14 audits: a Cataclysm started in the drop and cut by a Black Hole read "não usou · estava pronta"
describe('a drop skill started and cut', () => {
  const started = (p: Player, t: number, spell: number) => ({ ...spellCast(p, t, spell), kind: 'start', seq: null }) as unknown as Cast
  const near = (name: string) => new Map([[name, [{ t: DROP, position: [3, 0] as [number, number] }]]])

  it('cut by their CC: they went for it, never "did not use"', () => {
    const p = player('Player80', true, 'burst', [-1, -1, 3], 'B')
    const hold = { ...hitCast(enemy, p, DROP + 600, 1), casterEntity: { kind: 'player', player: enemy } } as unknown as Cast
    const w = world([tank, p], {
      casts: [started(p, DROP + 200, 3), started(p, DROP + 250, 3), hold, hitCast(p, enemy, DROP + 900, 4)],
      positions: near('Player80'),
    })
    const a = judge(w, [action(tank, DROP, DROP + 300, 'GROUNDBREAKER2', [5, 0])])
    expect(statusOf(a, 'Player80')).toBe('interrupted')
    expect(a.results.find((r) => r.player.name === 'Player80')?.issues[0]).toMatch(/^começou .+ e o cast foi cortado por /)
  })

  it('out of sight right after it: the end of the cast was not seen', () => {
    const p = player('Player81', true, 'burst', [-1, -1, 3], 'B')
    const w = world([tank, p], { casts: [started(p, DROP + 200, 3)], positions: near('Player81') })
    const a = judge(w, [action(tank, DROP, DROP + 300, 'GROUNDBREAKER2', [5, 0])])
    expect(statusOf(a, 'Player81')).toBe('interrupted')
    expect(a.results.find((r) => r.player.name === 'Player81')?.issues[0]).toMatch(/o fim do cast não foi visto$/)
  })

  it('started and finished: a use, judged as one', () => {
    const p = player('Player82', true, 'burst', [-1, -1, 3], 'B')
    const w = world([tank, p], { casts: [started(p, DROP + 200, 3), spellCast(p, DROP + 1200, 3)], positions: near('Player82') })
    const a = judge(w, [action(tank, DROP, DROP + 300, 'GROUNDBREAKER2', [5, 0])])
    expect(statusOf(a, 'Player82')).not.toBe('interrupted')
  })
})

// 2026-12-14 audit: a drop that fell on a mob read seven "não acertou nenhum inimigo"
describe('a drop on a mob', () => {
  it('says it hit only a mob', () => {
    const p = player('Player90', true, 'burst', [-1, -1, 3], 'B')
    const onMob = {
      t: DROP + 400,
      change: -500,
      spellInfo: gd.spell(3),
      causerEntity: { kind: 'player', player: p },
      targetEntity: { kind: 'mob', mobType: 1 },
    }
    const w = world([tank, p], { hits: [onMob] as never })
    const a = judge(w, [action(tank, DROP, DROP + 300, 'GROUNDBREAKER2', [5, 0]), action(p, DROP + 200, null, gd.spell(3).name)])
    expect(statusOf(a, 'Player90')).toBe('missed')
    expect(a.results.find((r) => r.player.name === 'Player90')?.issues[0]).toBe('usou a skill e acertou só mob (nenhum inimigo)')
  })
})

describe('chained CC', () => {
  // 2026-12-10: a CC 3,2 s late ("atrasado"), then a slam at 5,7 s inside it read "encadeou o CC"
  it('only into a CC on time: a CC landing inside a late one is late too', () => {
    const [t2, t3, t4] = ['Player21', 'Player22', 'Player23'].map((n) => player(n, true, 'cc', [-1, -1, 1], '2H_HAMMER')) as [
      Player,
      Player,
      Player,
    ]
    // the stun holds 2 s: Player21 lands inside the anchor's (chained, on time), Player22 1,2 s after it let go
    // (late: a chain's gap is under 1 s), Player23 inside Player22's
    const a = judge(world([tank, t2, t3, t4]), [
      action(tank, DROP, DROP + 300, 'GROUNDBREAKER2'),
      action(t2, DROP + 1500, DROP + 1800, 'GROUNDBREAKER2'),
      action(t3, DROP + 4700, DROP + 5000, 'GROUNDBREAKER2'),
      action(t4, DROP + 6000, DROP + 6300, 'GROUNDBREAKER2'),
    ])
    expect(statusOf(a, 'Player21')).toBe('anchor')
    expect(statusOf(a, 'Player22')).toBe('late')
    expect(statusOf(a, 'Player23')).toBe('late')
    expect(a.results.find((r) => r.player.name === 'Player23')?.issues.join()).not.toMatch(/encadeou/)
  })
})

describe('a late CC on another pack', () => {
  // 2026-12-10: a slam 7,9 s in, 18 m off the point, on 4 enemies of whom 1 was the drop's read "fora de sincronia
  // 7,53 s"; another 8,8 s in on 1 enemy nobody else hit read "atrasado 8,52 s"
  it('apart from the drop when it landed away from its point on enemies the drop never hit; else late', () => {
    const [foe2, foe3] = ['Foe2', 'Foe3'].map((n) => player(n, false, null)) as [Player, Player]
    const [other, late] = ['Player34', 'Player35'].map((n) => player(n, true, 'cc', [-1, -1, 1], '2H_HAMMER')) as [Player, Player]
    const w = world([tank, pierce, other, late, foe2, foe3], {
      casts: [
        hitCast(tank, enemy, DROP + 300, 1),
        hitCast(pierce, enemy, DROP + 500, 2),
        hitCast(other, foe2, DROP + 5300, 1),
        hitCast(other, foe3, DROP + 5300, 1),
        hitCast(other, enemy, DROP + 5300, 1),
        hitCast(late, enemy, DROP + 5600, 1),
      ],
    })
    const drop = [
      action(tank, DROP, DROP + 300, 'GROUNDBREAKER2', [0, 0]),
      action(pierce, DROP + 200, DROP + 500, 'CURSEULTIMATE', [1, 0]),
      action(late, DROP + 5300, DROP + 5600, 'GROUNDBREAKER2', [2, 0]),
    ]
    const a = judge(w, [...drop, action(other, DROP + 5000, DROP + 5300, 'GROUNDBREAKER2', [18, 0])])
    expect(statusOf(a, 'Player34')).toBe('otherPack')
    // the drop's enemies it hit are named too
    expect(a.results.find((r) => r.player.name === 'Player34')?.issues).toEqual([
      'caiu 5.00s depois do primeiro CC, em 2 inimigos fora do drop (Foe2, Foe3) e 1 do drop (Foe1)',
    ])
    expect(statusOf(a, 'Player35')).toBe('late')
    // graded: the pierce and the late one (the one on another pack is out of it)
    expect(a.graded).toBe(2)
    // the same CC near the drop's point: a late part of the drop, whoever it hit
    const near = judge(w, [...drop, action(other, DROP + 5000, DROP + 5300, 'GROUNDBREAKER2', [3, 0])])
    expect(statusOf(near, 'Player34')).toBe('late')
    // late in the drop only when most of its enemies were the drop's: half is no majority
    const half = world([tank, pierce, other, late, foe2], {
      casts: [...(w.casts.filter((c) => c.targetEntity?.kind !== 'player' || c.targetEntity.player !== foe3) as Cast[])],
    })
    expect(statusOf(judge(half, [...drop, action(other, DROP + 5000, DROP + 5300, 'GROUNDBREAKER2', [18, 0])]), 'Player34')).toBe(
      'otherPack',
    )
  })

  // 2026-12-10: an Orb shown apart as another pack's still read "direção 163° fora do ponto do drop"
  it('a CC on another pack carries no direction note: it was aimed at that pack', () => {
    const [foe2, foe3] = ['Foe2', 'Foe3'].map((n) => player(n, false, null)) as [Player, Player]
    const orb = player('Player54', true, 'cc', [-1, -1, 1], '2H_HAMMER')
    const w = world([tank, pierce, orb, foe2, foe3], {
      casts: [
        hitCast(tank, enemy, DROP + 300, 1),
        hitCast(pierce, enemy, DROP + 500, 2),
        ...[foe2, foe3].map((f) => hitCast(orb, f, DROP + 5300, 29)),
      ],
      // cast from 25 m east of the point, away from it
      positions: new Map([['Player54', [{ t: DROP + 5000, position: [25, 0] }]]]),
    })
    const a = judge(w, [
      action(tank, DROP, DROP + 300, 'GROUNDBREAKER2', [0, 0]),
      action(pierce, DROP + 200, DROP + 500, 'CURSEULTIMATE', [1, 0]),
      action(orb, DROP + 5000, DROP + 5300, 'CURSE_CONE', [35, 0]),
    ])
    const row = a.results.find((r) => r.player.name === 'Player54')
    expect(row?.status).toBe('otherPack')
    expect(row?.wrongDirection).toBe(false)
    expect(row?.issues).toEqual(['caiu 5.00s depois do primeiro CC, em 2 inimigos fora do drop (Foe2, Foe3)'])
  })

  // 2026-12-10: an Avalanche 4,6 s in, 27 m from the drop's first point, on 1 enemy of the drop and 1 more, read "outro
  // pack" (naming only the other one) while a Leap of the drop at the same place and moment read "atrasado"
  it("half of its enemies the drop's: late when the drop was there at that moment, another pack when it was not", () => {
    const [foe2, foe4] = ['Foe2', 'Foe4'].map((n) => player(n, false, null)) as [Player, Player]
    const [cone, leap] = ['Player52', 'Player53'].map((n) => player(n, true, 'cc', [-1, -1, 1], '2H_HAMMER')) as [Player, Player]
    const w = world([tank, pierce, cone, leap, foe2, foe4], {
      casts: [
        hitCast(tank, enemy, DROP + 300, 1),
        hitCast(pierce, enemy, DROP + 500, 2),
        hitCast(pierce, foe4, DROP + 500, 2),
        // the cone on 1 enemy of the drop and 1 more; the leap, a second after it, on the drop's enemies where it then was
        hitCast(cone, enemy, DROP + 4600, 29),
        hitCast(cone, foe2, DROP + 4700, 29),
        hitCast(leap, foe4, DROP + 5600, 1),
      ],
    })
    const drop = [action(tank, DROP, DROP + 300, 'GROUNDBREAKER2', [0, 0]), action(pierce, DROP + 200, DROP + 500, 'CURSEULTIMATE', [1, 0])]
    // a cone cast at 26 m whose middle (the aim, no caster position here) is 26 m off the point
    const coneUse = action(cone, DROP + 4400, DROP + 4600, 'CURSE_CONE', [26, 0])
    const leapUse = action(leap, DROP + 5300, DROP + 5600, 'GROUNDBREAKER2', [27, 2])
    const a = judge(w, [...drop, coneUse, leapUse])
    expect(statusOf(a, 'Player52')).toBe('late')
    expect(statusOf(a, 'Player53')).toBe('late')
    // nothing of the drop there at that moment: another pack, the drop's enemy named
    const alone = judge(w, [...drop, coneUse])
    expect(statusOf(alone, 'Player52')).toBe('otherPack')
    expect(alone.results.find((r) => r.player.name === 'Player52')?.issues[0]).toBe(
      'caiu 4.30s depois do primeiro CC, em 1 inimigo fora do drop (Foe2) e 1 do drop (Foe1)',
    )
  })
})

describe("the drop's anchor", () => {
  // a CC on 2 enemies of another pack (20 m off the point, nobody else of the drop hit them), 1,1 s before the Orb that
  // opened the bulk on the pack: the Orb opens the drop and the Black Hole inside it chained it
  it('the first CC on the pack the drop fell on, never a CC landing on another pack first', () => {
    const [curse, orb, hole] = ['Player36', 'Player37', 'Player38'].map((n) => player(n, true, 'cc', [-1, -1, 1], '2H_HAMMER')) as [
      Player,
      Player,
      Player,
    ]
    const bombs = ['Player39', 'Player40', 'Player41', 'Player42'].map((n) => player(n, true, 'burst', [-1, -1, 3], 'B'))
    const landing = [1600, 1700, 2400, 2500]
    const bulk = bombs.map((b, i) => action(b, DROP + 1300 + i * 100, DROP + (landing[i] as number), 'FIRE_METEOR', [i % 2, 1]))
    const actions = [
      action(curse, DROP, DROP + 300, 'FIRE_METEOR', [25, 0]),
      action(orb, DROP + 1000, DROP + 1400, 'GROUNDBREAKER2', [0, 0]),
      action(hole, DROP + 1800, DROP + 2200, 'GROUNDBREAKER2', [1, 1]),
      ...bulk,
    ]
    const [foe2, foe3] = ['Foe2', 'Foe3'].map((n) => player(n, false, null)) as [Player, Player]
    // the curse hit 2 enemies the rest of the drop never touched; the pack's CCs and bombs hit Foe1
    const onPack = [orb, hole, ...bombs].map((p) => hitCast(p, enemy, DROP + 1400, p === orb || p === hole ? 1 : 3))
    const w = world([curse, orb, hole, ...bombs, foe2, foe3], {
      casts: [hitCast(curse, foe2, DROP + 300, 3), hitCast(curse, foe3, DROP + 300, 3), ...onPack],
    })
    const a = judge(w, actions)
    expect(a.anchor).toBe(DROP + 1400)
    expect(statusOf(a, 'Player37')).toBe('anchor')
    expect(a.results.find((r) => r.player.name === 'Player38')?.issues[0]).toBe('encadeou o CC: caiu enquanto o de Player37 ainda segurava')
    for (const b of bombs) expect(statusOf(a, b.name)).toBe('ok')
    // the CC on the pack landed after the bulk began: the far one stays the anchor
    const later = [actions[0] as MajorAction, ...bulk, action(orb, DROP + 2600, DROP + 3000, 'GROUNDBREAKER2', [0, 0])]
    expect(judge(w, later).anchor).toBe(DROP + 300)
  })

  // 2026-12-10: a curse cone (cast in a direction, its area's middle 21,6 m off the point) on the drop's central target
  // and one more, 1,14 s before the Orb: the Orb became the anchor and its "fora de sincronia 1,14 s" was lost, a Black
  // Hole 1,95 s in read "encadeou" and the drop 5/6 instead of 4/8
  it("one rule for the pack: a CC on the drop's targets opens the drop, wherever its area's middle was", () => {
    const [cone, orb, hole] = ['Player43', 'Player44', 'Player45'].map((n) => player(n, true, 'cc', [-1, -1, 1], '2H_HAMMER')) as [
      Player,
      Player,
      Player,
    ]
    const foe2 = player('Foe2', false, null)
    // the bulk opens with the Orb (8 landings from it, 6 from the cone)
    const bombs = ['Player46', 'Player47', 'Player48', 'Player49', 'Player50', 'Player51'].map((n) =>
      player(n, true, 'burst', [-1, -1, 3], 'B'),
    )
    const actions = [
      action(cone, DROP, DROP + 300, 'CURSE_CONE', [22, 0]),
      action(orb, DROP + 1000, DROP + 1440, 'GROUNDBREAKER2', [0, 0]),
      action(hole, DROP + 1800, DROP + 2250, 'GROUNDBREAKER2', [1, 1]),
      ...bombs.map((b, i) => action(b, DROP + 1300 + i * 100, DROP + 1600 + i * 300, 'FIRE_METEOR', [i % 2, 1])),
    ]
    const w = world([cone, orb, hole, ...bombs, foe2], {
      casts: [
        hitCast(cone, enemy, DROP + 300, 29),
        hitCast(cone, foe2, DROP + 600, 29),
        ...[orb, hole].map((p) => hitCast(p, enemy, DROP + 1440, 1)),
        ...bombs.map((b) => hitCast(b, enemy, DROP + 1600, 3)),
        // an Arrow Rain of the drop on the cone's other enemy too
        hitCast(bombs[0] as Player, foe2, DROP + 1700, 3),
      ],
    })
    const a = judge(w, actions)
    expect(a.anchor).toBe(DROP + 300)
    expect(statusOf(a, 'Player43')).toBe('anchor')
    // the cone's root (0,6 s) on its second enemy held until +1,2 s: the Orb 240 ms after it chained it (2026-12-18)
    expect(statusOf(a, 'Player44')).toBe('anchor')
    expect(a.results.find((r) => r.player.name === 'Player44')?.issues[0]).toBe('encadeou o CC: caiu enquanto o de Player43 ainda segurava')
    expect(a.results.find((r) => r.player.name === 'Player45')?.issues[0]).toBe('encadeou o CC: caiu enquanto o de Player44 ainda segurava')
  })
})

describe('a miss only where a recorder could see it', () => {
  it('aimed far from every recorder: the hit was not seen, not "used it and missed"', () => {
    const rec = { ...player('Rec2', true, null), recorder: 0 }
    const far = player('PlayerL', true, 'burst', [-1, -1, 3], 'B')
    const near = player('PlayerM', true, 'burst', [-1, -1, 3], 'B')
    const w = world([tank, rec, far, near], { positions: new Map([['Rec2', [{ t: DROP, position: [0, 0] }]]]) })
    const actions = [
      action(tank, DROP, DROP + 300, 'GROUNDBREAKER2', [5, 0]),
      action(far, DROP + 400, null, 'FIRE_METEOR', [90, 0]),
      action(near, DROP + 400, null, 'FIRE_METEOR', [12, 0]),
    ]
    const a = judge(w, actions)
    expect(statusOf(a, 'PlayerL')).toBe('unseenHit')
    expect(statusOf(a, 'PlayerM')).toBe('missed')
  })

  // 2026-12-20 audit: a slam 109 m from the drop's point read "não acertou ninguém" in it
  it('cast far from the drop, in a recorder\'s view: somewhere else, not "used it and missed" here', () => {
    const rec = { ...player('Rec3', true, null), recorder: 0 }
    const away = player('PlayerN', true, 'burst', [-1, -1, 3], 'B')
    const w = world([tank, rec, away], { positions: new Map([['Rec3', [{ t: DROP, position: [110, 0] }]]]) })
    const a = judge(w, [action(tank, DROP, DROP + 300, 'GROUNDBREAKER2', [5, 0]), action(away, DROP + 400, null, 'FIRE_METEOR', [109, 0])])
    expect(statusOf(a, 'PlayerN')).toBe('elsewhere')
  })
})

describe('a player with several defensive jobs', () => {
  // 2026-12-10: "não reagiu ao engage inimigo" on a Judicator armor whose wearer froze the same engage with the staff
  it('reacted with one: the job not used never says "did not react to the engage"', () => {
    const { defense } = parseComp({
      attack: { anchorRole: 'cc', roles: [] },
      defense: {
        roles: [
          { id: 'staff', label: 'Staff', match: { weapons: ['2H_DUALMACE_AVALON'] }, drop: { slots: ['E'] }, windowMs: [-1500, 1000] },
          { id: 'armor', label: 'Armor', match: { weapons: ['2H_DUALMACE_AVALON'] }, drop: { slots: ['Q'] }, windowMs: [-1500, 1000] },
        ],
      },
    })
    const both: Player = { ...player('Player48', true, null, [20, -1, 14], '2H_DUALMACE_AVALON'), defenseRoles: defense.roles }
    const start = DROP
    const theirs = { side: 'theirs', start, end: start + 4000, actions: [] } as unknown as Burst
    const engagement = {
      start,
      end: start + 4000,
      phases: [{ kind: 'defense', start, end: start + 4000, ours: null, theirs, call: null, wave: 1 }],
    } as unknown as Engagement
    const hurt = {
      t: start + 100,
      change: -800,
      spellInfo: gd.spell(4),
      causerEntity: { kind: 'player', player: enemy },
      targetEntity: { kind: 'player', player: both },
    } as unknown as World['hits'][number]
    // an ally beside them died in it: real harm near them, a group defensive was due (Marcos, 2026-12-21)
    const fallen = player('Player49', true, null)
    const reacted = (casts: Cast[]) =>
      world([both, fallen], {
        hits: [hurt],
        marks: [{ t: start + 1500, type: 'death', victim: { kind: 'player', player: fallen }, victimName: 'Player49' }] as never,
        positions: new Map([
          ['Player48', [{ t: start, position: [0, 0] }]],
          ['Player49', [{ t: start + 1500, position: [3, 0] }]],
        ]),
        spellsByPlayer: new Map([['Player48', casts]]),
      })
    const notUsed = (w: World) => evaluateEngagement(engagement, w, gd, comp)[0]?.defense?.results.find((r) => r.role.id === 'armor')
    const other = notUsed(reacted([spellCast(both, start + 200, 14)]))
    expect(other?.status).toBe('notUsed')
    expect(other?.issues[0]).toMatch(/^não usou /)
    // reacted with nothing: it says so
    expect(notUsed(reacted([]))?.issues[0]).toMatch(/^não reagiu ao engage inimigo · não usou /)
  })
})

describe('when a defense reacted', () => {
  // 2026-12-10: a Time Freeze cast 2,66 s before the engage, its effect on the divers 2,14 s before (window from
  // -2,5 s), read "reagiu 2,66 s antes do engage": early
  it('by when its effect landed, when its cast was just before the window', () => {
    const { defense } = parseComp({
      attack: { anchorRole: 'cc', roles: [] },
      defense: {
        roles: [{ id: 'freeze', label: 'Freeze', match: { weapons: ['2H_ARCANESTAFF'] }, drop: { slots: ['E'] }, windowMs: [-2500, 1500] }],
      },
    })
    const freezer: Player = { ...player('Player58', true, null, [-1, -1, 20], '2H_ARCANESTAFF'), defenseRoles: defense.roles }
    const mate: Player = player('Player59', true, null)
    const start = DROP
    // the enemy dives in (their engage's diver): the freeze on them was this defense's
    const theirs = {
      side: 'theirs',
      start,
      end: start + 4000,
      actions: [{ player: enemy, castT: start, spell: gd.spell(4)?.name ?? 'X', effects: [], targets: new Set() }],
    } as unknown as Burst
    const engagement = {
      start,
      end: start + 4000,
      phases: [{ kind: 'defense', start, end: start + 4000, ours: null, theirs, call: null, wave: 1 }],
    } as unknown as Engagement
    const hurt = {
      t: start + 100,
      change: -800,
      spellInfo: gd.spell(4),
      causerEntity: { kind: 'player', player: enemy },
      targetEntity: { kind: 'player', player: freezer },
    } as unknown as World['hits'][number]
    const judged = (effectAt: number, harm = true) => {
      const w = world([freezer, mate], {
        hits: [hurt],
        casts: [hitCast(freezer, enemy, effectAt, 20)],
        // one of ours down next to them: the engage asked for the freeze
        marks: (harm
          ? [{ t: start + 500, type: 'death', victim: { kind: 'player', player: mate }, victimName: 'Player59', by: null, byName: '' }]
          : []) as never,
        positions: new Map([
          ['Player58', [{ t: start, position: [0, 0] }]],
          ['Player59', [{ t: start + 500, position: [2, 0] }]],
        ]),
        spellsByPlayer: new Map([['Player58', [spellCast(freezer, start - 2660, 20)]]]),
      })
      return evaluateEngagement(engagement, w, gd, comp)[0]?.defense?.results.find((r) => r.role.id === 'freeze')
    }
    const onTime = judged(start - 2140)
    expect(onTime?.status).toBe('ok')
    expect(onTime?.offsetMs).toBe(-2140)
    // its effect before the window too (past the 100 ms edge slack): early, from its cast
    expect(judged(start - 2700)?.status).toBe('early')
    // an engage that asked for nothing (no one of ours down, no health seen low): spent before it, never early (2026-12-22
    // audit A-22-3)
    const spent = judged(start - 2700, false)
    expect(spent?.status).toBe('cooldown')
    expect(spent?.issues[0]).toMatch(/antes do engage, que não pedia a defensiva: estava em recarga$/)
  })
})

describe('a weapon swapped mid-fight', () => {
  it("the old weapon's defense is not asked after the swap", () => {
    const p: Player = {
      ...player('PlayerN', true, null, [], '2H_DUALMACE_AVALON'),
      defenseRoles: comp.defense.roles,
      gearLog: [
        { t: 0, equipment: [3] },
        { t: 175_900, equipment: [2] },
      ],
    }
    expect(armedAt(p, 100_000, comp, gd)).toBe(p)
    const later = armedAt(p, 180_000, comp, gd)
    expect(later.defenseRoles).toEqual([])
    expect(later.attackRole?.id).toBe('cc')
  })
})

describe('CC seconds', () => {
  it('once per use on a target: the longest variant, not the sum (nor the skill and its effect twice)', () => {
    const mace = player('PlayerO', true, null, [-1, 11, 13])
    const count = ccHolds(gd)
    const total = [hitCast(mace, enemy, 1000, 12), hitCast(mace, enemy, 1100, 12), hitCast(mace, enemy, 30_000, 12)]
      .map((c) => count(c, mace)?.seconds ?? 0)
      .reduce((a, b) => a + b, 0)
    expect(total).toBeCloseTo(10.22)
  })
})

describe('who downed someone', () => {
  it('the victim named as their own killer (a guard, a bleed) and a mob are nobody of ours', () => {
    const at = (tick: number) => ({ ts: tick + 1000, tick })
    const events = [
      { ...at(100), type: 'character', objectId: 5, guid: null, name: 'Player10', guild: 'OURS', alliance: '', equipment: [], loadout: [] },
      { ...at(200), type: 'knockdown', victim: 5, by: 99, byName: '@MOB_MOB_CASTLE_BASIC_GUARD_ARCHER' },
      {
        ...at(300),
        type: 'death',
        victim: 5,
        victimName: 'Player10',
        victimGuild: 'OURS',
        killer: 5,
        killerName: 'Player10',
        killerGuild: 'OURS',
      },
    ] as AlbionEvent[]
    const segment = {
      meta: {
        format: 'ang-segment',
        version: 1,
        recorder: { name: 'Rec3', guid: null, objectId: 1 },
        appVersion: 'test',
        gameDataVersion: 'test',
        server: 'srv',
        cluster: '0309',
        start: 1000,
        end: 9000,
        clock: { offset: 1000, samples: 1, jitter: 0 },
        stats: { messages: 0, events: 3, anomalies: {}, retransmissions: 0, fragmentsDropped: 0, decodeErrors: 0 },
      },
      events,
      raw: [],
    } as RecordingSegment
    const w = buildWorld(mergeSegments([segment])[0] as never, gd, parseComp({ guilds: ['OURS'], attack: { anchorRole: 'x', roles: [] } }))
    expect(w.marks.map((m) => [m.type, m.by, m.byName])).toEqual([
      ['knockdown', null, MOB_KILLER],
      ['death', null, NO_PLAYER_KILLER],
    ])
  })
})

describe('a long-recast defensive held for the engage that matters', () => {
  const arcane = player('PlayerF', true, null)
  const freeze = comp.defense.roles[0] as NonNullable<(typeof comp.defense.roles)[number]>
  const row = (status: string, castT: number | null) => ({
    player: arcane,
    role: freeze,
    status,
    castT,
    offsetMs: null as number | null,
    spell: null,
    issues: ['não reagiu'],
    cooldown: { recastMs: 72_000 },
  })
  /** An engage from enemyStart to end, with the damage it did and whether one of ours fell in it. */
  const defense = (enemyStart: number, damageTaken: number, r: ReturnType<typeof row>, end = enemyStart + 5000, fell = false) =>
    ({
      phase: { theirs: { start: enemyStart, end } },
      attack: null,
      defense: { enemyStart, damageTaken, results: [r], survival: fell ? [{ fall: { t: enemyStart + 1000 } }] : [] },
    }) as unknown as PhaseEvaluation
  const result = (ev: PhaseEvaluation) => ev.defense?.results[0]

  // 2026-12-10: "did not use" the 72 s Time Freeze on two pokes, then used on the engage of 23 that followed
  it('not used on a small engage and used on a bigger one before it was back: held, not a fault', () => {
    const small = defense(0, 2_000, row('notUsed', null))
    heldForBigger([small, defense(20_000, 30_000, row('ok', 20_500))])
    expect(result(small)?.status).toBe('calm')
    // the next one was no bigger: still not used
    const poke = defense(0, 2_000, row('notUsed', null))
    heldForBigger([poke, defense(20_000, 1_000, row('ok', 20_500))])
    expect(result(poke)?.status).toBe('notUsed')
  })

  // 2026-12-10: "segurou para um engage maior: usou 39 s depois" for a freeze used 9 s later in our drop (the 39 s were
  // the engage where it was used again)
  it('"used it N s later" is its next use, wherever it was: our drop says so', () => {
    const small = defense(0, 2_000, row('notUsed', null))
    heldForBigger([small, defense(20_000, 30_000, row('ok', 20_500))], () => ({ t: 9_000, inOurDrop: true }))
    expect(result(small)?.status).toBe('calm')
    expect(result(small)?.issues[0]).toBe('segurou para o nosso drop: usou 9 s depois')
  })

  // 2026-12-10: "held" on an engage of 7,5k for one of 8,1k; and on an engage where one of ours died
  it('held only on an engage much smaller than the other, where none of ours fell', () => {
    const close = defense(0, 7_500, row('notUsed', null))
    heldForBigger([close, defense(20_000, 8_100, row('ok', 20_500))])
    expect(result(close)?.status).toBe('notUsed')
    const deadly = defense(0, 2_000, row('notUsed', null), 5000, true)
    heldForBigger([deadly, defense(20_000, 30_000, row('ok', 20_500))])
    expect(result(deadly)?.status).toBe('notUsed')
  })

  // 2026-12-10: a freeze 8,2 s into an engage of 12,2 s read "held for a bigger one" there and "early 3,98 s" on
  // the next one, 12 s later
  it('used while the engage was still on: late there, and never counted again on the next one', () => {
    const first = defense(0, 38_000, row('notUsed', null), 12_200)
    const next = defense(12_180, 41_000, { ...row('early', 8_200), offsetMs: -3_980 })
    // its use is read by the late gate (evaluateDefense sets one on every not-used row): late here
    const gate = (status: string) => (t: number, spell: string | null) =>
      ({
        ...row(status, t),
        offsetMs: t,
        spell,
        issues: [`reagiu ${(t / 1000).toFixed(2)}s depois do engage (janela -1500…1000ms)`],
      }) as never
    setLateGate(result(first) as never, gate('late'))
    heldForBigger([first, next])
    expect(result(first)).toMatchObject({ status: 'late', castT: 8_200, offsetMs: 8_200 })
    expect(result(first)?.issues[0]).toBe('reagiu 8.20s depois do engage (janela -1500…1000ms)')
    expect(result(next)).toMatchObject({ status: 'cooldown', castT: null })
    expect(result(next)?.issues[0]).toBe('usou 3.98s antes, ainda no engage anterior')
    // the gate says otherwise (no position seen, readiness unsure): never "late" by heldForBigger itself
    const unsure = defense(0, 38_000, row('notUsed', null), 12_200)
    setLateGate(result(unsure) as never, gate('usedLater'))
    heldForBigger([unsure, defense(12_180, 41_000, { ...row('early', 8_200), offsetMs: -3_980 })])
    expect(result(unsure)?.status).toBe('usedLater')
    // on time for the next one (back to back): the next one's, never late here
    const busy = defense(0, 38_000, row('notUsed', null), 12_200)
    const onTime = defense(12_180, 41_000, { ...row('ok', 12_080), offsetMs: -100 })
    heldForBigger([busy, onTime])
    expect(result(busy)?.status).toBe('notUsed')
    expect(result(onTime)?.status).toBe('ok')
  })
})

// 2026-12-15 audit: uses read "usou e errou · acertou só mob", "não usou" or twice, and a defense cut by their CC
describe('a use is judged once, where it was', () => {
  const near = (name: string) => new Map([[name, [{ t: DROP, position: [3, 0] as [number, number] }]]])

  // an Arcane Orb 1,9 s before the drop's first skill silenced 8 enemies (and a mob): "acertou só mob"
  it('an E just before the drop that hit enemies is a use of it, never "missed" nor "only a mob"', () => {
    const p = player('Player100', true, 'burst', [-1, -1, 3], 'B')
    const onMob = {
      t: DROP - 1300,
      change: -300,
      spellInfo: gd.spell(3),
      causerEntity: { kind: 'player', player: p },
      targetEntity: { kind: 'mob', mobType: 1 },
    }
    const w = world([tank, p], {
      hits: [onMob] as never,
      casts: [hitCast(p, enemy, DROP - 1400, 3)],
      spellsByPlayer: new Map([['Player100', [spellCast(p, DROP - 1500, 3)]]]),
      positions: near('Player100'),
    })
    const r = judge(w, [action(tank, DROP, DROP + 300, 'GROUNDBREAKER2', [5, 0])]).results.find((x) => x.player.name === 'Player100')
    expect(r?.status).not.toBe('missed')
    expect(r?.effectT).toBe(DROP - 1400)
    expect(r?.issues.join(' ')).not.toMatch(/só mob|nenhum inimigo/)
  })

  // a wave opened by another group, our CC 11,7 s in and an E 1,5 s after it (13,2 s in): "não usou"
  it('measured from the drop anchor too: an E after a late anchor is no "did not use"', () => {
    const p = player('Player101', true, 'burst', [-1, -1, 3], 'B')
    const other = player('Player102', true, null, [-1, -1, 3], 'B')
    const w = world([tank, p], {
      spellsByPlayer: new Map([['Player101', [spellCast(p, DROP + 13_200, 3)]]]),
      positions: near('Player101'),
    })
    const a = judge(
      w,
      [action(other, DROP, DROP + 200, 'FIRE_METEOR', [5, 0]), action(tank, DROP + 11_500, DROP + 11_700, 'GROUNDBREAKER2', [5, 0])],
      DROP + 13_500,
    )
    expect(statusOf(a, 'Player101')).not.toBe('notUsed')
    expect(statusOf(a, 'Player101')).not.toBe('unplaced')
  })

  // the same Orb read "atrasado" in one wave and "acertou só mob" in the next one, overlapping it
  it('a use of a neighbour wave is judged there, never again in this one', () => {
    const p = player('Player103', true, 'burst', [-1, -1, 3], 'B')
    const w = world([tank, p], {
      spellsByPlayer: new Map([['Player103', [spellCast(p, DROP + 7000, 3)]]]),
      positions: near('Player103'),
    })
    const first = {
      side: 'ours',
      start: DROP - 2000,
      end: DROP + 7500,
      actions: [
        action(tank, DROP - 2000, DROP - 1800, 'GROUNDBREAKER2', [5, 0]),
        action(p, DROP + 7000, DROP + 7300, 'FIRE_METEOR', [5, 0]),
      ],
    }
    const second = {
      side: 'ours',
      start: DROP + 7200,
      end: DROP + 12_000,
      actions: [action(tank, DROP + 8800, DROP + 9000, 'GROUNDBREAKER2', [5, 0])],
    }
    const engagement = {
      start: DROP - 2000,
      end: DROP + 12_000,
      phases: [first, second].map((b, i) => ({
        kind: 'attack',
        start: b.start,
        end: b.end,
        ours: b,
        theirs: null,
        call: true,
        wave: i + 1,
      })),
    } as unknown as Engagement
    const [a1, a2] = evaluateEngagement(engagement, w, gd, comp).map((ev) => ev.attack)
    expect(a1?.results.filter((r) => r.player.name === 'Player103')).toHaveLength(1)
    expect(a2?.results.filter((r) => r.player.name === 'Player103')).toHaveLength(0)
  })
})

describe('a defense started and cut', () => {
  const started = (p: Player, t: number, spell: number) => ({ ...spellCast(p, t, spell), kind: 'start', seq: null }) as unknown as Cast
  const oath = comp.defense.roles[0] as NonNullable<(typeof comp.defense.roles)[number]>
  const judged = (startAt: number) => {
    const p: Player = { ...player('Player104', true, null, [-1, -1, 14], '2H_DUALMACE_AVALON'), defenseRoles: [oath] }
    const theirs = { side: 'theirs', start: DROP, end: DROP + 15_000, actions: [] } as unknown as Burst
    const engagement = {
      start: DROP,
      end: DROP + 15_000,
      phases: [{ kind: 'defense', start: DROP, end: DROP + 15_000, ours: null, theirs, call: null, wave: 1 }],
    } as unknown as Engagement
    const hurt = {
      t: DROP + 100,
      change: -800,
      spellInfo: gd.spell(4),
      causerEntity: { kind: 'player', player: enemy },
      targetEntity: { kind: 'player', player: p },
    } as unknown as World['hits'][number]
    // their stun on them right after they started it, and something of theirs seen after (they were in sight)
    const w = world([p], {
      hits: [hurt],
      casts: [started(p, startAt, 14), hitCast(enemy, p, startAt + 300, 1), hitCast(p, enemy, startAt + 2000, 4)],
      positions: new Map([['Player104', [{ t: DROP, position: [0, 0] }]]]),
    })
    return evaluateEngagement(engagement, w, gd, comp)[0]?.defense?.results.find((r) => r.player.name === 'Player104')
  }

  // a Guard Rune started 0,8 s into the engage and silenced: "não reagiu ao engage inimigo"
  it('started on the engage and cut by their CC: they reacted, never "did not use"', () => {
    const r = judged(DROP + 800)
    expect(r?.status).toBe('interrupted')
    expect(r?.issues[0]).toMatch(/^começou .+ e o cast foi cortado por /)
  })

  // started 11,8 s in and cut: never "não usou"; with no harm seen near them before it (no one of ours down, no one under
  // 70%), its later use says when, no blame (albion-expert, 2026-12-21: most "reagiu Ns depois" past 4 s answered
  // something later)
  it('started late in the engage and cut: used later, never "did not use"', () => {
    const r = judged(DROP + 11_800)
    expect(r?.status).toBe('usedLater')
    expect(r?.issues[0]).toMatch(/^usou 11\.80s depois do engage · começou .+ e o cast foi cortado/)
  })
})

// a recorder's cleanse on an ally, its key press and its hit with no CastSpell: "não usou"
describe("a recorder's own use with its CastSpell lost", () => {
  it('its key press and its hit right after are the use', () => {
    const at = (tick: number) => ({ ts: tick + 1000, tick })
    const events = [
      { ...at(100), type: 'character', objectId: 1, guid: null, name: 'Rec7', guild: 'OURS', alliance: '', equipment: [], loadout: [] },
      {
        ...at(100),
        type: 'character',
        objectId: 5,
        guid: null,
        name: 'Player105',
        guild: 'OURS',
        alliance: '',
        equipment: [],
        loadout: [],
      },
      { ...at(4000), type: 'selfCast', slot: 1, spell: 14, aim: null, targetObject: null },
      { ...at(4300), type: 'cast', kind: 'hit', caster: 1, spell: 14, seq: null, target: null, targetObject: 5 },
      { ...at(4300), type: 'cast', kind: 'hit', caster: 1, spell: 21, seq: null, target: null, targetObject: 5 },
      // a press with no hit after it: nothing seen, no use made up
      { ...at(9000), type: 'selfCast', slot: 1, spell: 14, aim: null, targetObject: null },
    ] as AlbionEvent[]
    const segment = {
      meta: {
        format: 'ang-segment',
        version: 1,
        recorder: { name: 'Rec7', guid: null, objectId: 1 },
        appVersion: 'test',
        gameDataVersion: 'test',
        server: 'srv',
        cluster: '0309',
        start: 1000,
        end: 12_000,
        clock: { offset: 1000, samples: 1, jitter: 0 },
        stats: { messages: 0, events: events.length, anomalies: {}, retransmissions: 0, fragmentsDropped: 0, decodeErrors: 0 },
      },
      events,
      raw: [],
    } as RecordingSegment
    const w = buildWorld(mergeSegments([segment])[0] as never, gd, parseComp({ guilds: ['OURS'], attack: { anchorRole: 'x', roles: [] } }))
    const uses = (w.spellsByPlayer.get('Rec7') ?? []).map((c) => [c.t, c.spellInfo?.name])
    expect(uses).toEqual([[4000, 'CLEANSESPEED2']])
  })
})

// review of the 2026-12-15 fixes: what a use outside the drop's actions counts as, and a cast cancelled with no CC
describe('a use outside the drop actions, judged by where it fell', () => {
  const near = (name: string) => new Map([[name, [{ t: DROP, position: [3, 0] as [number, number] }]]])
  const foe2 = player('Foe2', false, null)

  it('on enemies of another pack only: apart from the grade, never "ok"', () => {
    const p = player('Player106', true, 'burst', [-1, -1, 3], 'B')
    const w = world([tank, p, foe2], {
      casts: [hitCast(p, foe2, DROP - 1400, 3), hitCast(tank, enemy, DROP + 300, 1)],
      spellsByPlayer: new Map([['Player106', [spellCast(p, DROP - 1500, 3)]]]),
      positions: near('Player106'),
    })
    const a = judge(w, [action(tank, DROP, DROP + 300, 'GROUNDBREAKER2', [5, 0])])
    expect(statusOf(a, 'Player106')).toBe('otherPack')
    expect(a.results.find((r) => r.player.name === 'Player106')?.issues[0]).toMatch(/acertou 1 inimigo fora do drop \(Foe2\)$/)
  })

  it('a second use of theirs in this wave still counts here when the first was the neighbour wave', () => {
    const p = player('Player107', true, 'burst', [-1, -1, 3], 'B')
    const w = world([tank, p], {
      spellsByPlayer: new Map([['Player107', [spellCast(p, DROP + 7000, 3), spellCast(p, DROP + 9500, 3)]]]),
      positions: near('Player107'),
    })
    const first = {
      side: 'ours',
      start: DROP - 2000,
      end: DROP + 7500,
      actions: [
        action(tank, DROP - 2000, DROP - 1800, 'GROUNDBREAKER2', [5, 0]),
        action(p, DROP + 7000, DROP + 7300, 'FIRE_METEOR', [5, 0]),
      ],
    }
    const second = {
      side: 'ours',
      start: DROP + 7200,
      end: DROP + 12_000,
      actions: [action(tank, DROP + 8800, DROP + 9000, 'GROUNDBREAKER2', [5, 0])],
    }
    const engagement = {
      start: DROP - 2000,
      end: DROP + 12_000,
      phases: [first, second].map((b, i) => ({
        kind: 'attack',
        start: b.start,
        end: b.end,
        ours: b,
        theirs: null,
        call: true,
        wave: i + 1,
      })),
    } as unknown as Engagement
    const [, a2] = evaluateEngagement(engagement, w, gd, comp).map((ev) => ev.attack)
    expect(a2?.results.find((r) => r.player.name === 'Player107')?.castT).toBe(DROP + 9500)
  })
})

describe('a drop skill cancelled with no CC seen on them', () => {
  // Marcos 2026-12-15: a cancel with no CC seen is not used, said as a cancel (never "cut")
  it('is not used', () => {
    const p = player('Player109', true, 'burst', [-1, -1, 3], 'B')
    const started = { ...spellCast(p, DROP + 200, 3), kind: 'start', seq: null } as unknown as Cast
    const w = world([tank, p], {
      casts: [started, hitCast(p, enemy, DROP + 900, 4)],
      positions: new Map([['Player109', [{ t: DROP, position: [3, 0] as [number, number] }]]]),
    })
    const a = judge(w, [action(tank, DROP, DROP + 300, 'GROUNDBREAKER2', [5, 0])])
    expect(statusOf(a, 'Player109')).toBe('notUsed')
    expect(a.results.find((r) => r.player.name === 'Player109')?.issues[0]).toMatch(/^começou .+ e cancelou \(nenhum CC visto nele\)$/)
  })
})

describe('a defense cancelled with no CC seen on them', () => {
  // Marcos 2026-12-15: a cancel with no CC seen is not used
  it('is not used (the skill was ready: they started it), and says it was cancelled, never "cut"', () => {
    const oath = comp.defense.roles[0] as NonNullable<(typeof comp.defense.roles)[number]>
    const p: Player = { ...player('Player108', true, null, [-1, -1, 14], '2H_DUALMACE_AVALON'), defenseRoles: [oath] }
    const theirs = { side: 'theirs', start: DROP, end: DROP + 4000, actions: [] } as unknown as Burst
    const engagement = {
      start: DROP,
      end: DROP + 4000,
      phases: [{ kind: 'defense', start: DROP, end: DROP + 4000, ours: null, theirs, call: null, wave: 1 }],
    } as unknown as Engagement
    const hurt = {
      t: DROP + 100,
      change: -800,
      spellInfo: gd.spell(4),
      causerEntity: { kind: 'player', player: enemy },
      targetEntity: { kind: 'player', player: p },
    } as unknown as World['hits'][number]
    const started = { ...spellCast(p, DROP + 500, 14), kind: 'start', seq: null } as unknown as Cast
    // an ally beside them died in it: real harm near them, a group defensive was due (Marcos, 2026-12-21)
    const fallen = player('Player109', true, null)
    const w = world([p, fallen], {
      hits: [hurt],
      casts: [started, hitCast(p, enemy, DROP + 2000, 4)],
      marks: [{ t: DROP + 1500, type: 'death', victim: { kind: 'player', player: fallen }, victimName: 'Player109' }] as never,
      positions: new Map([
        ['Player108', [{ t: DROP, position: [0, 0] }]],
        ['Player109', [{ t: DROP + 1500, position: [3, 0] }]],
      ]),
    })
    const r = evaluateEngagement(engagement, w, gd, comp)[0]?.defense?.results.find((x) => x.player.name === 'Player108')
    expect(r?.status).toBe('notUsed')
    expect(r?.issues[0]).toMatch(/^não reagiu ao engage inimigo · começou .+ e cancelou \(nenhum CC visto nele\)$/)
  })
})

// a drop aimed at a point: who was near it is judged
const aimed = () => [action(tank, DROP, DROP + 300, 'GROUNDBREAKER2', [5, 0])]

// 2026-12-16 audit: mounted 0,09 s after the drop opened and riding 14 s read "não usou · dava para chegar"
describe('getting on the mount as the drop opened', () => {
  const near = (name: string) => new Map([[name, [{ t: DROP, position: [3, 0] as [number, number] }]]])

  it('mounted just after it opened and riding through it: "mounted"', () => {
    const rider = player('Player110', true, 'burst', [-1, -1, 3], 'B')
    const w = world([tank, pierce, rider], {
      mounts: new Map([['Player110', [{ t: DROP + 90, mounted: true }]]]),
      positions: near('Player110'),
    })
    expect(statusOf(judge(w, aimed()), 'Player110')).toBe('mounted')
  })

  it('mounted seconds into it: theirs to judge', () => {
    const rider = player('Player111', true, 'burst', [-1, -1, 3], 'B')
    const w = world([tank, pierce, rider], {
      mounts: new Map([['Player111', [{ t: DROP + 3000, mounted: true }]]]),
      positions: near('Player111'),
    })
    expect(statusOf(judge(w, aimed()), 'Player111')).toBe('notUsed')
  })
})

// 2026-12-16 audit: silenced by an Arcane Orb on the drop read "não usou · skill estava pronta"; a recorder's Black Hole
// pressed while silenced (the game refused it) read the same
describe("the enemy's CC on them in the drop", () => {
  const near = (name: string) => new Map([[name, [{ t: DROP, position: [3, 0] as [number, number] }]]])
  const cleanse = (p: Player, t: number) => hitCast(tank, p, t, 21)

  it('silenced through the drop: "under CC", out of the grade', () => {
    const p = player('Player112', true, 'burst', [-1, -1, 3], 'B')
    const w = world([tank, pierce, p], { casts: [hitCast(enemy, p, DROP + 180, 30)], positions: near('Player112') })
    const a = judge(w, aimed(), DROP + 2800)
    expect(statusOf(a, 'Player112')).toBe('controlled')
    expect(a.results.find((r) => r.player.name === 'Player112')?.issues[0]).toBe('estava silenciado por ARCANEORB2_EFFECT de Foe1 no drop')
  })

  it('silenced and cleansed with time left (the drop opened as its first skill landed): "did not use", the silence said', () => {
    const p = player('Player113', true, 'burst', [-1, -1, 3], 'B')
    const w = world([tank, pierce, p], {
      casts: [hitCast(enemy, p, DROP + 200, 30), cleanse(p, DROP + 1200)],
      positions: near('Player113'),
    })
    const a = judge(w, aimed(), DROP + 4000)
    expect(statusOf(a, 'Player113')).toBe('notUsed')
    expect(a.results.find((r) => r.player.name === 'Player113')?.issues[0]).toMatch(
      / · silenciado por ARCANEORB2_EFFECT de Foe1 de -0\.1s a \+0\.9s do drop · /,
    )
  })

  // 2026-12-24 audit A-24-6: their Time Freeze through the group's whole bombing, a lone Orb 4 s on stretched the drop,
  // and the 2,7 s free after the bombing read "não usou ... atordoado"
  it("frozen through the group's drop: under CC, said frozen; time after the bombing asks no lone re-drop", () => {
    const p = player('Player115', true, 'burst', [-1, -1, 3], 'B')
    const late = player('Player116', true, 'burst', [-1, -1, 3], 'B')
    const w = world([tank, pierce, p, late], {
      casts: [hitCast(enemy, p, DROP + 100, 32)],
      positions: new Map([...near('Player115'), ...near('Player116')]),
    })
    const a = judge(w, [...aimed(), action(late, DROP + 4500, DROP + 4600, 'FIRE_METEOR', [5, 0])], DROP + 5000)
    expect(statusOf(a, 'Player115')).toBe('controlled')
    expect(a.results.find((r) => r.player.name === 'Player115')?.issues[0]).toBe('estava congelado por TIME_FREEZE_EFFECT de Foe1 no drop')
  })

  it("a recorder's press the game refused while silenced: they went for it", () => {
    const p = { ...player('Player114', true, 'burst', [-1, -1, 3], 'B'), recorder: 0 }
    const press = { t: DROP + 400, type: 'selfCast', slot: 2, spell: 3, aim: null, targetObject: null }
    const w = world([tank, pierce, p], {
      battle: { events: [], start: 0, end: 80_000, recorders: [], own: new Map([[0, [press]]]) } as unknown as World['battle'],
      casts: [hitCast(enemy, p, DROP + 200, 30), cleanse(p, DROP + 1200)],
      positions: near('Player114'),
    })
    const a = judge(w, aimed())
    expect(statusOf(a, 'Player114')).toBe('interrupted')
    expect(a.results.find((r) => r.player.name === 'Player114')?.issues[0]).toBe(
      'apertou FIRE_METEOR silenciado por ARCANEORB2_EFFECT de Foe1: o jogo recusou',
    )
  })
})

// review 2026-12-16: an alliance front's drop judges only that front; a short drop's short stun excuses no one
describe('review 2026-12-16', () => {
  const near = (...names: string[]) => new Map(names.map((n) => [n, [{ t: DROP, position: [3, 0] as [number, number] }]]))

  it("a front's drop judges only its front: another guild is never asked for its call", () => {
    const opener = { ...tank, guild: 'GuildB' }
    const mine = { ...player('Player120', true, 'burst', [-1, -1, 3], 'B'), guild: 'GuildB' }
    const other = { ...player('Player121', true, 'burst', [-1, -1, 3], 'B'), guild: 'GuildA' }
    const fronts = { of: new Map([['Tank1', 'GuildB']]), guilds: new Set(['GuildA', 'GuildB']), biggest: 'GuildA' }
    const w = world([opener, mine, other], { positions: near('Player120', 'Player121') })
    const actions = [action(opener, DROP, DROP + 300, 'GROUNDBREAKER2', [5, 0])]
    const burst = { side: 'ours', start: DROP, end: DROP + 6000, actions, front: 'GuildB', fronts } as unknown as Burst
    const engagement = {
      start: DROP,
      end: DROP + 6000,
      phases: [{ kind: 'attack', start: DROP, end: DROP + 6000, ours: burst, theirs: null, call: true, wave: 1 }],
    } as unknown as Engagement
    const a = evaluateEngagement(engagement, w, gd, comp)[0]?.attack as NonNullable<PhaseEvaluation['attack']>
    expect(statusOf(a, 'Player120')).toBe('notUsed')
    expect(statusOf(a, 'Player121')).toBeUndefined()
  })

  // 2026-12-24 audit A-24-4: another front's skills, cast first and in numbers 75 m off, pulled the drop's point there:
  // our whole group read "mirou a 70-88 m" and "em outro lugar" in the fight's best drop
  it("a front's drop point is its own front's: another front's casts never pull it", () => {
    const opener = { ...tank, guild: 'GuildB' }
    const rec = { ...player('Rec1', true, null), guild: 'GuildB', recorder: 0 }
    const mine = [0, 1].map((i) => ({ ...player(`Player13${i}`, true, 'burst', [-1, -1, 3], 'B'), guild: 'GuildB' }))
    const others = [0, 1, 2, 3, 4].map((i) => ({ ...player(`Player14${i}`, true, 'burst', [-1, -1, 3], 'B'), guild: 'GuildA' }))
    const fronts = { of: new Map([['Tank1', 'GuildB']]), guilds: new Set(['GuildA', 'GuildB']), biggest: 'GuildA' }
    const w = world([opener, rec, ...mine, ...others], { positions: new Map([['Rec1', [{ t: DROP, position: [5, 0] }]]]) })
    const actions = [
      ...others.map((p, i) => action(p, DROP - 2000 + i * 100, null, 'FIRE_METEOR', [80, 0])),
      action(opener, DROP, DROP + 300, 'GROUNDBREAKER2', [5, 0]),
      ...mine.map((p) => action(p, DROP + 400, null, 'FIRE_METEOR', [6, 0])),
    ]
    const burst = { side: 'ours', start: DROP - 2000, end: DROP + 6000, actions, front: 'GuildB', fronts } as unknown as Burst
    const engagement = {
      start: DROP - 2000,
      end: DROP + 6000,
      phases: [{ kind: 'attack', start: DROP - 2000, end: DROP + 6000, ours: burst, theirs: null, call: true, wave: 1 }],
    } as unknown as Engagement
    const a = evaluateEngagement(engagement, w, gd, comp)[0]?.attack as NonNullable<PhaseEvaluation['attack']>
    for (const p of mine) {
      const r = a.results.find((x) => x.player.name === p.name)
      expect(r?.status).toBe('missed')
      expect(r?.distanceToReference).toBeLessThan(5)
    }
    // their engage opened before our whole drop landed (a counter-drop): the point is still ours
    const early = {
      ...burst,
      start: DROP - 4000,
      actions: [...others.map((p, i) => action(p, DROP - 4000 + i * 100, null, 'FIRE_METEOR', [80, 0])), ...actions.slice(others.length)],
    } as unknown as Burst
    const theirs = { side: 'theirs', start: DROP - 1000, end: DROP + 4000, actions: [] } as unknown as Burst
    const cut = evaluateAttack(early, [opener, rec, ...mine], w, gd, comp, theirs)
    for (const p of mine) expect(cut.results.find((x) => x.player.name === p.name)?.distanceToReference).toBeLessThan(5)
  })

  it('a short drop: a stun over before the time to get in excuses no one ("não usou", the stun said)', () => {
    const p = player('Player122', true, 'burst', [-1, -1, 3], 'B')
    const w = world([tank, pierce, p], { casts: [hitCast(enemy, p, DROP + 100, 31)], positions: near('Player122') })
    const a = judge(w, aimed(), DROP + 500)
    expect(statusOf(a, 'Player122')).toBe('notUsed')
  })
})

// 2026-12-18 audit: a CC focused and killed 1,3 s into the drop read "não usou · dava para chegar"; a CC on the horse
// 78 s through 3 drops read "chegando na luta" each time
describe('could they act in the drop', () => {
  const died = (p: Player, t: number) => ({
    t,
    type: 'death',
    victim: { kind: 'player', player: p },
    victimName: p.name,
    by: null,
    byName: 'Foe1',
  })
  const near = (...ps: Player[]) => new Map(ps.map((p) => [p.name, [{ t: DROP + 300, position: [1, 0] as [number, number] }]]))
  const drop = () => [
    action(tank, DROP, DROP + 300, 'GROUNDBREAKER2', [0, 0]),
    action(pierce, DROP + 200, DROP + 500, 'CURSEULTIMATE', [0, 0]),
  ]

  it('killed before having the time to use it: out of the grade, said; alive long enough: judged, the death said', () => {
    const quick = player('Player60', true, 'burst', [-1, -1, 3], 'B')
    const slow = player('Player61', true, 'burst', [-1, -1, 3], 'B')
    const w = world([tank, pierce, quick, slow], {
      marks: [died(quick, DROP + 1600), died(slow, DROP + 3000)] as World['marks'],
      positions: near(quick, slow),
    })
    const a = judge(w, drop())
    expect(statusOf(a, 'Player60')).toBe('dead')
    expect(a.results.find((r) => r.player.name === 'Player60')?.issues[0]).toBe('morreu +1.3s do drop')
    expect(statusOf(a, 'Player61')).toBe('notUsed')
    expect(a.results.find((r) => r.player.name === 'Player61')?.issues[0]).toMatch(/ · morreu \+2\.7s do drop · /)
  })

  it('on the horse after fighting: says when they got on it, never "chegando na luta"', () => {
    const rode = player('Player62', true, 'burst', [-1, -1, 3], 'B')
    const coming = player('Player63', true, 'burst', [-1, -1, 3], 'B')
    const w = world([tank, pierce, rode, coming], {
      mounts: new Map([
        ['Player62', [{ t: DROP - 10_000, mounted: true }]],
        ['Player63', [{ t: DROP - 10_000, mounted: true }]],
      ]),
      spellsByPlayer: new Map([['Player62', [spellCast(rode, DROP - 15_000, 4)]]]),
      positions: near(rode, coming),
    })
    const a = judge(w, drop())
    expect(statusOf(a, 'Player62')).toBe('mounted')
    expect(a.results.find((r) => r.player.name === 'Player62')?.issues[0]).toBe('estava montado (montou 10s antes, já tinha lutado)')
    expect(a.results.find((r) => r.player.name === 'Player63')?.issues[0]).toBe('estava montado (chegando na luta)')
  })

  // 2026-12-19 audit: a Tower Chariot read "estava montado (chegando na luta)" in 11 drops
  it('on a battle mount, casting its work: fighting with its spells, never "montado", not graded', () => {
    const chariot = player('Player64', true, 'burst', [-1, -1, 3], 'B')
    const w = world([tank, pierce, chariot], {
      mounts: new Map([['Player64', [{ t: DROP - 10_000, mounted: true }]]]),
      battleMountCasts: new Map([
        ['Player64', [{ t: DROP - 2000, spell: 'MOUNTSPELL_CHARIOT_CONSTANTBUFF', mount: 'UNIQUE_MOUNT_TOWER_CHARIOT_SILVER', recast: 3 }]],
      ]),
      positions: near(chariot),
    })
    const a = judge(w, drop())
    expect(statusOf(a, 'Player64')).toBe('battleMount')
    expect(a.results.find((r) => r.player.name === 'Player64')?.issues[0]).toBe(
      'estava na montaria de batalha (as skills são as dela, não as da arma)',
    )
    expect(NOT_GRADED.has('battleMount')).toBe(true)
  })

  // albion-expert, 2026-12-19: bombers diving on our Juggernaut's tornado read "adiantado"; the clap in it was no chain
  it("our battle mount's CC opens the drop and holds them: the bombs on it are on time, the clap in it chained, the rider credited", () => {
    const rider = player('Player65', true, 'burst', [-1, -1, 3], 'B')
    const bomb = player('Player66', true, 'burst', [-1, -1, 3], 'B')
    const tornado = action(rider, DROP, DROP + 300, 'GROUNDBREAKER2')
    const w = world([tank, rider, bomb], {
      mounts: new Map([['Player65', [{ t: DROP - 10_000, mounted: true }]]]),
      battleMountCasts: new Map([['Player65', [{ t: DROP, spell: 'GROUNDBREAKER2', mount: 'UNIQUE_MOUNT_JUGGERNAUT_GOLD', recast: 35 }]]]),
      positions: new Map([[rider.name, [{ t: DROP + 300, position: [1, 0] as [number, number] }]]]),
    })
    const actions = [action(bomb, DROP + 600, DROP + 800, 'FIRE_METEOR'), action(tank, DROP + 1800, DROP + 2000, 'GROUNDBREAKER2')]
    const burst = { side: 'ours', start: DROP, end: DROP + 6000, actions, mountCc: [tornado] } as unknown as Burst
    const engagement = {
      start: DROP,
      end: DROP + 6000,
      phases: [{ kind: 'attack', start: DROP, end: DROP + 6000, ours: burst, theirs: null, call: true, wave: 1 }],
    } as unknown as Engagement
    const a = evaluateEngagement(engagement, w, gd, comp)[0]?.attack as ReturnType<typeof judge>
    expect(a.anchor).toBe(DROP + 300)
    expect(statusOf(a, 'Player66')).toBe('ok')
    expect(a.results.find((r) => r.player.name === 'Tank1')?.issues[0]).toBe('encadeou o CC: caiu enquanto o de Player65 ainda segurava')
    const credited = a.results.find((r) => r.player.name === 'Player65')
    expect(credited?.status).toBe('battleMount')
    expect(credited?.issues).toEqual([`usou ${gd.spellLabel('GROUNDBREAKER2')} da montaria no drop`])
  })
})

// 2026-12-28 audit: the drop judged by what its skills did with the group, never by a proxy (the first E only, a fixed
// 6 m, a share of one's own hits, any hit on a diver)
describe('the drop judged by what its skills did', () => {
  const foe2 = player('Foe2', false, null)
  const foe3 = player('Foe3', false, null)
  const hurt = (p: Player, target: Player, t: number, spell: number) =>
    ({
      t,
      change: -300,
      spellInfo: gd.spell(spell),
      causerEntity: { kind: 'player', player: p },
      targetEntity: { kind: 'player', player: target },
    }) as unknown as World['hits'][number]
  const bombs = [0, 1, 2].map((i) => player(`Player30${i}`, true, 'burst', [-1, -1, 3], 'B'))

  // A-28-3: the tank's E at 0,3 s with one DPS on it, its W root on the same pack at 4,7 s, three DPS pressing on the
  // root 4,7-6,3 s in (timed by their press: dropUseTime) (a drop in two waves: no bulk moves its time)
  it('the core going in on a later CC of the tank that held the pack is on time with it; alone, or with no such CC, late', () => {
    // the root on their W
    const rooter = player('Tank1', true, 'cc', [-1, 11, 1], '2H_HAMMER')
    const tankHits = [hitCast(rooter, enemy, DROP + 300, 1), hitCast(rooter, foe2, DROP + 300, 1)]
    const root = [hitCast(rooter, enemy, DROP + 4700, 12), hitCast(rooter, foe2, DROP + 4750, 12)]
    const lands = [DROP + 5000, DROP + 5500, DROP + 6600]
    const first = player('Player309', true, 'burst', [-1, -1, 3], 'B')
    const actions = (n: number) => [
      action(rooter, DROP, DROP + 300, 'GROUNDBREAKER2'),
      action(first, DROP + 200, DROP + 500, 'FIRE_METEOR'),
      ...bombs.slice(0, n).map((p, i) => action(p, (lands[i] as number) - 300, lands[i] as number, 'FIRE_METEOR')),
    ]
    const hits = [hurt(first, enemy, DROP + 500, 3), ...bombs.map((p, i) => hurt(p, enemy, lands[i] as number, 3))]
    const judged = (casts: Cast[], n: number) =>
      judge(world([rooter, foe2, first, ...bombs.slice(0, n)], { casts, hits }), actions(n), DROP + 8000)

    const synced = judged([...tankHits, ...root], 3)
    for (const p of bombs) expect(statusOf(synced, p.name)).toBe('ok')
    expect(synced.results.find((r) => r.player.name === 'Player301')?.issues).toEqual([
      `caiu 500ms depois do CC de Tank1 (${gd.spellLabel('CHARGE_ROOT')}), que segurou o pack`,
    ])
    // one more past the root's window: late against that same root, said, never against the E (one anchor per drop)
    const last = player('Player308', true, 'burst', [-1, -1, 3], 'B')
    const after = judge(
      world([rooter, foe2, first, ...bombs, last], { casts: [...tankHits, ...root], hits: [...hits, hurt(last, enemy, DROP + 7900, 3)] }),
      [...actions(3), action(last, DROP + 7800, DROP + 7900, 'FIRE_METEOR')],
      DROP + 9000,
    )
    expect(statusOf(after, 'Player308')).toBe('late')
    expect(after.results.find((r) => r.player.name === 'Player308')?.issues).toEqual([
      `caiu 3.10s depois do CC de Tank1 (${gd.spellLabel('CHARGE_ROOT')}), que segurou o pack (janela até 2.50s)`,
    ])
    for (const p of bombs) expect(statusOf(after, p.name)).toBe('ok')
    // a 0,5 s cast pressed 1,9 s after the root lands 2,8 s after it: timed by its press and nominal cast (2,4 s), on
    // time (albion-expert, 2026-12-28: "atrasado 3.12s" for a Pummeling Strikes pressed 2,4 s after the root); pressed
    // 2,3 s after it, late by 2,8 s, never by its landing
    const caster = player('Player307', true, 'burst', [-1, -1, 34], 'B')
    const pressed = (press: number) => {
      const start = { ...spellCast(caster, DROP + press, 34, 9), kind: 'start' } as Cast
      const end = spellCast(caster, DROP + press + 600, 34, 9)
      const land = DROP + press + 900
      const a = judge(
        world([rooter, foe2, first, ...bombs, caster], {
          casts: [...tankHits, ...root, start, end],
          hits: [...hits, hurt(caster, enemy, land, 34)],
        }),
        [...actions(3), { ...action(caster, end.t, land, 'PUMMELING_STRIKES'), cast: end }],
        DROP + 9000,
      )
      return a.results.find((r) => r.player.name === 'Player307')
    }
    expect(pressed(6600)?.status).toBe('ok')
    expect(pressed(6600)?.issues).toEqual([`caiu 2.40s depois do CC de Tank1 (${gd.spellLabel('CHARGE_ROOT')}), que segurou o pack`])
    expect(pressed(7000)?.status).toBe('late')
    expect(pressed(7000)?.issues).toEqual([
      `caiu 2.80s depois do CC de Tank1 (${gd.spellLabel('CHARGE_ROOT')}), que segurou o pack (janela até 2.50s)`,
    ])
    // no second CC: the E is the drop's time, all three late
    const noRoot = judged(tankHits, 3)
    for (const p of bombs) expect(statusOf(noRoot, p.name)).toBe('late')
    // the root with one DPS on it: no core went in on it, still late
    expect(statusOf(judged([...tankHits, ...root], 1), 'Player300')).toBe('late')
  })

  // albion-expert, 2026-12-28: a drop split in two (a core on the E, another on the root 5 s later) keeps its second wave
  // late; a root cleansed at once held nothing to drop on
  it('no re-timing from a later hold when the E had its own core, nor from a hold cleansed at once', () => {
    const rooter = player('Tank1', true, 'cc', [-1, 11, 1], '2H_HAMMER')
    const healer = player('Foe9', false, null)
    const tankHits = [hitCast(rooter, enemy, DROP + 300, 1), hitCast(rooter, foe2, DROP + 300, 1)]
    const root = [hitCast(rooter, enemy, DROP + 4700, 12), hitCast(rooter, foe2, DROP + 4750, 12)]
    const lands = [DROP + 5000, DROP + 5500, DROP + 6600]
    const onE = [0, 1, 2].map((i) => player(`Player31${i}`, true, 'burst', [-1, -1, 3], 'B'))
    const first = player('Player309', true, 'burst', [-1, -1, 3], 'B')
    const late = (extra: Player[], casts: Cast[]) => {
      const actions = [
        action(rooter, DROP, DROP + 300, 'GROUNDBREAKER2'),
        action(first, DROP + 200, DROP + 500, 'FIRE_METEOR'),
        ...extra.map((p, i) => action(p, DROP + 400 + i * 300, DROP + 700 + i * 300, 'FIRE_METEOR')),
        ...bombs.map((p, i) => action(p, (lands[i] as number) - 300, lands[i] as number, 'FIRE_METEOR')),
      ]
      const hits = [
        hurt(first, enemy, DROP + 500, 3),
        ...extra.map((p, i) => hurt(p, enemy, DROP + 700 + i * 300, 3)),
        ...bombs.map((p, i) => hurt(p, enemy, lands[i] as number, 3)),
      ]
      const a = judge(world([rooter, foe2, healer, first, ...extra, ...bombs], { casts, hits }), actions, DROP + 8000)
      return bombs.map((p) => statusOf(a, p.name))
    }
    // the E had its core (Player309 and three more): the root's wave is late
    expect(late(onE.slice(0, 2), [...tankHits, ...root])).toEqual(['late', 'late', 'late'])
    // the root cleansed off both 100 ms after it landed: no hold, late against the E
    const cleansed = [hitCast(healer, enemy, DROP + 4800, 21), hitCast(healer, foe2, DROP + 4850, 21)]
    expect(late([], [...tankHits, ...root, ...cleansed])).toEqual(['late', 'late', 'late'])
    // held, with no core on the E: on time with the root
    expect(late([], [...tankHits, ...root])).toEqual(['ok', 'ok', 'ok'])
  })

  // A-28-4: a blade circle of 15 m whose middle was 6,3 m off the point, on 2 of the rest's targets and 3 more
  it('off the point only past the edge of the skill own area, and hitting more than the rest is never less of its pack', () => {
    const blade = player('Player303', true, 'burst', [-1, -1, 33], 'B')
    const far = player('Player304', true, 'burst', [-1, -1, 33], 'B')
    const use = (p: Player, at: [number, number], targets: number[]) => ({
      ...action(p, DROP + 500, DROP + 800, 'BLADE_AREA', at),
      targets: new Set(targets),
    })
    const actions = [
      { ...action(tank, DROP, DROP + 300, 'GROUNDBREAKER2', [0, 0]), targets: new Set([1, 2]) },
      { ...action(pierce, DROP + 200, DROP + 500, 'CURSEULTIMATE', [0, 0]), targets: new Set([1, 2]) },
      use(blade, [8, 0], [1, 2, 3, 4, 5]),
      use(far, [30, 0], [8, 9]),
    ] as MajorAction[]
    const a = judge(world([tank, pierce, blade, far]), actions)
    const row = (name: string) => a.results.find((r) => r.player.name === name)
    expect(row('Player303')?.outlier).toBe(false)
    // 2 of the 4 the rest hit: half of the smaller set, the same pack (2 of its own 5 read 0,4)
    expect(row('Player303')?.targetOverlap).toBe(0.5)
    expect(row('Player304')?.outlier).toBe(true)
  })

  // A-28-14: a blade circle landing once their engage was on, on their diver and two of the drop's targets
  it("a skill on the drop's targets landing in their engage stays the drop's, even when it caught a diver too", () => {
    const blade = player('Player305', true, 'burst', [-1, -1, 3], 'B')
    const peeler = player('Player306', true, 'burst', [-1, -1, 3], 'B')
    const actions = [
      ...opening(),
      action(blade, DROP + 5500, DROP + 6200, 'FIRE_METEOR'),
      action(peeler, DROP + 5600, DROP + 6300, 'FIRE_METEOR'),
    ]
    const burst = { side: 'ours', start: DROP, end: DROP + 12_000, actions } as unknown as Burst
    const theirs = {
      side: 'theirs',
      start: DROP + 5700,
      end: DROP + 12_000,
      actions: [foe2].map((p) => ({ player: p, side: 'theirs', castT: DROP + 5700, effectT: DROP + 5800, spell: 'X', targets: new Set() })),
    } as unknown as Burst
    const engagement = {
      start: DROP,
      end: DROP + 12_000,
      phases: [
        { kind: 'attack', start: DROP, end: DROP + 12_000, ours: burst, theirs: null, call: true, wave: 1 },
        { kind: 'defense', start: DROP + 5700, end: DROP + 12_000, ours: null, theirs, call: null, wave: 1 },
      ],
    } as unknown as Engagement
    const w = world([tank, pierce, blade, peeler, foe2, foe3], {
      hits: [
        hurt(pierce, enemy, DROP + 500, 2),
        hurt(pierce, foe3, DROP + 500, 2),
        hurt(blade, foe2, DROP + 6200, 3),
        hurt(blade, enemy, DROP + 6200, 3),
        hurt(blade, foe3, DROP + 6200, 3),
        hurt(peeler, foe2, DROP + 6300, 3),
      ],
    })
    const [ev] = evaluateEngagement(engagement, w, gd, comp)
    const row = (name: string) => ev?.attack?.results.find((r) => r.player.name === name)
    // in the drop's score and sequence, never late for landing in their engage (albion-expert, 2026-12-28)
    expect(row('Player305')?.status).toBe('ok')
    expect(row('Player305')?.issues).toEqual(['caiu 500ms depois do engage deles abrir, nos alvos do drop'])
    expect(row('Player305')?.spell).toBe('FIRE_METEOR')
    expect(row('Player306')?.status).toBe('peel')
  })
})
