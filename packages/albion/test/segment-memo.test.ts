import type { GameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import { type AlbionEvent, type RecordingSegment, SegmentBuilder, serializedChunks, serializeSegment } from '../src'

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
