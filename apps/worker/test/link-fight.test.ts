// Against the local Supabase (skipped when it is not running): link_fight puts the same fight in one battle
// even when one file names another map, never lets one account's map take a battle, stretches a battle to a
// joiner's fighting only so far, and never drops a session from its own frozen battle.

import { createClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'

const URL = 'http://127.0.0.1:54321'
const SERVICE =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU'
const reachable = await fetch(`${URL}/auth/v1/health`)
  .then((r) => r.status < 500)
  .catch(() => false)

describe.skipIf(!reachable)('link_fight (local Supabase)', () => {
  const db = createClient(URL, SERVICE, { auth: { persistSession: false } })
  const run = Date.now().toString(36)
  let users = 0
  const account = async () => {
    const { data } = await db.auth.admin.createUser({
      email: `lf-${run}-${users++}@test.local`,
      password: 'test-password-1',
      email_confirm: true,
    })
    return data.user?.id as string
  }
  const session = async (userId: string) => {
    const id = crypto.randomUUID()
    const { error } = await db.from('sessions').insert({
      id,
      comp: 'Comp',
      comp_config: {},
      opened_by: userId,
      opener_character: 'Player1',
      opened_at: new Date().toISOString(),
    })
    if (error) throw new Error(error.message)
    return id
  }
  // each test on a server of its own: other tests' and runs' battles never match
  let servers = 0
  const place = () => {
    const server = `test-${run}-${servers++}.local:5056`
    const t0 = Date.now() - 3_600_000
    const at = (s: number) => new Date(t0 + s * 1000).toISOString()
    const recording = async (sessionId: string, userId: string, cluster: string, start: number, end: number) => {
      const { error } = await db.from('recordings').insert({
        session_id: sessionId,
        user_id: userId,
        character: 'Player1',
        cluster,
        start_at: at(start),
        end_at: at(end),
        storage_path: `${sessionId}/${userId}/Player1.ndjson.gz`,
      })
      if (error) throw new Error(error.message)
    }
    const link = (sessionId: string, cluster: string, start: number, end: number, fight: object, prefer: string[] = []) =>
      db.rpc('link_fight', {
        p_session: sessionId,
        p_index: 0,
        p_server: server,
        p_cluster: cluster,
        p_start: at(start),
        p_end: at(end),
        p_fight: { ...fight, start: at(start), end: at(end) },
        p_prefer: prefer,
      })
    const battle = async (id: string) =>
      (await db.from('battles').select('cluster, start_at, end_at').eq('id', id).single()).data as {
        cluster: string | null
        start_at: string
        end_at: string
      }
    return { t0, at, recording, link, battle }
  }
  const players = ['Player1', 'Player2', 'Player3', 'Player4', 'Player5', 'Player6'].map((name) => ({
    name,
    guild: 'Guild1',
    alliance: '',
    friendly: true,
  }))
  const deaths = (at: (s: number) => string, skew: number) =>
    ['Foe1', 'Foe2', 'Foe3', 'Foe4'].map((victim, i) => ({
      victim,
      victimGuild: 'Guild2',
      by: `Player${i + 1}`,
      at: at(200 + i * 5 + skew),
    }))

  it('the same deaths on the same server are one battle, whatever map each file says; a joiner stretches it', async () => {
    const p = place()
    const u = await account()
    // the end of the fight, recorded first (the battle starts there)
    const a = await p.link(await session(u), '0308', 180, 300, { players, deaths: deaths(p.at, 0) })
    expect(a.error).toBeNull()
    // the same fight from its start, by a recorder whose file names a map it never reached
    const b = await p.link(await session(u), '1203', 0, 300, { players, deaths: deaths(p.at, 1.8) })
    expect(b.error).toBeNull()
    expect(b.data).toBe(a.data)
    const battle = await p.battle(a.data as string)
    expect(battle.cluster).toBe('0308')
    // stretched to the joiner's fighting (the same people), so the report reads the fight's start
    expect(Date.parse(battle.start_at)).toBe(p.t0)
  })

  // seguranca review: a forged file with copied deaths and another map links first
  it("one account's map never takes a battle the other accounts recorded on another map", async () => {
    const p = place()
    const forger = await account()
    const forged = await session(forger)
    await p.recording(forged, forger, 'X', 0, 300)
    const first = await p.link(forged, 'X', 0, 300, { players, deaths: deaths(p.at, 0) })
    expect(first.error).toBeNull()
    for (let i = 0; i < 2; i++) {
      const u = await account()
      const s = await session(u)
      await p.recording(s, u, 'Y', 0, 300)
      const r = await p.link(s, 'Y', 0, 300, { players, deaths: deaths(p.at, 1) })
      expect(r.data).toBe(first.data)
    }
    expect((await p.battle(first.data as string)).cluster).toBe('Y')
  })

  // 2026-12-22 audit A-22-12: the same people's fight going on past the battle's end, recorded by a 2nd session
  it("a joiner whose fight follows the battle's end (within the gap) stretches its end", async () => {
    const p = place()
    const a = await p.link(await session(await account()), 'M', 0, 300, { players, deaths: [] })
    const b = await p.link(await session(await account()), 'M', 330, 500, { players, deaths: [] })
    expect(b.data).toBe(a.data)
    expect(Date.parse((await p.battle(a.data as string)).end_at)).toBe(Date.parse(p.at(500)))
  })

  it('joiners stretch a battle 15 minutes at most from where its first session placed it', async () => {
    const p = place()
    const owner = await account()
    const a = await p.link(await session(owner), 'M', 3000, 3100, { players, deaths: [] })
    for (const start of [2000, 1000, 0]) {
      const r = await p.link(await session(await account()), 'M', start, 3100, { players, deaths: [] })
      expect(r.data).toBe(a.data)
    }
    expect(Date.parse((await p.battle(a.data as string)).start_at)).toBe(Date.parse(p.at(3000)) - 15 * 60_000)
  })

  it('a re-analysis keeps a session in its own frozen battle, never in another frozen one it shares deaths with', async () => {
    const p = place()
    const u = await account()
    const mine = await session(u)
    const a = await p.link(mine, 'P', 0, 300, { players: [], deaths: [] })
    const b = await p.link(await session(await account()), 'Q', 0, 300, { players: [], deaths: deaths(p.at, 0) })
    expect(b.data).not.toBe(a.data)
    const old = new Date(Date.now() - 25 * 3_600_000).toISOString()
    await db
      .from('battles')
      .update({ created_at: old })
      .in('id', [a.data as string, b.data as string])
    // and a live battle with the same deaths: its own frozen battle still comes first
    const c = await p.link(await session(await account()), 'R', 0, 300, { players: [], deaths: deaths(p.at, 0) })
    expect(c.data).not.toBe(a.data)
    const again = await p.link(mine, 'P', 0, 300, { players: [], deaths: deaths(p.at, 0.5) }, [a.data as string])
    expect(again.error).toBeNull()
    expect(again.data).toBe(a.data)
  })

  it('50 wider battles on the same server never push a session out of its own battle', async () => {
    const p = place()
    const mine = await session(await account())
    const a = await p.link(mine, 'O', 150, 200, { players: [], deaths: [] })
    const server = (
      await db
        .from('battles')
        .select('server')
        .eq('id', a.data as string)
        .single()
    ).data?.server
    const { error } = await db
      .from('battles')
      .insert(Array.from({ length: 50 }, () => ({ server, cluster: 'F', start_at: p.at(0), end_at: p.at(300), listed: false })))
    expect(error).toBeNull()
    const again = await p.link(mine, 'O', 100, 200, { players: [], deaths: [] }, [a.data as string])
    expect(again.data).toBe(a.data)
  })

  it('a line with 50k deaths in a candidate battle is read only so far (it links fast)', async () => {
    const p = place()
    const big = Array.from({ length: 50_000 }, (_, i) => ({ victim: `Foe${i}`, victimGuild: 'Guild2', by: 'Player1', at: p.at(100) }))
    const a = await p.link(await session(await account()), 'K', 0, 300, { players, deaths: big })
    expect(a.error).toBeNull()
    // the best of two links: the full suite loads the local database in parallel, and one slow round trip
    // must not fail a check of the cap itself
    let best = Number.POSITIVE_INFINITY
    for (let i = 0; i < 2; i++) {
      const t = Date.now()
      const r = await p.link(await session(await account()), 'K', 0, 300, { players, deaths: deaths(p.at, 0) })
      expect(r.error).toBeNull()
      best = Math.min(best, Date.now() - t)
    }
    expect(best).toBeLessThan(4000)
  })

  it('a fight claiming more than 2 hours is clamped to its last 2 hours', async () => {
    const p = place()
    const r = await p.link(await session(await account()), 'S', 0, 3 * 3600, { players: [], deaths: [] })
    const b = await p.battle(r.data as string)
    expect(Date.parse(b.end_at) - Date.parse(b.start_at)).toBe(2 * 3_600_000)
  })

  it('a death time that is not a time never breaks linking', async () => {
    const p = place()
    const u = await account()
    const a = await p.link(await session(u), 'Z', 0, 300, { players, deaths: deaths(p.at, 0) })
    const bad = deaths(p.at, 0).map((d) => ({ ...d, at: 'not a time' }))
    const r = await p.link(await session(u), 'Z', 0, 300, { players, deaths: bad })
    expect(r.error).toBeNull()
    expect(r.data).toBe(a.data)
  })
})
