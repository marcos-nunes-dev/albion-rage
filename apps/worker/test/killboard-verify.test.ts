// The killboard check against a simulated gameinfo API: a fight is confirmed only when most of the deaths
// looked up are there and the recordings do not count more deaths than the official battle had kills.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FightLine } from '../src/battles'
import {
  attributed,
  confirmedNeeded,
  judge,
  nextCheck,
  type OfficialBattle,
  pacing,
  pick,
  type RecordedDeath,
  recordedFight,
  seedOf,
  tallyGuilds,
  verifyFight,
} from '../src/killboard'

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
    players: Object.fromEntries(
      [...names].map((n, i) => [String(i), { name: n, deaths: opts.realDeaths.filter((d) => d.victim === n).length }]),
    ),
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

describe('every recorded death counts, not just the sample', () => {
  const realFetch = globalThis.fetch
  beforeEach(() => {
    pacing.gapMs = 0
  })
  afterEach(() => {
    globalThis.fetch = realFetch
  })
  const real = Array.from({ length: 8 }, (_, i) => ({ victim: `Player${i + 1}`, by: `Enemy${i + 1}`, min: 2 + i }))

  it('8 real deaths and 40 of players the official battle never had: not confirmed, however many kills it had', async () => {
    globalThis.fetch = fakeApi({ realDeaths: real, officialKills: 200 }) as unknown as typeof fetch
    const recorded = [
      ...real.map((d) => death(d.victim, d.by, d.min)),
      ...Array.from({ length: 40 }, (_, i) => death(`Fake${i + 1}`, 'Enemy1', 2 + (i % 8))),
    ]
    // whichever 8 are looked up: the real ones confirm, the 40 others are in no official battle
    const v = await verifyFight({ ...fightOf(real.map((d) => death(d.victim, d.by, d.min))), deaths: recorded })
    expect(v.verified).toBe(false)
    expect(v.attributed).toBe(8)
  })

  it('a victim the battle lists with 1 death, recorded dying 3 times: 1 counts', () => {
    const b: OfficialBattle = {
      id: 9,
      startTime: at(0),
      endTime: at(20),
      totalFame: 1e6,
      totalKills: 3,
      players: { a: { name: 'Player1', deaths: 1 }, b: { name: 'Enemy1', deaths: 0 } },
    }
    const thrice = [2, 5, 8].map((m) => death('Player1', 'Enemy1', m))
    expect(attributed(new Map(thrice.map((d) => [d, b])))).toBe(1)
  })

  it('the sample moves from one try to the next', () => {
    const many = Array.from({ length: 40 }, (_, i) => death(`Player${i}`, 'Enemy1', i % 20))
    const tries = [0, 1, 2, 3].map((t) =>
      pick(many, 8, seedOf('battle-1', t))
        .map((d) => d.victim)
        .join(),
    )
    expect(new Set(tries).size).toBeGreaterThan(1)
    expect(pick(many, 8, seedOf('battle-1', 2))).toEqual(pick(many, 8, seedOf('battle-1', 2)))
  })
})

describe('the verdict', () => {
  it('needs 75% of the sample', () => {
    expect(confirmedNeeded(8)).toBe(6)
    expect(confirmedNeeded(3)).toBe(3)
    expect(confirmedNeeded(1)).toBe(1)
    expect(judge({ sample: 8, confirmed: 6, battles: 1, kills: 10, deaths: 10 }).verified).toBe(true)
    expect(judge({ sample: 8, confirmed: 5, battles: 1, kills: 10, deaths: 10 }).verified).toBe(false)
  })
  it('an official battle never stands in for the deaths: none confirmed, not confirmed (2026-12-20)', () => {
    expect(judge({ sample: 8, confirmed: 0, battles: 1, kills: 20, deaths: 8 }).verified).toBe(false)
    expect(judge({ sample: 8, confirmed: 8, battles: 1, kills: 10, deaths: 14 }).verified).toBe(false)
  })
  it('no official battle: not yet', () => expect(judge({ sample: 8, confirmed: 8, battles: 0, kills: 0, deaths: 8 }).verified).toBe(false))
  it('the battles must account for 80% of all the recorded deaths', () => {
    expect(judge({ sample: 8, confirmed: 8, battles: 1, kills: 50, deaths: 40, attributed: 32 }).verified).toBe(true)
    expect(judge({ sample: 8, confirmed: 8, battles: 1, kills: 50, deaths: 40, attributed: 31 }).verified).toBe(false)
  })
})

