// linkBattles replaces a session's lines in place (link_fight's upsert) and removes only those left over; the orphan
// sweep (unlistOrphans, another loop) never sees its battles without them. The battles it links are put back on the
// list all the same: a confirmed one the killboard found relevant, and an unconfirmed one whose checks still run.

import type { BattleReport } from '@ang/analysis'
import { describe, expect, it } from 'vitest'
import { fightsToLink, linkBattles, unlistOrphans } from '../src/battles'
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
    // before the links only the lines of fights no longer linked go: the linked one is replaced in place
    const deletes = calls.filter((c) => c.table === 'battle_sessions' && c.op === 'delete')
    expect(deletes).toHaveLength(1)
    expect(filter(deletes[0], 'eq', 'session_id')).toEqual(['S1'])
    expect(filter(deletes[0], 'not', 'battle_index')).toEqual(['in', '(0)'])
    expect(calls.indexOf(deletes[0] as Call)).toBeLessThan(calls.findIndex((c) => c.table === 'link_fight'))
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

describe('linkBattles replaces lines in place', () => {
  const later = (minutes: number) => new Date(Date.parse(at) + minutes * 60_000).toISOString()
  const second = { ...fight, start: later(30), end: later(32) } as Fight
  // one fighter a side, no deaths: not a battle, never linked
  const tiny = { ...fight, players: [player('x', true), player('y', false)], falls: [] } as unknown as Fight
  const three = { battles: [fight, tiny, second] } as unknown as BattleReport

  it('a fight left out goes before the links; one link_fight gave no battle goes after them', async () => {
    expect(fightsToLink(three.battles)).toEqual([0, 2])
    const { db, calls } = fakeDb((call) => {
      if (call.table === 'battle_link_hashes') return { data: [] }
      if (call.table === 'link_fight') return { data: (call.payload as { p_index: number }).p_index === 0 ? 'B1' : null }
      if (call.op === 'select') return { data: [] }
    })
    const linked = await linkBattles(db, 'S1', three)
    expect([...linked.byIndex]).toEqual([[0, 'B1']])
    const deletes = calls.filter((c) => c.table === 'battle_sessions' && c.op === 'delete')
    expect(deletes).toHaveLength(2)
    const links = calls.map((c, i) => [c, i] as const).filter(([c]) => c.table === 'link_fight')
    const [before, after] = deletes.map((d) => calls.indexOf(d))
    // never a delete of a linked index before its link_fight
    expect(filter(deletes[0], 'not', 'battle_index')).toEqual(['in', '(0,2)'])
    expect(filter(deletes[0], 'in', 'battle_index')).toBeUndefined()
    expect(before).toBeLessThan(links[0]?.[1] as number)
    // the fight that got null (frozen battle, cap): its old line pruned once every fight was linked
    expect(filter(deletes[1], 'eq', 'session_id')).toEqual(['S1'])
    expect(filter(deletes[1], 'in', 'battle_index')).toEqual([[2]])
    expect(after).toBeGreaterThan(links[1]?.[1] as number)
  })

  it('no fight to link: every line of the session goes', async () => {
    const { db, calls } = fakeDb((call) => {
      if (call.table === 'battle_link_hashes') return { data: [{ battle_id: 'B1', fight_md5: 'x' }] }
    })
    await linkBattles(db, 'S1', { battles: [tiny] } as unknown as BattleReport)
    const deletes = calls.filter((c) => c.table === 'battle_sessions' && c.op === 'delete')
    expect(deletes).toHaveLength(1)
    expect(deletes[0]?.filters).toEqual([['eq', 'session_id', 'S1']])
    expect(calls.some((c) => c.table === 'link_fight')).toBe(false)
  })

  it('the orphan sweep running between the links never finds the battle without its line', async () => {
    // the database as rows: the session's line of fight 0 in B1, a listed battle nobody else is in
    const lines = [{ session_id: 'S1', battle_index: 0, battle_id: 'B1' }]
    const unlisted: string[] = []
    const { db } = fakeDb((call) => {
      if (call.table === 'battle_link_hashes')
        return { data: lines.filter((l) => l.session_id === 'S1').map((l) => ({ battle_id: l.battle_id, fight_md5: 'x' })) }
      if (call.table === 'link_fight') {
        const { p_index } = call.payload as { p_index: number }
        const old = lines.find((l) => l.session_id === 'S1' && l.battle_index === p_index)
        if (old) old.battle_id = 'B1'
        else lines.push({ session_id: 'S1', battle_index: p_index, battle_id: 'B1' })
        return { data: 'B1' }
      }
      if (call.table === 'battle_sessions' && call.op === 'delete') {
        const keep = (filter(call, 'not', 'battle_index')?.[1] as string | undefined)?.slice(1, -1).split(',').map(Number)
        const only = filter(call, 'in', 'battle_index')?.[0] as number[] | undefined
        for (let i = lines.length - 1; i >= 0; i--) {
          const l = lines[i] as (typeof lines)[number]
          if (l.session_id !== 'S1' || keep?.includes(l.battle_index) || (only && !only.includes(l.battle_index))) continue
          lines.splice(i, 1)
        }
        return {}
      }
      if (call.table === 'battle_sessions' && call.op === 'select') {
        const ids = filter(call, 'in', 'battle_id')?.[0] as string[]
        return { data: lines.filter((l) => ids.includes(l.battle_id)).map((l) => ({ battle_id: l.battle_id })) }
      }
      if (call.table === 'battles' && call.op === 'select' && filter(call, 'eq', 'listed')) return { data: [{ id: 'B1' }] }
      if (call.table === 'battles' && call.op === 'update' && (call.payload as { listed?: boolean }).listed === false)
        unlisted.push(...((filter(call, 'in', 'id')?.[0] ?? []) as string[]))
      if (call.op === 'select') return { data: [] }
    })
    // the sweep runs (another loop) right before each link_fight
    type Rpc = (name: string, args: unknown) => Promise<unknown>
    const open = db as unknown as { rpc: Rpc }
    const rpc = open.rpc
    const sweeps: string[][] = []
    open.rpc = async (name, args) => {
      if (name === 'link_fight') sweeps.push(await unlistOrphans(db))
      return rpc(name, args)
    }
    await linkBattles(db, 'S1', report)
    expect(sweeps).toEqual([[]])
    expect(unlisted).toEqual([])
    expect(lines).toEqual([{ session_id: 'S1', battle_index: 0, battle_id: 'B1' }])
  })
})
