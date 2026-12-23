// Against the local Supabase (skipped when it is not running): sessions upload the synthetic fight's
// segments; the analyzer builds each session's report from ONLY its own recordings and groups the same
// fight recorded by several sessions into one public battle.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { recordPcap, serializeSegment } from '@ang/albion'
import { ANALYSIS_VERSION, type BattleReport } from '@ang/analysis'
import { loadGameData, MINI_FIXTURE_DIR } from '@ang/game-data/node'
import { readReportFile } from '@ang/server/reports'
import { createClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { buildSimFightCaptures, SIM_CALLER } from '../../cli/src/sim/zvz-fight'
import { runOnce, storedSessionReport } from '../src/analyze'
import { rebuildBattles, sessionTag } from '../src/battle-report'
import { refreshAfterDeletes } from '../src/battles'
import { loadComps } from '../src/comps'

const URL = 'http://127.0.0.1:54321'
const SERVICE =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU'
const reachable = await fetch(`${URL}/auth/v1/health`)
  .then((r) => r.status < 500)
  .catch(() => false)

describe.skipIf(!reachable)('server analyzer (local Supabase)', () => {
  it('one report per session from its own recordings; the same fight is one public battle', async () => {
    const db = createClient(URL, SERVICE, { auth: { persistSession: false } })
    const gd = loadGameData(MINI_FIXTURE_DIR)
    const run = Date.now().toString(36)
    const { data: user } = await db.auth.admin.createUser({
      email: `wk-${run}@test.local`,
      password: 'test-password-1',
      email_confirm: true,
    })
    const userId = user.user?.id as string
    // earlier runs of this test recorded the same synthetic fight: remove them (test rows only)
    const opened = new Date(Date.UTC(2026, 10, 26, 22, 59)).toISOString()
    await db.from('sessions').delete().eq('comp', 'Comp do caller').eq('opened_at', opened)
    const compConfig = JSON.parse(readFileSync(join(__dirname, '../../../configs/comps', 'kite-sliced.json'), 'utf8'))

    const session = async (patch: object) => {
      const id = crypto.randomUUID()
      const { error } = await db.from('sessions').insert({
        id,
        comp: 'Comp do caller',
        comp_config: compConfig,
        opened_by: userId,
        opener_character: 'Caller',
        caller: 'Caller',
        callers: [SIM_CALLER],
        opened_at: opened,
        ...patch,
      })
      if (error) throw new Error(error.message)
      return id
    }
    const upload = async (sessionId: string, recorder: string, pcap: Buffer) => {
      const segment = recordPcap(pcap, gd).segments[0]
      if (!segment) throw new Error('no segment')
      const path = `${sessionId}/${userId}/${recorder}.ndjson.gz`
      await db.storage.from('recordings').upload(path, gzipSync(serializeSegment(segment)), { upsert: true })
      await db.from('recordings').insert({
        session_id: sessionId,
        user_id: userId,
        character: recorder,
        start_at: new Date(segment.meta.start).toISOString(),
        end_at: new Date(segment.meta.end).toISOString(),
        storage_path: path,
      })
    }

    // Session A: both recorders and the caller's calls. Session B: another session that recorded the
    // same fight (here the second recorder alone, without calls). C: protected.
    const [caller, socador] = buildSimFightCaptures(gd)
    if (!caller || !socador) throw new Error('sim')
    // earlier runs' battle of this synthetic fight (always the same date) would count as frozen 24 h
    // after it was created; in real life a fight's battle is created when it is first uploaded
    const sim = recordPcap(caller.pcap, gd).segments[0]
    if (sim)
      await db
        .from('battles')
        .update({ created_at: new Date().toISOString() })
        .eq('cluster', sim.meta.cluster)
        .lte('start_at', new Date(sim.meta.end + 3_600_000).toISOString())
        .gte('end_at', new Date(sim.meta.start - 3_600_000).toISOString())
    const a = await session({})
    await upload(a, caller.recorder, caller.pcap)
    await upload(a, socador.recorder, socador.pcap)
    const b = await session({ callers: [], caller: null })
    await upload(b, socador.recorder, socador.pcap)
    const c = await session({ protected: true })
    await upload(c, socador.recorder, socador.pcap)

    const outcomes = await runOnce(db, gd, loadComps(), [a, b, c])
    for (const id of [a, b, c]) expect(outcomes.find((o) => o.sessionId === id)).toMatchObject({ error: null, publicBattles: 1 })

    const phases = async (id: string) => {
      // the report is in storage now (report_stored), not in the row
      const row = await storedSessionReport(db, id)
      return row?.report?.battles[0]?.engagements.flatMap((e) => e.phases) as unknown as { kind: string; confidence: string }[]
    }
    // A: the caller's calls confirm 4 drops; B: same fight, no calls of its own (A's never leak into B)
    expect((await phases(a)).filter((p) => p.confidence === 'confirmed')).toHaveLength(4)
    expect((await phases(b)).filter((p) => p.confidence === 'confirmed')).toHaveLength(0)

    const { data: links } = await db.from('battle_sessions').select('battle_id').in('session_id', [a, b, c])
    const battles = new Set((links ?? []).map((l) => l.battle_id))
    expect(battles.size).toBe(1)
    const { data: battle } = await db
      .from('battles')
      .select('summary, search')
      .eq('id', [...battles][0] as string)
      .single()
    // other sessions of the local database may have recorded the same synthetic fight: count relative to them
    const visible = async () => {
      const { data } = await db
        .from('battle_sessions')
        .select('sessions!inner(protected, deleted_at)')
        .eq('battle_id', [...battles][0] as string)
        .is('sessions.deleted_at', null)
      const rows = (data ?? []).map((r) => r.sessions as unknown as { protected: boolean })
      return { sessions: rows.length, protectedSessions: rows.filter((r) => r.protected).length }
    }
    const before = await visible()
    expect(before.sessions).toBeGreaterThanOrEqual(3)
    expect(battle?.summary).toMatchObject(before)
    expect(battle?.summary.players).toBeGreaterThanOrEqual(10)
    expect(battle?.search).toContain('sliced')

    // one report for the battle: A and B analyzed together (C is protected and stays out). The same
    // synthetic fight lands in the same battle on every run of the local database: made fresh again, or
    // a battle created days ago is past the rebuild's freeze (24 h) and never rebuilt
    await db
      .from('battles')
      .update({ created_at: new Date().toISOString(), report_version: null, attempts: 0, claimed_until: null })
      .eq('id', [...battles][0] as string)
    const rebuilt = await rebuildBattles(db, gd, loadComps(), [...battles])
    expect(rebuilt.find((r) => r.battleId === [...battles][0])).toMatchObject({ error: null })
    const { data: row } = await db
      .from('battles')
      .select('report, report_stored')
      .eq('id', [...battles][0] as string)
      .single()
    expect(row).toMatchObject({ report: null, report_stored: true })
    const one = { report: await readReportFile<BattleReport>(db, 'battles', [...battles][0] as string) }
    expect(one.report?.battles).toHaveLength(1)
    const merged = one.report?.battles[0]?.engagements.flatMap((e) => e.phases) ?? []
    // the caller's calls from session A confirm the drops in the battle's report too
    expect(merged.filter((p: { confidence: string }) => p.confidence === 'confirmed').length).toBeGreaterThanOrEqual(4)

    // each link keeps the analysis the battle read: nothing new, nothing rebuilt
    const battle0 = [...battles][0] as string
    expect(await rebuildBattles(db, gd, loadComps(), [battle0])).toEqual([])
    // B analyzed after the battle read it, though uploaded before the newest session the battle read (its
    // generated_at older than report_at): taken again (14e80354, 2026-12-19, kept 1 of 2 recordings)
    const stampOf = async () => (await db.from('battles').select('report_at').eq('id', battle0).single()).data?.report_at
    const stampBefore = await stampOf()
    await db.from('reports').update({ analyzed_at: new Date().toISOString() }).eq('session_id', b)
    expect((await rebuildBattles(db, gd, loadComps(), [battle0])).map((r) => r.battleId)).toEqual([battle0])
    // the site's caches key on report_at: every rebuild changes it, even with no new upload
    expect(await stampOf()).not.toBe(stampBefore)
    // a link made while the rebuild ran (never read): taken again too, whatever report_at says
    await db.from('battle_sessions').update({ seen_at: null }).eq('session_id', b)
    expect((await rebuildBattles(db, gd, loadComps(), [battle0])).map((r) => r.battleId)).toEqual([battle0])
    expect(await rebuildBattles(db, gd, loadComps(), [battle0])).toEqual([])

    // A battle already built and changed again (a session joined): it waits until its sessions are quiet,
    // never longer than the ceiling; report_at stays the last save's (the site's caches key on it), and the
    // save clears the mark (9 recorders rebuilt a 326-player fight 6 times in 8 minutes, 2026-12-23)
    const claim = async (quiet: string, maxWait: string) =>
      (await db.rpc('claim_battle_rebuild', { p_version: ANALYSIS_VERSION, p_only: [battle0], p_quiet: quiet, p_max_wait: maxWait })).data
    const release = () => db.from('battles').update({ claimed_until: null, attempts: 0 }).eq('id', battle0)
    // a battle parked (3 tries: the watchdog, or a broken build) stays parked when a session of it is analyzed
    // again; a session joining or leaving gives it its tries back
    await db.from('battles').update({ attempts: 3 }).eq('id', battle0)
    expect((await db.rpc('mark_battles_changed', { p_ids: [battle0] })).error).toBeNull()
    expect((await db.from('battles').select('attempts').eq('id', battle0).single()).data?.attempts).toBe(3)
    expect((await db.rpc('mark_battles_changed', { p_ids: [battle0], p_reset: [battle0] })).error).toBeNull()
    expect((await db.from('battles').select('attempts').eq('id', battle0).single()).data?.attempts).toBe(0)
    const marked = (await db.from('battles').select('report_at, dirty_since, changed_at').eq('id', battle0).single()).data
    expect(marked).toMatchObject({ report_at: await stampOf() })
    expect(marked?.dirty_since).not.toBeNull()
    expect(await claim('1 hour', '1 day')).toBeNull()
    // its sessions uploaded in the last hour (this run) hold it too, the battle's own change long past
    const ago = (ms: number) => new Date(Date.now() - ms).toISOString()
    await db
      .from('battles')
      .update({ changed_at: ago(2 * 3600_000) })
      .eq('id', battle0)
    expect(await claim('1 hour', '1 day')).toBeNull()
    // the ceiling, from the first change it has not read
    await db
      .from('battles')
      .update({ dirty_since: ago(2 * 86_400_000) })
      .eq('id', battle0)
    expect(await claim('1 hour', '1 day')).toBe(battle0)
    await release()
    // quiet: nothing changed, uploaded or pending for the window
    expect(await claim('0 seconds', '1 day')).toBe(battle0)
    await release()
    expect((await rebuildBattles(db, gd, loadComps(), [battle0])).map((r) => r.battleId)).toEqual([battle0])
    expect((await db.from('battles').select('dirty_since').eq('id', battle0).single()).data?.dirty_since).toBeNull()

    // a session changes the battle while it is built: what was built is saved (a new report_at), the mark
    // stays and the outcome says so (built again once quiet)
    const stampBuilt = await stampOf()
    await db.rpc('mark_battles_changed', { p_ids: [battle0], p_reset: [battle0] })
    const building = rebuildBattles(db, gd, loadComps(), [battle0])
    for (let i = 0; i < 200; i++) {
      if ((await db.from('battles').select('claimed_until').eq('id', battle0).single()).data?.claimed_until) break
      await new Promise((r) => setTimeout(r, 10))
    }
    await db.rpc('mark_battles_changed', { p_ids: [battle0] })
    const built = await building
    // saved but still marked (stale), so taken again (here at once: `only` waits for no quiet), then clean
    expect(built.map((r) => [r.battleId, r.error, r.stale])).toEqual([
      [battle0, null, true],
      [battle0, null, false],
    ])
    expect(await stampOf()).not.toBe(stampBuilt)
    expect((await db.from('battles').select('dirty_since').eq('id', battle0).single()).data?.dirty_since).toBeNull()

    // a worker deployed before the window (it nulls report_at on a join and calls the claim with two
    // arguments): its battle is still taken at once
    await db.from('battles').update({ report_at: null }).eq('id', battle0)
    expect((await db.rpc('claim_battle_rebuild', { p_version: ANALYSIS_VERSION, p_only: [battle0] })).data).toBe(battle0)
    await release()
    expect((await rebuildBattles(db, gd, loadComps(), [battle0])).map((r) => r.error)).toEqual([null])

    // a frozen battle (24 h after it was created) is never marked
    const created = (await db.from('battles').select('created_at').eq('id', battle0).single()).data?.created_at
    await db
      .from('battles')
      .update({ created_at: ago(25 * 3600_000) })
      .eq('id', battle0)
    await db.rpc('mark_battles_changed', { p_ids: [battle0], p_reset: [battle0] })
    expect((await db.from('battles').select('dirty_since').eq('id', battle0).single()).data?.dirty_since).toBeNull()
    await db.from('battles').update({ created_at: created }).eq('id', battle0)
    expect(await rebuildBattles(db, gd, loadComps(), [battle0])).toEqual([])

    // the caller deletes C on the site: the battle's line drops it on the next pass
    await db
      .from('sessions')
      .update({ deleted_at: new Date(Date.now() + 1000).toISOString() })
      .eq('id', c)
    expect(await refreshAfterDeletes(db)).toBeGreaterThanOrEqual(1)
    const { data: after } = await db
      .from('battles')
      .select('summary')
      .eq('id', [...battles][0] as string)
      .single()
    expect(after?.summary).toMatchObject({ sessions: before.sessions - 1, protectedSessions: before.protectedSessions - 1 })

    // up to date: nothing to do on the next pass
    expect((await runOnce(db, gd, loadComps(), [a, b, c])).filter((o) => ([a, b, c] as string[]).includes(o.sessionId))).toEqual([])

    // new roles reach the report once (no new upload needed), and only once
    await db
      .from('sessions')
      .update({ callers: [], roles_at: new Date(Date.now() + 1000).toISOString() })
      .eq('id', a)
    expect((await runOnce(db, gd, loadComps(), [a])).map((o) => o.sessionId)).toEqual([a])
    expect(await runOnce(db, gd, loadComps(), [a])).toEqual([])

    // The other side recorded the same fight too (here: a RIVAIS session, another account): each side
    // gets its own report from all the recordings, the side with more people recording by default.
    const { data: rival } = await db.auth.admin.createUser({
      email: `wk-rival-${run}@test.local`,
      password: 'test-password-1',
      email_confirm: true,
    })
    const d = await session({ comp_config: { ...compConfig, guilds: ['RIVAIS'] }, callers: [], caller: null, opened_by: rival.user?.id })
    await upload(d, socador.recorder, socador.pcap)
    await db.from('recordings').update({ user_id: rival.user?.id }).eq('session_id', d)
    expect((await runOnce(db, gd, loadComps(), [d]))[0]).toMatchObject({ error: null, publicBattles: 1 })
    const battleId = [...battles][0] as string
    const twoSides = await rebuildBattles(db, gd, loadComps(), [battleId])
    expect(twoSides[0]).toMatchObject({ error: null, copied: false })
    expect(twoSides[0]?.sides).toBeGreaterThanOrEqual(2)
    const { data: withSides } = await db.from('battles').select('sides').eq('id', battleId).single()
    const sides = withSides?.sides as { key: string; label: string; sessions: string[]; players: string[] }[]
    expect(sides[0]).toMatchObject({ key: 'sliced', label: 'SLICED' })
    const rivais = sides.find((s) => s.key === 'rivais')
    expect(rivais).toMatchObject({ label: 'RIVAIS', sessions: [sessionTag(d)] })
    expect(rivais?.players).toContain('Inimigo01')
    expect(rivais?.players).not.toContain('Caller')
    const ours = await readReportFile<BattleReport>(db, 'battles', battleId)
    const theirs = await readReportFile<BattleReport>(db, 'battles', `${battleId}.side-rivais`)
    expect(ours?.perspective).toMatchObject({ key: 'sliced', label: 'SLICED' })
    expect(theirs?.perspective).toMatchObject({ key: 'rivais', label: 'RIVAIS' })
    expect(theirs?.perspective?.sides.map((s) => s.key)).toEqual(sides.map((s) => s.key))
    const friendly = (r: BattleReport | null, name: string) => r?.battles[0]?.players.find((p) => p.name === name)?.friendly
    expect([friendly(ours, 'Caller'), friendly(ours, 'Inimigo01')]).toEqual([true, false])
    expect([friendly(theirs, 'Caller'), friendly(theirs, 'Inimigo01')]).toEqual([false, true])
    // the same fight read from both sides: same people, same falls
    const deaths = (r: BattleReport | null) => r?.battles[0]?.players.reduce((n, p) => n + p.metrics.deaths, 0)
    expect(deaths(theirs)).toBe(deaths(ours))
    expect(theirs?.battles[0]?.players).toHaveLength(ours?.battles[0]?.players.length as number)

    // the same people seen under another tag by one session (their guild joined an alliance that day):
    // another "side" by its line, but SLICED's reading has its players as friends: one side, not three
    const { data: bLink } = await db.from('battle_sessions').select('fight').eq('session_id', b).single()
    const line = bLink?.fight as { players: { alliance: string; friendly: boolean }[] }
    await db
      .from('battle_sessions')
      .update({ fight: { ...line, players: line.players.map((p) => (p.friendly ? { ...p, alliance: 'OUTRA' } : p)) } })
      .eq('session_id', b)
    await db.rpc('mark_battles_changed', { p_ids: [battleId], p_reset: [battleId] })
    expect((await rebuildBattles(db, gd, loadComps(), [battleId]))[0]).toMatchObject({ error: null })
    const { data: three } = await db.from('battles').select('sides').eq('id', battleId).single()
    const merged3 = three?.sides as { key: string; sessions: string[] }[]
    expect(merged3.map((x) => x.key).sort()).toEqual(['rivais', 'sliced'])
    expect(merged3.find((x) => x.key === 'sliced')?.sessions).toContain(sessionTag(b))
  }, 120_000)
})
