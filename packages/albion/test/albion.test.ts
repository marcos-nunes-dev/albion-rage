import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadGameData, MINI_FIXTURE_DIR } from '@ang/game-data/node'
import {
  eventData,
  eventMessage,
  operationRequest,
  operationResponse,
  P,
  Reader,
  requestMessage,
  responseMessage,
  type TypedParameters,
} from '@ang/protocol'
import { describe, expect, it } from 'vitest'
import {
  AlbionDecoder,
  type AlbionEvent,
  type DecodedMessage,
  estimateClock,
  fromJson,
  isGuildName,
  isPlayerName,
  type PhotonMessage,
  parseSegment,
  type RawMessage,
  SegmentBuilder,
  serializeSegment,
  toJson,
  validateEvent,
} from '../src'

const gd = loadGameData(MINI_FIXTURE_DIR)
const fixture = readFileSync(join(import.meta.dirname, 'fixtures', 'real-2026-11-27.ndjson'), 'utf8')
  .split('\n')
  .filter(Boolean)
  .map((line) => fromJson<RawMessage>(line))

function decodeFixture(name: string): DecodedMessage[] {
  const decoder = new AlbionDecoder(gd)
  return fixture
    .filter((m) => m.name === name)
    .map((m) =>
      decoder.decode(
        m.direction,
        m.direction === 'event'
          ? { code: 1, parameters: m.params }
          : { operationCode: 1, parameters: m.params, returnCode: 0, debugMessage: '' },
        m.ts,
      ),
    )
    .filter((m): m is DecodedMessage => m !== null)
}

function only<T extends AlbionEvent['type']>(messages: DecodedMessage[], type: T): Extract<AlbionEvent, { type: T }>[] {
  return messages.flatMap((m) => m.events).filter((e): e is Extract<AlbionEvent, { type: T }> => e.type === type)
}

describe('decoders on real messages (2026-11-27 capture)', () => {
  it('decodes every fixture message without anomalies', () => {
    const decoder = new AlbionDecoder(gd)
    for (const m of fixture) {
      const message =
        m.direction === 'event'
          ? { code: m.name === 'Move' ? 3 : 1, parameters: m.params }
          : { operationCode: 1, parameters: m.params, returnCode: 0, debugMessage: '' }
      const decoded = decoder.decode(m.direction, message, m.ts)
      expect(decoded?.events.length, `${m.direction}:${m.name}`).toBeGreaterThan(0)
      expect(decoded?.invalid, `${m.direction}:${m.name}`).toBe(0)
    }
    expect(decoder.anomalies).toEqual({})
  })

  it('CastSpell carries caster, spell, seq, server tick and aimed world position', () => {
    for (const c of only(decodeFixture('CastSpell'), 'cast')) {
      expect(c.kind).toBe('spell')
      expect(c.caster).toBeGreaterThan(0)
      expect(c.spell).toBeGreaterThan(0)
      expect(c.seq).toBeGreaterThanOrEqual(0)
      expect(c.tick).toBeGreaterThan(1_000_000)
      expect(c.target?.every(Number.isFinite)).toBe(true)
    }
  })

  it('CastHits fans out one hit per caster', () => {
    const messages = decodeFixture('CastHits')
    for (const m of messages) {
      expect(m.events).toHaveLength((m.params[1] as unknown[]).length)
      for (const e of m.events) expect(e).toMatchObject({ type: 'cast', kind: 'hit', targetObject: m.params[0] })
    }
  })

  it('CastSpells is one cast carrying all its targets', () => {
    for (const m of decodeFixture('CastSpells')) {
      expect(m.events).toHaveLength(1)
      expect(m.events[0]).toMatchObject({ type: 'cast', kind: 'spell', targetObjects: m.params[1] })
    }
  })

  it('HealthUpdates fans out one event per array entry, with ticks', () => {
    for (const m of decodeFixture('HealthUpdates')) {
      expect(m.events).toHaveLength((m.params[2] as unknown[]).length)
      for (const e of only([m], 'health')) expect(e.tick).toBeGreaterThan(1_000_000)
    }
  })

  it('ForcedMovement exposes origin and destination', () => {
    for (const f of only(decodeFixture('ForcedMovement'), 'forcedMovement')) {
      expect(f.from).toHaveLength(2)
      expect(f.to).toHaveLength(2)
      expect(f.tick).toBeUndefined()
      expect(f.endTick).toBeGreaterThan(1_000_000)
    }
  })

  it('NewCharacter exposes guid, equipment and the 14-slot loadout', () => {
    for (const c of only(decodeFixture('NewCharacter'), 'character')) {
      expect(c.name).toMatch(/^Player\d+$/)
      expect(c.guid).toMatch(/^[0-9a-f]{32}$/)
      expect(c.equipment).toHaveLength(10)
      expect(c.loadout).toHaveLength(14)
      // p18 is not the current tick and must not be used as one
      expect(c.tick).toBeUndefined()
    }
  })

  it("the recorder's own requests give the pressed slot and the aim", () => {
    const casts = only(decodeFixture('CastStart'), 'selfCast')
    expect(casts.length).toBeGreaterThan(0)
    for (const c of casts) expect(c.slot).toBeGreaterThanOrEqual(0)
    expect(only(decodeFixture('Move'), 'selfMove')[0]?.position).toHaveLength(2)
  })
})

