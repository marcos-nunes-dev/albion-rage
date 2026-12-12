// The app's whole path against the local Supabase (skipped when it is not running): a fight recorded on
// this PC is found, sent with one click (a session opened after the fact, its parts uploaded), shows as
// sent, and the worker turns it into a report with its drops. No live session anywhere.

import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { recordPcap, serializeSegment } from '@ang/albion'
import type { BattleReport } from '@ang/analysis'
import { loadGameData, MINI_FIXTURE_DIR } from '@ang/game-data/node'
import { readReportFile } from '@ang/server/reports'
import { createClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { buildSimFightCaptures, SIM_CALLER } from '../../cli/src/sim/zvz-fight'
import { loadAutoComp } from '../../recorder/src/main/comps'
import { AppController } from '../../recorder/src/main/controller'
import { ServerLink } from '../../recorder/src/main/server'
import { SettingsFile } from '../../recorder/src/main/settings'
import type { Updates } from '../../recorder/src/main/updates'
import { runOnce } from '../src/analyze'
import { loadComps } from '../src/comps'

const URL = 'http://127.0.0.1:54321'
// the local Supabase's well-known development keys (supabase start), never a real project's
const ANON =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0'
const SERVICE =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU'
const reachable = await fetch(`${URL}/auth/v1/health`)
  .then((r) => r.status < 500)
  .catch(() => false)

const until = async (check: () => boolean | Promise<boolean>, ms = 30_000) => {
  const end = Date.now() + ms
  while (!(await check())) {
    if (Date.now() > end) throw new Error('timeout')
    await new Promise((r) => setTimeout(r, 200))
  }
}

describe.skipIf(!reachable)('sending a recorded fight (local Supabase)', () => {
  it('found on disk, sent with one click, uploaded, shown as sent, analyzed by the worker', async () => {
    const gd = loadGameData(MINI_FIXTURE_DIR)
    const admin = createClient(URL, SERVICE, { auth: { persistSession: false } })
    const run = Date.now().toString(36)
    const email = `send-${run}@test.local`
    await admin.auth.admin.createUser({ email, password: 'test-password-1', email_confirm: true })

    // a fight of an hour ago (the server takes fights up to 7 days old), recorded by the caller's app
    const start = Date.now() - 3_600_000
    const [caller] = buildSimFightCaptures(gd, start)
    if (!caller) throw new Error('sim')
    const segment = recordPcap(caller.pcap, gd).segments[0]
    if (!segment) throw new Error('no segment')
    const dir = mkdtempSync(join(tmpdir(), 'ang-send-'))
    const stamp = new Date(segment.meta.start).toISOString().slice(0, 19).replace(/:/g, '-')
    mkdirSync(join(dir, stamp.slice(0, 10)), { recursive: true })
    writeFileSync(
      join(dir, stamp.slice(0, 10), `${caller.recorder}-${stamp}.1-${segment.meta.cluster}.ndjson.gz`),
      gzipSync(serializeSegment(segment)),
    )

    const memory = new Map<string, string | null>()
    const link = new ServerLink({
      url: URL,
      anonKey: ANON,
      store: { get: (k) => memory.get(k) ?? null, set: (k, v) => void memory.set(k, v) },
      openExternal: async () => {},
    })
    const { error } = await link.db.auth.signInWithPassword({ email, password: 'test-password-1' })
    expect(error).toBeNull()
    await until(() => !!link.account)

    const updates = {
      info: { state: { kind: 'current' }, current: '0.9.0', progress: null, error: null },
      start() {},
      stop() {},
    } as unknown as Updates
    const app = new AppController({
      gd,
      settings: new SettingsFile(join(dir, 'settings.json'), null),
      recordingsDir: dir,
      defaultRecordingsDir: dir,
      helper: { command: 'none', args: [] },
      appVersion: '0.9.0',
      link,
      updates,
      comp: loadAutoComp(join(import.meta.dirname, '..', '..', '..', 'configs', 'comps')),
      systemLang: 'pt',
    })

    // found, only on this PC
    const fights = await app.pastFights()
    expect(fights).toHaveLength(1)
    const fight = fights[0] as (typeof fights)[number]
    expect(fight).toMatchObject({ state: 'new', session: null, recorder: caller.recorder })
    expect(fight.guilds.some((g) => g.ours)).toBe(true)

    // sent: a session for its window, the caller marked, its parts uploaded
    const { session } = await app.sendPastFight({
      fightId: fight.id,
      call: 'count',
      callers: [SIM_CALLER.name],
      dropSlot: SIM_CALLER.dropSlot,
    })
    await expect(app.sendPastFight({ fightId: fight.id, call: 'brawl', callers: [], dropSlot: null })).rejects.toThrow(/já foi enviada/)
    await until(() => {
      const u = app.state().uploads
      return !u.uploading && u.pending === 0 && u.lastUploadAt != null
    })
    expect(app.state().uploads.error).toBeNull()

    // the list says so, with its report
    const again = await app.pastFights()
    expect(again[0]).toMatchObject({ id: fight.id, state: 'sent', session })

    // the server: the session with the automatic comp and the caller; the recording stored
    const { data: row } = await admin.from('sessions').select('comp, comp_config, callers, past, declared_style').eq('id', session).single()
    expect(row).toMatchObject({
      comp: 'ZvZ genérica',
      past: true,
      callers: [{ name: SIM_CALLER.name, dropSlot: SIM_CALLER.dropSlot }],
      declared_style: 'count',
    })
    const { data: recs } = await admin.from('recordings').select('character').eq('session_id', session)
    expect(recs?.map((r) => r.character)).toEqual([caller.recorder])

    // the worker reads it with today's automatic comp: a report with the fight and its drops
    const outcomes = await runOnce(admin, gd, loadComps(), [session])
    expect(outcomes.find((o) => o.sessionId === session)).toMatchObject({ error: null })
    const report = await readReportFile<BattleReport>(admin, 'sessions', session)
    expect(report?.comp).toBe('ZvZ genérica')
    const phases = report?.battles.flatMap((b) => b.engagements.flatMap((e) => e.phases)) ?? []
    expect(phases.some((p) => p.attack)).toBe(true)
  }, 120_000)
})
