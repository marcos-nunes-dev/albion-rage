// Against the local Supabase: a session whose files claim a real battle's map and time, but were never in
// its instance (another moment on the server's clock), joins the battle's links yet stays out of its report;
// the battle's span is not stretched by it.
//
// SKIPPED: written on 2026-12-10 without a local stack, never run. To run it: `supabase start`, then
// `supabase db reset` (applies supabase/migrations, 20261210120500_link_fight_keeps_shared_span.sql
// included), replace `describe.skip` with `describe.skipIf(!reachable)` as in worker.test.ts, and
// `pnpm vitest run apps/worker/test/battle-corroboration.test.ts`. The unit version (always run) is
// corroboration.test.ts.

import { gzipSync } from 'node:zlib'
import { type RecordingSegment, recordPcap, serializeSegment } from '@ang/albion'
import { loadGameData, MINI_FIXTURE_DIR } from '@ang/game-data/node'
import { createClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { buildSimFightCaptures, SIM_CALLER } from '../../cli/src/sim/zvz-fight'
import { runOnce } from '../src/analyze'
import { rebuildBattles } from '../src/battle-report'
import { loadComps } from '../src/comps'

const URL = 'http://127.0.0.1:54321'
const SERVICE =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU'

/** The same file an hour later on the server's clock, its clock offset made up to read as the real moment. */
function elsewhere(s: RecordingSegment): RecordingSegment {
  const shift = 3600_000
  const offset = s.meta.clock.offset == null ? null : s.meta.clock.offset - shift
  return {
    ...s,
    meta: { ...s.meta, clock: { ...s.meta.clock, offset } },
    events: s.events.map((e) => (e.tick == null ? e : { ...e, tick: e.tick + shift })),
  }
}

describe.skip('battle report by corroboration (local Supabase)', () => {
  it('a session outside the instance the accounts recorded stays out of the report', async () => {
    const db = createClient(URL, SERVICE, { auth: { persistSession: false } })
    const gd = loadGameData(MINI_FIXTURE_DIR)
    const run = Date.now().toString(36)
    const user = async (name: string) => {
      const { data } = await db.auth.admin.createUser({
        email: `${name}-${run}@test.local`,
        password: 'test-password-1',
        email_confirm: true,
      })
      return data.user?.id as string
    }
    const [u1, u2, u3] = [await user('wk-c1'), await user('wk-c2'), await user('wk-c3')]
    const [caller, socador] = buildSimFightCaptures(gd)
    if (!caller || !socador) throw new Error('sim')
    const real1 = recordPcap(caller.pcap, gd).segments[0] as RecordingSegment
    const real2 = recordPcap(socador.pcap, gd).segments[0] as RecordingSegment
    // a fresh battle for the synthetic fight (earlier runs' one would be frozen)
    await db
      .from('battles')
      .update({ created_at: new Date().toISOString() })
      .eq('cluster', real1.meta.cluster)
      .lte('start_at', new Date(real1.meta.end + 3_600_000).toISOString())
      .gte('end_at', new Date(real1.meta.start - 3_600_000).toISOString())
    const opened = new Date(Date.UTC(2026, 10, 26, 22, 59)).toISOString()
    const session = async (by: string) => {
      const id = crypto.randomUUID()
      const { error } = await db.from('sessions').insert({
        id,
        comp: 'ZvZ genérica',
        opened_by: by,
        opener_character: 'Caller',
        caller: 'Caller',
        callers: [SIM_CALLER],
        opened_at: opened,
      })
      if (error) throw new Error(error.message)
      return id
    }
    const upload = async (sessionId: string, by: string, name: string, segment: RecordingSegment) => {
      const path = `${sessionId}/${by}/${name}.ndjson.gz`
      await db.storage.from('recordings').upload(path, gzipSync(serializeSegment(segment)), { upsert: true })
      const { error } = await db.from('recordings').insert({
        session_id: sessionId,
        user_id: by,
        character: name,
        cluster: segment.meta.cluster,
        start_at: new Date(segment.meta.start).toISOString(),
        end_at: new Date(segment.meta.end).toISOString(),
        storage_path: path,
      })
      if (error) throw new Error(error.message)
    }
    const a = await session(u1)
    await upload(a, u1, caller.recorder, real1)
    const b = await session(u2)
    await upload(b, u2, socador.recorder, real2)
    const f = await session(u3)
    await upload(f, u3, caller.recorder, elsewhere(real1))

    await runOnce(db, gd, loadComps(), [a, b, f])
    const { data: links } = await db.from('battle_sessions').select('battle_id, session_id').in('session_id', [a, b, f])
    const battleId = links?.find((l) => l.session_id === a)?.battle_id as string
    expect(links?.find((l) => l.session_id === f)?.battle_id).toBe(battleId)
    const { data: before } = await db.from('battles').select('start_at, end_at').eq('id', battleId).single()

    await db.from('battles').update({ report_version: null, attempts: 0, claimed_until: null }).eq('id', battleId)
    const [outcome] = await rebuildBattles(db, gd, loadComps(), [battleId])
    expect(outcome).toMatchObject({ error: null, excluded: 1 })
    const { data: built } = await db.from('battles').select('start_at, end_at, sides').eq('id', battleId).single()
    expect(built?.start_at).toBe(before?.start_at)
    expect(built?.end_at).toBe(before?.end_at)
    expect(JSON.stringify(built?.sides ?? [])).not.toContain(f)
  })
})
