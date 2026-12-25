// A battle's rebuild budget (2026-12-24 review): the least time between two builds grows with the builds of its
// day, a session's analysis links at most MAX_LINKED_FIGHTS fights, and only a battle whose line of the session
// changed (or that the session joined or left) is marked changed.

import type { BattleReport } from '@ang/analysis'
import { describe, expect, it } from 'vitest'
import { changedLinks, fightsToLink, MAX_LINKED_FIGHTS, REBUILD_GAPS_MS, rebuildGapMs } from '../src/battles'

type Fight = BattleReport['battles'][number]
const MIN = 60_000

/** A fight of `n` players a side, all fighting, with deaths (a real battle), or a skirmish nobody died in. */
const fight = (n: number, deaths = 5): Fight =>
  ({
    players: Array.from({ length: n * 2 }, (_, i) => ({
      name: `Player${i}`,
      friendly: i < n,
      metrics: { damageToPlayers: 1, damageFromOpponents: 1 },
    })),
    score: { kills: 0, deaths: 0, allDeaths: deaths, byGuild: [] },
  }) as unknown as Fight

describe('the least time between two builds of one battle', () => {
  it('none before the first build, then 5, 15 and an hour from then on', () => {
    expect(rebuildGapMs(0)).toBe(0)
    expect(rebuildGapMs(1)).toBe(5 * MIN)
    expect(rebuildGapMs(2)).toBe(15 * MIN)
    expect(rebuildGapMs(3)).toBe(60 * MIN)
    expect(rebuildGapMs(40)).toBe(60 * MIN)
    expect(REBUILD_GAPS_MS).toEqual([5 * MIN, 15 * MIN, 60 * MIN])
  })
  it('no gaps (the tests run at once): never waits', () => {
    expect(rebuildGapMs(5, [])).toBe(0)
  })
})

describe("the fights of a session's analysis linked to battles", () => {
  it('only real fights, in their order', () => {
    expect(fightsToLink([fight(5), fight(5, 0), fight(2), fight(8)])).toEqual([0, 3])
  })
  it(`at most ${MAX_LINKED_FIGHTS}, the biggest kept`, () => {
    const many = Array.from({ length: 14 }, (_, i) => fight(4 + i))
    const linked = fightsToLink(many)
    expect(linked).toHaveLength(MAX_LINKED_FIGHTS)
    // the 4 smallest (indices 0..3) are left out
    expect(linked).toEqual([4, 5, 6, 7, 8, 9, 10, 11, 12, 13])
  })
})

describe('the battles a re-link changed', () => {
  const lines = (entries: [string, string][]) => new Map(entries)
  it('the same lines: nothing marked (a re-analysis that left the fight as it was)', () => {
    const before = lines([
      ['b1', 'aaa'],
      ['b2', 'bbb'],
    ])
    expect(changedLinks(before, new Map(before))).toEqual({ changed: [], joinedOrLeft: [] })
  })
  it('another line marks that battle only; joined and left ones are marked and start their tries over', () => {
    const before = lines([
      ['b1', 'aaa'],
      ['b2', 'bbb'],
      ['gone', 'ccc'],
    ])
    const after = lines([
      ['b1', 'aaa'],
      ['b2', 'bbx'],
      ['new', 'ddd'],
    ])
    const { changed, joinedOrLeft } = changedLinks(before, after)
    expect(new Set(changed)).toEqual(new Set(['b2', 'new', 'gone']))
    expect(new Set(joinedOrLeft)).toEqual(new Set(['new', 'gone']))
  })
})
