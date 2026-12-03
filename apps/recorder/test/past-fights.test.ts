import type { AlbionEvent, RecordingSegment } from '@ang/albion'
import { describe, expect, it } from 'vitest'
import { findFights } from '../src/main/past-fights'

const S = 1000
const seg = (cluster: string, start: number, end: number, events: AlbionEvent[]) =>
  ({ meta: { start, end, cluster, recorder: { name: 'Rec' } }, events, raw: [] }) as unknown as RecordingSegment

const who = (objectId: number, name: string, guild: string, alliance = '') =>
  ({ ts: 0, type: objectId === 1 ? 'join' : 'character', objectId, name, guild, alliance }) as unknown as AlbionEvent
const hit = (ts: number, causer: number, target: number, change = -300) =>
  ({ ts, type: 'health', causer, target, change }) as unknown as AlbionEvent
const died = (ts: number, victimName: string, victimGuild: string, killerName: string, killerGuild: string) =>
  ({ ts, type: 'death', victim: 0, victimName, victimGuild, killer: null, killerName, killerGuild }) as unknown as AlbionEvent

// our side: Rec (1), Ally1-2 (2-3), Friend (4, another guild in the alliance); theirs: Foe1-5 (11-15)
const ours = [
  who(1, 'Rec', 'SLICED', 'ALLY'),
  who(2, 'Ally1', 'SLICED', 'ALLY'),
  who(3, 'Ally2', 'SLICED', 'ALLY'),
  who(4, 'Friend', 'OUTRA', 'ALLY'),
]
const theirs = [11, 12, 13, 14, 15].map((id) => who(id, `Foe${id - 10}`, 'RIVAIS'))
const people = [...ours, ...theirs]
/** Each of ours hits a foe and each foe hits one of ours, from `at` on, one hit a second. */
const exchange = (at: number, foes = [11, 12, 13, 14], mine = [1, 2, 3, 4]) => [
  ...mine.map((id, i) => hit((at + i) * S, id, foes[i % foes.length] as number)),
  ...foes.map((id, i) => hit((at + 4 + i) * S, id, mine[i % mine.length] as number)),
]

describe('fights found in a recording made without a session', () => {
  it('a real fight (4+ fighting on each side, 2+ deaths) out of hours of farming, with its margin', () => {
    const fight = [
      ...exchange(3600),
      died(3620 * S, 'Foe1', 'RIVAIS', 'Rec', 'SLICED'),
      died(3625 * S, 'Ally1', 'SLICED', 'Foe2', 'RIVAIS'),
    ]
    const [found, ...rest] = findFights([seg('0317', 0, 8 * 3600 * S, [...people, ...fight])])
    expect(rest).toHaveLength(0)
    expect(found?.from).toBe(3580 * S)
    expect(found?.to).toBe(3645 * S)
    expect(found?.cluster).toBe('0317')
    expect([found?.deaths, found?.ourKills, found?.ourDeaths]).toEqual([2, 1, 1])
    expect(found?.players.filter((p) => p.ours).map((p) => p.name)).toEqual(['Ally1', 'Ally2', 'Friend', 'Rec'])
  })

  it('not a fight: a lone death, a gank (one side under 4), allies hitting each other', () => {
    const lone = [...exchange(100), died(110 * S, 'Foe1', 'RIVAIS', 'Rec', 'SLICED')]
    expect(findFights([seg('0301', 0, 1000 * S, [...people, ...lone])])).toEqual([])
    const gank = [hit(100 * S, 1, 11), hit(101 * S, 2, 11), hit(102 * S, 3, 11), hit(103 * S, 4, 11), hit(104 * S, 11, 1)]
    const ganked = [...gank, died(105 * S, 'Foe1', 'RIVAIS', 'Rec', 'SLICED'), died(106 * S, 'Foe2', 'RIVAIS', 'Ally1', 'SLICED')]
    expect(findFights([seg('0301', 0, 1000 * S, [...people, ...ganked])])).toEqual([])
    const allies = [
      hit(100 * S, 1, 2),
      hit(101 * S, 2, 3),
      hit(102 * S, 3, 4),
      died(103 * S, 'Ally1', 'SLICED', 'Rec', 'SLICED'),
      died(104 * S, 'Ally2', 'SLICED', 'Rec', 'SLICED'),
    ]
    expect(findFights([seg('0301', 0, 1000 * S, [...people, ...allies])])).toEqual([])
  })

  it('a zone change splits the fighting in two, each in its own map', () => {
    const a = [
      ...people,
      ...exchange(80),
      died(95 * S, 'Foe2', 'RIVAIS', 'Friend', 'OUTRA'),
      died(96 * S, 'Foe3', 'RIVAIS', 'Rec', 'SLICED'),
    ]
    const b = [
      ...people,
      ...exchange(125),
      died(140 * S, 'Foe1', 'RIVAIS', 'Ally1', 'SLICED'),
      died(141 * S, 'Foe4', 'RIVAIS', 'Ally2', 'SLICED'),
    ]
    const fights = findFights([seg('0301', 0, 120 * S, a), seg('0317', 120 * S, 300 * S, b)], ['a.ndjson.gz', 'b.ndjson.gz'])
    expect(fights.map((f) => [f.cluster, f.files])).toEqual([
      ['0301', ['a.ndjson.gz']],
      ['0317', ['b.ndjson.gz']],
    ])
    // the margin stays inside each fight's own map
    expect(fights[0]?.to).toBe(116 * S)
    expect(fights[1]?.from).toBe(120 * S)
  })
})