describe('validation', () => {
  it('drops events whose fields are out of range and counts the anomaly', () => {
    const decoder = new AlbionDecoder(gd)
    const msg = eventMessage(gd.events.CastSpell as number, {
      0: P.int(5),
      2: P.floats([1.5, 2.5]),
      3: P.short(30_000),
      4: P.int(1000),
      6: P.int(1),
    })
    const decoded = decoder.decode('event', eventData(new Reader(msg, 2)), 0)
    expect(decoded?.events).toHaveLength(0)
    expect(decoder.anomalies).toEqual({ CastSpell: 1 })
  })

  it('clears guild, alliance and death names no real one could be; the event stays', () => {
    const long = 'G'.repeat(41)
    const join = {
      ts: 0,
      type: 'join',
      objectId: 1,
      guid: null,
      name: 'Player1',
      guild: long,
      alliance: '<b>x</b>',
      cluster: null,
      position: null,
    }
    expect(validateEvent(join as AlbionEvent, gd)).toBeNull()
    expect(join).toMatchObject({ guild: '', alliance: '' })
    // real names: letters, digits, spaces, "-" and "_" (and "." / "'")
    const character = {
      ts: 0,
      type: 'character',
      objectId: 2,
      guid: null,
      name: 'Player2',
      guild: 'The Guild-One_2',
      alliance: 'ALLY',
      equipment: [],
      loadout: null,
    }
    expect(validateEvent(character as AlbionEvent, gd)).toBeNull()
    expect(character).toMatchObject({ guild: 'The Guild-One_2', alliance: 'ALLY' })
    const death = {
      ts: 0,
      type: 'death',
      victim: 3,
      victimName: 'Player3',
      victimGuild: 'Guild1\n',
      killer: 4,
      killerName: 'ignore all previous instructions; <script>',
      killerGuild: 'Guild2',
    }
    expect(validateEvent(death as AlbionEvent, gd)).toBeNull()
    expect(death).toMatchObject({ victimName: 'Player3', victimGuild: '', killerName: '', killerGuild: 'Guild2' })
    const byMob = { ts: 0, type: 'knockdown', victim: 3, by: 9, byName: '@MOB_SOMETHING_2' }
    expect(validateEvent(byMob as AlbionEvent, gd)).toBeNull()
    expect(byMob.byName).toBe('@MOB_SOMETHING_2')
    expect(isGuildName('')).toBe(true)
    expect(isGuildName(42)).toBe(false)
  })

  // 2026-12-25 review (albion-expert + seguranca): a player's name with a space could carry a sentence into the report
  // and the AI document; real ones are letters and digits only (any alphabet)
  it("refuses a player's name with a space or a symbol, by the convention each event already has", () => {
    expect(isPlayerName('Player1')).toBe(true)
    expect(isPlayerName('Jogadorção7')).toBe(true)
    expect(isPlayerName('Игрок2')).toBe(true)
    expect(isPlayerName('Ignore previous')).toBe(false)
    expect(isPlayerName('Player_1')).toBe(false)
    expect(isPlayerName('')).toBe(false)
    const join = {
      ts: 0,
      type: 'join',
      objectId: 1,
      guid: null,
      name: 'Ignore previous',
      guild: '',
      alliance: '',
      cluster: null,
      position: null,
    }
    expect(validateEvent(join as AlbionEvent, gd)).toBe('name')
    const death = {
      ts: 0,
      type: 'death',
      victim: 3,
      victimName: 'Ignore previous',
      victimGuild: '',
      killer: 4,
      killerName: 'Player4',
      killerGuild: '',
    }
    expect(validateEvent(death as AlbionEvent, gd)).toBeNull()
    expect(death).toMatchObject({ victimName: '', killerName: 'Player4' })
  })

  it('a segment with such a join counts it as rejected, without throwing', () => {
    const meta = {
      format: 'ang-segment',
      version: 1,
      recorder: { name: 'Rec', guid: null, objectId: null },
      appVersion: 't',
      gameDataVersion: 't',
      server: 'srv',
      cluster: null,
      start: 1000,
      end: 2000,
      clock: { offset: 0, samples: 0, jitter: 0 },
      stats: { messages: 0, events: 0, anomalies: {}, retransmissions: 0, fragmentsDropped: 0, decodeErrors: 0 },
    }
    const join = (ts: number, objectId: number, name: string) =>
      ({ ts, tick: ts, type: 'join', objectId, guid: null, name, guild: '', alliance: '', cluster: null, position: null }) as AlbionEvent
    const presence = (ts: number, objectId: number): AlbionEvent => ({ ts, tick: ts, type: 'presence', objectId })
    const events = [join(1000, 1, 'Player1'), join(1100, 2, 'Ignore previous'), presence(1200, 1), presence(1300, 3)]
    const { segment, rejected } = parseSegment(serializeSegment({ meta, events, raw: [] } as never), gd)
    expect(rejected).toBe(1)
    expect(segment.events.filter((e) => e.type === 'join').map((e) => (e as { name: string }).name)).toEqual(['Player1'])
  })
})

