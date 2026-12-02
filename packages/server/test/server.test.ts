// Integration tests against the local Supabase (`pnpm exec supabase start`); skipped when it is not
// running. Sessions by link, roles set by the caller, passwords, soft delete and public results.

import { emptyPresence, type RecorderPresence } from '@ang/session'
import { SupabaseTransport } from '@ang/session/supabase'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import {
  claimCaller,
  compareVersions,
  deleteSession,
  fetchSession,
  fetchVersion,
  joinSession,
  openSession,
  parseSessionCode,
  ServerError,
  sessionCode,
  setMySignal,
  unlockReport,
  updateRoles,
  updateState,
  uploadRecording,
} from '../src'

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

  it('reads the session code from a code or any link', () => {
    expect(parseSessionCode('k7qx2mz')).toBe('K7QX-2MZ')
    expect(parseSessionCode('https://site/s/K7QX-2MZ')).toBe('K7QX-2MZ')
    expect(parseSessionCode('albion-rage://join/K7QX-2MZ')).toBe('K7QX-2MZ')
    expect(parseSessionCode('oi')).toBeNull()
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

  const open = (patch: object = {}) =>
    openSession(users.caller.db, {
      character: `Caller${run}`,
      guild: 'SLICED',
      comp: 'Comp',
      compConfig: null,
      dropSlot: 'E',
      dropKey: null,
      ...patch,
    })

  it('opens a session, others join with the code; roles only by the caller', async () => {
    const { id, code } = await open()
    await expect(joinSession(users.member.db, 'ZZZZ-ZZZ', 'X')).rejects.toMatchObject({ code: 'bad_code' })
    expect(await joinSession(users.member.db, `https://site/s/${code}`, `Membro${run}`)).toBe(id)

    await expect(updateRoles(users.member.db, id, { caller: `Membro${run}` })).rejects.toBeInstanceOf(ServerError)
    await updateRoles(users.caller.db, id, {
      callers: [
        { name: `Caller${run}`, dropSlot: 'E', dropKey: null },
        { name: `Membro${run}`, dropSlot: null, dropKey: 'F9' },
      ],
      defenseCallers: [{ name: `Membro${run}`, slot: 'armor', key: null }],
    })
    // the player sets their own defense key; the attack key stays
    await setMySignal(users.member.db, id, 'defense', 'armor', 'F2')
    const s = await fetchSession(users.member.db, id)
    expect(s?.callers[1]).toMatchObject({ dropKey: 'F9' })
    expect(s?.defenseCallers[0]).toMatchObject({ slot: 'armor', key: 'F2' })
    // the code is secret; the caller can read it
    expect((await anon.from('session_codes').select('*')).data).toEqual([])
    // the comp and the signals are for members only: the public sees the listing columns
    await expect(fetchSession(anon, id)).rejects.toBeInstanceOf(ServerError)
    expect((await anon.from('sessions').select('comp_config').eq('id', id)).error).not.toBeNull()
    expect((await anon.from('sessions').select('comp, caller').eq('id', id)).data).toHaveLength(1)
    expect(await sessionCode(users.caller.db, id)).toBe(code)
    await expect(sessionCode(users.member.db, id)).rejects.toBeInstanceOf(ServerError)
  })

  it('a sub-caller takes over only after the caller has been silent', async () => {
    const { id, code } = await open()
    await joinSession(users.member.db, code, `Membro${run}`)
    await updateRoles(users.caller.db, id, {
      callers: [
        { name: `Caller${run}`, dropSlot: 'E', dropKey: null },
        { name: `Membro${run}`, dropSlot: 'Q', dropKey: null },
      ],
    })
    expect(await claimCaller(users.member.db, id)).toBe(false)
    await admin
      .from('sessions')
      .update({ caller_seen_at: new Date(Date.now() - 120_000).toISOString() })
      .eq('id', id)
    expect(await claimCaller(users.member.db, id)).toBe(true)
    expect((await fetchSession(users.member.db, id))?.caller).toBe(`Membro${run}`)
  })

  it('only members upload, and only to their own folder', async () => {
    const { id, code } = await open()
    await joinSession(users.member.db, code, `Membro${run}`)
    const upload = (u: TestUser, userId = u.id) =>
      uploadRecording(u.db, {
        userId,
        character: 'X',
        guild: 'SLICED',
        sessionId: id,
        fileName: 'seg.ndjson.gz',
        bytes: new TextEncoder().encode('x'),
        server: 'srv',
        cluster: '0309',
        start: Date.now() - 1000,
        end: Date.now(),
      })
    await upload(users.member)
    await upload(users.member) // re-upload of a grown segment: still one recording
    expect((await admin.from('recordings').select('id').eq('session_id', id)).data).toHaveLength(1)
    await expect(upload(users.stranger)).rejects.toBeInstanceOf(ServerError)
    await expect(upload(users.caller, users.member.id)).rejects.toBeInstanceOf(ServerError)

    // the 24 h purge marks a recording without making it look new (that would re-analyze its session
    // without the files); a real re-upload brings it back
    const row = async () =>
      (await admin.from('recordings').select('id, uploaded_at, purged_at').eq('session_id', id).single()).data as {
        id: string
        uploaded_at: string
        purged_at: string | null
      }
    const before = await row()
    const session = async () => (await admin.from('sessions').select('last_upload_at').eq('id', id).single()).data?.last_upload_at
    const lastUpload = await session()
    await admin.from('recordings').update({ purged_at: new Date().toISOString() }).eq('id', before.id)
    expect(await row()).toMatchObject({ uploaded_at: before.uploaded_at, purged_at: expect.any(String) })
    expect(await session()).toBe(lastUpload)
    await upload(users.member)
    expect((await row()).purged_at).toBeNull()
  })

  it('the first accounts of a fight upload it whole, the next light; each keeps its mode', async () => {
    const { id, code } = await open()
    await joinSession(users.member.db, code, `Leve${run}`)
    const cluster = `T${run}`.slice(0, 12)
    const start = Date.now() - 60_000
    const stretch = {
      p_session: id,
      p_server: 'srv',
      p_cluster: cluster,
      p_start: new Date(start).toISOString(),
      p_end: new Date().toISOString(),
    }
    const mode = async (u: TestUser) => (await u.db.rpc('upload_mode', { ...stretch, p_full: 1 })).data
    expect(await mode(users.caller)).toBe('full')
    await uploadRecording(users.caller.db, {
      userId: users.caller.id,
      character: 'C',
      guild: 'SLICED',
      sessionId: id,
      fileName: 'whole.ndjson.gz',
      bytes: new TextEncoder().encode('x'),
      server: 'srv',
      cluster,
      start,
      end: Date.now(),
    })
    expect(await mode(users.member)).toBe('light')
    // the first one stays whole even past the count
    expect(await mode(users.caller)).toBe('full')
    expect((await users.stranger.db.rpc('upload_mode', stretch)).error).not.toBeNull()
  })

  it('protected session: password to join and to see the report; caller password deletes (soft)', async () => {
    const { id, code } = await open({ sessionPassword: 'guilda123', callerPassword: 'caller456' })
    await expect(joinSession(users.member.db, code, 'M')).rejects.toMatchObject({ code: 'password' })
    await expect(joinSession(users.member.db, code, 'M', 'errada')).rejects.toMatchObject({ code: 'password' })
    expect(await joinSession(users.member.db, code, 'M', 'guilda123')).toBe(id)
    expect(await joinSession(users.member.db, code, 'M')).toBe(id) // asked once

    await admin.from('reports').upsert({ session_id: id, report: { ok: true }, generated_at: new Date().toISOString() })
    expect((await anon.from('reports').select('report').eq('session_id', id)).data).toEqual([])
    await expect(unlockReport(anon, id, 'errada')).rejects.toMatchObject({ code: 'password' })
    expect(await unlockReport(anon, id, 'guilda123')).toEqual({ report: { ok: true }, canDelete: false })
    expect(await unlockReport(anon, id, 'caller456')).toEqual({ report: { ok: true }, canDelete: true })

    await expect(deleteSession(anon, id, 'guilda123')).rejects.toMatchObject({ code: 'password' })
    await deleteSession(anon, id, 'caller456')
    expect((await anon.from('sessions').select('id').eq('id', id)).data).toEqual([])
    expect(await unlockReport(anon, id, 'caller456')).toBeNull()
    // kept for future analyses
    expect((await admin.from('sessions').select('deleted_at').eq('id', id).single()).data?.deleted_at).not.toBeNull()
  })

  it("nobody becomes the caller by joining under the caller's character name", async () => {
    const { id, code } = await open()
    await expect(joinSession(users.stranger.db, code, `Caller${run}`)).rejects.toMatchObject({ code: 'forbidden' })
    await joinSession(users.member.db, code, `Membro${run}`)
    await expect(sessionCode(users.member.db, id)).rejects.toBeInstanceOf(ServerError)
    // handing over needs a member playing that character
    await expect(updateRoles(users.caller.db, id, { caller: 'NinguemAqui' })).rejects.toMatchObject({ code: 'forbidden' })
    await updateRoles(users.caller.db, id, { caller: `Membro${run}` })
    expect(await sessionCode(users.member.db, id)).toBe(code)
    await expect(sessionCode(users.caller.db, id)).rejects.toBeInstanceOf(ServerError)
  })

  it('locks a session after repeated wrong passwords', async () => {
    const { id } = await open({ sessionPassword: 'certa123', callerPassword: '' })
    for (let i = 0; i < 8; i++) await expect(unlockReport(anon, id, `errada${i}`)).rejects.toMatchObject({ code: 'password' })
    // locked: even the right password waits
    await expect(unlockReport(anon, id, 'certa123')).rejects.toThrow(/espere/)
    // the site has its own counter (a stranger on the site cannot lock players out of joining)
    await admin.from('session_secrets').update({ site_locked_until: null }).eq('session_id', id)
    expect(await unlockReport(anon, id, ' certa123 ')).not.toBeNull()
  })

  it("the upload time is the server's", async () => {
    const { id } = await open()
    await uploadRecording(users.caller.db, {
      sessionId: id,
      userId: users.caller.id,
      character: `Caller${run}`,
      guild: 'SLICED',
      fileName: 'x.ndjson.gz',
      bytes: new Uint8Array([1]),
      server: null,
      cluster: null,
      start: Date.now(),
      end: Date.now(),
    })
    await users.caller.db.from('recordings').update({ uploaded_at: '2100-01-01T00:00:00Z' }).eq('session_id', id)
    const { data } = await admin.from('recordings').select('uploaded_at').eq('session_id', id)
    for (const r of data ?? []) expect(Date.parse(r.uploaded_at)).toBeLessThan(Date.now() + 60_000)
  })

  it('open sessions are public, without signing in', async () => {
    const { id } = await open()
    await admin.from('reports').upsert({ session_id: id, report: { ok: 1 }, generated_at: new Date().toISOString() })
    expect((await anon.from('reports').select('report').eq('session_id', id).single()).data?.report).toEqual({ ok: 1 })
    expect(await fetchVersion(anon)).toMatchObject({ latest: expect.any(String) })
  })

  it('private presence channel of a session admits only its members', async () => {
    const { id, code } = await open()
    await joinSession(users.member.db, code, 'M')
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

  it('presence table: members write their own row and read the session; a stranger does neither', async () => {
    const { id, code } = await open()
    await joinSession(users.member.db, code, `P${run}`)
    const synced: RecorderPresence[][] = []
    const channel = (db: SupabaseClient, clientId: string) =>
      new SupabaseTransport({ client: db, listEveryMs: 60_000 }).join(`ang:session:${id}`, clientId, (list) => synced.push(list))
    const me = { ...emptyPresence('member-pc', '1', 'gd'), character: `P${run}`, status: 'recording' as const }
    await channel(users.member.db, 'member-pc').track(me)
    await expect(channel(users.stranger.db, 'stranger-pc').track({ ...me, clientId: 'stranger-pc' })).rejects.toThrow()
    const caller = channel(users.caller.db, 'caller-pc')
    caller.listen?.(true)
    await vi.waitFor(() => expect(synced.at(-1)?.map((p) => p.character)).toEqual([`P${run}`]))
    caller.listen?.(false)
    expect((await users.stranger.db.rpc('presence_list', { p_session: id })).error).not.toBeNull()
  })
})