describe('when the next check is', () => {
  const since = '2026-12-20T01:00:00Z'
  const now = Date.parse('2026-12-20T03:00:00Z')
  const h = 3_600_000
  it('the killboard down: the try is not used, the wait grows with the outage (10 min to 2 h)', () => {
    expect(nextCheck({ verified: false, unavailable: true }, 14, since, Date.parse(since) + 5 * 60_000)).toEqual({
      tries: 14,
      verifyAt: new Date(Date.parse(since) + 15 * 60_000).toISOString(),
      unlist: false,
    })
    // 2 h in: an eighth of it, 15 min
    expect(nextCheck({ verified: false, unavailable: true }, 3, since, now).verifyAt).toBe(new Date(now + 15 * 60_000).toISOString())
    // 40 h in: capped at 2 h
    const late = Date.parse(since) + 40 * h
    expect(nextCheck({ verified: false, unavailable: true }, 3, since, late).verifyAt).toBe(new Date(late + 2 * h).toISOString())
  })
  it('down for 48 h after the checks began: it gives up like an unconfirmed fight (off the list)', () =>
    expect(nextCheck({ verified: false, unavailable: true }, 3, since, Date.parse(since) + 49 * h)).toEqual({
      tries: 3,
      verifyAt: null,
      unlist: true,
    }))
  it('measured from when the checks (re)started, not from the fight: a fight sent late is still waited for', () =>
    expect(nextCheck({ verified: false, unavailable: true }, 0, '2026-12-22T01:00:00Z', Date.parse('2026-12-22T02:00:00Z')).unlist).toBe(
      false,
    ))
  it('an answer without the fight uses a try; every wait is used, the try after the last one unlists it', () => {
    expect(nextCheck({ verified: false }, 0, since, now)).toEqual({
      tries: 1,
      verifyAt: new Date(now + 10 * 60_000).toISOString(),
      unlist: false,
    })
    expect(nextCheck({ verified: false }, 14, since, now)).toEqual({
      tries: 15,
      verifyAt: new Date(now + 480 * 60_000).toISOString(),
      unlist: false,
    })
    expect(nextCheck({ verified: false }, 15, since, now)).toEqual({ tries: 16, verifyAt: null, unlist: true })
  })
})

