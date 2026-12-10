import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { type AlbionEvent, type RecordingSegment, recordPcap } from '@ang/albion'
import { loadGameData, MINI_FIXTURE_DIR } from '@ang/game-data/node'
import { describe, expect, it } from 'vitest'
import { buildSimFightCaptures } from '../../cli/src/sim/zvz-fight'
import { fightState, findFights, newScanCache, partOf, scanPastFights } from '../src/main/past-fights'
import { Recorder } from '../src/main/recorder'
import type { PendingUpload } from '../src/main/uploads'

const S = 1000
const seg = (cluster: string, start: number, end: number, events: AlbionEvent[]) =>
  ({ meta: { start, end, cluster, recorder: { name: 'Rec' } }, events, raw: [] }) as unknown as RecordingSegment

const who = (objectId: number, name: string, guild: string, alliance = '') =>
  ({ ts: 0, type: objectId === 1 ? 'join' : 'character', objectId, name, guild, alliance }) as unknown as AlbionEvent
const hit = (ts: number, causer: number, target: number, change = -300) =>
  ({ ts, type: 'health', causer, target, change }) as unknown as AlbionEvent
const died = (ts: number, victimName: string, victimGuild: string, killerName: string, killerGuild: string) =>
  ({ ts, type: 'death', victim: 0, victimName, victimGuild, killer: null, killerName, killerGuild }) as unknown as AlbionEvent

// our side: Rec (1), Ally1-2 (2-3), Friend (4, another guild in the alliance); theirs: Foe1-5 (11-15)
const ours = [
  who(1, 'Rec', 'SLICED', 'ALLY'),
  who(2, 'Ally1', 'SLICED', 'ALLY'),
  who(3, 'Ally2', 'SLICED', 'ALLY'),
  who(4, 'Friend', 'OUTRA', 'ALLY'),
]
const theirs = [11, 12, 13, 14, 15].map((id) => who(id, `Foe${id - 10}`, 'RIVAIS'))
const people = [...ours, ...theirs]
/** Each of ours hits a foe and each foe hits one of ours, from `at` on, one hit a second. */
const exchange = (at: number, foes = [11, 12, 13, 14], mine = [1, 2, 3, 4]) => [
  ...mine.map((id, i) => hit((at + i) * S, id, foes[i % foes.length] as number)),
  ...foes.map((id, i) => hit((at + 4 + i) * S, id, mine[i % mine.length] as number)),
]

describe('fights found in a recording', () => {
  it('a real fight (4+ fighting on each side, 2+ deaths) out of hours of farming, with its margin', () => {
    const fight = [
      ...exchange(3600),
      died(3620 * S, 'Foe1', 'RIVAIS', 'Rec', 'SLICED'),
      died(3625 * S, 'Ally1', 'SLICED', 'Foe2', 'RIVAIS'),
    ]
    const [found, ...rest] = findFights([seg('0317', 0, 8 * 3600 * S, [...people, ...fight])])
    expect(rest).toHaveLength(0)
    expect(found?.from).toBe(3580 * S)
    expect(found?.to).toBe(3645 * S)
    expect(found?.cluster).toBe('0317')
    expect([found?.deaths, found?.ourKills, found?.ourDeaths]).toEqual([2, 1, 1])
    expect(found?.players.filter((p) => p.ours).map((p) => p.name)).toEqual(['Ally1', 'Ally2', 'Friend', 'Rec'])
  })

  it('not a fight: a lone death, a gank (one side under 4), allies hitting each other', () => {
    const lone = [...exchange(100), died(110 * S, 'Foe1', 'RIVAIS', 'Rec', 'SLICED')]
    expect(findFights([seg('0301', 0, 1000 * S, [...people, ...lone])])).toEqual([])
    const gank = [hit(100 * S, 1, 11), hit(101 * S, 2, 11), hit(102 * S, 3, 11), hit(103 * S, 4, 11), hit(104 * S, 11, 1)]
    const ganked = [...gank, died(105 * S, 'Foe1', 'RIVAIS', 'Rec', 'SLICED'), died(106 * S, 'Foe2', 'RIVAIS', 'Ally1', 'SLICED')]
    expect(findFights([seg('0301', 0, 1000 * S, [...people, ...ganked])])).toEqual([])
    const allies = [
      hit(100 * S, 1, 2),
      hit(101 * S, 2, 3),
      hit(102 * S, 3, 4),
      died(103 * S, 'Ally1', 'SLICED', 'Rec', 'SLICED'),
      died(104 * S, 'Ally2', 'SLICED', 'Rec', 'SLICED'),
    ]
    expect(findFights([seg('0301', 0, 1000 * S, [...people, ...allies])])).toEqual([])
  })

  it('a zone change splits the fighting in two, each in its own map', () => {
    const a = [
      ...people,
      ...exchange(80),
      died(95 * S, 'Foe2', 'RIVAIS', 'Friend', 'OUTRA'),
      died(96 * S, 'Foe3', 'RIVAIS', 'Rec', 'SLICED'),
    ]
    const b = [
      ...people,
      ...exchange(125),
      died(140 * S, 'Foe1', 'RIVAIS', 'Ally1', 'SLICED'),
      died(141 * S, 'Foe4', 'RIVAIS', 'Ally2', 'SLICED'),
    ]
    const fights = findFights([seg('0301', 0, 120 * S, a), seg('0317', 120 * S, 300 * S, b)], ['a.ndjson.gz', 'b.ndjson.gz'])
    expect(fights.map((f) => [f.cluster, f.files])).toEqual([
      ['0301', ['a.ndjson.gz']],
      ['0317', ['b.ndjson.gz']],
    ])
    // the margin stays inside each fight's own map
    expect(fights[0]?.to).toBe(116 * S)
    expect(fights[1]?.from).toBe(120 * S)
  })
})

