import type { AlbionEvent, RecordingSegment } from '@ang/albion'
import { createGameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import { type Burst, buildWorld, cooldownAt, defenseHelp, mergeSegments, type Player, parseComp, READY_SLACK_MS, readyBounds } from '../src'
import { slotsOf } from '../src/breakdown/slots'
import { whyAbsent } from '../src/evaluate/common'

// "When was the skill ready" has one reading (cooldown.ts readyBounds): the drop verdict, the player page's slots
// and the defense help's "pronta desde" agree (2026-12-19 review: three implementations, each its own answer).
// Player1 heals with E (20 s) at 25 s and 50 s. An ally's Royal Jacket aura (+50% cooldown rate) shows on them on
// and off before the server's recalculation at 33 s (ready at 44 s: already in it), and after it from 35 s to 36 s
// surely (37 s at most): 0.5 s off surely, so surely back at 43.5 s.
const gd = createGameData({
  codes: { events: {}, operations: {} },
  spells: { 10: ['FIRE_BOLT', 2, ''], 11: ['BIG_HEAL', 20, ''], 12: ['ROYAL_BANNER_EFFECT', 0, ''] },
  items: {},
  weaponSpells: {},
  spellEffects: { BIG_HEAL: { t: 'ally', a: true }, ROYAL_BANNER_EFFECT: { t: 'ally', haste: [[0.5, 7, 'ally']] } } as never,
  itemSpells: {},
  meta: { version: 'test' } as never,
})
const at = (tick: number) => ({ ts: tick + 1000, tick })
const char = (objectId: number, name: string, guild: string, loadout: number[]) =>
  ({ ...at(10), type: 'character', objectId, guid: null, name, guild, alliance: '', equipment: [], loadout }) as AlbionEvent
const cast = (tick: number, caster: number, spell: number, seq: number) =>
  ({ ...at(tick), type: 'cast', kind: 'spell', caster, spell, seq, target: null, targetObject: null }) as AlbionEvent
const health = (tick: number, causer: number, target: number, change: number, spell: number) =>
  ({ ...at(tick), type: 'health', target, causer, change, newHealth: null, effectType: 1, effectOrigin: 2, spell }) as AlbionEvent
const effects = (tick: number, on: boolean) => ({ ...at(tick), type: 'effects', objectId: 1, spells: on ? [12] : [] }) as AlbionEvent

const events: AlbionEvent[] = [
  char(1, 'Player1', 'Guild1', [10, 10, 11]),
  char(2, 'Player2', 'Guild1', [10]),
  char(9, 'Foe1', 'Guild2', [10]),
  // the recorder seen moving from the segment's start: the stay starts there (Battle.start skips the state events)
  { ...at(10), type: 'presence', objectId: 1 } as AlbionEvent,
]
events.push(cast(25_000, 1, 11, 1), cast(50_000, 1, 11, 2), health(50_300, 1, 2, 400, 11))
for (let t = 46_000; t <= 52_000; t += 500) events.push(health(t, 9, 2, -60, 10))
for (const [t, on] of [
  [26_600, false],
  [27_000, true],
  [27_200, false],
  [29_600, true],
  [29_800, false],
  [31_000, true],
  [32_400, true],
  [32_600, false],
  [35_000, true],
  [36_000, true],
  [37_000, false],
] as [number, boolean][])
  events.push(effects(t, on))
events.sort((a, b) => (a as { tick: number }).tick - (b as { tick: number }).tick)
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
const world = buildWorld(mergeSegments([segment])[0] as NonNullable<ReturnType<typeof mergeSegments>[number]>, gd, comp)
// the server's recalculation of the E (slot 2) at 33 s: ready at 44 s
world.cooldownUpdates.set('Player1', [{ t: 33_000, slot: 2, end: 44_000 }])
const p = world.players.get('Player1') as Player
p.seen = Array.from({ length: 60 }, (_, i) => i * 1000)
const role = { drop: { slots: ['E' as const], spells: [], any: false } }
const first = (world.spellsByPlayer.get('Player1') ?? [])[0]

describe('when the skill was ready: one reading everywhere', () => {
  const latest = 43_500

  it('the shared reading', () => {
    expect(first?.t).toBe(25_000)
    expect(readyBounds(p, first as NonNullable<typeof first>, 2, 50_000, world, gd).latest).toBe(latest)
  })

  it('the drop verdict', () => {
    const c = cooldownAt(p, role, 42_000, world, gd, 3000)
    expect(c.lastUseAgoMs).toBe(17_000)
    expect(c.readyInMs).toBe(latest - 42_000)
  })

  it("the player page's slot", () => {
    const casts = world.spellsByPlayer.get('Player1') ?? []
    const { busyBySlot } = slotsOf(p, world, gd, {
      casts,
      allCasts: casts,
      blind: [],
      active: [[0, 60_000]],
      minutes: 1,
      coverageMs: 3000,
      sec: (t) => t / 1000,
    })
    expect(busyBySlot.get('E')?.some(([a, b]) => a === 25_000 && b === latest + READY_SLACK_MS)).toBe(true)
  })

  it("the defense help's ready time", () => {
    const burst = { side: 'theirs', start: 46_000, end: 52_000, actions: [] } as unknown as Burst
    const help = defenseHelp(burst, world, gd, 52_000, new Map(), new Set(['Player2']))
    expect(help.timeline.get('Player2')?.find((e) => e.name === 'Player1')?.readyAt).toBe(latest)
  })
})

// 2026-12-19 review: a skill back inside the window to act was not there when it opened: never a "não usou"
describe('ready when the window opened', () => {
  const healer = { drop: { slots: ['E' as const], spells: [], any: false }, label: 'Cura' } as never
  it('back inside the window: a maybe, said so', () => {
    // surely back at 44.5 s (43.5 s and the second of slack); the window opened at 43 s, the engage at 45 s
    const absent = whyAbsent(p, healer, 45_000, 3000, world, gd, undefined, 43_000)
    expect(absent.status).toBe('maybeCooldown')
    expect(absent.issue).toContain('voltou durante a janela')
  })
  it('ready the whole window: not used', () => {
    expect(whyAbsent(p, healer, 45_000, 3000, world, gd, undefined, 44_600).status).toBe('notUsed')
  })
})
