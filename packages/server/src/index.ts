// Typed access to the app's server. One Supabase project serves everyone; what each player may read or
// write is decided by the server's policies (supabase/migrations), never here.
// Sessions are joined by code (link); their roles are set by the caller; results are public.

import type { SlotName } from '@ang/analysis'
import { type AttackCaller, type DefenseCaller, type SessionInfo, slug } from '@ang/session'
import type { SupabaseClient } from '@supabase/supabase-js'

export interface ServerConfig {
  url: string
  /** Public (anon / publishable) key: safe to ship inside the app. */
  anonKey: string
}

export class ServerError extends Error {
  constructor(
    message: string,
    readonly code: 'not_signed_in' | 'bad_code' | 'closed' | 'removed' | 'password' | 'forbidden' | 'network' | 'unknown',
  ) {
    super(message)
  }
}

function fail(error: { message: string; hint?: string; code?: string } | null, fallback = 'unknown'): never {
  const message = error?.message ?? fallback
  if (error?.hint === 'bad_code') throw new ServerError('Código de sessão inválido.', 'bad_code')
  if (error?.hint === 'closed') throw new ServerError('Esta sessão já foi encerrada pelo caller.', 'closed')
  if (error?.hint === 'removed') throw new ServerError('O caller removeu você desta sessão.', 'removed')
  if (error?.hint === 'locked') throw new ServerError('Muitas senhas erradas: espere alguns minutos e tente de novo.', 'password')
  if (error?.hint === 'character_taken') throw new ServerError('Esse personagem já está na sessão com outra conta do Discord.', 'forbidden')
  if (error?.hint === 'not_member') throw new ServerError('Esse jogador não está na sessão.', 'forbidden')
  if (error?.hint === 'password_length') throw new ServerError('Senha longa demais (máximo 72 caracteres).', 'password')
  if (error?.hint === 'password')
    throw new ServerError(
      message.replace(/^./, (c) => c.toUpperCase()),
      'password',
    )
  if (error?.code === '28000') throw new ServerError('Entre com o Discord primeiro.', 'not_signed_in')
  if (error?.code === '42501' || /row-level security|not allowed|só o caller/i.test(message)) throw new ServerError(message, 'forbidden')
  if (/fetch failed|network|ECONNREFUSED/i.test(message)) throw new ServerError('Sem conexão com o servidor.', 'network')
  throw new ServerError(message, 'unknown')
}

// --- sessions -----------------------------------------------------------------------------------------

interface SessionRow {
  id: string
  comp: string
  comp_config: unknown | null
  caller: string | null
  callers: AttackCaller[] | null
  defense_callers: (Partial<DefenseCaller> & { name: string })[] | null
  opener_character: string
  opened_at: string
  closed_at: string | null
  caller_seen_at: string | null
  i_am_caller?: boolean | null
}

function toSession(r: SessionRow): SessionInfo {
  return {
    id: r.id,
    comp: r.comp,
    compConfig: r.comp_config,
    caller: r.caller,
    callers: r.callers ?? [],
    defenseCallers: (r.defense_callers ?? []).map((d) => ({ name: d.name, slot: d.slot ?? null, key: d.key ?? null })),
    openedBy: r.opener_character,
    openedAt: Date.parse(r.opened_at),
    closedAt: r.closed_at ? Date.parse(r.closed_at) : null,
    callerSeenAt: r.caller_seen_at ? Date.parse(r.caller_seen_at) : null,
    iAmCaller: r.i_am_caller ?? false,
  }
}

export interface OpenSessionInput {
  character: string
  guild: string
  comp: string
  compConfig: unknown | null
  dropSlot: SlotName | null
  dropKey: string | null
  /** Needed to join (record) and to see the full report on the site. Empty = open session. */
  sessionPassword?: string
  /** Also unlocks the report, and lets the caller delete it from the site. */
  callerPassword?: string
}

/** Opens a session: the opener is its caller. Returns its id and the code others join with. */
export async function openSession(db: SupabaseClient, o: OpenSessionInput): Promise<{ id: string; code: string }> {
  const { data, error } = await db.rpc('open_session', {
    p_character: o.character,
    p_guild: o.guild,
    p_comp: o.comp,
    p_comp_config: o.compConfig,
    p_drop_slot: o.dropSlot,
    p_drop_key: o.dropKey,
    p_session_password: o.sessionPassword || null,
    p_caller_password: o.callerPassword || null,
  })
  if (error) fail(error)
  const row = (data as { session_id: string; code: string }[])[0]
  if (!row) fail(null, 'sessão não criada')
  return { id: row.session_id, code: row.code }
}

/**
 * Opens a session after the fact, for a fight recorded without one (the app always records): the window
 * is the fight's, in the past and already closed. Same rules as open_session; the server refuses a
 * window over 6 hours, older than 7 days or ending in the future.
 */
export async function openPastSession(
  db: SupabaseClient,
  o: OpenSessionInput & { from: number; to: number },
): Promise<{ id: string; code: string }> {
  const { data, error } = await db.rpc('open_past_session', {
    p_character: o.character,
    p_guild: o.guild,
    p_comp: o.comp,
    p_comp_config: o.compConfig,
    p_drop_slot: o.dropSlot,
    p_drop_key: o.dropKey,
    p_from: new Date(o.from).toISOString(),
    p_to: new Date(o.to).toISOString(),
    p_session_password: o.sessionPassword || null,
    p_caller_password: o.callerPassword || null,
  })
  if (error) fail(error)
  const row = (data as { session_id: string; code: string }[])[0]
  if (!row) fail(null, 'sessão não criada')
  return { id: row.session_id, code: row.code }
}

