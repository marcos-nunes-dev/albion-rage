// The session transport on the server: a table (session_presence) instead of Realtime presence. Realtime
// presence sends every recorder's update to every member (n² messages) and keeps one connection per app,
// and the plans cap both far below dozens of fights of 40-100 recorders. Here each app writes its own
// row (presence_beat) and only the apps that show the list (the caller, the sub-callers) read it every
// few seconds (presence_list). Both functions check that the signed-in player is in the session.

import type { SupabaseClient } from '@supabase/supabase-js'
import type { RecorderPresence } from './model'
import { PRESENCE_LIMITS } from './model'
import type { PresenceChannel, SessionTransport } from './transport'

/** How often a listening app reads the list. */
export const LIST_EVERY_MS = 5_000

export class SupabaseTransport implements SessionTransport {
  constructor(private readonly source: { client: SupabaseClient; listEveryMs?: number }) {}

  join(name: string, clientId: string, onSync: (presences: RecorderPresence[]) => void): PresenceChannel {
    const db = this.source.client
    const sessionId = name.replace(/^ang:session:/, '')
    const every = this.source.listEveryMs ?? LIST_EVERY_MS
    let timer: ReturnType<typeof setInterval> | null = null
    let left = false
    const read = async () => {
      const { data, error } = await db.rpc('presence_list', { p_session: sessionId, p_fresh: `${PRESENCE_LIMITS.staleMs / 1000} seconds` })
      if (!error && !left && Array.isArray(data)) onSync(data as RecorderPresence[])
    }
    return {
      track: async (me) => {
        const { clientId: _id, updatedAt: _at, ...presence } = me
        const { error } = await db.rpc('presence_beat', { p_session: sessionId, p_client: clientId, p_presence: presence })
        if (error) throw new Error(error.message)
      },
      listen: (on) => {
        if (on && !timer && !left) {
          timer = setInterval(() => void read().catch(() => {}), every)
          void read().catch(() => {})
        } else if (!on && timer) {
          clearInterval(timer)
          timer = null
          onSync([])
        }
      },
      leave: async () => {
        left = true
        if (timer) clearInterval(timer)
        timer = null
      },
    }
  }
}
