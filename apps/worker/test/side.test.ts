import type { RecordingSegment } from '@ang/albion'
import { describe, expect, it } from 'vitest'
import { groupBySide, onePerRecorder, sameSide, sideKey, sideLabel, uniqueLabels } from '../src/battle-report'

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

describe('onePerRecorder', () => {
  const seg = (name: string, start: number, end: number, events: number) =>
    ({ meta: { recorder: { name }, cluster: '0309', start, end }, events: new Array(events) }) as unknown as RecordingSegment
  it('keeps one copy of the same recorder and moment, the longest', () => {
    const kept = onePerRecorder([
      seg('Caller', 0, 100, 50),
      seg('Caller', 10, 90, 40),
      seg('Caller', 200, 300, 10),
      seg('Socador', 0, 100, 30),
    ])
    expect(kept.map((s) => `${s.meta.recorder?.name}:${s.meta.start}`).sort()).toEqual(['Caller:0', 'Caller:200', 'Socador:0'])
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
