// Supabase Realtime presence as the session transport. One project serves every guild: the URL and
// the public (anon) key are built into the app. In production channels are private: the signed-in
// player's token goes with every join and the server's policies decide which guild/alliance channels
// they may read and write (see docs/app-e-sessoes.md). Presence keeps no table.

import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js'
import type { RecorderPresence } from './model'
import type { PresenceChannel, SessionTransport } from './transport'

export interface SupabaseConfig {
  url: string
  anonKey: string
  /** Private channels (server-side authorization); needs setAuth() with the player's token. */
  privateChannels?: boolean
}

export class SupabaseTransport implements SessionTransport {
  private readonly client: SupabaseClient

  constructor(private readonly config: SupabaseConfig) {
    this.client = createClient(config.url, config.anonKey, { auth: { persistSession: false } })
  }

  /** The signed-in player's access token, checked by the server on private channels. */
  async setAuth(token: string): Promise<void> {
    await this.client.realtime.setAuth(token)
  }

  join(name: string, clientId: string, onSync: (presences: RecorderPresence[]) => void): PresenceChannel {
    const channel: RealtimeChannel = this.client.channel(name, {
      config: { presence: { key: clientId }, private: this.config.privateChannels ?? false },
    })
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
