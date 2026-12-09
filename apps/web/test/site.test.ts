import { describe, expect, it } from 'vitest'
import { fmtDuration, fmtNumber, searchTerm } from '../src/lib/battles'
import { originFrom } from '../src/lib/origin'
import { safeBack, withParam } from '../src/lib/paths'

describe('safeBack', () => {
  it('keeps same-site paths and refuses other sites', () => {
    expect(safeBack('/batalhas/1?s=2')).toBe('/batalhas/1?s=2')
    for (const evil of ['//evil.com', '/\\evil.com', 'https://evil.com', 'javascript:alert(1)', '/a\r\nSet-Cookie: x', null, 3]) {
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
})