/** Accepts the code alone or any link that contains it (site link, app link). */
export function parseSessionCode(text: string): string | null {
  const m = text.toUpperCase().match(/([23456789A-HJ-NP-Z]{4})-?([23456789A-HJ-NP-Z]{3})(?![A-Z0-9])/)
  return m ? `${m[1]}-${m[2]}` : null
}

/** Joins with the code (or link). Protected sessions ask the password once (error code 'password'). */
export async function joinSession(db: SupabaseClient, codeOrLink: string, character: string | null, password?: string): Promise<string> {
  const code = parseSessionCode(codeOrLink)
  if (!code) throw new ServerError('Código de sessão inválido.', 'bad_code')
  const { data, error } = await db.rpc('join_session', { p_code: code, p_character: character ?? '', p_password: password || null })
  if (error) fail(error)
  // null = wrong password (the server counts it and locks the session after too many)
  if (!data) throw new ServerError('Senha da sessão incorreta.', 'password')
  return data as string
}

/** The session as its members see it (comp configuration and signals are private to them). */
export async function fetchSession(db: SupabaseClient, id: string): Promise<SessionInfo | null> {
  const { data, error } = await db.rpc('session_info', { p_session: id })
  if (error) fail(error)
  const row = (data as SessionRow[] | null)?.[0]
  return row ? toSession(row) : null
}

export interface RolesUpdate {
  caller?: string
  callers?: AttackCaller[]
  defenseCallers?: DefenseCaller[]
  comp?: string
  compConfig?: unknown
}

/** Caller only (the server checks): hand over, sub-callers, defense callers, comp. */
export async function updateRoles(db: SupabaseClient, id: string, u: RolesUpdate): Promise<void> {
  const { error } = await db.rpc('update_session_roles', {
    p_session: id,
    p_caller: u.caller ?? null,
    p_callers: u.callers ?? null,
    p_defense_callers: u.defenseCallers ?? null,
    p_comp: u.comp ?? null,
    p_comp_config: u.compConfig ?? null,
  })
  if (error) fail(error)
}

/** A player sets the slot/key of their own role (the caller only suggests it). */
export async function setMySignal(
  db: SupabaseClient,
  id: string,
  role: 'attack' | 'defense',
  slot: SlotName | null,
  key: string | null,
): Promise<void> {
  const { error } = await db.rpc('set_my_signal', { p_session: id, p_role: role, p_drop_slot: slot, p_key: key })
  if (error) fail(error)
}

/** Tells the session which character this member plays (joined before the game was running, or switched). */
export async function setMyCharacter(db: SupabaseClient, id: string, character: string): Promise<void> {
  const { error } = await db.rpc('set_my_character', { p_session: id, p_character: character })
  if (error) fail(error)
}

export async function callerHeartbeat(db: SupabaseClient, id: string): Promise<void> {
  const { error } = await db.rpc('caller_heartbeat', { p_session: id })
  if (error) fail(error)
}

/** A sub-caller takes over after the caller's app has been silent for a minute. */
export async function claimCaller(db: SupabaseClient, id: string): Promise<boolean> {
  const { data, error } = await db.rpc('claim_caller', { p_session: id })
  if (error) fail(error)
  return data === true
}

export async function removeMember(db: SupabaseClient, id: string, userId: string): Promise<void> {
  const { error } = await db.rpc('remove_session_member', { p_session: id, p_user: userId })
  if (error) fail(error)
}

/** Caller only: the session's code, or a new one when the link leaked (the old one stops working). */
export async function sessionCode(db: SupabaseClient, id: string, renew = false): Promise<string> {
  const { data, error } = await db.rpc('session_code', { p_session: id, p_renew: renew })
  if (error) fail(error)
  return data as string
}

/** The report of a protected session, with its session or caller password. canDelete = caller password. */
export async function unlockReport(
  db: SupabaseClient,
  id: string,
  password: string,
): Promise<{ report: unknown; canDelete: boolean } | null> {
  const { data, error } = await db.rpc('unlock_report', { p_session: id, p_password: password })
  if (error) fail(error)
  const row = (data as { report: unknown; can_delete: boolean; ok: boolean }[])[0]
  if (row && !row.ok) throw new ServerError('Senha incorreta.', 'password')
  return row ? { report: row.report, canDelete: row.can_delete } : null
}

/** Soft delete (leaves the listing for everyone, data kept): caller password, or the caller in the app. */
export async function deleteSession(db: SupabaseClient, id: string, callerPassword?: string): Promise<void> {
  const { data, error } = await db.rpc('delete_session', { p_session: id, p_caller_password: callerPassword || null })
  if (error) fail(error)
  if (data === false) throw new ServerError('Senha do caller incorreta.', 'password')
}

export async function closeSession(db: SupabaseClient, id: string): Promise<void> {
  const { error } = await db.rpc('close_session', { p_session: id })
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

export function recordingPath(u: Pick<UploadInput, 'sessionId' | 'userId' | 'fileName'>): string {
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
