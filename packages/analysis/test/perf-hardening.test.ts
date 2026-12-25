// A crafted recording (anyone can upload one) must not stall the worker: each path that read every cast, buff or
// mount change once per cast, buff or drop (2026-12-19 security review) runs on a recording-sized input in time:
// each took 2-200 s before (one stall of the whole worker), well under its budget now.
import type { AlbionEvent, RecordingSegment } from '@ang/albion'
import { createGameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import {
  battleMountRides,
  buildWorld,
  cooldownAt,
  mergeSegments,
  mountSpans,
  type Player,
  parseComp,
  playerBreakdowns,
  readyBounds,
} from '../src'
import { damageDownAt } from '../src/damage-down'
import { mountedRetreats } from '../src/retreats'
import { maxOf, minOf } from '../src/util'

const gd = createGameData({
  codes: { events: {}, operations: {} },
  spells: {
    10: ['FIRE_BOLT', 2, ''],
    11: ['RESET_ALL', 1, ''],
    12: ['BIG_BLAST', 30, ''],
    13: ['ROYAL_BANNER_EFFECT', 0, ''],
    14: ['HOOD_HASTE', 1, ''],
    15: ['MOUNTSPELL_CHARIOT_CONSTANTBUFF', 3, ''],
    16: ['CHARIOT_BARREL_EFFECT', 0, ''],
  },
  items: { 2: ['UNIQUE_MOUNT_TOWER_CHARIOT_SILVER', 'Chariot'] },
  weaponSpells: {},
  spellEffects: {
    RESET_ALL: { t: 'self', reset: [['all', 0.1, true]] },
    ROYAL_BANNER_EFFECT: { t: 'ally', haste: [[0.5, 7, 'ally']] },
    HOOD_HASTE: { t: 'self', haste: [[0.8, 3, 'self']] },
  } as never,
  itemSpells: {},
  battleMounts: { UNIQUE_MOUNT_TOWER_CHARIOT_SILVER: ['MOUNTSPELL_CHARIOT_CONSTANTBUFF'] },
  damageDown: { CHARIOT_BARREL_EFFECT: [0.4, 6] },
  meta: { version: 'test' } as never,
})
const comp = parseComp({ guilds: ['OURS'], attack: { anchorRole: 'x', roles: [] } })
const at = (tick: number) => ({ ts: tick + 1000, tick })
const cast = (tick: number, spell: number) =>
  ({ ...at(tick), type: 'cast', kind: 'spell', caster: 1, spell, seq: tick + 1, target: null, targetObject: null }) as AlbionEvent
const effects = (tick: number, spells: number[]) => ({ ...at(tick), type: 'effects', objectId: 1, spells }) as AlbionEvent

function world(body: AlbionEvent[], end: number) {
  const events = [
    {
      ...at(0),
      type: 'character',
      objectId: 1,
      guid: null,
      name: 'Player1',
      guild: 'OURS',
      alliance: '',
      equipment: [0, 0, 0, 0, 0, 0, 0, 2, 0, 0],
      loadout: [10, 11, 12, 14],
    },
    { ...at(0), type: 'character', objectId: 2, guid: null, name: 'Foe', guild: 'THEM', alliance: '', equipment: [], loadout: [] },
    ...body,
  ] as AlbionEvent[]
  const segment: RecordingSegment = {
    meta: {
      format: 'ang-segment',
      version: 1,
      recorder: { name: 'Player1', guid: null, objectId: 1 },
      appVersion: 'test',
      gameDataVersion: 'test',
      server: 'srv',
      cluster: '0309',
      start: 0,
      end,
      clock: { offset: 1000, samples: 1, jitter: 0 },
      stats: { messages: 0, events: events.length, anomalies: {}, retransmissions: 0, fragmentsDropped: 0, decodeErrors: 0 },
    },
    events,
    raw: [],
  }
  return buildWorld(mergeSegments([segment])[0] as NonNullable<ReturnType<typeof mergeSegments>[number]>, gd, comp)
}

/** CPU ms of this test's process (the files run side by side: wall time doubles under their load). */
const timed = <T>(f: () => T): [T, number] => {
  const t0 = process.cpuUsage()
  const out = f()
  const used = process.cpuUsage(t0)
  return [out, (used.user + used.system) / 1000]
}

describe('a crafted recording runs in time', () => {
  it('casts of one skill, resets and a banner shown on and off: cooldowns and the slots', () => {
    const body: AlbionEvent[] = []
    // 30k casts of Q 10 ms apart, a reset between each, the banner toggled every 10 ms (quadratic: minutes)
    for (let i = 0; i < 30_000; i++) {
      const t = 1000 + i * 10
      body.push(cast(t, 10), cast(t + 3, 11), effects(t + 5, i % 2 ? [13] : []))
    }
    const w = world(body, 1000 + 30_000 * 10 + 1000)
    const p = w.players.get('Player1') as Player
    const [, ms] = timed(() => {
      const uses = (w.spellsByPlayer.get('Player1') ?? []).filter((c) => c.spell === 10)
      for (let i = 0; i < uses.length; i += 1) readyBounds(p, uses[i] as never, 0, (uses[i + 1]?.t ?? w.battle.end) as number, w, gd)
      for (let t = 2000; t < w.battle.end; t += 5000) cooldownAt(p, { drop: { slots: ['Q'], spells: [], any: false } }, t, w, gd, 3000)
    })
    expect(ms).toBeLessThan(3000)
  }, 60_000)

  it('the same self buff cast thousands of times at once, and snapshots over it', () => {
    const body: AlbionEvent[] = []
    for (let i = 0; i < 15_000; i++) body.push(cast(1000, 14))
    for (let i = 0; i < 15_000; i++) body.push(effects(1001 + (i % 2000), [14]))
    const [w, ms] = timed(() => world(body, 10_000))
    expect(ms).toBeLessThan(3000)
    expect(w.boosts.get('Player1')?.length).toBe(15_000)
  }, 60_000)

  it('mount changes and battle-mount casts by the thousand', () => {
    const body: AlbionEvent[] = []
    for (let i = 0; i < 40_000; i++) {
      const t = 1000 + i * 20
      body.push({ ...at(t), type: 'mounted', objectId: 1, mounted: i % 4 !== 3 } as AlbionEvent, cast(t + 5, 15))
    }
    const w = world(body, 1000 + 40_000 * 20 + 1000)
    const [, ms] = timed(() => {
      battleMountRides(w, 'Player1')
      for (let i = 0; i < 2000; i++) mountSpans(w, 'Player1')
    })
    expect(ms).toBeLessThan(3000)
  }, 60_000)

  it('damage cuts shown thousands of times, read per drop', () => {
    const body: AlbionEvent[] = []
    for (let i = 0; i < 100_000; i++) body.push(effects(1000 + i, i % 2 ? [16] : []))
    // another player's gains in the same window
    const w = world(body, 200_000)
    const p = w.players.get('Player1') as Player
    const [, ms] = timed(() => {
      for (let i = 0; i < 5000; i++) damageDownAt(w, p, 1000 + i * 20, gd)
    })
    expect(ms).toBeLessThan(3000)
  }, 60_000)

  it('the breakdown of a player with a recording-sized cast list', () => {
    const body: AlbionEvent[] = []
    for (let i = 0; i < 40_000; i++) {
      const t = 1000 + i * 15
      body.push(cast(t, 10), cast(t + 2, 12))
      body.push({
        ...at(t + 4),
        type: 'health',
        target: 2,
        causer: 1,
        change: -10,
        newHealth: null,
        effectType: 1,
        effectOrigin: 2,
        spell: 10,
      } as AlbionEvent)
      body.push({
        ...at(t + 6),
        type: 'health',
        target: 1,
        causer: 2,
        change: -10,
        newHealth: null,
        effectType: 1,
        effectOrigin: 2,
        spell: 10,
      } as AlbionEvent)
    }
    const w = world(body, 1000 + 40_000 * 15 + 1000)
    const [, ms] = timed(() => playerBreakdowns(w, gd, 3000))
    expect(ms).toBeLessThan(5000)
  }, 60_000)

  // review 2026-12-25 (arquitetura R-perf): thousands of forged guilds of 3, each mounting every 2 s under their hits:
  // the retreats' pressure test read every hit in 15 s per candidate (each guild capped, never all of them)
  it('thousands of forged guilds mounting all the fight long: the mounted retreats', () => {
    const guilds = 2000
    const seen = Array.from({ length: 160 }, (_, i) => i * 1000)
    const foe = { name: 'Foe', guild: 'THEM', friendly: false, seen, recorder: null } as unknown as Player
    const ours: Player[] = []
    for (let g = 0; g < guilds; g++)
      for (let k = 0; k < 3; k++)
        ours.push({ name: `P${g}_${k}`, guild: `G${g}`, friendly: true, seen, recorder: null } as unknown as Player)
    const mounts = new Map(
      ours.map((p, i) => [
        p.name,
        Array.from({ length: 75 }, (_, j) => [
          { t: j * 2000 + (i % 7), mounted: true },
          { t: j * 2000 + 1000 + (i % 7), mounted: false },
        ]).flat(),
      ]),
    )
    // their hits on the first of every guild, every 3 s, and a death of each guild's second one late in the fight
    const hits = ours
      .filter((_, i) => i % 3 === 0)
      .flatMap((p, g) =>
        Array.from({ length: 50 }, (_, j) => ({
          t: j * 3000 + (g % 3000),
          change: -100,
          causerEntity: { kind: 'player', player: foe },
          targetEntity: { kind: 'player', player: p },
        })),
      )
      .sort((a, b) => a.t - b.t)
    const marks = ours
      .filter((_, i) => i % 3 === 1)
      .map((p, g) => ({ type: 'death', t: 140_000 + (g % 5000), victim: { kind: 'player', player: p }, victimName: p.name }))
    const w = {
      battle: { events: [], start: 0, end: 160_000, recorders: [], own: new Map() },
      players: new Map([...ours, foe].map((p) => [p.name, p])),
      mounts,
      spellsByPlayer: new Map(),
      hits,
      casts: [],
      marks,
      positions: new Map(),
    } as unknown as Parameters<typeof mountedRetreats>[0]
    const [out, ms] = timed(() => mountedRetreats(w, gd, null, [[0, 150_000]], 3000, (t) => String(t)))
    expect(out.length).toBeLessThanOrEqual(20)
    expect(ms).toBeLessThan(5000)
  }, 120_000)

  it('the largest or smallest of a recording-sized list, as Math.max/min would say', () => {
    const big = Array.from({ length: 500_000 }, (_, i) => (i * 7919) % 1_000_003)
    expect(maxOf(big)).toBe(big.reduce((a, b) => Math.max(a, b), Number.NEGATIVE_INFINITY))
    expect(minOf(big)).toBe(0)
    expect([maxOf([]), minOf([])]).toEqual([Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY])
    expect(maxOf([1, Number.NaN, 3])).toBeNaN()
    expect(Object.is(maxOf([-0, 0]), Math.max(-0, 0))).toBe(true)
    expect(Object.is(minOf([0, -0]), Math.min(0, -0))).toBe(true)
  })
})
