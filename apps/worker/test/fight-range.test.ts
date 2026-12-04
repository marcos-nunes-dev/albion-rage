import type { BattleReport } from '@ang/analysis'
import { describe, expect, it } from 'vitest'
import { fightLine, fightRange } from '../src/battles'

type Fight = BattleReport['battles'][number]
const fight = (engagements: [string, string][]) =>
  ({
    start: '2026-12-04T00:25:50.000Z',
    end: '2026-12-04T00:49:46.000Z',
    durationSeconds: 1436,
    engagements: engagements.map(([start, end], index) => ({ index, start, end, durationSeconds: 0, opponents: [], phases: [] })),
    players: [],
    falls: [],
  }) as unknown as Fight

describe('when a fight was', () => {
  it('is its fighting, not the whole stay in the map', () => {
    // the stay began at 00:25; the fight was at 00:48 (2026-12-04: it was put into the battle of 00:34)
    const f = fight([
      ['2026-12-04T00:48:21.000Z', '2026-12-04T00:49:10.000Z'],
      ['2026-12-04T00:49:30.000Z', '2026-12-04T00:49:46.000Z'],
    ])
    expect(fightRange(f)).toEqual({ start: '2026-12-04T00:48:21.000Z', end: '2026-12-04T00:49:46.000Z' })
    const line = fightLine(f)
    expect([line.start, line.end, line.durationSeconds]).toEqual(['2026-12-04T00:48:21.000Z', '2026-12-04T00:49:46.000Z', 85])
  })

  it('falls back to the stay when nothing was found', () => {
    expect(fightRange(fight([]))).toEqual({ start: '2026-12-04T00:25:50.000Z', end: '2026-12-04T00:49:46.000Z' })
  })
})
