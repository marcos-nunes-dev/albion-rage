// Typed access to the app's server. One Supabase project serves everyone; what each player may read or
// write is decided by the server's policies (supabase/migrations), never here.
// Each fight a player sends from the app goes up in a session opened for its window; results are public.

import type { Lens, SlotName } from '@ang/analysis'
import { type AttackCaller, slug } from '@ang/session'
import type { SupabaseClient } from '@supabase/supabase-js'

export class ServerError extends Error {
  constructor(
    message: string,
    readonly code: 'not_signed_in' | 'forbidden' | 'network' | 'unknown',
  ) {
    super(message)
  }
}

function fail(error: { message: string; code?: string } | null, fallback = 'unknown'): never {
  const message = error?.message ?? fallback
  if (error?.code === '28000') throw new ServerError('Entre com o Discord primeiro.', 'not_signed_in')
  if (error?.code === '42501' || /row-level security|not allowed|só o caller/i.test(message)) throw new ServerError(message, 'forbidden')
  if (/fetch failed|network|ECONNREFUSED/i.test(message)) throw new ServerError('Sem conexão com o servidor.', 'network')
  // a server without the function this app calls (an app newer than the server, or a rollback)
  if (error?.code === 'PGRST202' || error?.code === '42883')
    throw new ServerError('O servidor ainda não aceita este envio: tente de novo mais tarde.', 'unknown')
  throw new ServerError(message, 'unknown')
}

// --- sessions -----------------------------------------------------------------------------------------
// Since 2026-12-04 the app has no live sessions: each fight a player sends gets a session opened for its
// window, after the fact, and stays on the site for good. The live-session RPCs (open/join/roles/presence,
// passwords, delete) stay on the server for the apps up to 0.8.x, which call them themselves.

export interface PastSessionInput {
  character: string
  guild: string
  comp: string
  compConfig: unknown | null
  dropSlot: SlotName | null
  dropKey: string | null
  /** The fight's window (ms). */
  from: number
  to: number
}

/**
 * Opens a session after the fact, for a fight the app recorded (it always records): the window is the
 * fight's, in the past and already closed. The server refuses a window over 6 hours, older than 7 days
 * or ending in the future.
 */
export async function openPastSession(db: SupabaseClient, o: PastSessionInput): Promise<{ id: string }> {
  const { data, error } = await db.rpc('open_past_session', {
    p_character: o.character,
    p_guild: o.guild,
    p_comp: o.comp,
    p_comp_config: o.compConfig,
    p_drop_slot: o.dropSlot,
    p_drop_key: o.dropKey,
    p_from: new Date(o.from).toISOString(),
    p_to: new Date(o.to).toISOString(),
    p_session_password: null,
    p_caller_password: null,
  })
  if (error) fail(error)
  const row = (data as { session_id: string }[])[0]
  if (!row) fail(null, 'sessão não criada')
  return { id: row.session_id }
}

export interface SendPastFightInput {
  character: string
  guild: string
  comp: string
  /** The fight's window (ms). */
  from: number
  to: number
  /** Who called the drops (a hint for the analysis); empty when nobody was picked. */
  callers: AttackCaller[]
  /** The sender's mark: 'brawl' (no count), 'count' (a caller picked on purpose) or null ("Não sei"). */
  declaredStyle: Lens | null
}

/**
 * Sends a recorded fight in one go: opens its session after the fact (open_past_session's checks), sets who
 * called and what the sender marked. Apps from 0.12 on; older ones use openPastSession + updateRoles.
 */
export async function sendPastFight(db: SupabaseClient, o: SendPastFightInput): Promise<{ id: string }> {
  const { data, error } = await db.rpc('send_past_fight', {
    p_character: o.character,
    p_guild: o.guild,
    p_comp: o.comp,
    p_from: new Date(o.from).toISOString(),
    p_to: new Date(o.to).toISOString(),
    p_callers: o.callers,
    p_declared_style: o.declaredStyle,
  })
  if (error) fail(error)
  const row = (data as { session_id: string }[])[0]
  if (!row) fail(null, 'sessão não criada')
  return { id: row.session_id }
}

