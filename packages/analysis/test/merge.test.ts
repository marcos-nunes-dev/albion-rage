import type { AlbionEvent, RecordingSegment } from '@ang/albion'
import { describe, expect, it } from 'vitest'
import { mergeSegments } from '../src'

function segment(
  recorder: string,
  events: AlbionEvent[],
  opts: { server?: string; cluster?: string; offset?: number } = {},
): RecordingSegment {
  return {
    meta: {
      format: 'ang-segment',
      version: 1,
      recorder: { name: recorder, guid: null, objectId: recorder.length },
      appVersion: 'test',
      gameDataVersion: 'test',
      server: opts.server ?? 'srv',
      cluster: opts.cluster ?? '0309',
      start: events[0]?.ts ?? 0,
      end: events.at(-1)?.ts ?? 0,
      clock: { offset: opts.offset ?? 1000, samples: 1, jitter: 0 },
      stats: { messages: 0, events: events.length, anomalies: {}, retransmissions: 0, fragmentsDropped: 0, decodeErrors: 0 },
    },
    events,
    raw: [],
  }
}

const hit = (tick: number, causer = 1, change = -100): AlbionEvent => ({
  ts: tick + 1000,
  tick,
  type: 'health',
  target: 2,
  causer,
  change,
  newHealth: 500,
  effectType: 1,
  effectOrigin: 3,
  spell: 10,
})

const kill = (tick: number, estimated: boolean): AlbionEvent =>
  ({ ts: tick + 1000, tick, tickEstimated: estimated, type: 'kill', killer: 1, victim: 2, victimName: 'Inimigo' }) as unknown as AlbionEvent

describe('mergeSegments', () => {
  it('one kill, whichever recorder estimated its tick and in which order (estimated before or after the real one)', () => {
    for (const estimatedTick of [900, 1100]) {
      const [battle] = mergeSegments([segment('A', [hit(800), kill(estimatedTick, true)]), segment('B', [hit(800), kill(1000, false)])])
      const kills = battle?.events.filter((e) => e.type === 'kill') ?? []
      expect(kills).toHaveLength(1)
      expect(kills[0]?.t).toBe(1000)
    }
  })

  it('counts an event seen by two recorders once', () => {
    const [battle] = mergeSegments([segment('A', [hit(100)]), segment('B', [hit(100)])])
    expect(battle?.events.filter((e) => e.type === 'health')).toHaveLength(1)
    expect(battle?.stats.corroborated).toBe(1)
    expect(battle?.events[0]?.seenBy).toEqual([0, 1])
  })

  it('keeps real repeats: two identical hits seen by both recorders stay two (max, not sum)', () => {
    const [battle] = mergeSegments([segment('A', [hit(100), hit(100)]), segment('B', [hit(100), hit(100)])])
    expect(battle?.events.filter((e) => e.type === 'health')).toHaveLength(2)
  })

  it("collapses a recorder's overlapping segments (the same stretch uploaded twice, autosave + final save)", () => {
    const signal = { ts: 1300, tick: 300, type: 'signal', key: 'Q', kind: 'attack' } as unknown as AlbionEvent
    const once = mergeSegments([segment('A', [hit(100), hit(100), hit(200, 3), signal])])
    const twice = mergeSegments([segment('A', [hit(100), hit(100), hit(200, 3), signal]), segment('A', [hit(100), hit(200, 3), signal])])
    expect(twice[0]?.events.filter((e) => e.type === 'health')).toHaveLength(3)
    expect(twice[0]?.events.length).toBe(once[0]?.events.length)
    expect(twice[0]?.own.get(0)?.filter((e) => e.type === 'signal')).toHaveLength(1)
    expect(twice[0]?.recorders).toHaveLength(1)
  })

  it('unions what each recorder alone saw', () => {
    const [battle] = mergeSegments([segment('A', [hit(100), hit(200, 3)]), segment('B', [hit(100), hit(300, 4)])])
    expect(battle?.events.filter((e) => e.type === 'health')).toHaveLength(3)
  })

  it('matches events with estimated ticks within the jitter tolerance only', () => {
    const presence = (tick: number): AlbionEvent => ({ ts: tick, tick, tickEstimated: true, type: 'presence', objectId: 7 })
    const [battle] = mergeSegments([segment('A', [hit(1), presence(1000)]), segment('B', [hit(1), presence(1120), presence(5000)])])
    expect(battle?.events.filter((e) => e.type === 'presence')).toHaveLength(2)
  })

  it('does not merge different servers, maps, or recordings far apart in time', () => {
    const battles = mergeSegments([
      segment('A', [hit(100)]),
      segment('B', [hit(100)], { server: 'other' }),
      segment('C', [hit(100)], { cluster: '0301' }),
      segment('D', [hit(100 + 3_600_000)]),
    ])
    expect(battles).toHaveLength(4)
  })

  it('does not merge recordings whose object ids name different characters (other instance)', () => {
    const character = (name: string): AlbionEvent => ({
      ts: 0,
      tick: 50,
      type: 'character',
      objectId: 9,
      guid: null,
      name,
      guild: '',
      alliance: '',
      equipment: [],
      loadout: null,
    })
    const battles = mergeSegments([segment('A', [character('Ana'), hit(100)]), segment('B', [character('Beto'), hit(100)])])
    expect(battles).toHaveLength(2)
  })

  it("finds a recorder's own character from its key presses when the session started inside the map (no Join)", () => {
    const press = (ts: number, spell: number): AlbionEvent => ({
      ts,
      tick: ts,
      type: 'selfCast',
      slot: 0,
      spell,
      aim: null,
      targetObject: null,
    })
    const cast = (ts: number, caster: number, spell: number): AlbionEvent => ({
      ts,
      tick: ts,
      type: 'cast',
      kind: 'spell',
      caster,
      spell,
      seq: 1,
      target: null,
      targetObject: null,
    })
    const events: AlbionEvent[] = []
    for (const [i, spell] of [5, 6, 5, 7].entries()) {
      const t = 10_000 * (i + 1)
      events.push(press(t, spell), cast(t + 150, 69055, spell))
      if (i === 0) events.push(cast(t + 300, 70001, spell)) // someone else casting the same spell
    }
    const [battle] = mergeSegments([segment('A', events)])
    expect(battle?.recorders[0]?.objectId).toBe(69055)
  })
})
