// The housekeeping steps that remove things: recordings past their retention, files no row points at, and
// battles no session points at. What they read, what they remove and what they leave alone.

import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { purgeOrphanFiles, purgeRecordings, RETAIN_MS, unlistOrphans } from '../src/battles'
import { fakeDb, filter } from './fake-db'

const S = randomUUID()
const U = randomUUID()
const row = (id: string, path = `${S}/${U}/${id}.ndjson.gz`) => ({ id, storage_path: path, session_id: S, user_id: U })

describe('purgeRecordings', () => {
  it('marks only the rows still past the retention and not purged, then removes their files', async () => {
    const read = [row('r1'), row('r2')]
    const { db, calls } = fakeDb((c) => {
      if (c.table === 'recordings' && c.op === 'select') return { data: read }
      // r2 was uploaded again between the read and the mark: not marked
      if (c.table === 'recordings' && c.op === 'update') return { data: [read[0]] }
    })
    const t0 = Date.now()
    expect(await purgeRecordings(db)).toBe(1)
    const mark = calls.find((c) => c.table === 'recordings' && c.op === 'update')
    expect(filter(mark, 'in', 'id')).toEqual([['r1', 'r2']])
    expect(filter(mark, 'is', 'purged_at')).toEqual([null])
    // the same cutoff as the read, checked again in the update
    const cutoff = filter(mark, 'lt', 'uploaded_at')?.[0] as string
    expect(cutoff).toBe(filter(calls[0], 'lt', 'uploaded_at')?.[0])
    expect(Date.parse(cutoff)).toBeLessThanOrEqual(t0 - RETAIN_MS + 1000)
    const removed = calls.filter((c) => c.kind === 'storage')
    expect(removed.map((c) => c.payload)).toEqual([[read[0]?.storage_path]])
    // marked before the files go
    expect(calls.indexOf(mark as never)).toBeLessThan(calls.indexOf(removed[0] as never))
  })

  it("never removes a file outside the row's own folder", async () => {
    const bad = row('r1', `${randomUUID()}/${U}/x.ndjson.gz`)
    const { db, calls } = fakeDb((c) => (c.kind === 'from' && c.table === 'recordings' ? { data: [bad] } : undefined))
    expect(await purgeRecordings(db)).toBe(1)
    expect(calls.filter((c) => c.kind === 'storage')).toHaveLength(0)
  })

  it('a failed removal unmarks the rows (purged on a later pass) and fails the step', async () => {
    const { db, calls } = fakeDb((c) => {
      if (c.kind === 'from' && c.table === 'recordings') return { data: [row('r1')] }
      if (c.kind === 'storage') return { error: { message: 'storage down' } }
    })
    await expect(purgeRecordings(db)).rejects.toThrow('storage down')
    const updates = calls.filter((c) => c.table === 'recordings' && c.op === 'update').map((c) => c.payload)
    expect(updates.at(-1)).toEqual({ purged_at: null })
  })

  it('nothing past the retention: nothing marked or removed', async () => {
    const { db, calls } = fakeDb(() => ({ data: [] }))
    expect(await purgeRecordings(db)).toBe(0)
    expect(calls).toHaveLength(1)
  })
})

describe('purgeOrphanFiles', () => {
  it('removes the files recording_orphan_files names, never a path that climbs out', async () => {
    const good = `${S}/${U}/a.ndjson.gz`
    const { db, calls } = fakeDb((c) =>
      c.table === 'recording_orphan_files' ? { data: [{ name: good }, { name: `${S}/../x` }, { name: `${S}//x` }] } : undefined,
    )
    expect(await purgeOrphanFiles(db, 10)).toBe(1)
    expect(calls[0]?.payload).toEqual({ p_limit: 10 })
    expect(calls.filter((c) => c.kind === 'storage').map((c) => c.payload)).toEqual([[good]])
  })

  it('a failed read removes nothing', async () => {
    const { db, calls } = fakeDb(() => ({ error: { message: 'down' } }))
    await expect(purgeOrphanFiles(db)).rejects.toThrow('down')
    expect(calls.filter((c) => c.kind === 'storage')).toHaveLength(0)
  })
})

describe('unlistOrphans', () => {
  it('unlists only the listed battles no session points at, page after page', async () => {
    const battles = ['b1', 'b2', 'b3', 'b4', 'b5']
    const linked = new Set(['b1', 'b3', 'b5'])
    let unlisted: string[] = []
    const { db, calls } = fakeDb((c) => {
      if (c.table === 'battles' && c.op === 'select') {
        const [, from, to] = c.filters.find(([n]) => n === 'range') as [string, number, number]
        // the listed ones as the database has them now (the unlisted leave the list)
        return {
          data: battles
            .filter((b) => !unlisted.includes(b))
            .slice(from, to + 1)
            .map((id) => ({ id })),
        }
      }
      if (c.table === 'battle_sessions') {
        const ids = filter(c, 'in', 'battle_id')?.[0] as string[]
        return { data: ids.filter((id) => linked.has(id)).map((battle_id) => ({ battle_id })) }
      }
      if (c.table === 'battles' && c.op === 'update') {
        unlisted = [...unlisted, ...((filter(c, 'in', 'id')?.[0] ?? []) as string[])]
        return {}
      }
    })
    expect(await unlistOrphans(db, 2)).toEqual(['b2', 'b4'])
    expect(unlisted).toEqual(['b2', 'b4'])
    const update = calls.find((c) => c.table === 'battles' && c.op === 'update')
    expect(update?.payload).toEqual({ listed: false })
  })

  it('a failed links read unlists nothing', async () => {
    const { db, calls } = fakeDb((c) => {
      if (c.table === 'battles') return { data: [{ id: 'b1' }] }
      if (c.table === 'battle_sessions') return { error: { message: 'down' } }
    })
    await expect(unlistOrphans(db)).rejects.toThrow('down')
    expect(calls.filter((c) => c.op === 'update')).toHaveLength(0)
  })
})
