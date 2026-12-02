import { describe, expect, it } from 'vitest'
import { sameFight } from '../src/killboard'

const players = (names: string[]) => Object.fromEntries(names.map((name, i) => [String(i), { name }]))
const sliced = ['mro666', 'Rocnarx', 'Divinyy', 'Akhenaden', 'Sup3rMagr1N', 'Taaanque']

// 2026-12-02: SLICED fought RETORNO at 00:14-00:21 (official battle 00:16) and STEELBOUND/FINAL ASCENT
// at 00:23-00:54; the second fight was confirmed by the first one's official battle
const fight = {
  start: '2026-12-02T00:23:07Z',
  end: '2026-12-02T00:54:04Z',
  names: new Set([...sliced, 'Sumiooka', 'JaksonFelipe', 'MickyTo98'].map((n) => n.toLowerCase())),
  deaths: [
    { victim: 'Sumiooka', by: 'Rocnarx', at: '2026-12-02T00:25:00Z' },
    { victim: 'JaksonFelipe', by: 'Divinyy', at: '2026-12-02T00:42:00Z' },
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
      players: players([...sliced, 'Sumiooka', 'JaksonFelipe']),
    }
    expect(sameFight(fight, same)).toBe(true)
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
