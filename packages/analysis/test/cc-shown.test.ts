// Decision 20 (2026-12-21): a CC the hit does not tell (put under a condition: a Dual Nature's root, a Bear's stun) is
// read from the game's showing of it on the target (ActiveSpellEffectsUpdate): 455 showings for 9 hits in a week.
import type { AlbionEvent, RecordingSegment } from '@ang/albion'
import { createGameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import { buildWorld, computeMetrics, mergeSegments, type Player, parseComp } from '../src'
import { ccKindOf, ccWord, controlOn } from '../src/control'

const gd = createGameData({
  codes: { events: {}, operations: {} },
  spells: { 20: ['BEAR_GROUND_SMASH', 15, ''], 21: ['BEAR_GROUND_SMASH_STUN', 0, ''] },
  items: {},
  weaponSpells: {},
  spellEffects: { BEAR_GROUND_SMASH_STUN: { t: 'unit', cc: [['stun', 0.9]] } },
  spellTree: { BEAR_GROUND_SMASH_STUN: ['BEAR_GROUND_SMASH'] },
  itemSpells: {},
  meta: { version: 'test' } as never,
})
const at = (tick: number) => ({ ts: tick + 1000, tick })
const character = (objectId: number, name: string, guild: string) =>
  ({ ...at(10), type: 'character', objectId, guid: null, name, guild, alliance: '', equipment: [], loadout: null }) as AlbionEvent

function world(extra: AlbionEvent[]) {
  const events = [
    character(1, 'Player1', 'Guild1'),
    character(2, 'Enemy1', 'Guild2'),
    // the enemy's smash at 1 s; its stun shows on Player1 at 1.3 s and 1.5 s, gone at 1.7 s
    { ...at(1_000), type: 'cast', kind: 'spell', caster: 2, spell: 20, seq: 5, target: null, targetObject: null },
    { ...at(1_300), type: 'effects', objectId: 1, spells: [21] },
    { ...at(1_500), type: 'effects', objectId: 1, spells: [21] },
    { ...at(1_700), type: 'effects', objectId: 1, spells: [] },
    ...extra,
  ].sort((a, b) => (a.tick ?? 0) - (b.tick ?? 0)) as AlbionEvent[]
  const segment = {
    meta: {
      format: 'ang-segment',
      version: 1,
      recorder: { name: 'Player1', guid: null, objectId: 1 },
      appVersion: 'test',
      gameDataVersion: 'test',
      server: 'srv',
      cluster: '0309',
      start: 0,
      end: 60_000,
      clock: { offset: 1000, samples: 1, jitter: 0 },
      stats: { messages: 0, events: events.length, anomalies: {}, retransmissions: 0, fragmentsDropped: 0, decodeErrors: 0 },
    },
    events,
    raw: [],
  } as RecordingSegment
  const comp = parseComp({ guilds: ['Guild1'], attack: { anchorRole: 'x', roles: [] } })
  return buildWorld(mergeSegments([segment])[0] as NonNullable<ReturnType<typeof mergeSegments>[number]>, gd, comp)
}

describe('a CC only shown on its target', () => {
  it('is a CC window from its first showing, surely to the last, maybe to the first snapshot without it, by its caster', () => {
    const w = world([])
    expect(w.ccShown?.map((c) => [c.spell.name, c.t, c.sure, c.possible, c.by?.name])).toEqual([
      ['BEAR_GROUND_SMASH_STUN', 1300, 1500, 1700, 'Enemy1'],
    ])
  })

  it('excuses our player to its possible end (a stun stops casting)', () => {
    const w = world([])
    const p = w.players.get('Player1') as Player
    expect(controlOn(w, p, 1000, 3000, gd).map((c) => [c.t, c.end, c.by])).toEqual([[1300, 1700, 'Enemy1']])
  })

  it("credits the enemy's CC seconds for its sure part only", () => {
    const m = computeMetrics(world([]), gd, 30_000)
    expect(m.get('Enemy1')?.ccSeconds.stun).toBeCloseTo(0.2)
    expect(m.get('Player1')?.ccReceivedSeconds).toBeCloseTo(0.2)
  })

  it('a hit of it already tells it: read once, from the hit', () => {
    const hit = {
      ...at(1_250),
      type: 'cast',
      kind: 'hit',
      caster: 2,
      spell: 21,
      seq: null,
      target: 1,
      targetObject: 1,
    } as unknown as AlbionEvent
    expect(world([hit]).ccShown).toEqual([])
  })
})

// review 2026-12-25 (uma-verdade U3): a Time Freeze read "congelado" in the verdict, "atordoado" in a death's sequence
// and "Stun" in the Brawl; one word for every surface
describe("a CC's word", () => {
  it('is one for every surface: a freeze is frozen, whatever kind the game data gives it', () => {
    expect(ccWord('TIME_FREEZE', 'stun')).toBe('congelado')
    expect(ccKindOf('TIME_FREEZE', 'stun')).toBe('freeze')
    expect(ccWord('ARCANEORB2_EFFECT', 'silence')).toBe('silenciado')
    expect(ccWord('X', 'root')).toBe('enraizado')
    expect(ccKindOf('X', 'stun')).toBe('stun')
    expect(ccWord('X', 'unknown')).toBe('sob CC')
  })
})
