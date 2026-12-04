import type { GameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import { type AlbionEvent, SegmentBuilder } from '../src'

const gd = { version: 'test' } as unknown as GameData
const counters = { retransmissions: 0, fragmentsDropped: 0, decodeErrors: 0 }
const at = (ts: number, e: object) => ({ ts, ...e }) as AlbionEvent

describe('a run of the app over several maps', () => {
  it('builds a finished map once: the same segment on every save, and new maps leave it as it was', () => {
    const b = new SegmentBuilder(gd, 'test')
    b.addLocal(at(1000, { type: 'cluster', cluster: 'A' }))
    b.addLocal(at(1500, { type: 'signal', key: 'F1', kind: 'attack' }))
    b.addLocal(at(2000, { type: 'cluster', cluster: 'B' }))
    b.addLocal(at(2500, { type: 'signal', key: 'F2', kind: 'attack' }))
    const first = b.finish(counters)
    expect(first.map((s) => [s.meta.cluster, s.events.length])).toEqual([
      ['A', 2],
      ['B', 2],
    ])
    // the map being recorded grows; the finished one is the very same segment, untouched
    b.addLocal(at(3000, { type: 'signal', key: 'F3', kind: 'attack' }))
    const second = b.finish(counters)
    expect(second[0]).toBe(first[0])
    expect(second.map((s) => s.events.length)).toEqual([2, 3])
    // the map that was current is finished once a third one starts: built once from then on
    b.addLocal(at(4000, { type: 'cluster', cluster: 'C' }))
    b.addLocal(at(4500, { type: 'signal', key: 'F4', kind: 'attack' }))
    const third = b.finish(counters)
    expect(third.map((s) => [s.meta.cluster, s.events.length])).toEqual([
      ['A', 2],
      ['B', 3],
      ['C', 2],
    ])
    expect(b.finish(counters)[1]).toBe(third[1])
  })
})