// 2026-12-20: Guild1 beat Guild2 at 01:31-01:33 (official battle 1, 20 kills, the dead all of Guild2) and was
// wiped by it at 01:36-01:38. Checked 1.5 min after the 2nd fight, its deaths were not on the killboard yet:
// the guild path took battle 1 (same people, 3 min of clock slack) and sealed the wipe with 0 deaths confirmed.
describe('two fights of the same guilds 4 minutes apart', () => {
  const realFetch = globalThis.fetch
  beforeEach(() => {
    pacing.gapMs = 0
  })
  afterEach(() => {
    globalThis.fetch = realFetch
  })
  const T = Date.parse('2026-12-20T01:31:00Z')
  const sec = (s: number) => new Date(T + s * 1000).toISOString()
  const ours = Array.from({ length: 6 }, (_, i) => `Player${i + 1}`)
  const theirs = Array.from({ length: 10 }, (_, i) => `Enemy${i + 1}`)
  const officialOf = (id: number, from: number, to: number, dead: string[], guild = 'Guild1'): OfficialBattle => ({
    id,
    startTime: `${sec(from).slice(0, -1)}0000Z`,
    endTime: `${sec(to).slice(0, -1)}0000Z`,
    totalFame: 6_000_000,
    totalKills: dead.length,
    players: Object.fromEntries(
      [...ours, ...theirs].map((n, i) => [
        String(i),
        { name: n, guildName: ours.includes(n) ? guild : 'Guild2', deaths: dead.filter((d) => d === n).length },
      ]),
    ),
  })
  // battle 1: their 8 died at 01:31-01:33; the wipe: our 6 died at 01:36:40-01:38 (battle 2 once it shows)
  const first = officialOf(1, 12, 158, theirs.slice(0, 8))
  const wipeDeaths = ours.map((v, i) => ({ victim: v, by: `Enemy${i + 1}`, s: 340 + i * 15 }))
  const second = officialOf(2, 341, 600, ours)
  const api = (shown: OfficialBattle[], events: boolean, victimGuild = 'Guild1') =>
    vi.fn(async (input: string | URL) => {
      const url = new URL(String(input))
      const path = url.pathname.replace('/api/gameinfo', '')
      const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 })
      if (path === '/search') {
        const q = url.searchParams.get('q') ?? ''
        if (!url.host.startsWith('gameinfo.')) return json({ players: [], guilds: [] })
        if (q === 'Guild1') return json({ players: [], guilds: [{ Id: 'g1', Name: 'Guild1' }] })
        return json({ players: [{ Id: `id-${q}`, Name: q, GuildName: 'Guild1' }], guilds: [] })
      }
      if (path === '/battles') return json(shown)
      const m = /^\/players\/id-(.+)\/(deaths|kills)$/.exec(path)
      if (m) {
        if (!events) return json([])
        const name = decodeURIComponent(m[1] as string)
        return json(
          wipeDeaths
            .map((d, i) => ({ d, i }))
            .filter(({ d }) => (m[2] === 'deaths' ? d.victim : d.by) === name)
            .map(({ d, i }) => ({
              EventId: 500 + i,
              TimeStamp: `${sec(d.s + 1).slice(0, -1)}0000Z`,
              BattleId: 2,
              Killer: { Name: d.by, GuildName: 'Guild2' },
              Victim: { Name: d.victim, GuildName: victimGuild },
            })),
        )
      }
      const b = /^\/battles\/(\d+)$/.exec(path)
      if (b) return json(shown.find((x) => x.id === Number(b[1])) ?? null)
      return new Response('not found', { status: 404 })
    })
  const wipe = {
    server: 'live01',
    start: sec(287),
    end: sec(419),
    deaths: wipeDeaths.map((d): RecordedDeath => ({ victim: d.victim, guild: 'Guild1', by: d.by, at: sec(d.s) })),
    names: new Set([...ours, ...theirs].map((n) => n.toLowerCase())),
    guilds: ['Guild1'],
  }

  it('the 2nd, before its deaths reach the killboard: pending, never sealed with the 1st one’s battle', async () => {
    globalThis.fetch = api([first], false) as unknown as typeof fetch
    const v = await verifyFight(wipe)
    expect(v).toMatchObject({ verified: false, confirmed: 0, battles: [] })
  })

  it('once its deaths show: confirmed by its own battle, with its own numbers', async () => {
    globalThis.fetch = api([second, first], true) as unknown as typeof fetch
    const v = await verifyFight(wipe)
    expect(v).toMatchObject({ verified: true, confirmed: 6, kills: 6 })
    expect(v.battles.map((b) => b.id)).toEqual([2])
  })

  it('some of its dead also died in the 1st: still not sealed with it (75% of the sample is theirs)', async () => {
    // two of the wipe's victims had died in the 1st fight too, inside the minutes of slack of an unknown clock
    const both = officialOf(1, 12, 158, [...theirs.slice(0, 8), 'Player1', 'Player2'])
    globalThis.fetch = api([both], false) as unknown as typeof fetch
    const early = { ...wipe, deaths: wipe.deaths.map((d, i) => (i < 2 ? { ...d, at: sec(200 + i * 10) } : d)) }
    const v = await verifyFight(early)
    expect(v.verified).toBe(false)
    expect(v.confirmed).toBeLessThan(confirmedNeeded(6))
  })

  it('deaths the killboard has under another guild than recorded do not confirm', async () => {
    // the events and the official battle put the victims in Guild7; the recording saw them in Guild1
    globalThis.fetch = api([officialOf(2, 341, 600, ours, 'Guild7')], true, 'Guild7') as unknown as typeof fetch
    const v = await verifyFight(wipe)
    expect(v).toMatchObject({ verified: false, confirmed: 0 })
  })

  it('the killer’s guild as recorded must be the killboard’s too', async () => {
    globalThis.fetch = api([second], true) as unknown as typeof fetch
    const wrongKiller = { ...wipe, deaths: wipe.deaths.map((d) => ({ ...d, byGuild: 'Guild5' })) }
    expect((await verifyFight(wrongKiller)).verified).toBe(false)
    expect((await verifyFight({ ...wipe, deaths: wipe.deaths.map((d) => ({ ...d, byGuild: 'Guild2' })) })).verified).toBe(true)
  })

  it('whether a recorder is among the official battle’s players is kept for the audit (no gate: one may fight unlisted)', async () => {
    globalThis.fetch = api([second, first], true) as unknown as typeof fetch
    expect(await verifyFight({ ...wipe, recorders: new Set(['someone']) })).toMatchObject({ verified: true, recorderIn: false })
    expect(await verifyFight({ ...wipe, recorders: new Set(['player3']) })).toMatchObject({ verified: true, recorderIn: true })
  })

  it('a recorder whose clock runs 3 min behind: its deaths’ events set the clock, its own battle confirms', async () => {
    globalThis.fetch = api([second, first], true) as unknown as typeof fetch
    const late = { ...wipe, start: sec(107), end: sec(239), deaths: wipe.deaths.map((d, i) => ({ ...d, at: sec(wipeDeaths[i]!.s - 180) })) }
    const v = await verifyFight(late)
    expect(v).toMatchObject({ verified: true, confirmed: 6 })
    expect(v.battles.map((b) => b.id)).toEqual([2])
  })

  it('deaths rolled off the players’ lists: the victims dying in its official battle confirm them', async () => {
    globalThis.fetch = api([second, first], false) as unknown as typeof fetch
    const v = await verifyFight(wipe)
    expect(v).toMatchObject({ verified: true, confirmed: 6, byGuild: 1 })
    expect(v.battles.map((b) => b.id)).toEqual([2])
  })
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
    expect(f.ours).toEqual(['Guild1'])
  })
})

