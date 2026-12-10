import { describe, expect, it } from 'vitest'
import { groupBySide, sameSide, sessionTag, sideKey, sideLabel, uniqueLabels } from '../src/battle-report'

describe('groupBySide', () => {
  it('joins sessions of the same alliance (even through a guild they share) and keeps the enemy apart', () => {
    const groups = groupBySide([
      { item: 'sliced-1', side: new Set(['a:ALIANCA']) },
      { item: 'rivais', side: new Set(['g:RIVAIS']) },
      { item: 'sliced-2', side: new Set(['a:ALIANCA', 'g:SLICED']) },
      { item: 'sliced-3', side: new Set(['g:SLICED']) },
    ])
    expect(groups.map((g) => g.items.sort())).toEqual([['sliced-1', 'sliced-2', 'sliced-3'], ['rivais']])
  })
})

describe('side names and keys', () => {
  const p = (alliance: string, guild: string, n = 1) => Array.from({ length: n }, (_, i) => ({ name: `${guild}${i}`, alliance, guild }))
  it('the alliance most of the side is in, else the guild; a big second one too', () => {
    expect(sideLabel([...p('CURE', 'G1', 20), ...p('', 'SOLO', 2)])).toBe('CURE')
    expect(sideLabel(p('', 'SLICED', 5))).toBe('SLICED')
    expect(sideLabel([...p('CURE', 'G1', 12), ...p('TIMBA', 'G2', 6)])).toBe('CURE + TIMBA')
    expect(sideLabel(p('', '', 3))).toBe('Sem guilda')
    expect(sideLabel([])).toBe('Sem guilda')
  })
  it('two sides never share a name or a key', () => {
    expect(uniqueLabels(['Sem guilda', 'CURE', 'Sem guilda'])).toEqual(['Sem guilda', 'CURE', 'Sem guilda (2)'])
    const taken = new Set<string>()
    expect(sideKey('S L I C E D', new Set())).toBe('sliced')
    expect(['CURE + TIMBA', 'Sem guilda', 'Sem guilda (2)', 'Ação', '天下', '天下 (2)'].map((l) => sideKey(l, taken))).toEqual([
      'cure-timba',
      'sem-guilda',
      'sem-guilda-2',
      'acao',
      'lado',
      'lado-2',
    ])
  })
})

describe('sameSide', () => {
  const players = (...names: string[]) => names.map((name) => ({ name }))
  it('another side whose players are mostly friends in this reading is this side', () => {
    expect(sameSide(players('Ana', 'Beto', 'Caio'), new Set(['ana', 'beto', 'x']))).toBe(true)
    expect(sameSide(players('Ana', 'Beto', 'Caio'), new Set(['ana']))).toBe(false)
    // nothing known of it: not merged
    expect(sameSide([], new Set(['ana']))).toBe(false)
  })
})

describe('a side names its sessions without their ids', () => {
  it('the sha256 of the id, as the database matches it (session_battles)', () => {
    const id = '6f1c2a9e-1b2c-4d3e-8f4a-5b6c7d8e9f00'
    // encode(sha256(convert_to(id, 'UTF8')), 'hex') in Postgres
    expect(sessionTag(id)).toBe('ef1531ce29343f30b50c49f4ebf18bc00f49067cc970a0e3c7d304386d1438f1')
  })
})