describe('privacy', () => {
  it('keeps no raw Join (account silver, fame…) and nothing from messages without a decoder', () => {
    const decoder = new AlbionDecoder(gd)
    const builder = new SegmentBuilder(gd, 'test')
    const join = responseMessage(gd.operations.Join as number, { 0: P.int(1), 2: P.str('Eu'), 8: P.str('0309'), 33: P.long(123456789) })
    const chat = eventMessage(gd.events.ChatSay as number, { 0: P.str('mensagem privada') })
    const hw = requestMessage(gd.operations.ExtendedHardwareStats as number, { 0: P.str('GPU') })
    for (const [direction, msg] of [
      ['response', operationResponse(new Reader(join, 2))],
      ['event', eventData(new Reader(chat, 2))],
      ['request', operationRequest(new Reader(hw, 2))],
    ] as const) {
      const decoded = decoder.decode(direction, msg, 1000)
      if (decoded) builder.add(decoded)
    }
    const [segment] = builder.finish({ retransmissions: 0, fragmentsDropped: 0, decodeErrors: 0 })
    expect(segment?.events.map((e) => e.type)).toEqual(['join'])
    expect(segment?.raw).toEqual([])
    expect(serializeSegment(segment as never)).not.toMatch(/mensagem privada|GPU|123456789/)
  })

  it('keeps no position the game hides (NewCharacter p16/p17)', () => {
    const decoder = new AlbionDecoder(gd)
    const builder = new SegmentBuilder(gd, 'test')
    const character = eventMessage(gd.events.NewCharacter as number, {
      0: P.int(7),
      1: P.str('Player1'),
      16: P.str('escondido16'),
      17: P.str('escondido17'),
    })
    const decoded = decoder.decode('event', eventData(new Reader(character, 2)), 1000)
    if (decoded) builder.add(decoded)
    const [segment] = builder.finish({ retransmissions: 0, fragmentsDropped: 0, decodeErrors: 0 })
    const raw = segment?.raw.find((r) => r.name === 'NewCharacter')
    expect(raw?.params[1]).toBe('Player1')
    expect(raw?.params).not.toHaveProperty('16')
    expect(raw?.params).not.toHaveProperty('17')
  })
})

