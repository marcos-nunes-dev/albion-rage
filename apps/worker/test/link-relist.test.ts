// linkBattles clears a session's links and makes them again; the orphan sweep (unlistOrphans, another loop)
// may unlist one of its battles in between. The battles it links are put back on the list: a confirmed one
// the killboard found relevant, and an unconfirmed one whose checks still run.

import type { BattleReport } from '@ang/analysis'
import { describe, expect, it } from 'vitest'
import { fightsToLink, linkBattles } from '../src/battles'
import { type Call, fakeDb, filter } from './fake-db'

type Fight = BattleReport['battles'][number]
const at = '2026-12-04T00:48:21.000Z'
const player = (name: string, friendly: boolean) => ({
  name,
  guild: friendly ? 'Ours' : 'Theirs',
  alliance: '',
  friendly,
  metrics: { kills: 0, deaths: friendly ? 0 : 1, damageToPlayers: 100, damageFromOpponents: 100, healing: 0 },
})
const fight = {
  start: at,
  end: '2026-12-04T00:50:00.000Z',
  durationSeconds: 99,
  server: 'live01',
  cluster: '2358',
  engagements: [{ index: 0, start: at, end: '2026-12-04T00:50:00.000Z', durationSeconds: 99, opponents: [], phases: [] }],
  players: [...['a', 'b', 'c', 'd'].map((n) => player(n, true)), ...['e', 'f', 'g', 'h'].map((n) => player(n, false))],
  falls: ['e', 'f', 'g'].map((victim) => ({ type: 'death', victim, victimGuild: 'Theirs', by: 'a', byGuild: 'Ours', at })),
} as unknown as Fight
const report = { battles: [fight] } as unknown as BattleReport

describe('linkBattles puts its battles back on the list', () => {
  it('the fight is one linkBattles links', () => {
    expect(fightsToLink(report.battles)).toEqual([0])
  })

  it('re-linked to the battle it was in: both relists run, only on the battles it linked', async () => {
    const { db, calls } = fakeDb((call) => {
      if (call.table === 'battle_link_hashes') return { data: [{ battle_id: 'B1', fight_md5: 'x' }] }
      if (call.table === 'link_fight') return { data: 'B1' }
      if (call.op === 'select') return { data: [] }
    })
    const linked = await linkBattles(db, 'S1', report)
    expect(linked.touched).toEqual(['B1'])
    // the clear comes before the links (link_fight must not score the session's old lines)
    const clear = calls.findIndex((c) => c.table === 'battle_sessions' && c.op === 'delete')
    const link = calls.findIndex((c) => c.table === 'link_fight')
    expect(clear).toBeGreaterThanOrEqual(0)
    expect(clear).toBeLessThan(link)
    const relists = calls.filter(
      (c: Call) =>
        c.table === 'battles' && c.op === 'update' && (c.payload as { listed?: boolean }).listed === true && !!filter(c, 'eq', 'listed'),
    )
    expect(relists).toHaveLength(2)
    for (const r of relists) expect(filter(r, 'in', 'id')).toEqual([['B1']])
    const [confirmed, unconfirmed] = relists
    expect(filter(confirmed, 'not', 'verified_at')).toEqual(['is', null])
    expect(filter(confirmed, 'eq', 'verification->>relevant')).toEqual(['true'])
    expect(filter(unconfirmed, 'is', 'verified_at')).toEqual([null])
    // checks given up (verify_at cleared by the killboard): it stays off the list
    expect(filter(unconfirmed, 'not', 'verify_at')).toEqual(['is', null])
  })

  it('no battle linked: nothing relisted', async () => {
    const { db, calls } = fakeDb((call) => {
      if (call.table === 'battle_link_hashes') return { data: [] }
      if (call.table === 'link_fight') return { data: null }
    })
    await linkBattles(db, 'S1', report)
    expect(calls.filter((c) => c.table === 'battles' && c.op === 'update')).toHaveLength(0)
  })
})
