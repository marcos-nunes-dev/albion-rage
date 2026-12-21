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

  it('keeps at most LINE_MAX_PLAYERS players and LINE_MAX_DEATHS deaths (what link_fight reads)', async () => {
    const { LINE_MAX_DEATHS, LINE_MAX_PLAYERS } = await import('../src/battles')
    const f = Object.assign(fight([]), {
      players: Array.from({ length: 1500 }, (_, i) => ({
        name: `Player${i}`,
        guild: 'Guild1',
        alliance: '',
        friendly: true,
        metrics: { kills: 0, deaths: 0 },
      })),
      falls: Array.from({ length: 5000 }, (_, i) => ({
        type: 'death',
        victim: `Foe${i}`,
        victimGuild: 'Guild2',
        by: 'Player1',
        byGuild: 'Guild1',
        at: '2026-12-04T00:48:21.000Z',
      })),
    })
    const line = fightLine(f)
    expect([line.players.length, line.deaths.length]).toEqual([LINE_MAX_PLAYERS, LINE_MAX_DEATHS])
  })

  it('falls back to the stay when nothing was found', () => {
    expect(fightRange(fight([]))).toEqual({ start: '2026-12-04T00:25:50.000Z', end: '2026-12-04T00:49:46.000Z' })
  })
})

describe("a session's fight copied as the battle's", () => {
  const battle = { cluster: '2358', start_at: '2026-12-04T00:48:21.000Z', end_at: '2026-12-04T00:58:49.000Z' }
  const at = (cluster: string | null, start: string, end: string) => Object.assign(fight([[start, end]]), { cluster })
  it('only when it is that fight: its map and inside its span', async () => {
    const { sameFight } = await import('../src/battle-report')
    expect(sameFight(at('2358', '2026-12-04T00:48:30.000Z', '2026-12-04T00:51:00.000Z'), battle)).toBe(true)
    // the session analyzed again with its fights in another order: index 0 is now the fight of 00:33
    expect(sameFight(at('2358', '2026-12-04T00:33:31.000Z', '2026-12-04T00:36:42.000Z'), battle)).toBe(false)
    expect(sameFight(at('0309', '2026-12-04T00:48:30.000Z', '2026-12-04T00:51:00.000Z'), battle)).toBe(false)
    // a fight with no map known: by its time alone
    expect(sameFight(at(null, '2026-12-04T00:57:00.000Z', '2026-12-04T00:59:30.000Z'), battle)).toBe(true)
  })
})
