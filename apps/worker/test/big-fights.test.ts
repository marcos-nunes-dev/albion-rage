import type { RecordingSegment } from '@ang/albion'
import { describe, expect, it } from 'vitest'
import { chooseFull, coverageUnits, fightGroups, lighten, type RecordingRow } from '../src/analyze'

const MIN = 60_000
const row = (path: string, cluster: string | null, from: number, to: number): RecordingRow => ({
  storage_path: path,
  uploaded_at: '2026-12-02T00:00:00Z',
  session_id: 's',
  user_id: 'u',
  cluster,
  start_at: new Date(from * MIN).toISOString(),
  end_at: new Date(to * MIN).toISOString(),
})

describe('a long session, one fight at a time', () => {
  it('groups the parts of one map at touching times, across recorders', () => {
    const groups = fightGroups([
      row('a1', '2358', 0, 30),
      row('b1', '2358', 5, 28),
      // the same map 8 minutes after the last part: the same fight
      row('a2', '2358', 38, 45),
      row('c1', '0301', 46, 50),
      // the first map again, an hour later: another fight
      row('a3', '2358', 110, 120),
      // saved before its map was known: with what it touches
      row('n1', null, 47, 49),
    ])
    expect(groups.map((g) => g.map((r) => r.storage_path).sort())).toEqual([['a1', 'a2', 'b1'], ['c1', 'n1'], ['a3']])
  })
})

describe('a fight bigger than the memory budget', () => {
  const item = (name: string, units: string[], events: number) => ({ name, units: new Set(units), events })

  it('reads whole the recorders that see the most, two side by side counting about once', () => {
    const front = item('front', ['p1', 'p2', 'p3', 'p4'], 100)
    const besideFront = item('beside', ['p1', 'p2', 'p3'], 100)
    const back = item('back', ['p5', 'p6'], 100)
    expect(chooseFull([front, besideFront, back], 250).map((x) => x.name)).toEqual(['front', 'back'])
  })

  it('always reads one whole, even past the budget, and stops when nothing new is seen', () => {
    expect(chooseFull([item('huge', ['p1'], 10_000)], 100).map((x) => x.name)).toEqual(['huge'])
    expect(chooseFull([item('a', ['p1'], 10), item('b', ['p1'], 10)], 1_000).map((x) => x.name)).toEqual(['a'])
  })

  it('keeps of the other recorders what only they have: their own skills, moves, identity and the falls', () => {
    const events = [
      { ts: 1, type: 'presence', objectId: 7 },
      { ts: 2, type: 'cast', caster: 7 },
      { ts: 3, type: 'selfCast', slot: 2 },
      { ts: 4, type: 'selfMove' },
      { ts: 5, type: 'death', victim: 7 },
      { ts: 6, type: 'health', target: 7 },
    ]
    const seg = { meta: { server: 's', cluster: '2358' }, events, raw: [{ name: 'X' }] } as unknown as RecordingSegment
    expect(coverageUnits(seg)).toEqual(new Set(['s|2358|7|0']))
    const light = lighten(seg)
    expect(light.events.map((e) => e.type)).toEqual(['selfCast', 'selfMove', 'death'])
    expect(light.raw).toEqual([])
  })
})
