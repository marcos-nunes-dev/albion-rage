// Supabase Realtime presence as the session transport. Needs only the project URL and the public
// (anon) key: presence channels keep no table, so there is nothing to migrate.

import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js'
import type { RecorderPresence } from './model'
import type { PresenceChannel, SessionTransport } from './transport'

export interface SupabaseConfig {
  url: string
  anonKey: string
}

export class SupabaseTransport implements SessionTransport {
  private readonly client: SupabaseClient

  constructor(config: SupabaseConfig) {
    this.client = createClient(config.url, config.anonKey, { auth: { persistSession: false } })
  }

  join(name: string, clientId: string, onSync: (presences: RecorderPresence[]) => void): PresenceChannel {
    const channel: RealtimeChannel = this.client.channel(name, { config: { presence: { key: clientId } } })
    let pending: RecorderPresence | null = null
    let subscribed = false
    channel.on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState<RecorderPresence>()
      // One entry per key; a client reconnecting may briefly have two: keep the newest.
      const list = Object.values(state).flatMap((entries) => {
        const newest = [...entries].sort((a, b) => b.updatedAt - a.updatedAt)[0]
        return newest ? [newest] : []
      })
      onSync(list)
    })
    channel.subscribe((status) => {
      if (status !== 'SUBSCRIBED') return
      subscribed = true
      if (pending) void channel.track(pending)
    })
    return {
      track: async (me) => {
        pending = me
        if (subscribed) await channel.track(me)
      },
      leave: async () => {
        await channel.untrack()
        await this.client.removeChannel(channel)
      },
    }
  }
}
