import { describe, expect, it } from 'vitest'
import { must } from '../src/lib/db'

describe('a database read', () => {
  it('that failed throws (never read as "nothing there")', () => {
    expect(() => must({ data: null, error: { message: 'timeout' } }, 'Não foi possível ler a batalha')).toThrow(
      'Não foi possível ler a batalha: timeout',
    )
  })

  it('that found nothing is null, and found data is the data', () => {
    expect(must({ data: null, error: null }, 'x')).toBeNull()
    expect(must({ data: { id: 'a' }, error: null }, 'x')).toEqual({ id: 'a' })
  })
})
