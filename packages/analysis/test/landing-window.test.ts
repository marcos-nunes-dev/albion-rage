// 2026-12-23 audit: a Spirit Hunter's E (TAINTED_STEEL) leaves a 4 s trail (TAINTED_STEEL_AREA); an enemy walking into
// it 3,06 s after the cast read "usou a skill mas não acertou nenhum inimigo": a use's effects were its own only up to the
// comp's 2,5 s effect window. Now up to the skill's landing span (game data), never past its next cast.
import { createGameData, type Item } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import { type AttackResult, gradeTiming } from '../src'
import { parseComp } from '../src/comp'
import { landingWindowMs, majorActions } from '../src/phases'
import { useSpellTree } from '../src/util'
import type { Cast, Player, World } from '../src/world'

const SPELLS: Record<number, [string, number, string]> = {
  1: ['TAINTED_STEEL', 30, ''],
  2: ['TAINTED_STEEL_AREA', 0, ''],
  3: ['TAINTED_STEEL_EFFECT', 0, 'debuff'],
}
const gd = createGameData({
  codes: { events: {}, operations: {} },
  spells: SPELLS,
  items: {},
  weaponSpells: {},
  spellEffects: { TAINTED_STEEL: { t: 'direction' }, TAINTED_STEEL_AREA: { t: 'unit' } },
  itemSpells: {},
  spellTree: { TAINTED_STEEL_AREA: ['TAINTED_STEEL'], TAINTED_STEEL_EFFECT: ['TAINTED_STEEL'] },
  // its cast 0,3 s, its trail 4 s (spells.xml), as the generator reads them (buildLandingSpans)
  landingSpans: { TAINTED_STEEL: 4.3 },
  meta: { version: 'test' } as never,
})
useSpellTree(gd)

const comp = parseComp({
  attack: {
    anchorRole: 'cc',
    anchorMode: 'start',
    roles: [
      { id: 'pierce', label: 'Pierce', order: 1, match: { weapons: ['SPEAR'] } },
      { id: 'cc', label: 'CC', order: 2, match: { weapons: ['CURSE'] } },
    ],
  },
  defense: { roles: [] },
})
const item = (base: string): Item => ({ index: 0, uniqueName: `T8_${base}`, name: base, base })
function player(name: string, friendly: boolean): Player {
  return {
    name,
    guid: null,
    guild: friendly ? 'Guild1' : 'Guild2',
    alliance: '',
    equipment: [item('SPEAR')],
    loadout: friendly ? [-1, -1, 1] : [],
    attackRole: friendly ? (comp.attack.roles.find((r) => r.id === 'pierce') ?? null) : null,
    defenseRole: null,
    defenseRoles: [],
    answers: [],
    friendly,
    recorder: null,
    seen: [0],
    gearLog: [],
  } as unknown as Player
}
const hunter = player('Player1', true)
const foe = player('Foe1', false)
const as = (p: Player) => ({ kind: 'player', player: p }) as const
const cast = (t: number, seq: number): Cast =>
  ({ t, kind: 'spell', spell: 1, seq, spellInfo: gd.spell(1), casterEntity: as(hunter), target: null }) as unknown as Cast
const area = (t: number) => ({ t, change: -32, target: 101, causerEntity: as(hunter), targetEntity: as(foe), spellInfo: gd.spell(2) })

function world(casts: Cast[], hits: ReturnType<typeof area>[]): World {
  return {
    battle: { events: [], start: 0, end: 80_000, recorders: [], own: new Map() },
    players: new Map([hunter, foe].map((p) => [p.name, p])),
    hits,
    casts,
    pushes: [],
    marks: [],
    positions: new Map(),
    mounts: new Map(),
    spellsByPlayer: new Map([[hunter.name, casts]]),
    cooldownUpdates: new Map(),
    boosts: new Map(),
    squad: new Set(),
  } as unknown as World
}
const uses = (w: World) => majorActions(w, gd, comp).filter((a) => a.player === hunter)

describe("a skill's effects land up to its landing span", () => {
  it("the window: the comp's, longer for a skill that leaves an area", () => {
    expect(landingWindowMs('TAINTED_STEEL', gd, comp)).toBe(4800)
    expect(landingWindowMs('TAINTED_STEEL_AREA', gd, comp)).toBe(comp.detection.effectWindowMs)
  })

  it('its trail hitting an enemy 3,1 s after the cast: that use landed, timed by its press', () => {
    const [use, ...more] = uses(world([cast(10_000, 5)], [area(13_100)]))
    expect(more).toHaveLength(0)
    expect(use?.castT).toBe(10_000)
    expect(use?.effectT).toBe(13_100)
    expect(use?.lingering).toBe(true)
  })

  it("never past its next cast: the second cast's hit is the second use's", () => {
    // the E again at 12 s (a reset): the hit at 13,1 s is that one's, the first missed
    const [first, second] = uses(world([cast(10_000, 5), cast(12_000, 6)], [area(13_100)]))
    expect(first?.effectT).toBeNull()
    expect(second?.effectT).toBe(13_100)
    expect(second?.lingering).toBeUndefined()
  })

  it('a use that landed through its trail is timed by its press, never late for the hit', () => {
    const c = comp
    const role = (id: string) => c.attack.roles.find((r) => r.id === id)
    const r = (name: string, roleId: string, castT: number, effectT: number, lingering = false) =>
      ({
        player: { name },
        role: role(roleId),
        status: 'ok',
        castT,
        effectT,
        issues: [],
        behind: null,
        ...(lingering ? { lingering: true } : {}),
      }) as unknown as AttackResult
    // the CC pressed at 10,0 s landed at 11,0 s; the Spirit Hunter pressed at 10,15 s, its trail hit at 14,2 s
    const rs = [r('Player2', 'cc', 10_000, 11_000), r('Player1', 'pierce', 10_150, 14_200, true)]
    gradeTiming(rs, 11_000, c, null)
    expect(rs.map((x) => x.status)).toEqual(['anchor', 'ok'])
    const plain = [r('Player2', 'cc', 10_000, 11_000), r('Player1', 'pierce', 10_150, 14_200)]
    gradeTiming(plain, 11_000, c, null)
    expect(plain[1]?.status).toBe('late')
  })
})
