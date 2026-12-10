// Integration tests against the local Supabase (`pnpm exec supabase start`); skipped when it is not
// running. The app's path (a session opened for a fight's window after the fact, its callers, its
// uploads) and what the server still guards for older apps and the site (passwords, the private
// channel), called straight on the database where the app no longer has a function for it.

import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, describe, expect, it } from 'vitest'
import { compareVersions, fetchVersion, openPastSession, ServerError, updateRoles, updateState, uploadMode, uploadRecording } from '../src'

// Well-known keys of every local Supabase (not secrets).
const URL = process.env.ANG_SUPABASE_URL ?? 'http://127.0.0.1:54321'
const ANON =
  process.env.ANG_SUPABASE_ANON_KEY ??
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0'
const SERVICE =
  process.env.ANG_SUPABASE_SERVICE_KEY ??
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU'

const reachable = await fetch(`${URL}/auth/v1/health`, { headers: { apikey: ANON } })
  .then((r) => r.ok)
  .catch(() => false)

describe('pure helpers', () => {
  it('compares versions and tells optional from required updates', () => {
    expect(compareVersions('1.10.0', '1.9.3')).toBe(1)
    expect(compareVersions('v0.2.0', '0.2')).toBe(0)
    const v = { latest: '0.3.0', minimum: '0.2.0', notes: '', downloadUrl: '' }
    expect(updateState('0.3.0', v).kind).toBe('current')
    expect(updateState('0.2.5', v).kind).toBe('available')
    expect(updateState('0.1.9', v).kind).toBe('required')
  })
})

