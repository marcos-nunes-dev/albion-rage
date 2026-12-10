// The killboard check against a simulated gameinfo API: a fight is confirmed only when most of the deaths
// looked up are there and the recordings do not count more deaths than the official battle had kills.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FightLine } from '../src/battles'
import { confirmedNeeded, judge, pacing, pick, type RecordedDeath, recordedFight, verifyFight } from '../src/killboard'

const T0 = Date.parse('2026-12-09T22:00:00Z')
const at = (min: number) => new Date(T0 + min * 60_000).toISOString()

/** A fake gameinfo: players by name (guild Guild1), their deaths, and one official battle (id 77). */
function fakeApi(opts: { realDeaths: { victim: string; by: string; min: number }[]; officialKills: number }) {
  const names = new Set(opts.realDeaths.flatMap((d) => [d.victim, d.by]))
  const event = (d: { victim: string; by: string; min: number }, i: number) => ({
    EventId: 1000 + i,
    TimeStamp: `${at(d.min).slice(0, -1)}0000Z`,
    BattleId: 77,
    Killer: { Name: d.by },
    Victim: { Name: d.victim },
  })
  const battle = {
    id: 77,
    startTime: at(0),
    endTime: at(20),
    totalFame: 5_000_000,
    totalKills: opts.officialKills,
    players: Object.fromEntries([...names].map((n, i) => [String(i), { name: n }])),
  }
  return vi.fn(async (input: string | URL) => {
    const url = new URL(String(input))
    const path = url.pathname.replace('/api/gameinfo', '')
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 })
    if (path === '/search') {
      const q = url.searchParams.get('q') ?? ''
      // only the Americas know these players
      if (!url.host.startsWith('gameinfo.')) return json({ players: [], guilds: [] })
      return json({ players: [{ Id: `id-${q}`, Name: q, GuildName: 'Guild1' }], guilds: [] })
    }
    const m = /^\/players\/id-(.+)\/(deaths|kills)$/.exec(path)
    if (m) {
      const [, name, kind] = m
      return json(
        opts.realDeaths
          .map((d, i) => ({ d, i }))
          .filter(({ d }) => (kind === 'deaths' ? d.victim : d.by) === decodeURIComponent(name as string))
          .map(({ d, i }) => event(d, i)),
      )
    }
    if (path === '/battles/77') return json(battle)
    return new Response('not found', { status: 404 })
  })
}

const death = (victim: string, by: string, min: number, accounts?: string[]): RecordedDeath => ({
  victim,
  guild: 'Guild1',
  by,
  at: at(min),
  accounts,
})
const fightOf = (deaths: RecordedDeath[]) => ({
  server: 'live01',
  start: at(0),
  end: at(20),
  deaths,
  names: new Set(deaths.flatMap((d) => [d.victim.toLowerCase(), (d.by ?? '').toLowerCase()])),
  guilds: [],
})

describe('killboard verification (simulated API)', () => {
  const realFetch = globalThis.fetch
  beforeEach(() => {
    pacing.gapMs = 0
  })
  afterEach(() => {
    globalThis.fetch = realFetch
  })

  const real = Array.from({ length: 8 }, (_, i) => ({ victim: `Player${i + 1}`, by: `Enemy${i + 1}`, min: 2 + i }))

  it('every recorded death on the killboard: confirmed', async () => {
    globalThis.fetch = fakeApi({ realDeaths: real, officialKills: 8 }) as unknown as typeof fetch
    const v = await verifyFight(fightOf(real.map((d) => death(d.victim, d.by, d.min))))
    expect(v).toMatchObject({ verified: true, confirmed: 8, checked: 8, reason: null })
  })

  it('two real deaths among made-up ones are not a confirmation', async () => {
    globalThis.fetch = fakeApi({ realDeaths: real.slice(0, 2), officialKills: 2 }) as unknown as typeof fetch
    const recorded = [
      ...real.slice(0, 2).map((d) => death(d.victim, d.by, d.min)),
      ...Array.from({ length: 6 }, (_, i) => death(`Fake${i + 1}`, `Enemy${i + 1}`, 10 + i)),
    ]
    const v = await verifyFight(fightOf(recorded))
    expect(v.confirmed).toBe(2)
    expect(v.verified).toBe(false)
  })

  it('more recorded deaths than official kills (x1.25): not confirmed', async () => {
    // the 8 looked up are real, but the recordings claim 20 deaths for an official battle of 8 kills
    globalThis.fetch = fakeApi({ realDeaths: real, officialKills: 8 }) as unknown as typeof fetch
    const padded = [
      ...real.map((d) => death(d.victim, d.by, d.min)),
      ...Array.from({ length: 12 }, (_, i) => death(`Fake${i + 1}`, 'Enemy1', 3 + i)),
    ]
    // the sample spreads over all 20: put the real ones where it looks
    const v = await verifyFight({ ...fightOf(padded), deaths: padded })
    expect(v.verified).toBe(false)
  })
})