describe("the default side's guilds on the killboard", () => {
  // 2026-12-28 audit: an official battle of 25 kills, 20 of them other guilds' fight on the same map; the
  // recording's guild died 5 times there (4 recorded): the gap is ours, never the battle's total
  const official: OfficialBattle = {
    id: 1,
    startTime: at(0),
    endTime: at(9),
    totalFame: 1,
    totalKills: 25,
    players: {
      a: { name: 'Player1', guildName: 'Guild1', kills: 0, deaths: 2 },
      b: { name: 'Player2', guildName: 'guild1', kills: 1, deaths: 3 },
      c: { name: 'Enemy1', guildName: 'Guild2', kills: 4, deaths: 0 },
      d: { name: 'Other1', guildName: 'Guild3', kills: 10, deaths: 10 },
    },
  }
  it("count only their players' deaths and kills", () => {
    expect(tallyGuilds([official], ['Guild1'], { start: at(2), end: at(4) })).toEqual([{ guild: 'Guild1', deaths: 5, kills: 1 }])
  })
  it('only in the official battles that overlap the fight: an earlier fight of ours on the map is not missed here', () => {
    const earlier: OfficialBattle = { ...official, id: 2, startTime: at(-30), endTime: at(-20) }
    expect(tallyGuilds([earlier, official], ['Guild1'], { start: at(2), end: at(4) })).toEqual([{ guild: 'Guild1', deaths: 5, kills: 1 }])
  })
})