describe.skipIf(!reachable)('server (local Supabase)', () => {
  const run = Date.now().toString(36)
  const admin = createClient(URL, SERVICE, { auth: { persistSession: false } })
  const anon = createClient(URL, ANON, { auth: { persistSession: false } })
  type TestUser = { db: SupabaseClient; id: string }
  const users = {} as Record<'caller' | 'member' | 'stranger', TestUser>

  beforeAll(async () => {
    for (const name of ['caller', 'member', 'stranger'] as const) {
      const email = `${name}-${run}@test.local`
      const { data, error } = await admin.auth.admin.createUser({ email, password: 'test-password-1', email_confirm: true })
      if (error) throw error
      const db = createClient(URL, ANON, { auth: { persistSession: false } })
      await db.auth.signInWithPassword({ email, password: 'test-password-1' })
      users[name] = { db, id: data.user.id }
    }
  })

  // a fight of an hour ago, sent from the app
  const from = Date.now() - 2 * 3_600_000
  const to = Date.now() - 3_600_000
  const send = (u: TestUser = users.caller, window: { from: number; to: number } = { from, to }) =>
    openPastSession(u.db, {
      character: `Caller${run}`,
      guild: 'SLICED',
      comp: 'ZvZ genérica',
      compConfig: null,
      dropSlot: 'E',
      dropKey: null,
      ...window,
    })
  const upload = (u: TestUser, sessionId: string, o: { userId?: string; fileName?: string; cluster?: string | null } = {}) =>
    uploadRecording(u.db, {
      userId: o.userId ?? u.id,
      character: 'X',
      guild: 'SLICED',
      sessionId,
      fileName: o.fileName ?? 'seg.ndjson.gz',
      bytes: new TextEncoder().encode('x'),
      server: 'srv',
      cluster: o.cluster ?? '0309',
      start: from + 60_000,
      end: to - 60_000,
    })

  it('a fight is sent in a session opened for its window, only signed in, only a sane window', async () => {
    const { id } = await send()
    const { data } = await admin.from('sessions').select('past, closed_at, opened_by').eq('id', id).single()
    expect(data).toMatchObject({ past: true, opened_by: users.caller.id })
    expect(data?.closed_at).not.toBeNull()
    await expect(
      openPastSession(anon, { character: 'A', guild: '', comp: 'c', compConfig: null, dropSlot: null, dropKey: null, from, to }),
    ).rejects.toBeInstanceOf(ServerError)
    await expect(send(users.caller, { from: Date.now() - 8 * 86_400_000, to: Date.now() - 8 * 86_400_000 + 60_000 })).rejects.toThrow(
      /7 dias/,
    )
    await expect(send(users.caller, { from: Date.now() - 60_000, to: Date.now() + 3_600_000 })).rejects.toThrow(/futuro/)
    await expect(send(users.caller, { from: Date.now() - 8 * 3_600_000, to: Date.now() - 60_000 })).rejects.toThrow(/6 horas/)
    await expect(send(users.caller, { from: to, to: from })).rejects.toThrow(/janela/)
  })

  it('what a client writes has a size: names, callers, recording rows, the comp config is not kept', async () => {
    await expect(
      openPastSession(users.caller.db, {
        character: 'x'.repeat(65),
        guild: '',
        comp: 'c',
        compConfig: null,
        dropSlot: null,
        dropKey: null,
        from,
        to,
      }),
    ).rejects.toThrow(/inválidos/)
    const { id } = await openPastSession(users.caller.db, {
      character: `Caller${run}`,
      guild: 'SLICED',
      comp: 'ZvZ genérica',
      compConfig: { name: 'ZvZ genérica', big: 'x'.repeat(1000) },
      dropSlot: 'E',
      dropKey: null,
      from,
      to,
    })
    expect((await admin.from('sessions').select('comp_config, created_at').eq('id', id).single()).data).toEqual({
      comp_config: null,
      created_at: expect.any(String),
    })
    const many = Array.from({ length: 400 }, (_, i) => ({ name: `Player${i}${'x'.repeat(30)}`, dropSlot: 'E' as const, dropKey: null }))
    await expect(updateRoles(users.caller.db, id, { callers: many })).rejects.toThrow(/grandes demais/)
    const meta = { pad: 'x'.repeat(5000) }
    await expect(
      uploadRecording(users.caller.db, {
        userId: users.caller.id,
        character: 'X',
        guild: 'SLICED',
        sessionId: id,
        fileName: 'big-meta.ndjson.gz',
        bytes: new TextEncoder().encode('x'),
        server: 'srv',
        cluster: '0309',
        start: from + 60_000,
        end: to - 60_000,
        meta,
      }),
    ).rejects.toBeInstanceOf(ServerError)
  })

  it('who called is set by whoever sent the fight, nobody else', async () => {
    const { id } = await send()
    await updateRoles(users.caller.db, id, { callers: [{ name: `Caller${run}`, dropSlot: 'E', dropKey: null }] })
    expect((await admin.from('sessions').select('callers').eq('id', id).single()).data?.callers).toEqual([
      { name: `Caller${run}`, dropSlot: 'E', dropKey: null },
    ])
    await expect(updateRoles(users.stranger.db, id, { callers: [] })).rejects.toBeInstanceOf(ServerError)
  })

  it('only the sender uploads, only to their own folder; a grown segment stays one recording', async () => {
    const { id } = await send()
    await upload(users.caller, id)
    await upload(users.caller, id)
    expect((await admin.from('recordings').select('id').eq('session_id', id)).data).toHaveLength(1)
    await expect(upload(users.stranger, id)).rejects.toBeInstanceOf(ServerError)
    await expect(upload(users.member, id, { userId: users.caller.id })).rejects.toBeInstanceOf(ServerError)

    // the 24 h purge marks a recording without making it look new; a real re-upload brings it back
    const row = async () =>
      (await admin.from('recordings').select('id, uploaded_at, purged_at').eq('session_id', id).single()).data as {
        id: string
        uploaded_at: string
        purged_at: string | null
      }
    const before = await row()
    await admin.from('recordings').update({ purged_at: new Date().toISOString() }).eq('id', before.id)
    expect(await row()).toMatchObject({ uploaded_at: before.uploaded_at, purged_at: expect.any(String) })
    await upload(users.caller, id)
    expect((await row()).purged_at).toBeNull()
  })

  it('the first accounts of a fight upload it whole, the next light', async () => {
    const a = await send(users.caller)
    const b = await send(users.member)
    const cluster = `T${run}`.slice(0, 12)
    const stretch = { server: 'srv', cluster, start: from + 60_000, end: to - 60_000 }
    expect(await uploadMode(users.caller.db, { sessionId: a.id, ...stretch })).toBe('full')
    await upload(users.caller, a.id, { cluster, fileName: 'whole.ndjson.gz' })
    // the count of whole uploads per fight is 1 here (p_full): the next account goes light
    const light = await users.member.db.rpc('upload_mode', {
      p_session: b.id,
      p_server: 'srv',
      p_cluster: cluster,
      p_start: new Date(stretch.start).toISOString(),
      p_end: new Date(stretch.end).toISOString(),
      p_full: 1,
    })
    expect(light.data).toBe('light')
    await expect(uploadMode(users.stranger.db, { sessionId: a.id, ...stretch })).rejects.toBeInstanceOf(ServerError)
  })

  it("the upload time is the server's", async () => {
    const { id } = await send()
    await upload(users.caller, id, { fileName: 'x.ndjson.gz' })
    await users.caller.db.from('recordings').update({ uploaded_at: '2100-01-01T00:00:00Z' }).eq('session_id', id)
    const { data } = await admin.from('recordings').select('uploaded_at').eq('session_id', id)
    for (const r of data ?? []) expect(Date.parse(r.uploaded_at)).toBeLessThan(Date.now() + 60_000)
  })

  it('sent fights are public, without signing in; the comp config and the code are not', async () => {
    const { id } = await send()
    await admin.from('reports').upsert({ session_id: id, report: { ok: 1 }, generated_at: new Date().toISOString() })
    // read by its id only: the reports table and the session ids are not listable
    expect((await anon.rpc('session_report_json', { p_id: id })).data).toEqual({ ok: 1 })
    expect((await anon.rpc('session_report_row', { p_id: id }).single()).data).toMatchObject({ generated_at: expect.any(String) })
    expect((await anon.from('reports').select('session_id')).error).not.toBeNull()
    expect((await anon.from('battle_sessions').select('session_id')).error).not.toBeNull()
    expect((await anon.from('sessions').select('id')).error).not.toBeNull()
    expect((await anon.from('sessions').select('comp_config').eq('id', id)).error).not.toBeNull()
    // who sent it is never readable: the site reads the session through session_public
    expect((await anon.from('sessions').select('opener_character').eq('id', id)).error).not.toBeNull()
    expect((await anon.from('sessions').select('caller, opened_at').eq('id', id)).error).not.toBeNull()
    expect((await anon.rpc('session_public', { p_id: id }).single()).data).toEqual({ opened_at: expect.any(String), protected: false })
    expect((await anon.from('session_codes').select('*')).data).toEqual([])
    expect(await fetchVersion(anon)).toMatchObject({ latest: expect.any(String) })
  })

  // --- what the server still guards for the apps up to 0.8.x (live sessions) and the site ------------

  const legacyOpen = async (passwords: { session?: string; caller?: string } = {}) => {
    const { data, error } = await users.caller.db.rpc('open_session', {
      p_character: `Caller${run}`,
      p_guild: 'SLICED',
      p_comp: 'Comp',
      p_comp_config: null,
      p_drop_slot: 'E',
      p_drop_key: null,
      p_session_password: passwords.session ?? null,
      p_caller_password: passwords.caller ?? null,
    })
    if (error) throw error
    const row = (data as { session_id: string; code: string }[])[0] as { session_id: string; code: string }
    return { id: row.session_id, code: row.code }
  }
  const unlock = async (id: string, password: string) => {
    const { data, error } = await anon.rpc('unlock_report', { p_session: id, p_password: password })
    if (error) throw error
    return (data as { report: unknown; can_delete: boolean; ok: boolean }[])[0] ?? null
  }

  it('a protected session: the report only with its password', async () => {
    const { id, code } = await legacyOpen({ session: 'guilda123', caller: 'caller456' })
    // no password, or a wrong one: no session (null), counted toward the lock
    expect((await users.member.db.rpc('join_session', { p_code: code, p_character: 'M' })).data).toBeNull()
    expect((await users.member.db.rpc('join_session', { p_code: code, p_character: 'M', p_password: 'guilda123' })).data).toBe(id)

    await admin.from('reports').upsert({ session_id: id, report: { ok: true }, generated_at: new Date().toISOString() })
    expect((await anon.rpc('session_report_json', { p_id: id })).data).toBeNull()
    expect((await anon.rpc('session_report_row', { p_id: id })).data).toEqual([])
    expect(await unlock(id, 'errada')).toMatchObject({ ok: false })
    expect(await unlock(id, 'guilda123')).toMatchObject({ ok: true, report: { ok: true }, can_delete: false })
    expect(await unlock(id, 'caller456')).toMatchObject({ ok: true, can_delete: true })
  })

  it('locks a session after repeated wrong passwords on the site', async () => {
    const { id } = await legacyOpen({ session: 'certa123' })
    for (let i = 0; i < 8; i++) expect(await unlock(id, `errada${i}`)).toMatchObject({ ok: false })
    // locked: even the right password waits
    await expect(unlock(id, 'certa123')).rejects.toThrow(/espere/)
    await admin.from('session_secrets').update({ site_locked_until: null }).eq('session_id', id)
    expect(await unlock(id, ' certa123 ')).toMatchObject({ ok: true })
  })

  it("nobody joins under the caller's character name; the private channel admits only members", async () => {
    const { id, code } = await legacyOpen()
    expect((await users.stranger.db.rpc('join_session', { p_code: code, p_character: `Caller${run}` })).error).not.toBeNull()
    await users.member.db.rpc('join_session', { p_code: code, p_character: 'M' })
    const join = (db: SupabaseClient) =>
      new Promise<string>((resolve) => {
        const ch = db.channel(`ang:session:${id}`, { config: { private: true } })
        let done = false
        ch.subscribe((status) => {
          if (done || status === 'CLOSED') return
          done = true
          resolve(status)
          setTimeout(() => void db.removeChannel(ch), 0)
        })
      })
    for (const u of [users.member, users.stranger])
      await u.db.realtime.setAuth((await u.db.auth.getSession()).data.session?.access_token ?? null)
    expect(await join(users.member.db)).toBe('SUBSCRIBED')
    expect(await join(users.stranger.db)).toBe('CHANNEL_ERROR')
  }, 20_000)
})
