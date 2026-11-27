// Against the local Supabase (skipped when it is not running): two players upload the synthetic
// fight's segments to one session; the analyzer turns them into the session's report.

import { gzipSync } from 'node:zlib'
import { recordPcap, serializeSegment } from '@ang/albion'
import { loadGameData, MINI_FIXTURE_DIR } from '@ang/game-data/node'
import { createClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { buildKiteFightCaptures, SIM_CALLER } from '../../cli/src/sim/kite-fight'
import { runOnce } from '../src/analyze'
import { loadComps } from '../src/main'

const URL = 'http://127.0.0.1:54321'
const SERVICE =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU'
const reachable = await fetch(`${URL}/auth/v1/health`)
  .then((r) => r.status < 500)
  .catch(() => false)

describe.skipIf(!reachable)('server analyzer (local Supabase)', () => {
  it('builds the session report from the uploaded recordings, attaching late uploads', async () => {
    const db = createClient(URL, SERVICE, { auth: { persistSession: false } })
    const gd = loadGameData(MINI_FIXTURE_DIR)
    const run = Date.now().toString(36)
    const guild = `wk-${run}`
    const { data: user } = await db.auth.admin.createUser({
      email: `wk-${run}@test.local`,
      password: 'test-password-1',
      email_confirm: true,
    })
    const userId = user.user?.id as string
    await db.from('guilds').insert({ slug: guild, name: guild })
    const sessionId = crypto.randomUUID()
    await db.from('sessions').insert({
      id: sessionId,
      scope_kind: 'guild',
      scope_slug: guild,
      scope_name: guild,
      comp: 'Kite SLICED',
      opened_by: userId,
      opener_character: 'Caller',
      opener_guild_slug: guild,
      callers: [SIM_CALLER],
      opened_at: new Date(Date.UTC(2026, 10, 26, 22, 59)).toISOString(),
    })
    for (const [i, { recorder, pcap }] of buildKiteFightCaptures(gd).entries()) {
      const segment = recordPcap(pcap, gd).segments[0]
      if (!segment) throw new Error('no segment')
      const path = `${guild}/${userId}/${recorder}.ndjson.gz`
      await db.storage.from('recordings').upload(path, gzipSync(serializeSegment(segment)), { upsert: true })
      await db.from('recordings').insert({
        // the second one was uploaded before its player joined the session
        session_id: i === 0 ? sessionId : null,
        user_id: userId,
        character: recorder,
        guild_slug: guild,
        start_at: new Date(segment.meta.start).toISOString(),
        end_at: new Date(segment.meta.end).toISOString(),
        storage_path: path,
      })
    }
    const outcomes = await runOnce(db, gd, loadComps())
    const mine = outcomes.find((o) => o.sessionId === sessionId)
    expect(mine).toMatchObject({ recordings: 2, battles: 1, error: null })
    const { data } = await db.from('reports').select('report').eq('session_id', sessionId).single()
    const phases = data?.report.battles[0].engagements.flatMap((e: { phases: { kind: string; confidence: string }[] }) => e.phases)
    expect(phases.map((p: { kind: string }) => p.kind)).toEqual(['attack', 'attack', 'defense', 'counter', 'attack', 'trade'])
    expect(phases.filter((p: { confidence: string }) => p.confidence === 'call')).toHaveLength(4)
    // up to date: nothing to do on the next pass
    expect((await runOnce(db, gd, loadComps())).find((o) => o.sessionId === sessionId)).toBeUndefined()
  }, 60_000)
})
