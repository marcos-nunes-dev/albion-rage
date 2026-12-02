// How presence travels between apps. The production transport is a table on the server (supabase.ts:
// each app writes its row, only those who show the list read it); the in-memory hub runs several
// clients in one process (tests, UI preview).

import type { RecorderPresence } from './model'

export interface PresenceChannel {
  /** Publishes (or replaces) this client's presence on the channel. */
  track(me: RecorderPresence): Promise<void>
  leave(): Promise<void>
  /**
   * Whether this client needs the others' presence (the caller's list, a sub-caller's take-over). A
   * transport may skip reading it otherwise; the in-memory hub always delivers it.
   */
  listen?(on: boolean): void
}

export interface SessionTransport {
  /** Joins a channel; `onSync` receives the full presence list whenever it changes. */
  join(channel: string, clientId: string, onSync: (presences: RecorderPresence[]) => void): PresenceChannel
}

export class MemoryHub implements SessionTransport {
  private readonly channels = new Map<string, { state: Map<string, RecorderPresence>; listeners: Set<(p: RecorderPresence[]) => void> }>()

  join(name: string, clientId: string, onSync: (presences: RecorderPresence[]) => void): PresenceChannel {
    let ch = this.channels.get(name)
    if (!ch) {
      ch = { state: new Map(), listeners: new Set() }
      this.channels.set(name, ch)
    }
    const channel = ch
    channel.listeners.add(onSync)
    const notify = () => {
      const list = [...channel.state.values()]
      for (const l of channel.listeners) l(list)
    }
    queueMicrotask(() => onSync([...channel.state.values()]))
    return {
      track: async (me) => {
        channel.state.set(clientId, structuredClone(me))
        notify()
      },
      leave: async () => {
        channel.listeners.delete(onSync)
        if (channel.state.delete(clientId)) notify()
      },
    }
  }

  /** Simulates an app that died without leaving (its presence stays until it goes stale). */
  freeze(name: string, clientId: string, patch: Partial<RecorderPresence>): void {
    const ch = this.channels.get(name)
    const p = ch?.state.get(clientId)
    if (!ch || !p) return
    ch.state.set(clientId, { ...p, ...patch })
    const list = [...ch.state.values()]
    for (const l of ch.listeners) l(list)
  }
}
