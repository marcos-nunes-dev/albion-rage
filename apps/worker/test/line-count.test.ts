import { describe, expect, it } from 'vitest'
import { lineCount } from '../src/analyze'

describe('lines of a recording file, counted before it is read', () => {
  it('counts newline bytes', () => {
    expect(lineCount(Buffer.from(''))).toBe(0)
    expect(lineCount(Buffer.from('{"meta":{}}'))).toBe(0)
    expect(lineCount(Buffer.from('{"meta":{}}\n{"e":{}}\n'))).toBe(2)
    expect(lineCount(Buffer.from('a\n\n\nb'))).toBe(3)
  })
})
