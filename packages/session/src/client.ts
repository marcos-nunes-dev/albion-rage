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
  /** Per peer: the updatedAt it sent last and when this machine heard it. */
  private readonly heard = new Map<string, { sent: number; at: number }>()
  /** What was last published (without updatedAt), and when. */
  private published: { content: string; at: number } | null = null

  /** Joins (or switches to) a session's channel. Joining the same session again does nothing. */
  join(sessionId: string): void {
    if (this.channel && this.sessionId === sessionId) return
    void this.channel?.leave()
    this.sessionId = sessionId
    this.others = []
    this.heard.clear()
    this.published = null
    this.channel = this.transport.join(channelName(sessionId), this.me.clientId, (presences) => {
      // "last heard" on THIS machine's clock: a peer whose PC clock is off must not look dropped
      const now = this.now()
      this.others = presences
        .filter((p) => p.clientId !== this.me.clientId)
        .map((p) => {
          const known = this.heard.get(p.clientId)
          const heardAt = known && known.sent === p.updatedAt ? known.at : now
          this.heard.set(p.clientId, { sent: p.updatedAt, at: heardAt })
          return { ...p, updatedAt: heardAt }
        })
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

  /**
   * Local facts from the capture; call it every few seconds. Sent only when something changed, or as a
   * keepalive (well within staleMs): with 50-100 recorders, a track every few seconds each would
   * flood the channel (every track reaches every member).
   */
  async update(patch: Partial<Omit<RecorderPresence, 'clientId' | 'updatedAt'>>): Promise<void> {
    this.me = { ...this.me, ...patch, seen: (patch.seen ?? this.me.seen).slice(0, PRESENCE_LIMITS.maxSeen) }
    const { updatedAt: _at, ...content } = this.me
    const key = JSON.stringify(content)
    const now = this.now()
    if (this.published && this.published.content === key && now - this.published.at < PRESENCE_LIMITS.keepaliveMs) return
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
    const { updatedAt: _at, ...content } = this.me
    this.published = { content: JSON.stringify(content), at: this.me.updatedAt }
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
