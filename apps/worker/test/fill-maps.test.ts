import type { BattleReport } from '@ang/analysis'
import { describe, expect, it } from 'vitest'
import { fillMaps } from '../src/battles'

type Fight = BattleReport['battles'][number]
const fight = (cluster: string | null, server: string | null = null) =>
  ({ cluster, server, clusterName: null, minimap: null }) as unknown as Fight
const report = (...battles: Fight[]) => ({ battles }) as unknown as BattleReport
const name = (c: string | null) => (c === '2358' ? 'Sandmount Ascent' : null)
const map = () => null

describe('a fight recorded without its map', () => {
  it('takes the map of the battle it joined', () => {
    const r = report(fight(null), fight('0319', 'srvB'))
    const changed = fillMaps(
      r,
      new Map([
        [0, 'b1'],
        [1, 'b2'],
      ]),
      new Map([
        ['b1', { cluster: '2358', server: 'srvA' }],
        ['b2', { cluster: '9999', server: 'srvC' }],
      ]),
      name,
      map,
    )
    expect(changed).toBe(true)
    expect([r.battles[0]?.cluster, r.battles[0]?.server, r.battles[0]?.clusterName]).toEqual(['2358', 'srvA', 'Sandmount Ascent'])
    // a known map is never changed
    expect([r.battles[1]?.cluster, r.battles[1]?.server]).toEqual(['0319', 'srvB'])
  })

  it('nothing to fill: not linked, or the battle has no map either', () => {
    const r = report(fight(null), fight(null))
    expect(fillMaps(r, new Map([[0, 'b1']]), new Map([['b1', { cluster: null, server: null }]]), name, map)).toBe(false)
    expect(r.battles.map((b) => b.cluster)).toEqual([null, null])
  })
})
