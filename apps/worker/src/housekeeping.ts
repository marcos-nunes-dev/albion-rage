// The worker's housekeeping, once a minute: battles nobody points at leave the list, recordings past their
// retention and files without a row leave the storage, battles of deleted sessions are refreshed, old
// ops_runs rows go, forgotten sessions close. Each step runs even when another fails, and a pass that did
// something or failed is one ops_runs row (kind 'housekeeping'): its counts, the battles it unlisted and
// its errors.

import type { SupabaseClient } from '@supabase/supabase-js'
import { purgeOrphanFiles, purgeRecordings, refreshAfterDeletes, unlistOrphans } from './battles'
import { pruneOpsRuns, record } from './ops'

export interface HousekeepingPass {
  counts: Record<string, number>
  /** Battles taken out of the list (no session points at them), at most 50. */
  unlisted: string[]
  errors: Record<string, string>
}

type Pass = HousekeepingPass & { db: SupabaseClient }
type Step = [name: string, run: (pass: Pass) => Promise<number>]

export const STEPS: Step[] = [
  [
    'unlisted',
    async (pass) => {
      const ids = await unlistOrphans(pass.db)
      pass.unlisted = ids.slice(0, 50)
      return ids.length
    },
  ],
  ['purged', (pass) => purgeRecordings(pass.db)],
  ['orphan_files', (pass) => purgeOrphanFiles(pass.db)],
  ['refreshed', (pass) => refreshAfterDeletes(pass.db)],
  ['pruned', (pass) => pruneOpsRuns(pass.db)],
  [
    'closed',
    async (pass) => {
      // sessions left open (caller crashed or forgot) close after 12 h quiet
      const { data, error } = await pass.db.rpc('close_stale_sessions')
      if (error) throw new Error(error.message)
      return Number(data) || 0
    },
  ],
]

/** One pass of every step; the pass is recorded when it did something or something failed. */
export async function housekeeping(db: SupabaseClient, steps: Step[] = STEPS): Promise<HousekeepingPass> {
  const pass: Pass = { db, counts: {}, unlisted: [], errors: {} }
  for (const [name, run] of steps) {
    try {
      const n = await run(pass)
      if (n) pass.counts[name] = n
    } catch (error) {
      pass.errors[name] = (error as Error).message.slice(0, 300)
    }
  }
  const failed = Object.keys(pass.errors).length > 0
  if (failed || Object.keys(pass.counts).length)
    await record(db, {
      kind: 'housekeeping',
      ok: !failed,
      detail: {
        ...pass.counts,
        ...(pass.unlisted.length ? { unlisted: pass.unlisted } : {}),
        ...(failed
          ? {
              error: Object.entries(pass.errors)
                .map(([k, v]) => `${k}: ${v}`)
                .join(' | '),
            }
          : {}),
      },
    })
  return { counts: pass.counts, unlisted: pass.unlisted, errors: pass.errors }
}
