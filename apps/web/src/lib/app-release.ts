// The published app (channel stable): the header's version badge and the download page. Every page
// asked the database for it, the download page twice; it changes a few times a month.

import { shared } from './memo'
import { publicClient } from './supabase'

export type AppRelease = { latest: string; notes: string | null; download_url: string | null; updated_at: string | null }

/** The latest release, read at most once a minute; null when the server is out (tried again next time). */
export const appRelease = shared(60_000, read)

async function read(): Promise<AppRelease | null> {
  try {
    const { data } = await publicClient()
      .from('app_versions')
      .select('latest, notes, download_url, updated_at')
      .eq('channel', 'stable')
      .maybeSingle()
    return data ?? null
  } catch {
    return null
  }
}
