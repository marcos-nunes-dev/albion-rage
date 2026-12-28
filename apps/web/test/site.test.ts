import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { bigFightAfter, fmtDuration, fmtNumber, lastListedAt, leftOut, oursMissing, searchTerm, startedLate } from '../src/lib/battles'
import { originFrom } from '../src/lib/origin'
import { safeBack, withParam } from '../src/lib/paths'

describe('safeBack', () => {
  it('keeps same-site paths and refuses other sites', () => {
    expect(safeBack('/batalhas/1?s=2')).toBe('/batalhas/1?s=2')
    for (const evil of [
      '//evil.com',
      '/\\evil.com',
      'https://evil.com',
      'javascript:alert(1)',
      '/a\r\nSet-Cookie: x',
      '/\t/evil.com',
      '/\n/evil.com',
      '/\x00x',
      null,
      3,
    ]) {
      expect(safeBack(evil)).toBe('/')
    }
  })
  it('sets a parameter once, however many times the form fails', () => {
    expect(withParam(withParam('/batalhas/1?s=2', 'erro', 'senha'), 'erro', 'senha')).toBe('/batalhas/1?s=2&erro=senha')
  })
})

describe('formatters', () => {
  it('durations and numbers', () => {
    expect(fmtDuration(113)).toBe('1m53s')
    expect(fmtDuration(119.6)).toBe('2m00s')
    expect(fmtNumber(0)).toBe('—')
    expect(fmtNumber(1234)).toBe((1234).toLocaleString('pt-BR'))
  })
})

describe('searchTerm', () => {
  it('no wildcards; underscores match themselves', () => {
    expect(searchTerm('  SLI%CED* ')).toBe('sliced')
    expect(searchTerm('Mr_Kite')).toBe('mr\\_kite')
    expect(searchTerm('x'.repeat(100))).toHaveLength(60)
  })
})

describe('the site address in links comes only from its own hosts', () => {
  it('its domain and old Railway address, over https', () => {
    expect(originFrom('albionrage.com', 'internal:8080', 'https')).toBe('https://albionrage.com')
    expect(originFrom(null, 'albionrage.com', null)).toBe('https://albionrage.com')
    expect(originFrom('web-production-0c53f418.up.railway.app', null, 'http')).toBe('https://web-production-0c53f418.up.railway.app')
  })
  it('a forged host or scheme falls back to the canonical address', () => {
    expect(originFrom('attacker.example', 'albionrage.com', 'https')).toBe('https://albionrage.com')
    expect(originFrom('evil.up.railway.app', null, null)).toBe('https://albionrage.com')
    expect(originFrom('albionrage.com.evil.example', null, null)).toBe('https://albionrage.com')
    expect(originFrom('albionrage.com', null, 'javascript')).toBe('https://albionrage.com')
  })
  it('local development stays on http', () => {
    expect(originFrom(null, 'localhost:3100', null)).toBe('http://localhost:3100')
    expect(originFrom('127.0.0.1:3100', null, 'http')).toBe('http://127.0.0.1:3100')
  })
  it('in production a local host is a forged one: the canonical address', () => {
    expect(originFrom('localhost:3000', 'albionrage.com', 'http', true)).toBe('https://albionrage.com')
    expect(originFrom(null, '127.0.0.1', null, true)).toBe('https://albionrage.com')
    expect(originFrom('albionrage.com', null, 'https', true)).toBe('https://albionrage.com')
  })
})

// 2026-12-15 audit: 4 kills recorded beside 66 on the killboard, 62 of them in a fight starting 1 s before the recording ended
describe('a bigger fight on the killboard as the recording ended', () => {
  const end = '2026-12-14T22:46:26.146Z'
  const official = [
    { start: '2026-12-14T22:40:35.063Z', kills: 4, players: 40 },
    { start: '2026-12-14T22:46:25.144Z', kills: 62, players: 147 },
  ]
  it('is named, with its kills', () => {
    expect(bigFightAfter(official, end, 4)).toEqual({ kills: 62, players: 147 })
  })
  it('not when it began well before the end, or was no bigger than what was recorded', () => {
    expect(bigFightAfter(official, '2026-12-14T22:50:00Z', 4)).toBeNull()
    expect(bigFightAfter(official, end, 70)).toBeNull()
    expect(bigFightAfter(null, end, 4)).toBeNull()
  })
})

