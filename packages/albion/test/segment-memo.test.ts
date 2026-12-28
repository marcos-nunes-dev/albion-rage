import type { GameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import {
  type AlbionEvent,
  confirmedCluster,
  type RecordingSegment,
  SegmentBuilder,
  STATE_EVENT_TYPES,
  STATE_TYPES,
  serializedChunks,
  serializeSegment,
} from '../src'

const gd = { version: 'test' } as unknown as GameData
const counters = { retransmissions: 3, fragmentsDropped: 0, decodeErrors: 0 }
const at = (ts: number, e: object) => ({ ts, ...e }) as AlbionEvent

describe('a run of the app over several maps', () => {
  it('hands each finished map out once (drain) and keeps only the map being recorded', () => {
    const b = new SegmentBuilder(gd, 'test', { keepRaw: false })
    b.addLocal(at(1000, { type: 'cluster', cluster: 'A' }))
    b.addLocal(at(1500, { type: 'signal', key: 'F1', kind: 'attack' }))
    expect(b.finishedMaps).toBe(0)
    b.addLocal(at(2000, { type: 'cluster', cluster: 'B' }))
    b.addLocal(at(2500, { type: 'signal', key: 'F2', kind: 'attack' }))
    expect(b.finishedMaps).toBe(1)
    const drained = b.drain()
    expect(drained.map((s) => [s.meta.cluster, s.events.length, s.meta.stats.retransmissions])).toEqual([['A', 2, 0]])
    expect(b.finishedMaps).toBe(0)
    expect(b.drain()).toEqual([])
    // a save sees only the map being recorded, with the capture's counters
    b.addLocal(at(3000, { type: 'signal', key: 'F3', kind: 'attack' }))
    expect(b.finish(counters).map((s) => [s.meta.cluster, s.events.length, s.meta.stats.retransmissions])).toEqual([['B', 3, 3]])
    b.addLocal(at(4000, { type: 'cluster', cluster: 'C' }))
    expect(b.drain().map((s) => [s.meta.cluster, s.events.length])).toEqual([['B', 3]])
    expect(b.finish(counters).map((s) => s.meta.cluster)).toEqual(['C'])
  })

  it('without drain, finish still gives every map (the CLI reads a whole capture at once)', () => {
    const b = new SegmentBuilder(gd, 'test')
    b.addLocal(at(1000, { type: 'cluster', cluster: 'A' }))
    b.addLocal(at(2000, { type: 'cluster', cluster: 'B' }))
    b.addLocal(at(2500, { type: 'signal', key: 'F2', kind: 'attack' }))
    expect(b.finish(counters).map((s) => [s.meta.cluster, s.meta.stats.retransmissions])).toEqual([
      ['A', 0],
      ['B', 3],
    ])
  })
})

// 2026-12-21 audit: a ChangeCluster to 1203 with no Join after it; the recorder stayed in 0308 and its
// fight became a battle of its own, apart from the same fight recorded by someone who joined 0308
describe('a map change the game never completed', () => {
  const join = (ts: number, cluster: string) =>
    at(ts, { type: 'join', objectId: 1, guid: null, name: 'Player1', guild: 'Guild1', alliance: '', cluster, position: null })
  it('a ChangeCluster without its Join within the grace leaves the map unknown, its event out', () => {
    const b = new SegmentBuilder(gd, 'test')
    b.addLocal(join(1000, 'A'))
    b.addLocal(at(2000, { type: 'cluster', cluster: 'B' }))
    b.addLocal(at(2500, { type: 'signal', key: 'F1', kind: 'attack' }))
    b.addLocal(at(40_000, { type: 'signal', key: 'F2', kind: 'attack' }))
    const [, second] = b.finish(counters)
    expect(second?.meta.cluster).toBeNull()
    expect(second?.events.some((e) => e.type === 'cluster')).toBe(false)
  })
  it('a ChangeCluster whose Join came keeps its map', () => {
    const b = new SegmentBuilder(gd, 'test')
    b.addLocal(at(2000, { type: 'cluster', cluster: 'B' }))
    b.addLocal(join(4000, 'B'))
    b.addLocal(at(40_000, { type: 'signal', key: 'F2', kind: 'attack' }))
    expect(b.finish(counters).map((s) => s.meta.cluster)).toEqual(['B'])
  })
  it('a file read on the server: its map only when its events back it (files of older apps)', () => {
    const seg = (events: AlbionEvent[]) => ({ meta: { cluster: 'B' } as RecordingSegment['meta'], events })
    expect(
      confirmedCluster(seg([at(2000, { type: 'cluster', cluster: 'B' }), at(40_000, { type: 'signal', key: 'F', kind: 'attack' })])),
    ).toBeNull()
    expect(confirmedCluster(seg([at(2000, { type: 'cluster', cluster: 'B' }), join(3000, 'B')]))).toBe('B')
    // a part cut mid-map starts with the map's join (stateContext): backed
    expect(confirmedCluster(seg([join(500, 'B'), at(40_000, { type: 'signal', key: 'F', kind: 'attack' })]))).toBe('B')
    // nothing in the file about the map (a recorder that opened the app inside it): kept as it came
    expect(confirmedCluster(seg([at(40_000, { type: 'signal', key: 'F', kind: 'attack' })]))).toBe('B')
  })
})

describe('serialized in pieces', () => {
  it('gives the same text as serializeSegment, whatever the piece size', () => {
    const b = new SegmentBuilder(gd, 'test')
    b.addLocal(at(1000, { type: 'cluster', cluster: 'A' }))
    for (let i = 0; i < 25; i++) b.addLocal(at(1100 + i, { type: 'signal', key: `F${i}`, kind: 'attack' }))
    const [segment] = b.finish(counters) as [RecordingSegment]
    segment.raw.push({ ts: 1200, direction: 'event', name: 'Mounted', code: 1, params: { 0: 1 } })
    const whole = serializeSegment(segment)
    for (const lines of [1, 7, 26, 27, 2000]) expect([...serializedChunks(segment, lines)].join('')).toBe(whole)
    expect([...serializedChunks(segment, 7)]).toHaveLength(4)
  })
})

describe('state events', () => {
  it('every type carried at the top of a piece is a state event, so no fight starts at it', () => {
    for (const type of STATE_TYPES) expect(STATE_EVENT_TYPES.has(type)).toBe(true)
    for (const type of ['timeSync', 'leave', 'mob']) expect(STATE_EVENT_TYPES.has(type)).toBe(true)
  })
})
