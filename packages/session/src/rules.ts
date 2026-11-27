// Pure rules over the presence list. Every app runs them on the same data and gets the same answer,
// so there is no server to keep in sync: who runs the session, who joins automatically, and the
// caller's roster of recorders.

import { PRESENCE_LIMITS, type RecorderPresence, type Scope, type SessionCaller, type SessionInfo } from './model'

/** Realtime channel of a guild or alliance. */
export function channelName(scope: Scope): string {
  return `ang:${scope.kind}:${slug(scope.name)}`
}

export function scopeKey(scope: Scope): string {
  return `${scope.kind}:${slug(scope.name)}`
}

/** Must match public.slug() on the server (supabase/migrations). */
export function slug(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

/** Channels a recorder listens to: its guild and, if any, its alliance. */
export function scopesOf(me: Pick<RecorderPresence, 'guild' | 'alliance'>): Scope[] {
  const scopes: Scope[] = []
  if (me.guild) scopes.push({ kind: 'guild', name: me.guild })
  if (me.alliance) scopes.push({ kind: 'alliance', name: me.alliance })
  return scopes
}

export const isStale = (p: RecorderPresence, now: number) => now - p.updatedAt > PRESENCE_LIMITS.staleMs

/**
 * The running session of each scope. Only one per scope: if two callers open one at the same time,
 * the earliest wins and the other joins it as sub-caller (see openSession). Callers are merged from
 * every caller's copy.
 */
export function activeSessions(presences: RecorderPresence[], now: number): SessionInfo[] {
  const byScope = new Map<string, SessionInfo>()
  const fresh = presences.filter((p) => p.session && !isStale(p, now))
  for (const p of fresh.sort((a, b) => (a.session as SessionInfo).openedAt - (b.session as SessionInfo).openedAt)) {
    const s = p.session as SessionInfo
    const key = scopeKey(s.scope)
    const current = byScope.get(key)
    if (!current) byScope.set(key, { ...s, callers: [...s.callers] })
    else if (current.id === s.id) current.callers = mergeCallers(current.callers, s.callers)
  }
  return [...byScope.values()].filter((s) => !isExpired(s, presences, now))
}

function mergeCallers(a: SessionCaller[], b: SessionCaller[]): SessionCaller[] {
  const out = new Map(a.map((c) => [c.name, c]))
  for (const c of b) if (!out.has(c.name)) out.set(c.name, c)
  return [...out.values()]
}

/** No combat seen by anyone in the session for a long time: it closes by itself. */
export function isExpired(session: SessionInfo, presences: RecorderPresence[], now: number): boolean {
  const last = Math.max(session.openedAt, ...presences.filter((p) => p.sessionId === session.id).map((p) => p.lastCombatAt ?? 0))
  return now - last > PRESENCE_LIMITS.idleCloseMs
}

export type JoinMode = 'auto' | 'confirm' | 'no'

/**
 * Members of the scope's guild join by themselves; in an alliance session, players of the other
 * guilds are asked first (their data goes to another guild's report).
 */
export function joinMode(me: Pick<RecorderPresence, 'guild' | 'alliance'>, session: SessionInfo): JoinMode {
  if (session.scope.kind === 'guild') return me.guild === session.scope.name ? 'auto' : 'no'
  if (me.alliance !== session.scope.name) return 'no'
  return me.guild === session.openerGuild ? 'auto' : 'confirm'
}

export interface OpenOptions {
  id: string
  scope: Scope
  comp: string
  caller: SessionCaller
  guild: string
  gameDataVersion: string
  now: number
}

/** Opens a session, or joins the one already running in that scope as sub-caller. */
export function openSession(presences: RecorderPresence[], o: OpenOptions): { session: SessionInfo; mode: 'opened' | 'subCaller' } {
  const running = activeSessions(presences, o.now).find((s) => scopeKey(s.scope) === scopeKey(o.scope))
  if (running) return { session: { ...running, callers: mergeCallers(running.callers, [o.caller]) }, mode: 'subCaller' }
  return {
    mode: 'opened',
    session: {
      id: o.id,
      scope: o.scope,
      comp: o.comp,
      openedAt: o.now,
      openedBy: o.caller.name,
      openerGuild: o.guild,
      callers: [o.caller],
      gameDataVersion: o.gameDataVersion,
    },
  }
}

// --- roster ------------------------------------------------------------------------------------

export type RowStatus = 'recording' | 'otherMap' | 'outOfGame' | 'noTraffic' | 'noCapture' | 'outdated' | 'dropped'

export interface RosterRow {
  clientId: string
  character: string
  guild: string
  status: RowStatus
  cluster: string | null
  /** ms since the last game packet (null = none yet). */
  lastPacketAgoMs: number | null
  isCaller: boolean
  queued: number
  /** What to ask the player, in one line. */
  action: string
  severity: number
}

export interface Roster {
  /** Map where most of the session's recorders are (the fight). */
  fightCluster: string | null
  rows: RosterRow[]
  recording: number
  problems: number
  /** Scope members some recorder sees in the fight who are not running the app. */
  withoutApp: string[]
  suggestions: string[]
}

const SEVERITY: Record<RowStatus, number> = { dropped: 4, noTraffic: 4, noCapture: 4, outdated: 3, outOfGame: 2, otherMap: 1, recording: 0 }

export const ROW_LABEL: Record<RowStatus, string> = {
  recording: 'Gravando',
  otherMap: 'Em outro mapa',
  outOfGame: 'App aberto, fora do jogo',
  noTraffic: 'Sem tráfego do jogo',
  noCapture: 'Captura não iniciou',
  outdated: 'App desatualizado',
  dropped: 'Caiu',
}

const ACTION: Record<RowStatus, string> = {
  recording: '',
  otherMap: 'Está em outro mapa: não conta na luta atual.',
  outOfGame: 'Peça para entrar no jogo.',
  noTraffic: 'O app não vê o jogo: peça para desligar ExitLag/VPN.',
  noCapture: 'Falta o Npcap ou permissão: peça para abrir o app e seguir o aviso.',
  outdated: 'Versão diferente dos dados do jogo: peça para atualizar o app.',
  dropped: 'Sem sinal do app: pode ter fechado ou perdido a internet.',
}

/**
 * The caller's panel. `known` = the last presence of every recorder that ever joined the session, so
 * one that disappears stays listed as dropped instead of vanishing.
 */
export function buildRoster(
  session: SessionInfo,
  presences: RecorderPresence[],
  known: Map<string, RecorderPresence>,
  now: number,
): Roster {
  const live = new Map(presences.filter((p) => p.sessionId === session.id).map((p) => [p.clientId, p]))
  for (const p of live.values()) known.set(p.clientId, p)
  const all = [...known.values()].filter((p) => p.sessionId === session.id)
  const callerNames = new Set(session.callers.map((c) => c.name))

  // The fight is where most recording members are (callers count double: they lead the blob).
  const votes = new Map<string, number>()
  for (const p of all) {
    if (!live.has(p.clientId) || !p.cluster || p.status !== 'recording') continue
    votes.set(p.cluster, (votes.get(p.cluster) ?? 0) + (p.character && callerNames.has(p.character) ? 2 : 1))
  }
  const fightCluster = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null

  const rows: RosterRow[] = all.map((p) => {
    const current = live.get(p.clientId)
    let status: RowStatus
    if (!current || isStale(current, now)) status = 'dropped'
    else if (p.status !== 'recording') status = p.status
    else if (p.gameDataVersion !== session.gameDataVersion) status = 'outdated'
    else if (fightCluster && p.cluster !== fightCluster) status = 'otherMap'
    else status = 'recording'
    return {
      clientId: p.clientId,
      character: p.character ?? '(entrando no jogo)',
      guild: p.guild,
      status,
      cluster: p.cluster,
      // A dropped app sends nothing more: count from its last sign of life.
      lastPacketAgoMs:
        status === 'dropped'
          ? Math.max(0, now - Math.min(p.updatedAt, p.lastPacketAt ?? p.updatedAt))
          : p.lastPacketAt == null
            ? null
            : Math.max(0, now - p.lastPacketAt),
      isCaller: p.character != null && callerNames.has(p.character),
      queued: p.queued,
      action: ACTION[status],
      severity: SEVERITY[status],
    }
  })
  rows.sort((a, b) => b.severity - a.severity || Number(b.isCaller) - Number(a.isCaller) || a.character.localeCompare(b.character, 'pt-BR'))

  const recordingRows = rows.filter((r) => r.status === 'recording')
  const withApp = new Set(all.flatMap((p) => (p.character ? [p.character] : [])))
  const seen = new Set<string>()
  for (const p of all) {
    if (live.has(p.clientId) && p.status === 'recording' && (!fightCluster || p.cluster === fightCluster))
      for (const n of p.seen) seen.add(n)
  }
  const withoutApp = [...seen].filter((n) => !withApp.has(n)).sort((a, b) => a.localeCompare(b, 'pt-BR'))

  const suggestions: string[] = []
  if (recordingRows.length < 3) {
    suggestions.push(
      recordingRows.length <= 1
        ? `Só ${recordingRows.length} gravador na luta: se cair, perdemos a luta. O ideal é 3 ou mais.`
        : `${recordingRows.length} gravadores na luta: o ideal é 3 ou mais (menos jogadores "sem cobertura").`,
    )
  }
  if (!rows.some((r) => r.isCaller && r.status === 'recording'))
    suggestions.push('Nenhum caller gravando: os momentos de drop ficam só na detecção automática.')
  const blind = rows.filter((r) => r.status === 'noTraffic').length
  if (blind) suggestions.push(`${blind} com o app aberto sem ver o jogo: quase sempre é ExitLag ou VPN.`)
  if (withoutApp.length) suggestions.push(`${withoutApp.length} membro${withoutApp.length === 1 ? '' : 's'} na luta sem o app.`)

  return {
    fightCluster,
    rows,
    recording: recordingRows.length,
    problems: rows.filter((r) => r.severity >= 3).length,
    withoutApp,
    suggestions,
  }
}

/** Message the caller pastes on Discord to call more recorders. */
export function inviteText(session: SessionInfo, names: string[]): string {
  const who = names.length ? `${names.map((n) => `@${n}`).join(' ')} ` : ''
  return `${who}abre o app de gravação: sessão de luta aberta por ${session.openedBy} (${session.scope.kind === 'guild' ? 'guilda' : 'aliança'} ${session.scope.name}). Só deixar aberto com o jogo.`
}