describe("what the recording missed is the default side's, not the official battle's total", () => {
  // 2026-12-28 audit: 25 kills on the killboard, 20 of them other guilds' fight on the same map
  const recorded = [
    { name: 'Guild1', alliance: '', players: 20, kills: 0, deaths: 4 },
    { name: 'Guild2', alliance: '', players: 20, kills: 4, deaths: 0 },
  ]
  it('names the gap of our guilds', () => {
    expect(oursMissing([{ guild: 'Guild1', deaths: 5, kills: 0 }], recorded)).toEqual({
      guilds: ['Guild1'],
      kbDeaths: 5,
      kbKills: 0,
      deaths: 4,
      kills: 0,
    })
  })
  it('nothing missing when ours match, whatever the total', () => {
    expect(oursMissing([{ guild: 'guild1', deaths: 4, kills: 0 }], recorded)).toBeNull()
  })
  it('unknown for checks before it', () => {
    expect(oursMissing(undefined, recorded)).toBeUndefined()
    expect(oursMissing([{ guild: 1 }], recorded)).toBeUndefined()
  })
})

describe('the notices of a part left out read our side, never the official total', () => {
  const startAt = '2026-12-14T22:40:00Z'
  const endAt = '2026-12-14T22:46:26Z'
  // another guilds' fight of 62 kills began as ours ended, and the hour's official battle began 10 min before ours
  const battles = [
    { start: '2026-12-14T22:30:00Z', kills: 30, players: 60 },
    { start: '2026-12-14T22:46:25Z', kills: 62, players: 147 },
  ]
  const summary = {
    kills: 4,
    recorderDied: undefined,
    recorderLeftAt: '2026-12-14T22:45:00Z',
    guilds: [{ name: 'Guild1', alliance: '', players: 20, kills: 0, deaths: 4 }],
  }
  it('nothing of ours missing: no notice at all', () => {
    const out = leftOut({ battles, ours: [{ guild: 'Guild1', deaths: 4, kills: 0 }] }, summary, startAt, endAt, 92)
    expect(out).toEqual({ ours: null, recorderDied: false, after: null, lateStart: null, left: null })
  })
  it('ours missing: the notices come', () => {
    const out = leftOut({ battles, ours: [{ guild: 'Guild1', deaths: 6, kills: 0 }] }, summary, startAt, endAt, 92)
    expect(out.after).toEqual({ kills: 62, players: 147 })
    expect(out.lateStart).toEqual({ minutes: 10 })
    expect(out.left).toEqual({ seconds: 300 })
  })
  it('checks before it keep the total', () => {
    expect(leftOut({ battles }, summary, startAt, endAt, 92).after).toEqual({ kills: 62, players: 147 })
  })
})

// 2026-12-22 audit: 26 recorded × 113 on the killboard, the official battle 13 min older than the recording
describe('startedLate', () => {
  const start = '2026-12-22T02:21:55.209Z'
  const official = [{ start: '2026-12-22T02:08:40.240Z', kills: 113, players: 240 }]
  it('says how many minutes before the recording the killboard fight began', () => {
    expect(startedLate(official, start, 26)).toEqual({ minutes: 13 })
    expect(startedLate([{ start: '2026-12-22T02:20:25.000Z', kills: 12 }], start, 9)).toEqual({ minutes: 2 })
  })
  it('not when it began with or after the recording, or had no more kills', () => {
    expect(startedLate([{ start: '2026-12-22T02:21:30.000Z', kills: 50 }], start, 9)).toBeNull()
    expect(startedLate(official, start, 113)).toBeNull()
    expect(startedLate(null, start, 3)).toBeNull()
  })
})

// review 2026-12-25 (uma-verdade Q2): "última luta há X" read battle_stats' last_at, every listed battle, while the list
// shows only those with MIN_LISTED_KILLS: a fight missing from the list was the "última luta". It is the list's first card
describe("the home's last fight", () => {
  it('is the first card of the newest-first list, never another reading', () => {
    const rows = [{ startAt: '2026-12-25T20:00:00Z' }, { startAt: '2026-12-25T19:00:00Z' }]
    expect(lastListedAt(rows, 'recent', 0)).toBe('2026-12-25T20:00:00Z')
    expect(lastListedAt(rows, 'kills', 0)).toBeNull()
    expect(lastListedAt(rows, 'recent', 1)).toBeNull()
    expect(lastListedAt([], 'recent', 0)).toBeNull()
    const home = readFileSync(new URL('../src/app/page.tsx', import.meta.url), 'utf8')
    expect(home).not.toMatch(/siteStats/)
    expect(home).toMatch(/const \{ battles, total, lastAt \} = await listBattles\(/)
  })
})
