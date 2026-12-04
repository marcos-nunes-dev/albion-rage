// Pure rules over a session and the presence of its recorders: the caller's roster and who may take
// over as caller. Every app runs them on the same data and gets the same answer.

import { PRESENCE_LIMITS, type RecorderPresence, type Role, rolesOf, type SessionInfo } from './model'

/** Private realtime channel of a session (the server admits only its members). */
export function channelName(sessionId: string): string {
  return `ang:session:${sessionId}`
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

export const isStale = (p: RecorderPresence, now: number) => now - p.updatedAt > PRESENCE_LIMITS.staleMs

/**
 * The caller's app has been silent for a while: the first sub-caller (in the caller's order) that is
 * still online takes over, so the session never stays without a caller.
 */
export function shouldClaimCaller(session: SessionInfo, me: string | null, presences: RecorderPresence[], now: number): boolean {
  if (!me || session.closedAt || session.caller === me) return false
  const callerOnline = presences.some((p) => p.character === session.caller && !isStale(p, now))
  if (callerOnline) return false
  if (session.callerSeenAt != null && now - session.callerSeenAt < PRESENCE_LIMITS.callerSilentMs) return false
  const online = new Set(presences.filter((p) => !isStale(p, now)).map((p) => p.character))
  const next = session.callers.find((c) => c.name !== session.caller && (online.has(c.name) || c.name === me))
  return next?.name === me
}

// --- roster ------------------------------------------------------------------------------------

export type RowStatus = 'recording' | 'noMap' | 'otherMap' | 'outOfGame' | 'noTraffic' | 'noCapture' | 'outdated' | 'dropped'

export interface RosterRow {
  clientId: string
  userId: string | null
  character: string
  guild: string
  status: RowStatus
  cluster: string | null
  /** ms since the last game packet (null = none yet). */
  lastPacketAgoMs: number | null
  roles: Role[]
  queued: number
  /** What to ask the player, in one line. */
  action: string
  severity: number
}

export interface PlayerWithoutApp {
  name: string
  roles: Role[]
  inView: boolean
}

export interface Roster {
  /** Map where most of the session's recorders are (the fight). */
  fightCluster: string | null
  rows: RosterRow[]
  recording: number
  problems: number
  /**
   * Guild/alliance mates some recorder sees in the fight who are not running the app (inView), and
   * role holders without the app who are out of view. The caller can give them a role: their skill,
   * seen by the recorders, then helps the analysis.
   */
  withoutApp: PlayerWithoutApp[]
  suggestions: string[]
}

const SEVERITY: Record<RowStatus, number> = {
  dropped: 4,
  noTraffic: 4,
  noCapture: 4,
  outdated: 3,
  outOfGame: 2,
  otherMap: 1,
  noMap: 1,
  recording: 0,
}

/**
 * A text in the reader's language: the recorder passes its translator; the Portuguese text (with {name}
 * placeholders) is the key. Without one, the Portuguese text.
 */
export type Translate = (text: string, vars?: Record<string, string | number>) => string
const portuguese: Translate = (text, vars) =>
  vars ? text.replace(/\{(\w+)\}/g, (all, k: string) => (k in vars ? String(vars[k]) : all)) : text

/** Portuguese: the recorder shows them through its t(). */
export const ROW_LABEL: Record<RowStatus, string> = {
  recording: 'Gravando',
  noMap: 'Gravando, sem saber o mapa',
  otherMap: 'Em outro mapa',
  outOfGame: 'App aberto, fora do jogo',
  noTraffic: 'Sem tráfego do jogo',
  noCapture: 'Captura não iniciou',
  outdated: 'App desatualizado',
  dropped: 'Caiu',
}

export const ROLE_LABEL: Record<Role, string> = { caller: 'Dono da sessão', subCaller: 'Caller', defense: 'Defesa' }

const ACTION: Record<RowStatus, string> = {
  recording: '',
  // the app opened inside the map: it records (the site joins the fight by the players), only the map is unknown
  noMap: 'Abriu o app já dentro do mapa: grava normalmente, mas peça para trocar de mapa uma vez.',
  otherMap: 'Está em outro mapa: não conta na luta atual.',
  outOfGame: 'Peça para entrar no jogo.',
  noTraffic: 'O app não vê o jogo: peça para desligar NoPing, WTFast ou VPN.',
  noCapture: 'Falta o Npcap ou permissão: peça para abrir o app e seguir o aviso.',
  outdated: 'Versão diferente dos dados do jogo: peça para atualizar o app.',
  dropped: 'Sem sinal do app: pode ter fechado ou perdido a internet.',
}

/**
 * The caller's panel. `known` = the last presence of every recorder that ever joined, so one that
 * disappears stays listed as dropped instead of vanishing.
 */
export function buildRoster(
  session: SessionInfo,
  presences: RecorderPresence[],
  known: Map<string, RecorderPresence>,
  now: number,
  t: Translate = portuguese,
): Roster {
  const live = new Map(presences.map((p) => [p.clientId, p]))
  for (const p of live.values()) known.set(p.clientId, p)
  const all = [...known.values()]
  const leaders = new Set([...session.callers.map((c) => c.name), ...(session.caller ? [session.caller] : [])])

  // The fight is where most recording players are (callers count double: they lead the blob).
  const votes = new Map<string, number>()
  for (const p of all) {
    if (!live.has(p.clientId) || !p.cluster || p.status !== 'recording') continue
    votes.set(p.cluster, (votes.get(p.cluster) ?? 0) + (p.character && leaders.has(p.character) ? 2 : 1))
  }
  const fightCluster = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
  // Reference game data: the caller's app (else the most common one).
  const reference =
    all.find((p) => p.character === session.caller)?.gameDataVersion ??
    [...countBy(all.map((p) => p.gameDataVersion))].sort((a, b) => b[1] - a[1])[0]?.[0]

  const rows: RosterRow[] = all.map((p) => {
    const current = live.get(p.clientId)
    let status: RowStatus
    if (!current || isStale(current, now)) status = 'dropped'
    else if (p.status !== 'recording') status = p.status
    else if (reference && p.gameDataVersion !== reference) status = 'outdated'
    // recording with no map known is not "elsewhere": it is in the fight, it only does not know where
    else if (!p.cluster) status = 'noMap'
    else if (fightCluster && p.cluster !== fightCluster) status = 'otherMap'
    else status = 'recording'
    return {
      clientId: p.clientId,
      userId: p.userId,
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
      roles: rolesOf(session, p.character),
      queued: p.queued,
      action: t(ACTION[status]),
      severity: SEVERITY[status],
    }
  })
  rows.sort(
    (a, b) =>
      b.severity - a.severity || Number(b.roles.length > 0) - Number(a.roles.length > 0) || a.character.localeCompare(b.character, 'pt-BR'),
  )

  // recording without knowing the map is recording the fight all the same
  const recordingRows = rows.filter((r) => r.status === 'recording' || r.status === 'noMap')
  const withApp = new Set(all.flatMap((p) => (p.character ? [p.character] : [])))
  const seen = new Set<string>()
  for (const p of all) {
    if (live.has(p.clientId) && p.status === 'recording' && (!fightCluster || !p.cluster || p.cluster === fightCluster))
      for (const n of p.seen) seen.add(n)
  }
  // Players without the app: those in the fight, plus role holders out of view (to take a role back).
  const holders = [...session.callers.map((c) => c.name), ...session.defenseCallers.map((c) => c.name)]
  const withoutApp = [...new Set([...seen, ...holders])]
    .filter((n) => !withApp.has(n))
    .map((name) => ({ name, roles: rolesOf(session, name), inView: seen.has(name) }))
    .sort((a, b) => Number(b.inView) - Number(a.inView) || a.name.localeCompare(b.name, 'pt-BR'))
  const inFight = withoutApp.filter((p) => p.inView).length

  const suggestions: string[] = []
  if (recordingRows.length < 3) {
    suggestions.push(
      recordingRows.length <= 1
        ? t('Só {n} gravador na luta: se cair, perdemos a luta. O ideal é 3 ou mais.', { n: recordingRows.length })
        : t('{n} gravadores na luta: o ideal é 3 ou mais (menos jogadores "sem cobertura").', { n: recordingRows.length }),
    )
  }
  if (!session.defenseCallers.length) suggestions.push(t('Nenhum caller de defesa: escolha um jogador experiente para marcar as defesas.'))
  const blind = rows.filter((r) => r.status === 'noTraffic').length
  if (blind) suggestions.push(t('{n} com o app aberto sem ver o jogo: quase sempre é NoPing, WTFast ou VPN.', { n: blind }))
  if (inFight) suggestions.push(inFight === 1 ? t('1 jogador na luta sem o app.') : t('{n} jogadores na luta sem o app.', { n: inFight }))

  return {
    fightCluster,
    rows,
    recording: recordingRows.length,
    problems: rows.filter((r) => r.severity >= 3).length,
    withoutApp,
    suggestions,
  }
}

function countBy(values: string[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const v of values) m.set(v, (m.get(v) ?? 0) + 1)
  return m
}

/** Message the caller pastes on Discord to call more recorders. */
export function inviteText(link: string, code: string, names: string[], t: Translate = portuguese): string {
  const who = names.length ? `${names.map((n) => `@${n}`).join(' ')} ` : ''
  return `${who}${t('entra na sessão de gravação: {link} (código {code}). Precisa do Albion Rage aberto com o jogo.', { link, code })}`
}
