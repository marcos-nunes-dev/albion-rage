// Typed access to the app's server. One Supabase project serves every guild; what each player may
// read or write is decided by the server's policies (supabase/migrations), never here.

import { type SessionInfo, slug } from '@ang/session'
import type { SupabaseClient } from '@supabase/supabase-js'

export interface ServerConfig {
  url: string
  /** Public (anon / publishable) key: safe to ship inside the app. */
  anonKey: string
}

export interface Membership {
  guildSlug: string
  guildName: string
  allianceSlug: string | null
  role: 'admin' | 'officer' | 'member'
  status: 'active' | 'blocked'
}

export class ServerError extends Error {
  constructor(
    message: string,
    readonly code: 'not_signed_in' | 'character_owned' | 'blocked' | 'forbidden' | 'network' | 'unknown',
  ) {
    super(message)
  }
}

function fail(error: { message: string; hint?: string; code?: string } | null, fallback = 'unknown'): never {
  const message = error?.message ?? fallback
  if (error?.hint === 'character_owned')
    throw new ServerError('Este personagem já está vinculado a outra conta do Discord.', 'character_owned')
  if (error?.code === '28000') throw new ServerError('Entre com o Discord primeiro.', 'not_signed_in')
  if (error?.code === '42501' || /row-level security|not allowed/i.test(message)) throw new ServerError(message, 'forbidden')
  if (/fetch failed|network|ECONNREFUSED/i.test(message)) throw new ServerError('Sem conexão com o servidor.', 'network')
  throw new ServerError(message, 'unknown')
}

/**
 * Links the character the app sees in the game to the signed-in account and joins its guild (the first
 * member of a guild becomes its admin). Null when the character has no guild.
 */
export async function claimCharacter(db: SupabaseClient, c: { name: string; guild: string; alliance: string }): Promise<Membership | null> {
  const { data, error } = await db.rpc('claim_character', { p_name: c.name, p_guild: c.guild, p_alliance: c.alliance })
  if (error) fail(error)
  const row = (
    data as {
      guild_slug: string
      guild_name: string
      alliance_slug: string | null
      role: Membership['role']
      status: Membership['status']
    }[]
  )[0]
  if (!row) return null
  const membership = {
    guildSlug: row.guild_slug,
    guildName: row.guild_name,
    allianceSlug: row.alliance_slug,
    role: row.role,
    status: row.status,
  }
  if (membership.status === 'blocked') throw new ServerError('Você foi bloqueado nesta guilda por um admin.', 'blocked')
  return membership
}

/** Keeps the server's copy of a session (history, report) in step with the live one. */
export async function saveSession(db: SupabaseClient, s: SessionInfo, closed = false): Promise<void> {
  const row = {
    id: s.id,
    scope_kind: s.scope.kind,
    scope_slug: slug(s.scope.name),
    scope_name: s.scope.name,
    comp: s.comp,
    opener_character: s.openedBy,
    opener_guild_slug: slug(s.openerGuild),
    callers: s.callers,
    opened_at: new Date(s.openedAt).toISOString(),
    closed_at: closed ? new Date().toISOString() : null,
  }
  // The opener inserts; callers (and sub-callers) update.
  const { error } = await db.from('sessions').upsert(row, { onConflict: 'id' })
  if (error) {
    const { data, error: update } = await db
      .from('sessions')
      .update({ callers: row.callers, closed_at: row.closed_at })
      .eq('id', s.id)
      .select('id')
    if (update) fail(update)
    // RLS hides what the player may not change: no row updated = not allowed.
    if (!data?.length) fail({ message: 'not allowed', code: '42501' })
  }
}

export interface UploadInput {
  userId: string
  character: string
  guild: string
  sessionId: string | null
  fileName: string
  bytes: Uint8Array
  server: string | null
  cluster: string | null
  start: number
  end: number
  meta?: Record<string, unknown>
}

/** The session is a column, not part of the path: the same file before and after joining a session. */
export function recordingPath(u: Pick<UploadInput, 'guild' | 'userId' | 'fileName'>): string {
  return `${slug(u.guild)}/${u.userId}/${u.fileName}`
}

/**
 * Uploads one segment file and registers it. Idempotent per file name: a segment re-saved as the fight
 * goes on replaces the previous upload (and the report is regenerated from it).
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
      guild_slug: slug(u.guild),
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
