// A recorder's presence on one session's private channel. Opening/joining the session and its roles
// live on the server (@ang/server); this keeps the live list of who is recording.

import { PRESENCE_LIMITS, type RecorderPresence } from './model'
import { channelName } from './rules'
import type { PresenceChannel, SessionTransport } from './transport'

export class PresenceClient {
  private channel: PresenceChannel | null = null
  private others: RecorderPresence[] = []
  private readonly listeners = new Set<(presences: RecorderPresence[]) => void>()

  constructor(
    private readonly transport: SessionTransport,
    private me: RecorderPresence,
    private readonly now: () => number = Date.now,
  ) {}

  private sessionId: string | null = null

  /** Joins (or switches to) a session's channel. Joining the same session again does nothing. */
  join(sessionId: string): void {
    if (this.channel && this.sessionId === sessionId) return
    void this.channel?.leave()
    this.sessionId = sessionId
    this.others = []
    this.channel = this.transport.join(channelName(sessionId), this.me.clientId, (presences) => {
      this.others = presences.filter((p) => p.clientId !== this.me.clientId)
      this.emit()
    })
    void this.publish()
  }

  async leave(): Promise<void> {
    const channel = this.channel
    this.channel = null
    this.sessionId = null
    await channel?.leave()
    this.others = []
    this.emit()
  }

  get joined(): boolean {
    return this.channel != null
  }

  /** Local facts from the capture. Call it on change and every few seconds (heartbeat). */
  async update(patch: Partial<Omit<RecorderPresence, 'clientId' | 'updatedAt'>>): Promise<void> {
    this.me = { ...this.me, ...patch, seen: (patch.seen ?? this.me.seen).slice(0, PRESENCE_LIMITS.maxSeen) }
    await this.publish()
  }

  /** Everyone on the channel, me included. */
  presences(): RecorderPresence[] {
    return [...this.others, this.me]
  }

  onChange(listener: (presences: RecorderPresence[]) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private async publish(): Promise<void> {
    this.me = { ...this.me, updatedAt: this.now() }
    await this.channel?.track(this.me)
    this.emit()
  }

  private emit(): void {
    const all = this.presences()
    for (const l of this.listeners) l(all)
  }
}

export function emptyPresence(clientId: string, appVersion: string, gameDataVersion: string, now = Date.now()): RecorderPresence {
  return {
    clientId,
    userId: null,
    character: null,
    guild: '',
    alliance: '',
    appVersion,
    gameDataVersion,
    status: 'outOfGame',
    cluster: null,
    lastPacketAt: null,
    lastCombatAt: null,
    seen: [],
    queued: 0,
    updatedAt: now,
  }
}
