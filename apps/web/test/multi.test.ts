import { describe, expect, it } from 'vitest'
import { type BattleReadings, chooseReadings, MULTI_MAX, multiPath, multiRefs } from '../src/lib/multi'

describe('battles read together: the address', () => {
  it('short or full ids, no repeats, no junk, at most the limit', () => {
    const full = 'abcdef01-0000-0000-0000-000000000000'
    expect(multiRefs(`ABCDEF01, ${full},xyz,12345678,,`)).toEqual(['abcdef01', '12345678'])
    expect(multiRefs(['11111111', '22222222'])).toEqual(['11111111', '22222222'])
    const many = Array.from({ length: 30 }, (_, i) => i.toString(16).padStart(8, '0')).join(',')
    expect(multiRefs(many)).toHaveLength(MULTI_MAX)
    expect(multiPath([full, '12345678-aaaa-bbbb-cccc-dddddddddddd'], '/relatorio')).toBe('/batalhas/multi/relatorio?ids=abcdef01,12345678')
  })
})

describe('battles read together: whose reading', () => {
  const guilds = { a1: 'OURS', a2: 'OURS', f1: 'FRIENDS', e1: 'THEM', e2: 'THEM' }
  const one = (id: string, friends: string[]): BattleReadings => ({ id, guilds, readings: [{ side: null, friends }] })

  it('every battle from the side of the guilds ours in most of them, their allies with them', () => {
    const c = chooseReadings([one('b1', ['a1', 'a2', 'f1']), one('b2', ['a1', 'f1']), one('b3', ['a2'])])
    expect(c.guild).toBe('OURS')
    expect([...c.sides]).toEqual([
      ['b1', null],
      ['b2', null],
      ['b3', null],
    ])
    expect(c.left).toEqual([])
  })

  it("a battle both sides recorded is read from ours, even when the other side's reading is its default", () => {
    const both: BattleReadings = {
      id: 'b2',
      guilds,
      readings: [
        { side: null, friends: ['e1', 'e2'] },
        { side: 'ours', friends: ['a1'] },
      ],
    }
    const c = chooseReadings([one('b1', ['a1', 'a2']), both, one('b3', ['a1'])])
    expect(c.sides.get('b2')).toBe('ours')
  })

  it('a battle recorded only by the other side is left out', () => {
    const c = chooseReadings([one('b1', ['a1']), one('b2', ['a2']), one('b3', ['e1', 'e2'])])
    expect(c.guild).toBe('OURS')
    expect(c.left).toEqual(['b3'])
    expect(c.sides.has('b3')).toBe(false)
  })
})
