// Against the local Supabase (skipped when it is not running): marking a confirmed battle for a check again keeps
// what the last one found (its count, deaths left unconfirmed), and never writes over a change made since the read.

import { createClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { markRecheck } from '../src/battles'
import type { Verification } from '../src/killboard'

const URL = 'http://127.0.0.1:54321'
const SERVICE =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU'
const reachable = await fetch(`${URL}/auth/v1/health`)
  .then((r) => r.status < 500)
  .catch(() => false)

describe.skipIf(!reachable)('marking a confirmed battle for a check again (local Supabase)', () => {
  it('keeps the count and the unconfirmed deaths; a change since the read is read again, not overwritten', async () => {
    const db = createClient(URL, SERVICE, { auth: { persistSession: false } })
    const verifiedAt = new Date().toISOString()
    const verification = {
      verified: true,
      relevant: true,
      battles: [{ id: 77 }],
      recheck: { pending: false, since: verifiedAt, count: 3, result: 'failed', unconfirmed: true },
    }
    const { data: row, error } = await db
      .from('battles')
      .insert({
        server: 'live01-test',
        cluster: null,
        start_at: verifiedAt,
        end_at: verifiedAt,
        verified_at: verifiedAt,
        verification,
        verify_at: null,
        listed: false,
      })
      .select('id, verification, verify_at')
      .single()
    if (error || !row) throw new Error(error?.message)
    try {
      // a stale read (another worker saved since): read again and keep what is there now
      const stale = { ...row, verify_at: '2000-01-01T00:00:00Z' }
      await markRecheck(db, stale as { id: string; verification: Verification | null; verify_at: string | null })
      const { data: after } = await db.from('battles').select('verification, verify_at, verified_at').eq('id', row.id).single()
      const r = ((after?.verification ?? {}) as Verification).recheck
      expect(r).toMatchObject({ pending: true, count: 3, result: 'failed', unconfirmed: true })
      expect(after?.verify_at).not.toBeNull()
      expect(after?.verified_at).not.toBeNull()
    } finally {
      await db.from('battles').delete().eq('id', row.id)
    }
  })
})