describe('the verdict', () => {
  it('needs 75% of the sample', () => {
    expect(confirmedNeeded(8)).toBe(6)
    expect(confirmedNeeded(3)).toBe(3)
    expect(confirmedNeeded(1)).toBe(1)
    expect(judge({ sample: 8, confirmed: 6, byGuild: 0, battles: 1, kills: 10, deaths: 10 }).verified).toBe(true)
    expect(judge({ sample: 8, confirmed: 5, byGuild: 0, battles: 1, kills: 10, deaths: 10 }).verified).toBe(false)
  })
  it('an official battle of the guilds stands in for deaths rolled off the lists, still within the kills', () => {
    expect(judge({ sample: 8, confirmed: 0, byGuild: 1, battles: 1, kills: 10, deaths: 12 }).verified).toBe(true)
    expect(judge({ sample: 8, confirmed: 0, byGuild: 1, battles: 1, kills: 10, deaths: 14 }).verified).toBe(false)
  })
  it('no official battle: not yet', () =>
    expect(judge({ sample: 8, confirmed: 8, byGuild: 0, battles: 0, kills: 0, deaths: 8 }).verified).toBe(false))
})

describe('the sample', () => {
  it('takes deaths of every account in turn: one account cannot fill it', () => {
    const mine = Array.from({ length: 30 }, (_, i) => death(`Player${i}`, 'Enemy1', i % 20, ['acc-a']))
    const theirs = Array.from({ length: 3 }, (_, i) => death(`Other${i}`, 'Enemy2', 5 + i, ['acc-b']))
    const sample = pick([...mine, ...theirs], 8)
    expect(sample).toHaveLength(8)
    expect(sample.filter((d) => d.accounts?.includes('acc-b'))).toHaveLength(3)
  })
})

describe('the recorded fight', () => {
  const line = (players: FightLine['players'], deaths: FightLine['deaths']): FightLine => ({
    durationSeconds: 60,
    phases: 1,
    players,
    deaths,
  })
  const p = (name: string, guild: string, friendly: boolean) => ({ name, guild, alliance: '', friendly, kills: 0, deaths: 0 })
  it("each death with the accounts that saw it; the official battles looked up by the default side's guilds", () => {
    const a = line([p('Player1', 'Guild1', true), p('Enemy1', 'Guild2', false)], [{ victim: 'Enemy1', by: 'Player1', at: at(3) }])
    const b = line(
      [p('Player1', 'Guild1', false), ...Array.from({ length: 9 }, (_, i) => p(`Other${i}`, 'Guild9', true))],
      [{ victim: 'Enemy1', by: 'Player1', at: at(3) }],
    )
    const own = line([p('Player1', 'Guild1', true), p('Enemy1', 'Guild2', false)], [])
    const f = recordedFight(
      { server: 'live01', start_at: at(0), end_at: at(20) },
      [
        { sessionId: 's1', fight: a },
        { sessionId: 's2', fight: b },
      ],
      [
        { session_id: 's1', user_id: 'u1' },
        { session_id: 's2', user_id: 'u2' },
      ],
      own,
    )
    expect(f.deaths).toHaveLength(1)
    expect(f.deaths[0]?.accounts?.sort()).toEqual(['u1', 'u2'])
    // Guild9 has more players in the lines, but only the default side's guild is looked up
    expect(f.guilds).toEqual(['Guild1'])
  })
})
