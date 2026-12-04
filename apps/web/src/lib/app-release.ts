// The published app (channel stable): the header's version badge and the download page. Every page
// asked the database for it, the download page twice; it changes a few times a month.

import { publicClient } from './supabase'

export type AppRelease = { latest: string; notes: string | null; download_url: string | null; updated_at: string | null }

const TTL_MS = 60_000
let kept: { at: number; release: Promise<AppRelease | null> } | null = null

/** The latest release, read at most once a minute; null when the server is out (never cached). */
export function appRelease(): Promise<AppRelease | null> {
  if (kept && Date.now() - kept.at < TTL_MS) return kept.release
  const release = read()
  kept = { at: Date.now(), release }
  // a failed read is tried again on the next request, not a minute later
  release.then((r) => {
    if (r == null && kept?.release === release) kept = null
  })
  return release
}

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
