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
  /** Whether this app needs the others' presence (see setListening). */
  private listening = false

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
    this.channel.listen?.(this.listening)
    void this.publish()
  }

  /**
   * Only the apps that show the others need them: the caller (the list) and the sub-callers (taking
   * over when the caller drops). The others only publish their own presence.
   */
  setListening(on: boolean): void {
    if (this.listening === on) return
    this.listening = on
    this.channel?.listen?.(on)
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
   * Local facts from the capture; call it every few seconds. Sent when something changed, or as a
   * keepalive (well within staleMs): with dozens of fights of 50-100 recorders, a write every few
   * seconds each adds up. The packet and combat clocks change all the time and are not a change by
   * themselves; a small change (who is on screen, the upload queue) waits PRESENCE_LIMITS.minGapMs,
   * the state, the map and the character go at once.
   */
  async update(patch: Partial<Omit<RecorderPresence, 'clientId' | 'updatedAt'>>): Promise<void> {
    const before = this.me
    this.me = { ...this.me, ...patch, seen: (patch.seen ?? this.me.seen).slice(0, PRESENCE_LIMITS.maxSeen) }
    const key = contentKey(this.me)
    const now = this.now()
    const last = this.published
    if (last) {
      const age = now - last.at
      const urgent = this.me.status !== before.status || this.me.cluster !== before.cluster || this.me.character !== before.character
      if (last.content === key && age < PRESENCE_LIMITS.keepaliveMs) return
      if (last.content !== key && !urgent && age < PRESENCE_LIMITS.minGapMs) return
    }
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
    this.published = { content: contentKey(this.me), at: this.me.updatedAt }
    await this.channel?.track(this.me)
    this.emit()
  }

  private emit(): void {
    const all = this.presences()
    for (const l of this.listeners) l(all)
  }
}

/** What counts as a change of a presence: all of it but the clocks that move with every packet. */
function contentKey(p: RecorderPresence): string {
  const { updatedAt: _at, lastPacketAt: _packet, lastCombatAt: _combat, ...content } = p
  return JSON.stringify(content)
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
