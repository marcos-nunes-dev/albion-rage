import { describe, expect, it } from 'vitest'
import { type BattleReadings, chooseReadings, MULTI_MAX, multiPath, multiPrefer, multiRefs } from '../src/lib/multi'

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

describe('battles read together: the side the address asks for', () => {
  const guilds = { a1: 'OURS', a2: 'OURS', f1: 'Os Brabos', e1: 'THEM', e2: 'THEM' }
  const one = (id: string, friends: string[]): BattleReadings => ({ id, guilds, readings: [{ side: null, friends }] })
  const both = (id: string): BattleReadings => ({
    id,
    guilds,
    readings: [
      { side: null, key: 'ours', friends: ['a1', 'a2'] },
      { side: 'them', key: 'them', friends: ['e1', 'e2'] },
    ],
  })

  it('?guilda= names a guild ours in some reading: read from its side', () => {
    const c = chooseReadings([both('b1'), both('b2'), one('b3', ['e1'])], 'THEM')
    expect(c.guild).toBe('THEM')
    expect([...c.sides]).toEqual([
      ['b1', 'them'],
      ['b2', 'them'],
      ['b3', null],
    ])
  })

  it("?lado= takes a side's key, the default side's too, and a name spelled as a key", () => {
    expect(chooseReadings([both('b1'), one('b2', ['e1'])], 'them').guild).toBe('THEM')
    expect(chooseReadings([both('b1')], 'ours').sides.get('b1')).toBeNull()
    expect(chooseReadings([one('b1', ['a1', 'f1']), one('b2', ['f1'])], 'os-brabos').guild).toBe('Os Brabos')
  })

  it('a side no reading has: the usual choice', () => {
    expect(chooseReadings([both('b1'), one('b2', ['a1'])], 'nobody').guild).toBe('OURS')
  })

  it('the preference is free text, kept short, and goes along in the address', () => {
    expect(multiPrefer(['  Os Brabos ', 'x'])).toBe('Os Brabos')
    expect(multiPrefer('')).toBeNull()
    expect(multiPrefer('x'.repeat(80))).toHaveLength(40)
    expect(multiPath(['abcdef01-0000-0000-0000-000000000000'], '/ia', 'Os Brabos')).toBe('/batalhas/multi/ia?ids=abcdef01&lado=Os%20Brabos')
  })
})
