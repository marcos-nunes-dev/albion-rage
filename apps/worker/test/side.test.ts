import type { RecordingSegment } from '@ang/albion'
import { describe, expect, it } from 'vitest'
import { groupBySide, onePerRecorder } from '../src/battle-report'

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
