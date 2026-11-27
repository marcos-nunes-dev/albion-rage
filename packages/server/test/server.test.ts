// Integration tests against the local Supabase (`pnpm exec supabase start`); skipped when it is not
// running. They check the isolation between guilds that the whole multi-guild design relies on.

import type { SessionInfo } from '@ang/session'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, describe, expect, it } from 'vitest'
import { claimCharacter, compareVersions, fetchVersion, ServerError, saveSession, updateState, uploadRecording } from '../src'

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

describe('version check', () => {
  it('compares versions numerically and tells optional from required updates', () => {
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
  type TestUser = { db: SupabaseClient; id: string }
  const users = {} as Record<'caller' | 'member' | 'rival', TestUser>

  const user = async (name: keyof typeof users) => {
    const email = `${name}-${run}@test.local`
    const { data, error } = await admin.auth.admin.createUser({ email, password: 'test-password-1', email_confirm: true })
    if (error) throw error
    const db = createClient(URL, ANON, { auth: { persistSession: false } })
    const signed = await db.auth.signInWithPassword({ email, password: 'test-password-1' })
    if (signed.error) throw signed.error
    users[name] = { db, id: data.user.id }
    return users[name]
  }
  const guildA = `Guilda A ${run}`
  const guildB = `Guilda B ${run}`

  beforeAll(async () => {
    await Promise.all((['caller', 'member', 'rival'] as const).map(user))
  })

  it('first member of a guild becomes admin; characters belong to one account', async () => {
    const a = await claimCharacter(users.caller.db, { name: `Caller${run}`, guild: guildA, alliance: `Ally ${run}` })
    expect(a).toMatchObject({ role: 'admin', status: 'active' })
    const m = await claimCharacter(users.member.db, { name: `Membro${run}`, guild: guildA, alliance: `Ally ${run}` })
    expect(m?.role).toBe('member')
    await claimCharacter(users.rival.db, { name: `Rival${run}`, guild: guildB, alliance: '' })
    await expect(claimCharacter(users.rival.db, { name: `Caller${run}`, guild: guildA, alliance: '' })).rejects.toMatchObject({
      code: 'character_owned',
    })
  })

  it('sessions, recordings and storage are visible only inside the guild', async () => {
    const session: SessionInfo = {
      id: crypto.randomUUID(),
      scope: { kind: 'guild', name: guildA },
      comp: 'Kite SLICED',
      openedAt: Date.now(),
      openedBy: `Caller${run}`,
      openerGuild: guildA,
      callers: [{ name: `Caller${run}`, dropSlot: 'E', dropKey: 'F9' }],
      gameDataVersion: 'gd',
    }
    await saveSession(users.caller.db, session)
    // the rival cannot open a session for a guild they are not in
    await expect(saveSession(users.rival.db, { ...session, id: crypto.randomUUID() })).rejects.toBeInstanceOf(ServerError)

    const path = await uploadRecording(users.member.db, {
      userId: users.member.id,
      character: `Membro${run}`,
      guild: guildA,
      sessionId: session.id,
      fileName: 'seg.ndjson.gz',
      bytes: new TextEncoder().encode('x'),
      server: 'srv',
      cluster: '0309',
      start: Date.now() - 1000,
      end: Date.now(),
    })
    // uploading again is a no-op
    await uploadRecording(users.member.db, {
      userId: users.member.id,
      character: `Membro${run}`,
      guild: guildA,
      sessionId: session.id,
      fileName: 'seg.ndjson.gz',
      bytes: new TextEncoder().encode('x'),
      server: 'srv',
      cluster: '0309',
      start: Date.now() - 1000,
      end: Date.now(),
    })

    const seen = async (db: SupabaseClient) => ({
      sessions: (await db.from('sessions').select('id').eq('id', session.id)).data?.length ?? 0,
      recordings: (await db.from('recordings').select('id').eq('session_id', session.id)).data?.length ?? 0,
      file: !(await db.storage.from('recordings').download(path)).error,
    })
    expect(await seen(users.caller.db)).toEqual({ sessions: 1, recordings: 1, file: true })
    expect(await seen(users.rival.db)).toEqual({ sessions: 0, recordings: 0, file: false })

    // nobody uploads in someone else's name or guild
    await expect(
      uploadRecording(users.rival.db, {
        userId: users.member.id,
        character: `Membro${run}`,
        guild: guildA,
        sessionId: null,
        fileName: 'fake.ndjson.gz',
        bytes: new TextEncoder().encode('x'),
        server: null,
        cluster: null,
        start: Date.now(),
        end: Date.now(),
      }),
    ).rejects.toBeInstanceOf(ServerError)
  })

  it('an admin can block a member, who then loses access', async () => {
    const slugA = (await users.caller.db.from('guilds').select('slug').eq('name', guildA).single()).data?.slug as string
    const { error } = await users
      .caller!.db.from('guild_members')
      .update({ status: 'blocked' })
      .eq('guild_slug', slugA)
      .eq('user_id', users.member.id)
    expect(error).toBeNull()
    expect((await users.member.db.from('sessions').select('id').eq('scope_slug', slugA)).data).toEqual([])
    await expect(claimCharacter(users.member.db, { name: `Membro${run}`, guild: guildA, alliance: '' })).rejects.toMatchObject({
      code: 'blocked',
    })
    // a member cannot promote themself
    const self = await users.rival.db.from('guild_members').update({ role: 'admin' }).eq('user_id', users.rival.id).select()
    expect(self.data ?? []).toEqual([])
  })

  it('private presence channels admit only the guild', async () => {
    const slugA = (await users.caller.db.from('guilds').select('slug').eq('name', guildA).single()).data?.slug as string
    const join = (db: SupabaseClient) =>
      new Promise<string>((resolve) => {
        const ch = db.channel(`ang:guild:${slugA}`, { config: { private: true } })
        let done = false
        ch.subscribe((status) => {
          if (done || status === 'CLOSED') return
          done = true
          resolve(status)
          setTimeout(() => void db.removeChannel(ch), 0)
        })
      })
    for (const u of [users.caller, users.rival])
      await u.db.realtime.setAuth((await u.db.auth.getSession()).data.session?.access_token ?? null)
    expect(await join(users.caller.db)).toBe('SUBSCRIBED')
    expect(await join(users.rival.db)).toBe('CHANNEL_ERROR')
  }, 20_000)

  it('everyone can read the app version', async () => {
    const anon = createClient(URL, ANON, { auth: { persistSession: false } })
    expect(await fetchVersion(anon)).toMatchObject({ latest: expect.any(String), minimum: expect.any(String) })
  })
})
