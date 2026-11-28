import { describe, expect, it } from 'vitest'
import { fmtDuration, fmtNumber, searchTerm } from '../src/lib/battles'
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
