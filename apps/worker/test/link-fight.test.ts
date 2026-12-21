// Against the local Supabase (skipped when it is not running): link_fight puts the same fight in one battle
// even when one file names another map, and a session joining stretches the battle to its fighting.

import { createClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'

const URL = 'http://127.0.0.1:54321'
const SERVICE =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU'
const reachable = await fetch(`${URL}/auth/v1/health`)
  .then((r) => r.status < 500)
  .catch(() => false)

describe.skipIf(!reachable)('link_fight (local Supabase)', () => {
  it('the same deaths on the same server are one battle, whatever map each file says; a joiner stretches it', async () => {
    const db = createClient(URL, SERVICE, { auth: { persistSession: false } })
    const run = Date.now().toString(36)
    const { data: user } = await db.auth.admin.createUser({
      email: `lf-${run}@test.local`,
      password: 'test-password-1',
      email_confirm: true,
    })
    const session = async () => {
      const id = crypto.randomUUID()
      const { error } = await db.from('sessions').insert({
        id,
        comp: 'Comp',
        comp_config: {},
        opened_by: user.user?.id,
        opener_character: 'Player1',
        opened_at: new Date().toISOString(),
      })
      if (error) throw new Error(error.message)
      return id
    }
    // a server of its own for this run: other runs' battles never match
    const server = `test-${run}.local:5056`
    const t0 = Date.now() - 3_600_000
    const at = (s: number) => new Date(t0 + s * 1000).toISOString()
    const players = ['Player1', 'Player2', 'Player3', 'Player4', 'Player5', 'Player6'].map((name) => ({
      name,
      guild: 'Guild1',
      alliance: '',
      friendly: true,
    }))
    const deaths = (skew: number) =>
      ['Foe1', 'Foe2', 'Foe3', 'Foe4'].map((victim, i) => ({
        victim,
        victimGuild: 'Guild2',
        by: `Player${i + 1}`,
        at: at(200 + i * 5 + skew),
      }))
    const link = (sessionId: string, cluster: string, start: number, end: number, skew: number) =>
      db.rpc('link_fight', {
        p_session: sessionId,
        p_index: 0,
        p_server: server,
        p_cluster: cluster,
        p_start: at(start),
        p_end: at(end),
        p_fight: { players, deaths: deaths(skew), start: at(start), end: at(end) },
        p_prefer: [],
      })
    // the end of the fight, recorded first (the battle starts there)
    const a = await link(await session(), '0308', 180, 300, 0)
    expect(a.error).toBeNull()
    // the same fight from its start, by a recorder whose file names a map it never reached
    const b = await link(await session(), '1203', 0, 300, 1.8)
    expect(b.error).toBeNull()
    expect(b.data).toBe(a.data)
    const { data: battle } = await db
      .from('battles')
      .select('cluster, start_at')
      .eq('id', a.data as string)
      .single()
    expect(battle?.cluster).toBe('0308')
    // stretched to the joiner's fighting (the same people), so the report reads the fight's start
    expect(Date.parse(battle?.start_at as string)).toBe(t0)
  })
})
