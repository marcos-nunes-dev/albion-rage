import { describe, expect, it } from 'vitest'
import { pickSide, sideFileId, sideOfPlayer, sideQuery, sidesOf } from '../src/lib/sides'

const sides = sidesOf([
  { key: 'cure', label: 'CURE', accounts: 3, sessions: ['s1', 's2'], players: ['Ana', 'Beto'] },
  { key: 'timba', label: 'TIMBA', accounts: 1, sessions: ['s3'], players: ['Caio'] },
  { key: 'sem-guilda', label: 'Sem guilda', accounts: 1, sessions: ['s4'], players: ['Duda'] },
])

describe('whose reading a link opens', () => {
  it('the side it names, else the default (an old or unknown link too)', () => {
    expect(pickSide(sides, 'timba')?.key).toBe('timba')
    expect(pickSide(sides, null)?.key).toBe('cure')
    expect(pickSide(sides, 'renamed')?.key).toBe('cure')
    expect(pickSide(sides, '../x')?.key).toBe('cure')
  })

  it('one side only: no reading to pick, the single report', () => {
    expect(pickSide([], 'timba')).toBeNull()
    expect(pickSide(sides.slice(0, 1), 'cure')).toBeNull()
    expect(sideQuery([], null)).toBe('')
  })

  it('a player opens on their side, a session on the side it recorded (its key, from the database)', () => {
    expect(sideOfPlayer(sides, 'caio')?.key).toBe('timba')
    expect(sideOfPlayer(sides, 'Enemy')).toBeNull()
    expect(sideQuery(sides, pickSide(sides, 'sem-guilda'))).toBe('?lado=sem-guilda')
    expect(sideQuery(sides, pickSide(sides, null))).toBe('')
  })

  it('the default side has the plain link and the battle’s own file', () => {
    expect(sideQuery(sides, sides[0] ?? null)).toBe('')
    expect(sideQuery(sides, sides[1] ?? null)).toBe('?lado=timba')
    expect(sideFileId('b1', sides, sides[0] ?? null)).toBe('b1')
    expect(sideFileId('b1', sides, sides[2] ?? null)).toBe('b1.side-sem-guilda')
  })

  it('a stored entry with an unsafe key is ignored', () => {
    expect(sidesOf([{ key: '../../x', label: 'X', accounts: 1, sessions: [], players: [] }])).toEqual([])
    expect(sidesOf(null)).toEqual([])
  })
})
