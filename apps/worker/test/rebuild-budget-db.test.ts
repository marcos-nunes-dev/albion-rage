// Against the local Supabase (skipped when it is not running, or before the battle_rebuild_budget and
// link_fight_session_cap migrations): a session's line read back the same after it is linked again (so a
// re-analysis that changed nothing marks nothing); a battle built again only after its least time since its
// last counted build, unless a session entered it for the first time, only its analysis version is new or the
// last claim did not save (those never count); a battle takes its first sessions only; a join or a leave
// starts over the tries of a battle that failed in passing, never the watchdog's park.

import { createClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { interval, REBUILD_GAPS_MS, type RebuildCase, rebuildCounts, rebuildWaitMs } from '../src/battles'

const URL = 'http://127.0.0.1:54321'
const SERVICE =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU'
const reachable = await fetch(`${URL}/auth/v1/health`)
  .then((r) => r.status < 500)
  .catch(() => false)
const db = createClient(URL, SERVICE, { auth: { persistSession: false } })
const migrated = reachable && !(await db.from('battle_entries').select('battle_id').limit(1)).error

describe.skipIf(!migrated)('the rebuild budget of a battle (local Supabase)', () => {
  const run = Date.now().toString(36)
  const ago = (ms: number) => new Date(Date.now() - ms).toISOString()
  const MIN = 60_000
  const players = ['Player1', 'Player2', 'Player3', 'Player4', 'Player5'].map((name) => ({
    name,
    guild: 'Guild1',
    alliance: '',
    friendly: true,
    kills: 1,
    deaths: 0,
  }))
  const line = { players, deaths: [] }
  const user = async () => {
    const { data } = await db.auth.admin.createUser({
      email: `rb-${run}-${Math.random().toString(36).slice(2)}@test.local`,
      password: 'test-password-1',
      email_confirm: true,
    })
    return data.user?.id as string
  }
  const session = async (owner: string) => {
    const id = crypto.randomUUID()
    const { error } = await db.from('sessions').insert({
      id,
      comp: 'Comp',
      comp_config: {},
      opened_by: owner,
      opener_character: 'Player1',
      opened_at: new Date().toISOString(),
    })
    if (error) throw new Error(error.message)
    return id
  }
  /** One session's fight linked the way the worker links it (link_fight). */
  const link = (sessionId: string, server: string, prefer: string[] = [], maxSessions?: number) =>
    db.rpc('link_fight', {
      p_session: sessionId,
      p_index: 0,
      p_server: server,
      p_cluster: 'Cluster1',
      p_start: ago(50 * MIN),
      p_end: ago(40 * MIN),
      p_fight: line,
      p_prefer: prefer,
      ...(maxSessions ? { p_max_sessions: maxSessions } : {}),
    })
  const setup = async () => {
    const owner = await user()
    const sessionId = await session(owner)
    const server = `rb-${run}-${Math.random().toString(36).slice(2)}.local`
    const { data: battleId, error } = await link(sessionId, server)
    if (error || !battleId) throw new Error(error?.message ?? 'not linked')
    return { battleId: battleId as string, sessionId, owner, server, sessions: [sessionId] }
  }
  const cleanup = async (battleId: string, sessions: string[]) => {
    await db.from('battles').delete().eq('id', battleId)
    await db.from('sessions').delete().in('id', sessions)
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
  const row = async (id: string) =>
    (await db.from('battles').select('rebuilds, rebuilt_at, attempts, entered_at').eq('id', id).single()).data as {
      rebuilds: number
      rebuilt_at: string | null
      attempts: number
      entered_at: string | null
    }
  /** Saved a while ago, and a session's line changed long enough ago for the quiet window and its ceiling. */
  const built = (rebuiltAgo: number) => ({
    report_at: ago(20 * MIN),
    report_stored: true,
    report_version: 'test',
    attempts: 0,
    claimed_until: null,
    dirty_since: ago(20 * MIN),
    changed_at: ago(20 * MIN),
    rebuilt_at: ago(rebuiltAgo),
    entered_at: ago(60 * MIN),
  })
  const reanalysis: RebuildCase = {
    firstVersion: false,
    versionOnly: false,
    newSession: false,
    retry: false,
    lateDelete: false,
    rebuilds: 1,
  }

  it('the same line linked again reads back the same; another line does not', async () => {
    const { battleId, sessions, sessionId } = await setup()
    try {
      const hash = async () =>
        ((await db.rpc('battle_link_hashes', { p_session: sessionId })).data as { fight_md5: string }[])[0]?.fight_md5
      const first = await hash()
      // linked again with its keys in another order (the worker sends a new object each analysis)
      await db.from('battle_sessions').delete().eq('session_id', sessionId)
      await db
        .from('battle_sessions')
        .insert({ battle_id: battleId, session_id: sessionId, battle_index: 0, fight: { deaths: [], players } })
      expect(await hash()).toBe(first)
      await db
        .from('battle_sessions')
        .update({ fight: { ...line, deaths: [{ victim: 'Foe1', by: 'Player1', at: ago(0) }] } })
        .eq('session_id', sessionId)
      expect(await hash()).not.toBe(first)
    } finally {
      await cleanup(battleId, sessions)
    }
  })

  it('a re-analysis waits 5 then 15 min since the last counted build, never since the last attempt', async () => {
    const { battleId, sessions } = await setup()
    try {
      expect((await claim(battleId)).data).toBe(battleId)
      expect((await row(battleId)).rebuilds).toBe(1)
      await set(battleId, built(2 * MIN))
      expect(rebuildWaitMs(reanalysis)).toBe(5 * MIN)
      expect((await claim(battleId)).data).toBeNull()
      // an old attempt_at does not open it: the gap counts from rebuilt_at
      await set(battleId, { attempt_at: ago(60 * MIN) })
      expect((await claim(battleId)).data).toBeNull()
      await set(battleId, { rebuilt_at: ago(6 * MIN) })
      expect((await claim(battleId)).data).toBe(battleId)
      expect((await row(battleId)).rebuilds).toBe(2)
      await set(battleId, built(6 * MIN))
      expect((await claim(battleId)).data).toBeNull()
      await set(battleId, { rebuilt_at: ago(16 * MIN) })
      expect((await claim(battleId)).data).toBe(battleId)
      expect((await row(battleId)).rebuilds).toBe(3)
    } finally {
      await cleanup(battleId, sessions)
    }
  })

  it('the retry of a build that did not save and a version-only rebuild: at once, not counted', async () => {
    const { battleId, sessions } = await setup()
    try {
      expect((await claim(battleId)).data).toBe(battleId)
      await set(battleId, built(1 * MIN))
      expect((await claim(battleId)).data).toBeNull()
      // the last claim crashed (attempts 1, its lease released)
      await set(battleId, { attempts: 1 })
      expect(rebuildWaitMs({ ...reanalysis, retry: true })).toBe(0)
      expect(rebuildCounts({ ...reanalysis, retry: true })).toBe(false)
      const before = await row(battleId)
      expect((await claim(battleId)).data).toBe(battleId)
      expect(await row(battleId)).toMatchObject({ rebuilds: before.rebuilds, rebuilt_at: before.rebuilt_at, attempts: 2 })
      // saved; nothing changed since, only the analysis version is new
      await set(battleId, { ...built(1 * MIN), dirty_since: null, report_version: 'old' })
      const saved = await row(battleId)
      expect((await claim(battleId)).data).toBe(battleId)
      expect(await row(battleId)).toMatchObject({ rebuilds: saved.rebuilds, rebuilt_at: saved.rebuilt_at })
    } finally {
      await cleanup(battleId, sessions)
    }
  })

  it('a session entering for the first time skips the gap; the same session linked again does not', async () => {
    const { battleId, sessions, owner, server, sessionId } = await setup()
    try {
      expect((await claim(battleId)).data).toBe(battleId)
      await set(battleId, { ...built(1 * MIN), rebuilds: 3 })
      expect((await claim(battleId)).data).toBeNull()
      const second = await session(owner)
      sessions.push(second)
      expect((await link(second, server)).data).toBe(battleId)
      expect(rebuildWaitMs({ ...reanalysis, newSession: true, rebuilds: 3 })).toBe(0)
      expect((await claim(battleId)).data).toBe(battleId)
      expect((await row(battleId)).rebuilds).toBe(4)
      // built again; the first session re-analyzed: no new entry, the hour holds
      await set(battleId, { ...built(1 * MIN), entered_at: ago(60 * MIN) })
      expect((await link(sessionId, server, [battleId])).data).toBe(battleId)
      expect(Date.parse((await row(battleId)).entered_at as string)).toBeLessThan(Date.now() - 30 * MIN)
      expect((await claim(battleId)).data).toBeNull()
    } finally {
      await cleanup(battleId, sessions)
    }
  })

  it('a battle takes its first sessions only; one already in it always comes back', async () => {
    const { battleId, sessions, owner, server, sessionId } = await setup()
    try {
      const second = await session(owner)
      const third = await session(owner)
      sessions.push(second, third)
      expect((await link(second, server, [], 2)).data).toBe(battleId)
      expect((await link(third, server, [], 2)).data).toBeNull()
      expect((await db.from('battle_sessions').select('battle_id').eq('session_id', third)).data).toEqual([])
      expect((await link(sessionId, server, [battleId], 2)).data).toBe(battleId)
    } finally {
      await cleanup(battleId, sessions)
    }
  })

  it("a join or a leave starts over a battle's tries after failures in passing, never the watchdog's park", async () => {
    const { battleId, sessions } = await setup()
    try {
      const mark = () => db.rpc('mark_battles_changed', { p_ids: [battleId], p_reset: [battleId], p_freeze: interval(24 * 3_600_000) })
      // three transient failures (a deploy, an OOM, storage)
      await set(battleId, { attempts: 3 })
      expect((await mark()).error).toBeNull()
      expect((await row(battleId)).attempts).toBe(0)
      // parked by the watchdog
      await set(battleId, { attempts: 3, parked_at: ago(0) })
      await mark()
      expect((await row(battleId)).attempts).toBe(3)
      // and never claimed, whatever its tries say
      await set(battleId, { attempts: 0 })
      expect((await claim(battleId)).data).toBeNull()
    } finally {
      await cleanup(battleId, sessions)
    }
  })
})