/** Who called the drops of a session (its opener only; the server checks). A hint for the analysis. */
export async function updateRoles(db: SupabaseClient, id: string, u: { callers: AttackCaller[] }): Promise<void> {
  const { error } = await db.rpc('update_session_roles', {
    p_session: id,
    p_caller: null,
    p_callers: u.callers,
    p_defense_callers: null,
    p_comp: null,
    p_comp_config: null,
  })
  if (error) fail(error)
}

// --- uploads -------------------------------------------------------------------------------------------

export interface UploadInput {
  userId: string
  character: string
  guild: string
  sessionId: string
  fileName: string
  bytes: Uint8Array
  server: string | null
  cluster: string | null
  start: number
  end: number
  meta?: Record<string, unknown>
}

function recordingPath(u: Pick<UploadInput, 'sessionId' | 'userId' | 'fileName'>): string {
  return `${u.sessionId}/${u.userId}/${u.fileName}`
}

/**
 * Uploads one segment file of a session and registers it. Idempotent per file name: a segment re-saved
 * as the fight goes on replaces the previous upload (and the report is regenerated from it).
 */
export async function uploadRecording(db: SupabaseClient, u: UploadInput): Promise<string> {
  const path = recordingPath(u)
  const { error: storageError } = await db.storage
    .from('recordings')
    .upload(path, u.bytes, { contentType: 'application/gzip', upsert: true })
  if (storageError) fail(storageError)
  const { error } = await db.from('recordings').upsert(
    {
      session_id: u.sessionId,
      user_id: u.userId,
      character: u.character,
      guild_slug: u.guild ? slug(u.guild) : null,
      server: u.server,
      cluster: u.cluster,
      start_at: new Date(u.start).toISOString(),
      end_at: new Date(u.end).toISOString(),
      storage_path: path,
      meta: u.meta ?? {},
      uploaded_at: new Date().toISOString(),
    },
    { onConflict: 'storage_path' },
  )
  if (error) fail(error)
  return path
}

/**
 * Whether this stretch of a fight goes up whole or light: the first accounts of a fight send it whole,
 * the rest only what they alone have (upload_mode). Anything unexpected: whole, as before.
 */
export async function uploadMode(
  db: SupabaseClient,
  u: Pick<UploadInput, 'sessionId' | 'server' | 'cluster' | 'start' | 'end'>,
): Promise<'full' | 'light'> {
  const { data, error } = await db.rpc('upload_mode', {
    p_session: u.sessionId,
    p_server: u.server,
    p_cluster: u.cluster,
    p_start: new Date(u.start).toISOString(),
    p_end: new Date(u.end).toISOString(),
  })
  if (error) fail(error)
  return data === 'light' ? 'light' : 'full'
}

// --- app versions -------------------------------------------------------------------------------------

export interface AppVersion {
  latest: string
  minimum: string
  notes: string
  downloadUrl: string
}

export type UpdateState =
  | { kind: 'current' }
  | { kind: 'available'; version: AppVersion }
  /** Below the minimum: the game protocol changed, recordings would be garbage. */
  | { kind: 'required'; version: AppVersion }

export async function fetchVersion(db: SupabaseClient, channel = 'stable'): Promise<AppVersion | null> {
  const { data, error } = await db.from('app_versions').select('latest, minimum, notes, download_url').eq('channel', channel).maybeSingle()
  if (error) fail(error)
  return data ? { latest: data.latest, minimum: data.minimum, notes: data.notes, downloadUrl: data.download_url } : null
}

/** Numeric comparison of dotted versions (1.10.0 > 1.9.3); pre-release tags are ignored. */
export function compareVersions(a: string, b: string): number {
  const parts = (v: string) =>
    v
      .replace(/^v/, '')
      .split('-')[0]
      ?.split('.')
      .map((n) => Number.parseInt(n, 10) || 0) ?? []
  const x = parts(a)
  const y = parts(b)
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0)
    if (d) return Math.sign(d)
  }
  return 0
}

export function updateState(current: string, version: AppVersion | null): UpdateState {
  if (!version) return { kind: 'current' }
  if (compareVersions(current, version.minimum) < 0) return { kind: 'required', version }
  if (compareVersions(current, version.latest) < 0) return { kind: 'available', version }
  return { kind: 'current' }
}