describe("a run's files", () => {
  it('an unreadable file (the opening, idle for a day) leaves every fight on its own file; a scan reads only what changed', async () => {
    const gd = loadGameData(MINI_FIXTURE_DIR)
    const [caller] = buildSimFightCaptures(gd)
    if (!caller) throw new Error('sim')
    const base = mkdtempSync(join(tmpdir(), 'fights-'))
    const rec = new Recorder(gd, base, 'test', { rawCapture: false })
    rec.handleChunk(caller.pcap)
    const files = await rec.close()
    const [first] = files as [string]
    const now = recordPcap(caller.pcap, gd).segments.at(-1)?.meta.end ?? 0
    // the run's opening, unreadable, numbered before the fight's map
    const opening = first.replace(/\.\d+-[\w-]+\.ndjson\.gz$/, '.0-sem-mapa.ndjson.gz')
    writeFileSync(opening, 'not a recording')
    const cache = newScanCache()
    const found = await scanPastFights(base, gd, cache, now)
    expect(found.length).toBeGreaterThan(0)
    for (const f of found) expect(f.files).not.toContain(opening)
    expect(found[0]?.files).toContain(first)
    // another file of the run changes (the map being recorded): the others are not read again
    const digests = new Map([...cache.files].map(([f, c]) => [f, c.digest]))
    const runs = new Map(cache.runs)
    writeFileSync(opening, 'still not a recording')
    expect((await scanPastFights(base, gd, cache, now)).map((f) => f.from)).toEqual(found.map((f) => f.from))
    expect(cache.files.get(first)?.digest).toBe(digests.get(first))
    // nothing changed: the run's fights as they were
    const after = new Map(cache.runs)
    await scanPastFights(base, gd, cache, now)
    for (const [run, entry] of after) expect(cache.runs.get(run)).toBe(entry)
    expect([...runs.keys()]).toEqual([...after.keys()])
  })
})

describe('where a recorded fight stands', () => {
  const part = (session: string, from: number, o: Partial<PendingUpload> = {}): PendingUpload => ({
    fileName: `Rec-2026-12-04T20-00-00.1-0309.sessao-${session.slice(0, 8)}-${from}.p1.ndjson.gz`,
    character: 'Rec',
    guild: 'SLICED',
    sessionId: session,
    server: null,
    cluster: '0309',
    // every part starts with the map's context, long before its fight
    start: 0,
    end: from + 300 * S,
    meta: {},
    savedAt: 10,
    uploadedAt: 20,
    ...o,
  })
  const a = { from: 100 * S, to: 200 * S }
  const b = { from: 500 * S, to: 600 * S }
  const starts = new Set([a.from, b.from])

  it('a part counts for the fight its window was cut for, not for the earlier fights it overlaps', () => {
    const sentB = part('bbbbbbbb-0000', b.from)
    expect(partOf(sentB, b, starts)).toBe(true)
    expect(partOf(sentB, a, starts)).toBe(false)
    // a live session's part (apps up to 0.8.x): its window is when the app joined, so it goes by time
    const live = part('cccccccc-0000', 50 * S, { end: 250 * S })
    expect(partOf(live, a, starts)).toBe(true)
    expect(partOf(live, b, starts)).toBe(false)
  })

  it('a fight whose window starts on a fraction of a millisecond still owns its parts', () => {
    const c = { from: 900 * S + 0.778, to: 1000 * S }
    const all = new Set([...starts, c.from])
    const sentC = part('dddddddd-0000', c.from, { start: 0, end: 950 * S })
    expect(sentC.fileName).toContain(`-${900 * S}.778.p1.`)
    expect(partOf(sentC, c, all)).toBe(true)
    expect(partOf(sentC, a, all)).toBe(false)
  })

  it('only on this PC, waiting, sent, refused; a refused fight sent again goes by the new send', () => {
    expect(fightState([])).toEqual({ state: 'new', session: null })
    expect(fightState([part('s1', a.from, { uploadedAt: null })])).toEqual({ state: 'queued', session: 's1' })
    expect(fightState([part('s1', a.from)])).toEqual({ state: 'sent', session: 's1' })
    const refused = part('s1', a.from, { failed: 'removido', savedAt: 10 })
    expect(fightState([refused])).toEqual({ state: 'failed', session: 's1' })
    expect(fightState([refused, part('s2', a.from, { savedAt: 30, uploadedAt: 40 })])).toEqual({ state: 'sent', session: 's2' })
  })
})
