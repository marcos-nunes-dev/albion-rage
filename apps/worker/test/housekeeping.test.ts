// The housekeeping pass: every step runs even when one fails, and the pass becomes one ops_runs row
// with its counts, the battles it unlisted and its errors (it used to leave no trace at all).

import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { housekeeping } from '../src/housekeeping'

function fakeDb() {
  const rows: Record<string, unknown>[] = []
  const db = { from: () => ({ insert: async (row: Record<string, unknown>) => rows.push(row) }) } as unknown as SupabaseClient
  return { db, rows }
}

describe('housekeeping', () => {
  it('a failing step does not hold back the others; the pass is recorded with its error', async () => {
    const { db, rows } = fakeDb()
    const ran: string[] = []
    const pass = await housekeeping(db, [
      [
        'unlisted',
        async (p) => {
          ran.push('unlisted')
          p.unlisted = ['b1', 'b2']
          return 2
        },
      ],
      [
        'purged',
        async () => {
          ran.push('purged')
          throw new Error('storage down')
        },
      ],
      [
        'closed',
        async () => {
          ran.push('closed')
          return 1
        },
      ],
    ])
    expect(ran).toEqual(['unlisted', 'purged', 'closed'])
    expect(pass.counts).toEqual({ unlisted: 2, closed: 1 })
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      service: 'worker',
      kind: 'housekeeping',
      ok: false,
      detail: { unlisted: ['b1', 'b2'], closed: 1, error: 'purged: storage down' },
    })
  })

  it('a pass that did nothing leaves no row', async () => {
    const { db, rows } = fakeDb()
    await housekeeping(db, [['purged', async () => 0]])
    expect(rows).toHaveLength(0)
  })
})
