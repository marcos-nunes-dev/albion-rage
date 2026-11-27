// Supabase clients for the site: server components / route handlers read the login cookie; every
// query runs as the signed-in player, so the server's policies decide what each guild sees.

import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './env'

export async function serverClient() {
  const store = await cookies()
  return createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) store.set(name, value, options)
        } catch {
          // server components cannot set cookies; the proxy refreshes the session instead
        }
      },
    },
  })
}

export async function currentUser() {
  const db = await serverClient()
  const { data } = await db.auth.getUser()
  return { db, user: data.user }
}
