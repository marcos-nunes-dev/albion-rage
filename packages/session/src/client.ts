// What a recorder app runs: publishes its presence on its guild/alliance channels, joins the open
// session automatically (or asks, for another guild of the alliance), lets a caller open one, and
// builds the caller's roster. Transport-agnostic.

import { PRESENCE_LIMITS, type RecorderPresence, type Scope, type ScopeKind, type SessionCaller, type SessionInfo } from './model'
import { activeSessions, buildRoster, channelName, joinMode, openSession, type Roster, scopeKey, scopesOf } from './rules'
import type { PresenceChannel, SessionTransport } from './transport'

export interface KeyValueStore {
  get(key: string): string | null
  set(key: string, value: string | null): void
}

export interface SessionClientOptions {
  transport: SessionTransport
  clientId: string
  appVersion: string
  gameDataVersion: string
  /** Keeps the joined session across restarts (the app's settings file). */
  store?: KeyValueStore
  now?: () => number
  newId?: () => string
}

export interface SessionState {
  me: RecorderPresence
  /** Sessions running in my guild/alliance. */
  sessions: SessionInfo[]
  /** Session I record for (null while none, or while all its callers are offline). */
  joined: SessionInfo | null
  /** I joined a session whose callers are all offline right now: keep recording, it resumes. */
  waitingForCaller: boolean
  /** A session of another guild of the alliance asking to join. */
  invite: SessionInfo | null
  isCaller: boolean
  /** Only for callers. */
  roster: Roster | null
}

const STORE_SESSION = 'session.joined'
const STORE_OWN = 'session.own'

export class SessionClient {
  private me: RecorderPresence
  private readonly channels = new Map<string, { channel: PresenceChannel; presences: RecorderPresence[] }>()
  private readonly known = new Map<string, RecorderPresence>()
  private readonly declined = new Set<string>()
  private readonly listeners = new Set<(state: SessionState) => void>()
  private readonly now: () => number
  private readonly newId: () => string

  constructor(private readonly o: SessionClientOptions) {
    this.now = o.now ?? Date.now
    this.newId = o.newId ?? (() => crypto.randomUUID())
    const own = parse<SessionInfo>(o.store?.get(STORE_OWN))
    this.me = {
      clientId: o.clientId,
      character: null,
      guild: '',
      alliance: '',
      appVersion: o.appVersion,
      gameDataVersion: o.gameDataVersion,
      status: 'outOfGame',
      cluster: null,
      lastPacketAt: null,
      lastCombatAt: null,
      sessionId: o.store?.get(STORE_SESSION) ?? null,
      // A caller who restarts the app keeps running the same session.
      session: own,
      seen: [],
      queued: 0,
      updatedAt: this.now(),
    }
  }

  onChange(listener: (state: SessionState) => void): () => void {
    this.listeners.add(listener)
    listener(this.state())
    return () => this.listeners.delete(listener)
  }

  /** Local facts from the capture (character, guild, status…). Call it on change and every ~10 s. */
  async update(patch: Partial<Omit<RecorderPresence, 'clientId' | 'session' | 'sessionId' | 'updatedAt'>>): Promise<void> {
    const before = scopesOf(this.me).map(scopeKey).join()
    this.me = { ...this.me, ...patch, seen: (patch.seen ?? this.me.seen).slice(0, PRESENCE_LIMITS.maxSeen) }
    if (scopesOf(this.me).map(scopeKey).join() !== before) this.resubscribe()
    await this.publish()
  }

  /** Opens a session for my guild or alliance (or joins the running one as sub-caller). */
  async open(o: { scope: ScopeKind; comp: string; caller: Omit<SessionCaller, 'name'> }): Promise<'opened' | 'subCaller'> {
    if (!this.me.character) throw new Error('Entre no jogo com o app aberto: o personagem ainda não foi detectado.')
    const name = o.scope === 'guild' ? this.me.guild : this.me.alliance
    if (!name) throw new Error(o.scope === 'guild' ? 'Personagem sem guilda.' : 'A guilda não está em uma aliança.')
    const scope: Scope = { kind: o.scope, name }
    const { session, mode } = openSession(this.allPresences(), {
      id: this.newId(),
      scope,
      comp: o.comp,
      caller: { name: this.me.character, ...o.caller },
      guild: this.me.guild,
      gameDataVersion: this.me.gameDataVersion,
      now: this.now(),
    })
    this.setSession(session.id, session)
    await this.publish()
    return mode
  }

