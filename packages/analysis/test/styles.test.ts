import type { AlbionEvent, RecordingSegment } from '@ang/albion'
import { createGameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import {
  buildWorld,
  eRhythm,
  fightStyles,
  type Lens,
  markOf,
  mergeSegments,
  type PhaseEvaluation,
  parseComp,
  readDrops,
  styleOdds,
  syncedSubgroup,
  type World,
} from '../src'

const gd = createGameData({
  codes: { events: {}, operations: {} },
  spells: { 10: ['FIRE_BOLT', 2, ''], 11: ['HEAL_WAVE', 10, ''] },
  items: {
    6: ['T8_2H_POLEHAMMER', 'Polehammer'],
    7: ['T8_MAIN_FIRESTAFF', 'Fire Staff'],
    8: ['T8_MAIN_HOLYSTAFF', 'Holy Staff'],
    9: ['T8_ARMOR_CLOTH_SET1', 'Scholar Robe'],
  },
  weaponSpells: {},
  spellEffects: {} as never,
  itemSpells: {},
  meta: { version: 'test' } as never,
})
const at = (tick: number) => ({ ts: tick + 1000, tick })
const char = (objectId: number, name: string, guild: string, weapon = 7) =>
  ({
    ...at(10),
    type: 'character',
    objectId,
    guid: null,
    name,
    guild,
    alliance: '',
    equipment: [weapon, 0, 0, 9],
    loadout: [10, 11],
  }) as AlbionEvent
const health = (tick: number, causer: number, target: number, change: number, newHealth = 1000) =>
  ({
    ...at(tick),
    type: 'health',
    target,
    causer,
    change,
    newHealth,
    effectType: 1,
    effectOrigin: 2,
    spell: change < 0 ? 10 : 11,
  }) as AlbionEvent
const hp = (objectId: number) => ({ ...at(20), type: 'hitPoints', objectId, current: 1000, max: 1000 }) as AlbionEvent

function world(events: AlbionEvent[], guilds = ['OURS']): World {
  // the recorder seen moving from the segment's start: the stay starts there (Battle.start skips the state events)
  events = [{ ...at(10), type: 'presence', objectId: 1 } as AlbionEvent, ...events]
  events.sort((a, b) => (a as { tick: number }).tick - (b as { tick: number }).tick)
  const segment: RecordingSegment = {
    meta: {
      format: 'ang-segment',
      version: 1,
      recorder: { name: 'A1', guid: null, objectId: 1 },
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
  }
  const comp = parseComp({ guilds, attack: { anchorRole: 'x', roles: [] } })
  return buildWorld(mergeSegments([segment])[0] as NonNullable<ReturnType<typeof mergeSegments>[number]>, gd, comp)
}

/** Our players 1..n (guild by id, weapon item if given), enemies 11..13; each of ours hits an enemy every `every` ms in [from, to). */
function brawlEvents(ours: [number, string, number?][], from: number, to: number, every = 250): AlbionEvent[] {
  const events: AlbionEvent[] = [
    ...ours.map(([id, guild, weapon]) => char(id, `A${id}`, guild, weapon)),
    char(11, 'E1', 'THEIRS'),
    char(12, 'E2', 'THEIRS'),
    char(13, 'E3', 'THEIRS'),
  ]
  for (let t = from; t < to; t += every)
    for (const [id] of ours) events.push(health(t + id, id, 11 + (Math.floor(t / 1000) % 3), -300), health(t + 50 + id, 11, id, -100))
  return events
}

const styles = (w: World, evaluated: PhaseEvaluation[]) => fightStyles(w, gd, evaluated)

/**
 * A drop of ours over [start, end] used by these players (what the drop evaluation would give), all casting at
 * its start unless `castMs` says when each one did (ms after the start).
 */
const drop = (w: World, start: number, end: number, names: string[], castMs: number[] = [], spread80 = 5) =>
  ({
    phase: {
      kind: 'attack',
      start: w.battle.start + start,
      end: w.battle.start + end,
      ours: { side: 'ours', start: w.battle.start + start, end: w.battle.start + end, actions: [] },
      theirs: null,
      call: null,
      wave: 1,
    },
    attack: {
      sequence: names.map((n, i) => ({ player: w.players.get(n), castT: w.battle.start + start + (castMs[i] ?? 0) })),
      spread80,
      results: [],
    },
    defense: null,
  }) as unknown as PhaseEvaluation

describe('fight styles', () => {
  it('a brawl: steady damage, no drops together', () => {
    const w = world(
      brawlEvents(
        [
          [1, 'OURS'],
          [2, 'OURS'],
          [3, 'OURS'],
          [4, 'OURS'],
        ],
        10_000,
        70_000,
      ),
    )
    const s = styles(w, [])
    expect(s.detected).toBe('brawl')
    expect(s.weak).toBe(false)
    expect(Object.values(s.players).every((p) => p.style === 'brawl')).toBe(true)
    // our damage on each enemy, per 5 s slice: 4 allies, 3 targets, all in cloth
    expect(s.brawl.allies).toHaveLength(4)
    expect(s.brawl.targets.map((t) => t.armor)).toEqual(['cloth', 'cloth', 'cloth'])
    const total = s.brawl.hits.reduce((n, h) => n + (h[3] as number), 0)
    expect(total).toBeGreaterThan(200_000)
    expect(s.reasons.join(' ')).toMatch(/0 de 0 drops/)
  })

  it('too few damage dealers to tell: falls back to the count, flagged as weak', () => {
    const s = styles(
      world(
        brawlEvents(
          [
            [1, 'OURS'],
            [2, 'OURS'],
          ],
          10_000,
          70_000,
        ),
      ),
      [],
    )
    expect(s).toMatchObject({ detected: 'count', weak: true })
  })

  it('with a count: the damage piles into a few synced drops', () => {
    // continuous pokes all fight long, and big damage in four short drops of all four
    const ours: [number, string][] = [
      [1, 'OURS'],
      [2, 'OURS'],
      [3, 'OURS'],
      [4, 'OURS'],
    ]
    const events = brawlEvents(ours, 10_000, 90_000, 2000)
    const drops = [20_000, 40_000, 60_000, 80_000]
    for (const d of drops) for (let t = d; t < d + 1500; t += 100) for (const [id] of ours) events.push(health(t + id, id, 11, -2000))
    const w = world(events)
    const names = ours.map(([id]) => `A${id}`)
    const s = styles(
      w,
      drops.map((d) => drop(w, d, d + 1500, names)),
    )
    expect(s.detected).toBe('count')
    expect(s.syncedDrops).toBe(4)
    expect(Object.values(s.players).every((p) => p.style === 'count')).toBe(true)
  })

  it('healers jumping in the same seconds are no one dropping: a burst of 2 dealers is no synced drop', () => {
    // 2026-12-10: a trade of 3 E read as a synced drop of 6 with two Hallowfalls' jumps in it
    const ours: [number, string][] = [
      [1, 'OURS'],
      [2, 'OURS'],
    ]
    const healers: [number, string][] = [
      [3, 'OURS'],
      [4, 'OURS'],
    ]
    const events = [...brawlEvents(ours, 10_000, 90_000, 2000), ...healers.map(([id, g]) => char(id, `A${id}`, g, 8))]
    const w = world(events)
    const s = readDrops(w, gd, [drop(w, 20_000, 21_500, ['A1', 'A2', 'A3', 'A4'])])
    expect(s.synced.length).toBe(0)
  })

  it('a brawl team diving one spot over the whole burst is no synced drop; the same players in two seconds are', () => {
    // 2026-12-11: a 13-man brawl comp read "com contagem": tight in the spot, but the E over 6-13 s, each as they arrived
    // 10 damage dealers (4 needed together), 6 of them in the burst
    const ours: [number, string][] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((id) => [id, 'OURS'])
    const w = world(brawlEvents(ours, 10_000, 90_000, 2000))
    const names = ours.slice(0, 6).map(([id]) => `A${id}`)
    const dive = readDrops(w, gd, [drop(w, 20_000, 30_000, names, [0, 1600, 2100, 3400, 5800, 9800])])
    expect(dive.synced.length).toBe(0)
    const count = readDrops(w, gd, [drop(w, 20_000, 30_000, names, [0, 400, 900, 1300, 5800, 9800])])
    expect(count.synced.length).toBe(1)
  })

  it("a brawl comp's tanks opening together are no drop: the core is the damage landing together", () => {
    // 2026-12-12: the same brawl comp, hammer, polehammer and heavy mace engaging in the same second, then the
    // dps arriving one by one over 10 s, read "com contagem" again
    const ours: [number, string, number?][] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((id) => [id, 'OURS', id <= 4 ? 6 : 7])
    const w = world(brawlEvents(ours, 10_000, 90_000, 2000))
    const names = ours.slice(0, 8).map(([id]) => `A${id}`)
    const engage = readDrops(w, gd, [drop(w, 20_000, 30_000, names, [0, 200, 500, 900, 1500, 4000, 6500, 9000])])
    expect(engage.synced.length).toBe(0)
    const count = readDrops(w, gd, [drop(w, 20_000, 30_000, names, [0, 200, 500, 900, 1000, 1300, 1600, 6000])])
    expect(count.synced.length).toBe(1)
  })

  it('a wide perma drop: the crowd counts the whole burst, the time only the core', () => {
    // 2026-12-11: perma comp, 21 m wide, tanks opening, perma group landing within ~1 s, follow-ups after it
    const ours: [number, string][] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((id) => [id, 'OURS'])
    const w = world(brawlEvents(ours, 10_000, 90_000, 2000))
    const names = ours.map(([id]) => `A${id}`)
    const casts = [0, 300, 800, 1100, 1100, 4600, 5100, 5200, 5900, 7000, 7500]
    expect(readDrops(w, gd, [drop(w, 20_000, 30_000, names, casts, 21.6)]).synced.length).toBe(1)
  })

  it('mixed: one guild drops on a count while the other brawls', () => {
    const bomb: [number, string][] = [
      [1, 'BOMB'],
      [2, 'BOMB'],
      [3, 'BOMB'],
    ]
    const front: [number, string][] = [
      [4, 'FRONT'],
      [5, 'FRONT'],
      [6, 'FRONT'],
    ]
    const events = [
      ...brawlEvents(front, 10_000, 90_000),
      ...brawlEvents(bomb, 10_000, 90_000, 4000).filter(
        (e) => e.type !== 'character' || !['E1', 'E2', 'E3'].includes((e as { name: string }).name),
      ),
    ]
    const drops = [20_000, 40_000, 60_000, 80_000]
    for (const d of drops) for (let t = d; t < d + 1500; t += 100) for (const [id] of bomb) events.push(health(t + id, id, 12, -2000))
    const w = world(events, ['BOMB', 'FRONT'])
    const s = styles(
      w,
      drops.map((d) =>
        drop(
          w,
          d,
          d + 1500,
          bomb.map(([id]) => `A${id}`),
        ),
      ),
    )
    expect(s.detected).toBe('mixed')
    expect(s.players.A1?.style).toBe('count')
    expect(s.players.A4?.style).toBe('brawl')
    expect(s.reasons.join(' ')).toMatch(/BOMB: com contagem · FRONT: sem contagem|FRONT: sem contagem · BOMB: com contagem/)
  })

  it("the sender's mark: settles a fight too small to read, never another guild's", () => {
    // two of ours: too little to tell; without a mark a count (the old fallback), with "brawl" a brawl, said neutrally
    const two: [number, string][] = [
      [1, 'OURS'],
      [2, 'OURS'],
    ]
    const small = world(brawlEvents(two, 10_000, 90_000, 2000))
    expect(fightStyles(small, gd, []).detected).toBe('count')
    const marked = fightStyles(small, gd, [], undefined, [{ style: 'brawl', guild: 'OURS' }])
    expect(marked).toMatchObject({ detected: 'brawl', weak: true })
    expect(marked.reasons).toContain('estilo informado no envio')
    // a guild that is not on our side marks nothing for us
    expect(fightStyles(small, gd, [], undefined, [{ style: 'brawl', guild: 'THEIRS' }]).detected).toBe('count')
    // two senders of our side marking opposite ways cancel out
    expect(
      fightStyles(small, gd, [], undefined, [
        { style: 'brawl', guild: 'OURS' },
        { style: 'count', guild: null },
      ]).evidence?.marks,
    ).toBe('conflict')
  })

  it('the published sum leaves the calls out (where a signal came from is never shown)', () => {
    const ours: [number, string][] = [1, 2, 3, 4].map((id) => [id, 'OURS'])
    const w = world(brawlEvents(ours, 10_000, 90_000, 2000))
    const names = ours.map(([id]) => `A${id}`)
    const called = drop(w, 20_000, 21_500, names)
    called.phase.call = { t: w.battle.start + 19_000, by: 'A1', source: 'key', kind: 'attack', confirms: true }
    const e = fightStyles(w, gd, [called]).evidence
    expect(e?.keyCalls).toBe(0)
    // the same sum without the call's +0.5 (the published clues are rounded: close, not exact)
    expect(Math.abs((e?.odds ?? 0) - styleOdds({ ...(e as NonNullable<typeof e>), keyCalls: 0 }))).toBeLessThan(0.2)
  })

  it('a healer is read as a healer whatever the fight', () => {
    const events = [
      ...brawlEvents(
        [
          [1, 'OURS'],
          [2, 'OURS'],
          [3, 'OURS'],
        ],
        10_000,
        70_000,
      ),
      char(5, 'Healer', 'OURS', 8),
    ]
    expect(styles(world(events), []).players.Healer?.style).toBe('heal')
  })

  it('near kills: an enemy we brought under 30% that got healed back, and one that died', () => {
    const ours: [number, string][] = [
      [1, 'OURS'],
      [2, 'OURS'],
      [3, 'OURS'],
    ]
    const events = [...brawlEvents(ours, 10_000, 70_000, 1000), hp(11), hp(12)]
    // E1 down to 20% at 30 s, healed to 90% at 32 s; E2 down to 10% at 50 s, then dies
    events.push(health(30_000, 1, 11, -500, 200), health(32_000, 11, 11, 700, 900))
    events.push(health(50_000, 2, 12, -500, 100), {
      ...at(51_000),
      type: 'death',
      victim: 12,
      killer: 2,
      victimName: 'E2',
      killerName: 'A2',
    } as unknown as AlbionEvent)
    const s = styles(world(events), [])
    const near = s.brawl.near.map((n) => [s.brawl.targets[n[0] as number]?.name, n[2], n[3]])
    expect(near).toContainEqual(['E1', 20, 0])
    expect(near).toContainEqual(['E2', 10, 1])
  })

  it('a small guild that barely fought does not make a fight mixed', () => {
    // four of OURS drop together on a count; three of LATE poke a little, outside the drops
    const ours: [number, string][] = [
      [1, 'OURS'],
      [2, 'OURS'],
      [3, 'OURS'],
      [4, 'OURS'],
    ]
    const events = brawlEvents(ours, 10_000, 90_000, 2000)
    events.push(char(5, 'A5', 'LATE'), char(6, 'A6', 'LATE'), char(7, 'A7', 'LATE'))
    for (const id of [5, 6, 7]) events.push(health(70_000 + id, id, 13, -500))
    const drops = [20_000, 40_000, 60_000, 80_000]
    for (const d of drops) for (let t = d; t < d + 1500; t += 100) for (const [id] of ours) events.push(health(t + id, id, 11, -2000))
    const w = world(events, ['OURS', 'LATE'])
    const s = styles(
      w,
      drops.map((d) =>
        drop(
          w,
          d,
          d + 1500,
          ours.map(([id]) => `A${id}`),
        ),
      ),
    )
    expect(s.detected).toBe('count')
  })

  it('a target healed only part of the way is saved after a while, and a much later death is not this low', () => {
    const ours: [number, string][] = [
      [1, 'OURS'],
      [2, 'OURS'],
      [3, 'OURS'],
    ]
    const events = [...brawlEvents(ours, 10_000, 100_000, 1000), hp(11)]
    // E1 down to 20% at 30 s, healed to 50% at 32 s and stays there; dies at 90 s in another engage
    events.push(health(30_000, 1, 11, -500, 200), health(32_000, 11, 11, 300, 500))
    for (let t = 33_000; t < 89_000; t += 2000) events.push(health(t, 11, 11, 0, 500))
    events.push(health(89_500, 1, 11, -480, 20), {
      ...at(90_000),
      type: 'death',
      victim: 11,
      killer: 1,
      victimName: 'E1',
      killerName: 'A1',
    } as unknown as AlbionEvent)
    const s = styles(world(events), [])
    const lows = s.brawl.near
      .filter((n) => s.brawl.targets[n[0] as number]?.name === 'E1')
      .map((n) => [Math.round(n[1] as number), n[2], n[3]])
    expect(lows[0]).toEqual([expect.any(Number), 20, 0])
    expect(lows.at(-1)?.[2]).toBe(1)
    expect(lows.at(-1)?.[0]).toBeGreaterThan(80)
  })

  it('control and defensives: CC by kind both ways, armor and helmet skills used', () => {
    const gdCc = createGameData({
      codes: { events: {}, operations: {} },
      spells: { 10: ['FIRE_BOLT', 2, ''], 11: ['HEAL_WAVE', 10, ''], 12: ['SILENCE_BOLT', 10, ''], 13: ['GUARDIAN_SHIELD', 30, ''] },
      items: { 7: ['T8_MAIN_FIRESTAFF', 'Fire Staff'], 9: ['T8_ARMOR_CLOTH_SET1', 'Scholar Robe'] },
      weaponSpells: {},
      spellEffects: { SILENCE_BOLT: { t: 'other', cc: [['silence', 2]] } } as never,
      itemSpells: { ARMOR_CLOTH_SET1: ['GUARDIAN_SHIELD'] },
      meta: { version: 'test' } as never,
    })
    const ours: [number, string][] = [
      [1, 'OURS'],
      [2, 'OURS'],
      [3, 'OURS'],
    ]
    const events = brawlEvents(ours, 10_000, 70_000, 500)
    const castAt = (tick: number, caster: number, spell: number, kind: 'hit' | 'spell', target: number | null) =>
      ({
        ...at(tick),
        type: 'cast',
        kind,
        caster,
        spell,
        seq: kind === 'spell' ? 1 : null,
        target: null,
        targetObject: target,
      }) as AlbionEvent
    // A1 silences E1 twice; E1 silences A2 once; A3 and E2 use their armor skill
    events.push(castAt(20_000, 1, 12, 'hit', 11), castAt(30_000, 1, 12, 'hit', 11), castAt(25_000, 11, 12, 'hit', 2))
    events.push(castAt(40_000, 3, 13, 'spell', null), castAt(41_000, 12, 13, 'spell', null))
    events.sort((a, b) => (a as { tick: number }).tick - (b as { tick: number }).tick)
    const segment: RecordingSegment = {
      meta: {
        format: 'ang-segment',
        version: 1,
        recorder: { name: 'A1', guid: null, objectId: 1 },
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
    }
    const comp = parseComp({ guilds: ['OURS'], attack: { anchorRole: 'x', roles: [] } })
    const w = buildWorld(mergeSegments([segment])[0] as NonNullable<ReturnType<typeof mergeSegments>[number]>, gdCc, comp)
    const b = fightStyles(w, gdCc, []).brawl
    const silence = b.ccTypes.indexOf('silence')
    const sum = (rows: number[][]) => rows.filter((r) => r[2] === silence).reduce((n, r) => n + (r[3] as number), 0)
    expect(sum(b.ccDealt)).toBe(4)
    expect(sum(b.ccTaken)).toBe(2)
    // who of theirs put it on us
    expect(b.ccByFoe.filter((r) => r[2] === silence).map((r) => b.foes[r[1] as number])).toEqual(['E1'])
    expect(b.defensives.filter((d) => d[1] === 0).reduce((n, d) => n + (d[3] as number), 0)).toBe(1)
    expect(b.defensives.filter((d) => d[1] === 1).reduce((n, d) => n + (d[3] as number), 0)).toBe(1)
  })
})

describe('reading the style: the clues summed (styleOdds)', () => {
  // [E rhythm of the non-tanks, their E casts, damage share in synced drops, time share, synced drops] of the
  // labelled small and medium fights of 2026-12-10/12 (two guilds: a brawl comp, a perma comp, a meteor comp)
  const fights: [number, number, number, number, number, 'count' | 'brawl'][] = [
    [1.4, 43, 0.37, 0.15, 2, 'brawl'],
    [1.4, 31, 0.36, 0.16, 1, 'brawl'],
    [1.3, 40, 0.08, 0.04, 1, 'brawl'],
    [0.9, 19, 0, 0, 0, 'brawl'],
    [0.7, 25, 0, 0, 0, 'brawl'],
    [0.6, 26, 0, 0, 0, 'brawl'],
    [9.1, 31, 0.49, 0.32, 3, 'count'],
    [5.3, 40, 0.79, 0.29, 3, 'count'],
    [20, 18, 0.42, 0.29, 3, 'count'],
    [8.4, 21, 0.95, 0.38, 3, 'count'],
    [29.4, 60, 0.56, 0.28, 9, 'count'],
    [11.4, 15, 0.93, 0.41, 3, 'count'],
    [13.1, 15, 0.85, 0.19, 2, 'count'],
    [18.1, 93, 0.8, 0.32, 15, 'count'],
    // drops in 56% of the time: read as a brawl by the old "drops over 55% of the time" rule
    [17.5, 65, 0.92, 0.56, 9, 'count'],
    [24.7, 70, 0.91, 0.42, 9, 'count'],
    [26.3, 45, 0.91, 0.33, 9, 'count'],
    // 2026-12-15 audit: a guild that plays on a count, marked brawl, 5,7x over 389 E and 38 of 64 drops synced, read
    // brawl by the mark alone
    [5.7, 389, 0.58, 0.39, 38, 'count'],
  ]
  const ev = (
    rhythm: number,
    eCasts: number,
    dropShare: number,
    timeShare: number,
    synced: number,
    marks: Lens | 'conflict' | null = null,
  ) => ({
    rhythm,
    eCasts,
    dropShare,
    timeShare,
    synced,
    keyCalls: 0,
    marks,
  })
  for (const [rhythm, casts, share, time, synced, style] of fights)
    it(`rhythm ${rhythm}, ${Math.round(share * 100)}% of the damage in drops: ${style}, whatever a sender marked`, () => {
      const read = (marks: Lens | 'conflict' | null) => (styleOdds(ev(rhythm, casts, share, time, synced, marks)) >= 0 ? 'count' : 'brawl')
      expect(read(null)).toBe(style)
      // a clear fight is not turned by a wrong mark
      expect(read(style === 'count' ? 'brawl' : 'count')).toBe(style)
      expect(read('conflict')).toBe(style)
    })

  it('an unclear rhythm: the mark settles it', () => {
    const unclear = ev(3, 30, 0.4, 0.25, 2)
    expect(styleOdds({ ...unclear, marks: 'brawl' })).toBeLessThan(0)
    expect(styleOdds({ ...unclear, marks: 'count' })).toBeGreaterThan(0)
  })

  it('few E seen: the rhythm says nothing', () => {
    expect(styleOdds(ev(30, 5, 0, 0, 0))).toBe(styleOdds(ev(0.5, 5, 0, 0, 0)))
  })

  it('a big fight: the mark weighs nothing on the side (its parties play different styles)', () => {
    const e = ev(3, 300, 0.5, 0.3, 10)
    expect(styleOdds({ ...e, marks: 'brawl' }, true)).toBe(styleOdds(e, true))
  })

  it('the E rhythm: together against around', () => {
    // three players landing within a second, every 20 s: together, nothing around
    const count = [0, 20_000, 40_000].flatMap(
      (t) =>
        [
          ['A', t],
          ['B', t + 300],
          ['C', t + 800],
        ] as [string, number][],
    )
    expect(eRhythm(count)).toBeGreaterThan(5)
    // the same casts spread one every 3 s: around, not together
    const brawl = count.map(([p], i): [string, number] => [p, i * 3000])
    expect(eRhythm(brawl)).toBeLessThan(1)
    expect(eRhythm([])).toBeNull()
  })

  it('the marks: one style, a conflict, or none', () => {
    expect(markOf([])).toBeNull()
    expect(
      markOf([
        { style: 'brawl', guild: 'G' },
        { style: 'brawl', guild: null },
      ]),
    ).toBe('brawl')
    expect(
      markOf([
        { style: 'brawl', guild: 'G' },
        { style: 'count', guild: 'G' },
      ]),
    ).toBe('conflict')
  })
})

describe('the group that dropped together inside a big burst', () => {
  it('finds the perma group (same spot, same second) among a front hitting all around', () => {
    const perma = [0, 1, 2, 3, 4].map((i) => ({ name: `Perma${i}`, at: [100 + i, 50 + i] as [number, number], t: 1000 + i * 200 }))
    const front = [0, 1, 2, 3].map((i) => ({ name: `Front${i}`, at: [20 + i * 15, 90] as [number, number], t: 300 + i * 900 }))
    expect([...syncedSubgroup([...front, ...perma])].sort()).toEqual(['Perma0', 'Perma1', 'Perma2', 'Perma3', 'Perma4'])
    // close in space but seconds apart is not a count
    const slow = [0, 1, 2, 3].map((i) => ({ name: `S${i}`, at: [10, 10] as [number, number], t: i * 3000 }))
    expect(syncedSubgroup(slow).size).toBe(1)
  })
})

// 2026-12-22 audit: in a 250-player alliance, the recorder's guild of 5-9 dropping on its own call was read on the whole
// side's numbers: its synced players were the guild next to it firing in the same second, its bows "brawl" by the zerg's
// rhythm, its Prism cut by a stun not counted. 7 of 8 of its drops went unjudged.
describe("a front's drop in an alliance fight is read on the front alone", () => {
  // a big side: 30 of the ally's guild and 5 of ours (the recorder's front), all fighting all along
  const zerg: [number, string][] = Array.from({ length: 30 }, (_, i) => [i + 1, 'ALLY'])
  const guild: [number, string][] = [31, 32, 33, 34, 35].map((id) => [id, 'OURS'])
  const w = world(brawlEvents([...zerg, ...guild], 10_000, 90_000, 2000), ['ALLY', 'OURS'])
  const names = guild.map(([id]) => `A${id}`)
  const fronts = {
    of: new Map([...zerg.map(([id]): [string, string] => [`A${id}`, 'ALLY']), ...names.map((n): [string, string] => [n, 'OURS'])]),
    guilds: new Set(['ALLY', 'OURS']),
    biggest: 'ALLY',
  }
  const frontDrop = (who: string[], castMs: number[], spread80: number, cut: { name: string; ms: number }[] = []) => {
    const ev = drop(w, 20_000, 22_000, who, castMs, spread80)
    const ours = ev.phase.ours as unknown as Record<string, unknown>
    ours.front = 'OURS'
    ours.fronts = fronts
    ;(ev.attack as unknown as Record<string, unknown>).results = cut.map((c) => ({
      player: w.players.get(c.name),
      status: 'interrupted',
      castT: w.battle.start + 20_000 + c.ms,
    }))
    return ev
  }

  it("the whole live front inside the core's seconds is its drop, however wide its bows landed", () => {
    const s = readDrops(w, gd, [frontDrop(names, [0, 400, 600, 800, 850], 15.6)])
    expect(s.big).toBe(true)
    expect(s.synced.map((x) => [...x.users].sort())).toEqual([names])
  })

  it('who dropped together is the front only, never the guild next to it firing in the same second', () => {
    const allies = zerg.slice(0, 9).map(([id]) => `A${id}`)
    const s = readDrops(w, gd, [frontDrop([...names, ...allies], [0, 400, 600, 800, 850, 0, 100, 200, 300, 400, 500, 600, 700, 800], 15.6)])
    expect([...(s.synced[0]?.users ?? [])].sort()).toEqual(names)
  })

  it('3 of 5 over the burst, wide: no drop of the front', () => {
    expect(readDrops(w, gd, [frontDrop(names.slice(0, 3), [0, 1500, 1900], 15.6)]).synced).toHaveLength(0)
  })

  it('a drop skill cut by their CC was pressed: it counts with the uses', () => {
    // two used and one started and cut, in one spot: the core of 3 with the cut one, none without it
    const two = names.slice(0, 2)
    expect(readDrops(w, gd, [frontDrop(two, [0, 500], 1.2)]).synced).toHaveLength(0)
    expect(readDrops(w, gd, [frontDrop(two, [0, 500], 1.2, [{ name: names[2] as string, ms: 700 }])]).synced).toHaveLength(1)
  })
})
