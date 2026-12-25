// Against the local Supabase (skipped when it is not running, or before the battle_rebuild_budget migration): a
// session's line read back the same after it is linked again (so a re-analysis that changed nothing marks
// nothing), a battle claimed again only after its least time between builds, and a join or a leave never undoing
// the watchdog's park.

import { createClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { interval, REBUILD_GAPS_MS } from '../src/battles'

const URL = 'http://127.0.0.1:54321'
const SERVICE =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU'
const reachable = await fetch(`${URL}/auth/v1/health`)
  .then((r) => r.status < 500)
  .catch(() => false)
const db = createClient(URL, SERVICE, { auth: { persistSession: false } })
const migrated = reachable && !(await db.rpc('battle_link_hashes', { p_session: '00000000-0000-0000-0000-000000000000' })).error

describe.skipIf(!migrated)('the rebuild budget of a battle (local Supabase)', () => {
  const run = Date.now().toString(36)
  const ago = (ms: number) => new Date(Date.now() - ms).toISOString()
  const setup = async () => {
    const { data: user } = await db.auth.admin.createUser({
      email: `rb-${run}-${Math.random().toString(36).slice(2)}@test.local`,
      password: 'test-password-1',
      email_confirm: true,
    })
    const sessionId = crypto.randomUUID()
    const { error: sessionError } = await db.from('sessions').insert({
      id: sessionId,
      comp: 'Comp',
      comp_config: {},
      opened_by: user.user?.id,
      opener_character: 'Player1',
      opened_at: new Date().toISOString(),
    })
    if (sessionError) throw new Error(sessionError.message)
    const { data: battle, error } = await db
      .from('battles')
      .insert({ server: `rb-${run}.local`, start_at: ago(3_600_000), end_at: ago(3_000_000), listed: false })
      .select('id')
      .single()
    if (error || !battle) throw new Error(error?.message)
    const line = { players: [{ name: 'Player1', guild: 'Guild1', alliance: '', friendly: true, kills: 1, deaths: 0 }], deaths: [] }
    const { error: linkError } = await db
      .from('battle_sessions')
      .insert({ battle_id: battle.id, session_id: sessionId, battle_index: 0, fight: line })
    if (linkError) throw new Error(linkError.message)
    return { battleId: battle.id as string, sessionId, line }
  }
  const claim = (id: string) =>
    db.rpc('claim_battle_rebuild', {
      p_version: 'test',
      p_only: [id],
      p_quiet: interval(0),
      p_max_wait: interval(0),
      p_gaps: REBUILD_GAPS_MS.map(interval),
    })
  const set = async (id: string, fields: Record<string, unknown>) => {
    const { error } = await db.from('battles').update(fields).eq('id', id)
    if (error) throw new Error(error.message)
  }

  it('the same line linked again reads back the same; another line does not', async () => {
    const { battleId, sessionId, line } = await setup()
    try {
      const hash = async () =>
        ((await db.rpc('battle_link_hashes', { p_session: sessionId })).data as { fight_md5: string }[])[0]?.fight_md5
      const first = await hash()
      // linked again with its keys in another order (the worker sends a new object each analysis)
      await db.from('battle_sessions').delete().eq('session_id', sessionId)
      await db
        .from('battle_sessions')
        .insert({ battle_id: battleId, session_id: sessionId, battle_index: 0, fight: { deaths: [], players: line.players } })
      expect(await hash()).toBe(first)
      await db
        .from('battle_sessions')
        .update({ fight: { ...line, deaths: [{ victim: 'Foe1', by: 'Player1', at: ago(0) }] } })
        .eq('session_id', sessionId)
      expect(await hash()).not.toBe(first)
    } finally {
      await db.from('battles').delete().eq('id', battleId)
      await db.from('sessions').delete().eq('id', sessionId)
    }
  })

  it('the first build at once, the next only 5 then 15 min after the last claim', async () => {
    const { battleId, sessionId } = await setup()
    try {
      expect((await claim(battleId)).data).toBe(battleId)
      // built; then a session changed it long enough ago for the quiet window and its ceiling
      const built = { report_at: ago(0), report_stored: true, report_version: 'test', attempts: 0, claimed_until: null }
      await set(battleId, { ...built, dirty_since: ago(20 * 60_000), changed_at: ago(20 * 60_000) })
      expect((await claim(battleId)).data).toBeNull()
      await set(battleId, { attempt_at: ago(6 * 60_000) })
      expect((await claim(battleId)).data).toBe(battleId)
      await set(battleId, { ...built, attempt_at: ago(6 * 60_000) })
      expect((await claim(battleId)).data).toBeNull()
      await set(battleId, { attempt_at: ago(16 * 60_000) })
      expect((await claim(battleId)).data).toBe(battleId)
      const { data: row } = await db.from('battles').select('rebuilds').eq('id', battleId).single()
      expect(row?.rebuilds).toBe(3)
    } finally {
      await db.from('battles').delete().eq('id', battleId)
      await db.from('sessions').delete().eq('id', sessionId)
    }
  })

  it("a join or a leave starts the tries over, but never undoes the watchdog's park", async () => {
    const { battleId, sessionId } = await setup()
    try {
      const mark = () => db.rpc('mark_battles_changed', { p_ids: [battleId], p_reset: [battleId], p_freeze: interval(24 * 3_600_000) })
      const attempts = async () => (await db.from('battles').select('attempts').eq('id', battleId).single()).data?.attempts
      await set(battleId, { attempts: 3 })
      expect((await mark()).error).toBeNull()
      expect(await attempts()).toBe(3)
      await set(battleId, { attempts: 2 })
      await mark()
      expect(await attempts()).toBe(0)
    } finally {
      await db.from('battles').delete().eq('id', battleId)
      await db.from('sessions').delete().eq('id', sessionId)
    }
  })
})