  /** Caller stops running the session (it ends when no caller carries it). */
  async close(): Promise<void> {
    this.setSession(null, null)
    await this.publish()
  }

  async accept(sessionId: string): Promise<void> {
    this.setSession(sessionId, this.me.session)
    await this.publish()
  }

  async decline(sessionId: string): Promise<void> {
    this.declined.add(sessionId)
    if (this.me.sessionId === sessionId) this.setSession(null, null)
    await this.publish()
  }

  /** Leaves every channel (app closing). */
  async stop(): Promise<void> {
    await Promise.all([...this.channels.values()].map((c) => c.channel.leave()))
    this.channels.clear()
  }

  state(): SessionState {
    const now = this.now()
    const presences = this.allPresences()
    const sessions = activeSessions(presences, now).filter((s) => joinMode(this.me, s) !== 'no')
    const joined = sessions.find((s) => s.id === this.me.sessionId) ?? null
    const invite =
      joined || this.me.sessionId ? null : (sessions.find((s) => joinMode(this.me, s) === 'confirm' && !this.declined.has(s.id)) ?? null)
    const isCaller = joined?.callers.some((c) => c.name === this.me.character) ?? false
    return {
      me: this.me,
      sessions,
      joined,
      waitingForCaller: this.me.sessionId != null && !joined && this.me.session == null,
      invite,
      isCaller,
      roster: joined && isCaller ? buildRoster(joined, presences, this.known, now) : null,
    }
  }

  private setSession(id: string | null, session: SessionInfo | null): void {
    this.me = { ...this.me, sessionId: id, session }
    this.o.store?.set(STORE_SESSION, id)
    this.o.store?.set(STORE_OWN, session ? JSON.stringify(session) : null)
  }

  private allPresences(): RecorderPresence[] {
    const byClient = new Map<string, RecorderPresence>()
    // The same recorder is on its guild and alliance channels: keep its newest presence.
    for (const { presences } of this.channels.values()) {
      for (const p of presences) {
        const known = byClient.get(p.clientId)
        if (!known || p.updatedAt > known.updatedAt) byClient.set(p.clientId, p)
      }
    }
    byClient.set(this.me.clientId, this.me)
    return [...byClient.values()]
  }

  private resubscribe(): void {
    const wanted = new Set(scopesOf(this.me).map(channelName))
    for (const [name, c] of this.channels) {
      if (!wanted.has(name)) {
        void c.channel.leave()
        this.channels.delete(name)
      }
    }
    for (const name of wanted) {
      if (this.channels.has(name)) continue
      const entry = { channel: null as unknown as PresenceChannel, presences: [] as RecorderPresence[] }
      entry.channel = this.o.transport.join(name, this.me.clientId, (presences) => {
        entry.presences = presences.filter((p) => p.clientId !== this.me.clientId)
        this.onSync()
      })
      this.channels.set(name, entry)
    }
  }

  private onSync(): void {
    // Join a running session of my own guild by myself; another guild of the alliance waits for accept().
    if (!this.me.sessionId) {
      const auto = activeSessions(this.allPresences(), this.now()).find((s) => joinMode(this.me, s) === 'auto' && !this.declined.has(s.id))
      if (auto) {
        this.setSession(auto.id, null)
        void this.publish()
        return
      }
    }
    this.emit()
  }

  private async publish(): Promise<void> {
    this.me = { ...this.me, updatedAt: this.now() }
    await Promise.all([...this.channels.values()].map((c) => c.channel.track(this.me)))
    this.emit()
  }

  private emit(): void {
    const state = this.state()
    for (const l of this.listeners) l(state)
  }
}

function parse<T>(text: string | null | undefined): T | null {
  if (!text) return null
  try {
    return JSON.parse(text) as T
  } catch {
    return null
  }
}
