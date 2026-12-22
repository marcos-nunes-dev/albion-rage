import type { AlbionEvent, RecordingSegment } from '@ang/albion'
import { createGameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import {
  buildWorld,
  computeMetrics,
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

describe('who recorded a fall, and what it is held against', () => {
  // Mate (ours) dies to Foe at 30 s; each case is who recorded the fall and under which account
  const fall = (name: string | null, objectId: number) => {
    const s = segment(name ?? 'x', objectId, [
      char(1, 'Mate', 'OURS'),
      char(2, 'Foe', 'THEIRS'),
      char(objectId, name ?? `Anon${objectId}`, name === 'Foe2' ? 'THEIRS' : 'OURS'),
      // trading blows from 10 s until the fall
      ...Array.from({ length: 76 }, (_, i) => [health(10_000 + i * 250, 2, 1, -40), health(10_100 + i * 250, 1, 2, -30)]).flat(),
      { ...death(30_000, 1, 'Mate', 2, 'Foe'), victimGuild: 'OURS', killerGuild: 'THEIRS' } as AlbionEvent,
    ])
    if (name == null) s.meta.recorder = null as never
    return s
  }
  const merged = (segments: RecordingSegment[], accounts: (string | null)[]) => {
    const byAccount = new Map(segments.map((s, i) => [s, accounts[i]]))
    return mergeSegments(segments, (s) => byAccount.get(s))[0] as NonNullable<ReturnType<typeof mergeSegments>[number]>
  }

  it('a recorder is the character under its account: two characters of one account are two recorders', () => {
    expect(merged([fall('Rec1', 5), fall('Rec2', 6)], ['acc-1', 'acc-1']).recorders).toHaveLength(2)
    expect(merged([fall('Rec1', 5), fall('Rec1', 5)], ['acc-1', 'acc-1']).recorders).toHaveLength(1)
    expect(merged([fall('Rec1', 5), fall('Rec1', 5)], ['acc-1', 'acc-2']).recorders).toHaveLength(2)
  })

  it('segments without a recorder name are one recorder per account, not one each', () => {
    expect(merged([fall(null, 5), fall(null, 6)], [null, null]).recorders).toHaveLength(1)
    expect(merged([fall(null, 5), fall(null, 6)], ['acc-1', 'acc-1']).recorders).toHaveLength(1)
  })

  // the user's decision (2026-12-10): one recorder that saw it is enough; never a count of recorders or accounts
  it("a fall one recorder saw is the player's, whichever side recorded it", () => {
    for (const recorder of [fall('Rec1', 5), fall('Foe2', 6)]) {
      const battle = merged([recorder], ['acc-1'])
      const all = playerBreakdowns(buildWorld(battle, gd, comp), gd, 3000)
      expect(all.Mate?.deaths).toHaveLength(1)
      // nothing on it to excuse it as told by too few recorders
      expect(Object.keys(all.Mate?.deaths[0] ?? {}).sort()).toEqual(['controlled', 'fallS', 'ready', 'seen', 't'])
      // seen by the recorder: the defensives' state is a fact
      expect(all.Mate?.deaths[0]?.seen).toBe(true)
    }
  })
})
