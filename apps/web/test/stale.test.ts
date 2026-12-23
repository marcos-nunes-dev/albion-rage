import { describe, expect, it } from 'vitest'
import { staleNotice } from '../src/lib/stale'

const t = (s: string) => s
const NOW = Date.parse('2026-12-10T12:00:00Z')
const battle = (created: string, version: string | null = '2026-12-09.58', error: string | null = null) => ({
  report_version: version,
  report_error: error,
  created_at: created,
})

describe('a battle analyzed by an older version', () => {
  it('is said to be rebuilt while its files are still there, or kept for good once they are gone', () => {
    // 3 days old, after the recordings went to 7 days: rebuilt
    expect(staleNotice(battle('2026-12-07T12:00:00Z'), '2026-12-10.59', t, NOW)).toMatch(/sendo refeita/)
    // 8 days old: its files are gone
    expect(staleNotice(battle('2026-12-02T12:00:00Z'), '2026-12-10.59', t, NOW)).toMatch(/anterior/)
    // 2 days old but from before the change (its files went after a day)
    expect(staleNotice(battle('2026-12-03T20:00:00Z'), '2026-12-10.59', t, Date.parse('2026-12-05T20:00:00Z'))).toMatch(/anterior/)
  })

  it('a report newer than the site is not stale (the worker deploys before the site)', () => {
    expect(staleNotice(battle('2026-12-09T12:00:00Z', '2026-12-10.60'), '2026-12-10.59', t, NOW)).toBeNull()
    expect(staleNotice(battle('2026-12-09T12:00:00Z', '2026-12-10.9'), '2026-12-10.10', t, NOW)).toMatch(/sendo refeita/)
  })

  it('a failed rebuild is said; a current one says nothing', () => {
    expect(staleNotice(battle('2026-12-09T12:00:00Z', '2026-12-10.59', 'boom'), '2026-12-10.59', t, NOW)).toMatch(/falhou/)
    expect(staleNotice(battle('2026-12-09T12:00:00Z', '2026-12-10.59'), '2026-12-10.59', t, NOW)).toBeNull()
  })

  it('more recordings came in since the report: said (without counting them: the text is part of the page key)', () => {
    const coming = { ...battle('2026-12-10T11:00:00Z', '2026-12-10.59'), dirty_since: '2026-12-10T11:58:00Z' }
    expect(staleNotice(coming, '2026-12-10.59', t, NOW)).toMatch(/mudou depois deste relatório/)
    // an older analysis being rebuilt says that first
    expect(staleNotice({ ...coming, report_version: '2026-12-09.1' }, '2026-12-10.59', t, NOW)).toMatch(/sendo refeita/)
  })

  it('a rebuild that gave up (3 tries) no longer says "in a few minutes"', () => {
    const stuck = { ...battle('2026-12-10T11:00:00Z', '2026-12-10.59'), dirty_since: '2026-12-10T11:00:00Z', attempts: 3 }
    expect(staleNotice(stuck, '2026-12-10.59', t, NOW)).toBeNull()
  })
})
