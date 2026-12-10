import type { AlbionEvent, RecordingSegment } from '@ang/albion'
import { createGameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import {
  buildWorld,
  computeMetrics,
  corroborated,
  deadSpans,
  fightWindows,
  isLightSegment,
  mergeSegments,
  parseComp,
  playerBreakdowns,
  recordersOf,
  seenShare,
} from '../src'

const gd = createGameData({
  codes: { events: {}, operations: {} },
  spells: { 10: ['FIRE_BOLT', 2, ''] },
  items: { 7: ['T8_MAIN_FIRESTAFF', 'Fire Staff'] },
  weaponSpells: {},
  spellEffects: {} as never,
  itemSpells: {},
  meta: { version: 'test' } as never,
})
const comp = parseComp({ guilds: ['OURS'], attack: { anchorRole: 'x', roles: [] } })
const at = (tick: number) => ({ ts: tick + 1000, tick })
const char = (objectId: number, name: string, guild: string) =>
  ({ ...at(10), type: 'character', objectId, guid: null, name, guild, alliance: '', equipment: [7], loadout: [10] }) as AlbionEvent
const health = (tick: number, causer: number, target: number, change: number) =>
  ({ ...at(tick), type: 'health', target, causer, change, newHealth: null, effectType: 1, effectOrigin: 2, spell: 10 }) as AlbionEvent
const death = (tick: number, victim: number, victimName: string, killer: number, killerName: string) =>
  ({
    ...at(tick),
    tickEstimated: true,
    type: 'death',
    victim,
    victimName,
    victimGuild: 'THEIRS',
    killer,
    killerName,
    killerGuild: 'OURS',
  }) as AlbionEvent
const segment = (name: string, objectId: number, events: AlbionEvent[]): RecordingSegment => ({
  meta: {
    format: 'ang-segment',
    version: 1,
    recorder: { name, guid: null, objectId },
    appVersion: 'test',
    gameDataVersion: 'test',
    server: 'srv',
    cluster: '0309',
    start: 0,
    end: 120_000,
    clock: { offset: 1000, samples: 1, jitter: 0 },
    stats: { messages: 0, events: events.length, anomalies: {}, retransmissions: 0, fragmentsDropped: 0, decodeErrors: 0 },
  },
  events,
  raw: [],
})

describe('"visto": alive and seen by some recorder', () => {
  // Rec (whole recording) fights Foe and Foe2 from 10 s to 100 s; Foe dies at 40 s, nothing of them is seen
  // while dead, and they are back hitting at 60 s. Lite recorded too, but only a light copy (its own skills
  // and the falls).
  const events: AlbionEvent[] = [char(1, 'Rec', 'OURS'), char(2, 'Foe', 'THEIRS'), char(4, 'Foe2', 'THEIRS')]
  for (let t = 10_000; t <= 100_000; t += 250) {
    events.push(health(t + 50, 1, 4, -30))
    if (t < 40_000 || t >= 60_000) events.push(health(t, 1, 2, -40), health(t + 100, 2, 1, -50))
  }
  events.push(death(40_000, 2, 'Foe', 1, 'Rec'))
  events.sort((a, b) => (a as { tick: number }).tick - (b as { tick: number }).tick)
  const light = segment('Lite', 3, [char(3, 'Lite', 'OURS'), death(40_000, 2, 'Foe', 1, 'Rec')])
  const battle = mergeSegments([segment('Rec', 1, events), light])[0] as NonNullable<ReturnType<typeof mergeSegments>[number]>
  const world = buildWorld(battle, gd, comp)
  const fight = fightWindows(world)

  it('knows a light copy from a whole recording', () => {
    expect(isLightSegment(light)).toBe(true)
    expect(battle.recorders.find((r) => r.name === 'Lite')?.light).toBe(true)
    expect(battle.recorders.find((r) => r.name === 'Rec')?.light).toBeUndefined()
  })

  it('never counts the time a player was dead as unseen', () => {
    const foe = world.players.get('Foe')
    if (!foe) throw new Error('no Foe')
    const dead = deadSpans(world, foe)
    expect(dead).toHaveLength(1)
    expect(dead[0]?.[0]).toBe(40_000)
    expect(seenShare(world, foe, fight, 3000)).toBe(1)
    // the players' table reads the same number
    expect(computeMetrics(world, gd, 3000, fight).get('Foe')?.coverage).toBe(1)
  })

  it('a light recorder is seen only where some recorder saw it, and is not counted as recording', () => {
    const lite = world.players.get('Lite')
    if (!lite) throw new Error('no Lite')
    expect(seenShare(world, lite, fight, 3000)).toBeLessThan(0.5)
    expect(seenShare(world, world.players.get('Rec') as typeof lite, fight, 3000)).toBe(1)
    const players = [
      { name: 'Rec', friendly: true },
      { name: 'Lite', friendly: true },
      { name: 'Foe', friendly: false },
    ]
    const recorders = battle.recorders.map((r) => ({ name: r.name, segments: r.segments, ...(r.light ? { light: true as const } : {}) }))
    expect(recordersOf({ recorders, players } as never)).toBe(1)
  })
})

describe("a player's loot", () => {
  // Rec's app keeps the loot (it saw a pick); Old's does not (an older app): Mate fought only near Old
  const loot = (tick: number, looter: string) =>
    ({ ...at(tick), type: 'loot', looter, from: 'Foe', item: 7, quantity: 1, silver: false }) as AlbionEvent
  const near: AlbionEvent[] = [char(1, 'Rec', 'OURS'), char(2, 'Foe', 'THEIRS')]
  const far: AlbionEvent[] = [char(5, 'Old', 'OURS'), char(6, 'Mate', 'OURS'), char(7, 'Foe3', 'THEIRS')]
  for (let t = 10_000; t <= 60_000; t += 250) {
    near.push(health(t, 1, 2, -40), health(t + 100, 2, 1, -50))
    far.push(health(t, 6, 7, -40), health(t + 100, 7, 6, -50))
  }
  near.push(loot(61_000, 'Rec'))
  const sort = (list: AlbionEvent[]) => list.sort((a, b) => (a as { tick: number }).tick - (b as { tick: number }).tick)
  const battle = mergeSegments([segment('Rec', 1, sort(near)), segment('Old', 5, sort(far))])[0] as NonNullable<
    ReturnType<typeof mergeSegments>[number]
  >
  const all = playerBreakdowns(buildWorld(battle, gd, comp), gd, 3000)

  it('is known only where a recorder that keeps it saw the player: unknown is not "nothing"', () => {
    expect(all.Rec?.loot?.length).toBe(1)
    expect(all.Mate?.loot).toBeUndefined()
    expect(all.Mate?.lootUnseen).toBe(true)
  })
})

describe('what can be held against a player (SEC-10)', () => {
  // two recorders, one of each side: Ours (index 0) and Theirs (index 1)
  const players = new Map([
    ['Ours', { name: 'Ours', friendly: true }],
    ['Theirs', { name: 'Theirs', friendly: false }],
    ['Mate', { name: 'Mate', friendly: true }],
  ])
  const world = { battle: { recorders: [{ name: 'Ours' }, { name: 'Theirs' }] }, players } as never
  const mate = players.get('Mate') as never

  it('is what a recorder of their side saw, or two recordings did; never the other side alone', () => {
    expect(corroborated(world, mate, [0])).toBe(true)
    expect(corroborated(world, mate, [0, 1])).toBe(true)
    expect(corroborated(world, mate, [1])).toBe(false)
  })
})
