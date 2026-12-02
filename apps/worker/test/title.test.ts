import { describe, expect, it } from 'vitest'
import { titleOrder } from '../src/battles'

const g = (name: string, players: number, kills: number, deaths: number) => ({ name, alliance: '', players, kills, deaths })

describe("a battle's name", () => {
  it('the guild most in the fight against the one most in it on the other side, not the biggest', () => {
    const ours = new Map([
      ['Smogg', true],
      ['desavence', true],
      ['Ignum', true],
      ['TU MAMMA', false],
    ])
    const order = titleOrder([g('TU MAMMA', 93, 12, 16), g('Smogg', 38, 0, 0), g('desavence', 34, 8, 10), g('Ignum', 15, 11, 0)], ours)
    expect(order.map((x) => x.name)).toEqual(['TU MAMMA', 'desavence', 'Ignum', 'Smogg'])
  })
  it('the two most in the fight on one side: the other side still comes second', () => {
    const ours = new Map([
      ['A', true],
      ['B', true],
      ['C', false],
    ])
    expect(titleOrder([g('A', 20, 10, 2), g('B', 20, 8, 1), g('C', 30, 1, 2)], ours).map((x) => x.name)).toEqual(['A', 'C', 'B'])
  })
})
