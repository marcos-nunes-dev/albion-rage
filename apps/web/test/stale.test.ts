import { describe, expect, it } from 'vitest'
import { staleNotice } from '../src/lib/stale'

const t = (s: string) => s
const NOW = Date.parse('2026-12-10T12:00:00Z')
const battle = (created: string, version: string | null = 'old', error: string | null = null) => ({
  report_version: version,
  report_error: error,
  created_at: created,
})

describe('a battle analyzed by an older version', () => {
  it('is said to be rebuilt while its files are still there, or kept for good once they are gone', () => {
    // 3 days old, after the recordings went to 7 days: rebuilt
    expect(staleNotice(battle('2026-12-07T12:00:00Z'), 'new', t, NOW)).toMatch(/sendo refeita/)
    // 8 days old: its files are gone
    expect(staleNotice(battle('2026-12-02T12:00:00Z'), 'new', t, NOW)).toMatch(/anterior/)
    // 2 days old but from before the change (its files went after a day)
    expect(staleNotice(battle('2026-12-03T20:00:00Z'), 'new', t, Date.parse('2026-12-05T20:00:00Z'))).toMatch(/anterior/)
  })

  it('a failed rebuild is said; a current one says nothing', () => {
    expect(staleNotice(battle('2026-12-09T12:00:00Z', 'new', 'boom'), 'new', t, NOW)).toMatch(/falhou/)
    expect(staleNotice(battle('2026-12-09T12:00:00Z', 'new'), 'new', t, NOW)).toBeNull()
  })
})
