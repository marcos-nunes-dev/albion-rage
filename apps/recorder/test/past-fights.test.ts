import type { AlbionEvent, RecordingSegment } from '@ang/albion'
import { describe, expect, it } from 'vitest'
import { findFights } from '../src/main/past-fights'

const S = 1000
const seg = (cluster: string, start: number, end: number, events: AlbionEvent[]) =>
  ({ meta: { start, end, cluster, recorder: { name: 'Rec' } }, events, raw: [] }) as unknown as RecordingSegment

const who = (ts: number, objectId: number, name: string, guild: string, alliance = '') =>
  ({ ts, type: objectId === 1 ? 'join' : 'character', objectId, name, guild, alliance }) as unknown as AlbionEvent
const hit = (ts: number, causer: number, target: number, change = -300) =>
  ({ ts, type: 'health', causer, target, change }) as unknown as AlbionEvent
const died = (ts: number, victimName: string, victimGuild: string, killerName: string, killerGuild: string) =>
  ({ ts, type: 'death', victim: 0, victimName, victimGuild, killer: null, killerName, killerGuild }) as unknown as AlbionEvent

// our side: Rec (1), Ally (2), Other guild same alliance (3); theirs: Foe1 (7), Foe2 (8)
const people = [
  who(0, 1, 'Rec', 'SLICED', 'ALLY'),
  who(0, 2, 'Ally', 'SLICED', 'ALLY'),
  who(0, 3, 'Friend', 'OUTRA', 'ALLY'),
  who(0, 7, 'Foe1', 'RIVAIS'),
  who(0, 8, 'Foe2', 'RIVAIS'),
]

describe('fights found in a recording made without a session', () => {
  it('a real fight (hits between sides and a death) out of hours of farming, with its margin', () => {
    const fight = [hit(3600 * S, 1, 7), hit(3610 * S, 7, 2), hit(3620 * S, 3, 8), died(3630 * S, 'Foe1', 'RIVAIS', 'Rec', 'SLICED')]
    const [found, ...rest] = findFights([seg('0317', 0, 8 * 3600 * S, [...people, ...fight])])
    expect(rest).toHaveLength(0)
    expect(found?.from).toBe(3580 * S)
    expect(found?.to).toBe(3650 * S)
    expect(found?.cluster).toBe('0317')
    expect([found?.deaths, found?.ourKills, found?.ourDeaths]).toEqual([1, 1, 0])
    expect(found?.players.filter((p) => p.ours).map((p) => p.name)).toEqual(['Ally', 'Friend', 'Rec'])
  })

  it('allies hitting each other (a duel, a reflect) is no fight; a lone death without 4 players is no fight', () => {
    const noise = [hit(100 * S, 1, 2), hit(101 * S, 2, 3), died(500 * S, 'Foe1', 'RIVAIS', 'Rec', 'SLICED')]
    expect(findFights([seg('0301', 0, 1000 * S, [...people, ...noise])])).toEqual([])
  })

  it('a zone change splits the fighting in two, each in its own map', () => {
    const a = [...people, hit(100 * S, 1, 7), hit(110 * S, 3, 8), died(115 * S, 'Foe2', 'RIVAIS', 'Friend', 'OUTRA')]
    const b = [...people, hit(130 * S, 2, 7), hit(140 * S, 7, 1), hit(142 * S, 8, 3), died(145 * S, 'Foe1', 'RIVAIS', 'Ally', 'SLICED')]
    const fights = findFights([seg('0301', 0, 120 * S, a), seg('0317', 120 * S, 300 * S, b)], ['a.ndjson.gz', 'b.ndjson.gz'])
    expect(fights.map((f) => [f.cluster, f.files])).toEqual([
      ['0301', ['a.ndjson.gz']],
      ['0317', ['b.ndjson.gz']],
    ])
    // the margin stays inside each fight's own map
    expect(fights[0]?.to).toBe(120 * S)
    expect(fights[1]?.from).toBe(120 * S)
  })
})