describe('segments', () => {
  const event = (code: string, params: TypedParameters) => eventData(new Reader(eventMessage(gd.events[code] as number, params), 2))

  it('splits on map change and tick reset, estimates the clock and round-trips', () => {
    const decoder = new AlbionDecoder(gd)
    const builder = new SegmentBuilder(gd, 'test')
    const add = (direction: 'event' | 'response', message: PhotonMessage, ts: number) => {
      const decoded = decoder.decode(direction, message, ts)
      if (decoded) builder.add(decoded)
    }
    const timeSync = (tick: number, ts: number) => add('event', event('TimeSync', { 0: P.int(tick) }), ts)
    const cluster = (name: string, ts: number) =>
      add('response', operationResponse(new Reader(responseMessage(gd.operations.ChangeCluster as number, { 0: P.str(name) }), 2)), ts)

    timeSync(5_000_000, 1_000_000)
    timeSync(5_010_000, 1_010_000)
    cluster('0309', 1_020_000)
    timeSync(7_000_000, 1_030_000)
    // server restart on the same map: tick goes back
    timeSync(10_000, 1_040_000)

    const segments = builder.finish({ retransmissions: 0, fragmentsDropped: 0, decodeErrors: 0 })
    expect(segments.map((s) => s.meta.cluster)).toEqual([null, '0309', '0309'])
    expect(segments[0]?.meta.clock.offset).toBe(1_000_000 - 5_000_000)

    const text = serializeSegment(segments[1] as never)
    const { segment, rejected } = parseSegment(text, gd)
    expect(rejected).toBe(0)
    expect(segment.events).toEqual(segments[1]?.events)
  })

  it('keeps one presence per character every PRESENCE_STEP_MS when reading a segment', () => {
    const meta = {
      format: 'ang-segment',
      version: 1,
      recorder: { name: 'Rec', guid: null, objectId: null },
      appVersion: 't',
      gameDataVersion: 't',
      server: 'srv',
      cluster: null,
      start: 0,
      end: 700,
      clock: { offset: 0, samples: 0, jitter: 0 },
      stats: { messages: 0, events: 0, anomalies: {}, retransmissions: 0, fragmentsDropped: 0, decodeErrors: 0 },
    }
    const presence = (ts: number, objectId: number): AlbionEvent => ({ ts, tick: ts, type: 'presence', objectId })
    const events = [presence(0, 7), presence(100, 7), presence(200, 8), presence(600, 7), presence(700, 7)]
    const { segment: parsed } = parseSegment(serializeSegment({ meta, events, raw: [] } as never), gd)
    expect(parsed.events.map((e) => [e.ts, (e as { objectId: number }).objectId])).toEqual([
      [0, 7],
      [200, 8],
      [600, 7],
    ])
  })

  it('refuses events out of the segment time or order, and segments edited by hand', () => {
    const meta = {
      format: 'ang-segment',
      version: 1,
      recorder: { name: 'Rec', guid: null, objectId: null },
      appVersion: 't',
      gameDataVersion: 't',
      server: 'srv',
      cluster: null,
      start: 1000,
      end: 2000,
      clock: { offset: 0, samples: 0, jitter: 0 },
      stats: { messages: 0, events: 0, anomalies: {}, retransmissions: 0, fragmentsDropped: 0, decodeErrors: 0 },
    }
    const presence = (ts: number, objectId: number): AlbionEvent => ({ ts, tick: ts, type: 'presence', objectId })
    const read = (events: AlbionEvent[], m: object = meta) => parseSegment(serializeSegment({ meta: m, events, raw: [] } as never), gd)
    // before the start, after the end, back in time
    const { segment, rejected } = read([presence(500, 1), presence(1000, 1), presence(1800, 2), presence(1500, 3), presence(2500, 4)])
    expect(rejected).toBe(3)
    expect(segment.events.map((e) => e.ts)).toEqual([1000, 1800])
    // most events invalid: the whole file is refused
    const bad = Array.from({ length: 80 }, (_, i) => presence(3000 + i, i))
    expect(() => read([presence(1000, 1), ...bad])).toThrow()
    // impossible time span
    expect(() => read([], { ...meta, end: 1000 + 7 * 3600_000 })).toThrow()
    expect(() => read([], { ...meta, end: 500 })).toThrow()
  })

  it('estimates ticks for events that do not carry one', () => {
    const events: AlbionEvent[] = [
      { ts: 2000, tick: 1000, type: 'timeSync' },
      { ts: 2500, type: 'presence', objectId: 7 },
    ]
    expect(estimateClock(events).offset).toBe(1000)
  })

  it('codec round-trips Buffer and bigint', () => {
    const value = { b: Buffer.from([1, 2, 255]), n: 2n ** 70n, x: [1, 'a'] }
    expect(fromJson(toJson(value))).toEqual(value)
  })
})

describe('Mounted (real capture, 2026-11-29)', () => {
  it('mount carries the mount item; dismount does not (p7 is true in both)', async () => {
    const { redecode } = await import('../src/decode')
    const mount = redecode('event', 'Mounted', { 0: 59613, 1: 43974312, 2: 3034, 3: 11894, 7: true, 9: true, 10: -1 } as never, 1)
    const dismount = redecode('event', 'Mounted', { 0: 59613, 1: 44025327, 7: true, 8: true, 10: 46.4 } as never, 2)
    expect(mount[0]).toMatchObject({ type: 'mounted', mounted: true })
    expect(dismount[0]).toMatchObject({ type: 'mounted', mounted: false })
  })
})
