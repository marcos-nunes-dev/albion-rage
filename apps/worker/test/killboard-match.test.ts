import { describe, expect, it } from 'vitest'
import { sameFight } from '../src/killboard'

const players = (names: string[], dead: string[] = []) =>
  Object.fromEntries(names.map((name, i) => [String(i), { name, deaths: dead.includes(name) ? 1 : 0 }]))
const sliced = ['Player1', 'Player2', 'Player3', 'Player4', 'Player5', 'Player6']

// 2026-12-02: SLICED fought Guild2 at 00:14-00:21 (official battle 00:16) and Guild3/Guild4
// at 00:23-00:54; the second fight was confirmed by the first one's official battle
const fight = {
  start: '2026-12-02T00:23:07Z',
  end: '2026-12-02T00:54:04Z',
  names: new Set([...sliced, 'Enemy1', 'Enemy2', 'Enemy3'].map((n) => n.toLowerCase())),
  deaths: [
    { victim: 'Enemy1', by: 'Player2', at: '2026-12-02T00:25:00Z' },
    { victim: 'Enemy2', by: 'Player3', at: '2026-12-02T00:42:00Z' },
  ],
}

describe('an official battle is the recorded fight', () => {
  it('not the same guild’s fight just before it, with the same people', () => {
    const before = {
      id: 1,
      startTime: '2026-12-02T00:16:15.3728Z',
      endTime: '2026-12-02T00:20:47Z',
      totalFame: 4474170,
      totalKills: 13,
      players: players([...sliced, 'Rival1']),
    }
    expect(sameFight(fight, before)).toBe(false)
  })

  it('the battle at the same time, with the recorded dead in it', () => {
    const same = {
      id: 2,
      startTime: '2026-12-02T00:24:00Z',
      endTime: '2026-12-02T00:53:00Z',
      totalFame: 9e6,
      totalKills: 30,
      players: players([...sliced, 'Enemy1', 'Enemy2'], ['Enemy1', 'Enemy2']),
    }
    expect(sameFight(fight, same)).toBe(true)
  })

  it("the recorded dead in it, but not dying in it: the same people's other fight (2026-12-20)", () => {
    const there = {
      id: 4,
      startTime: '2026-12-02T00:24:00Z',
      endTime: '2026-12-02T00:53:00Z',
      totalFame: 9e6,
      totalKills: 30,
      players: players([...sliced, 'Enemy1', 'Enemy2'], ['Player1', 'Player2']),
    }
    expect(sameFight(fight, there)).toBe(false)
  })

  it('they died in it, but at another moment than recorded: not this fight', () => {
    const earlier = {
      id: 5,
      startTime: '2026-12-02T00:18:00Z',
      endTime: '2026-12-02T00:22:30Z',
      totalFame: 9e6,
      totalKills: 30,
      players: players([...sliced, 'Enemy1', 'Enemy2'], ['Enemy1', 'Enemy2']),
    }
    expect(sameFight(fight, earlier)).toBe(false)
  })

  it('at the same time but without the recorded dead: another fight in the zone', () => {
    const other = {
      id: 3,
      startTime: '2026-12-02T00:30:00Z',
      endTime: '2026-12-02T00:40:00Z',
      totalFame: 1e6,
      totalKills: 5,
      players: players([...sliced, 'Someone']),
    }
    expect(sameFight(fight, other)).toBe(false)
  })
})
