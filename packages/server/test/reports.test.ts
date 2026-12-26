import { brotliCompressSync, constants, gzipSync } from 'node:zlib'
import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { compressReport, inflateReportBytes, readReportFile, reportPath, saveReportFile } from '../src/reports'

/** A db whose `reports` bucket holds these files. */
const storage = (files: Record<string, Uint8Array>) =>
  ({
    storage: {
      from: (bucket: string) => ({
        download: async (path: string) => {
          const bytes = bucket === 'reports' ? files[path] : undefined
          return bytes
            ? { data: new Blob([new Uint8Array(bytes)]), error: null }
            : { data: null, error: { status: 404, message: 'Object not found' } }
        },
      }),
    },
  }) as unknown as SupabaseClient

const report = { battles: [{ id: 'b1', players: Array.from({ length: 50 }, (_, i) => ({ name: `p${i}`, damage: i * 1000 })) }] }
const json = Buffer.from(JSON.stringify(report), 'utf8')
const brotli = (b: Buffer) => brotliCompressSync(b, { params: { [constants.BROTLI_PARAM_QUALITY]: 9, [constants.BROTLI_PARAM_LGWIN]: 24 } })

describe('stored report files', () => {
  it('reads old gzip files and new brotli files side by side', async () => {
    const db = storage({ [reportPath('battles', 'old')]: gzipSync(json), [reportPath('battles', 'new')]: brotli(json) })
    expect(await readReportFile(db, 'battles', 'old')).toEqual(report)
    expect(await readReportFile(db, 'battles', 'new')).toEqual(report)
    expect(await readReportFile(db, 'battles', 'missing')).toBeNull()
  })

  it('refuses a file that inflates past the cap, in either format', async () => {
    const bomb = Buffer.alloc(4 * 1024 * 1024, 0x20)
    await expect(inflateReportBytes(gzipSync(bomb), 1024 * 1024)).rejects.toThrow()
    await expect(inflateReportBytes(brotli(bomb), 1024 * 1024)).rejects.toThrow()
    expect((await inflateReportBytes(brotli(bomb), bomb.length)).length).toBe(bomb.length)
  })

  it('refuses bytes that are neither gzip nor brotli', async () => {
    await expect(inflateReportBytes(json)).rejects.toThrow()
  })

  it('writes brotli under the same .json.gz name, as plain bytes, and reads it back', async () => {
    const files: Record<string, Uint8Array> = {}
    const uploads: { path: string; contentType?: string }[] = []
    const db = storage(files) as unknown as { storage: { from: (b: string) => Record<string, unknown> } }
    const from = db.storage.from
    db.storage.from = (bucket: string) => ({
      ...from(bucket),
      upload: async (path: string, bytes: Uint8Array, options: { contentType?: string }) => {
        files[path] = bytes
        uploads.push({ path, contentType: options.contentType })
        return { data: { path }, error: null }
      },
    })
    const size = await saveReportFile(db as unknown as SupabaseClient, 'sessions', 's1', report)
    const stored = files[reportPath('sessions', 's1')] as Uint8Array
    expect(uploads).toEqual([{ path: 'sessions/s1.json.gz', contentType: 'application/octet-stream' }])
    expect(stored.length).toBe(size)
    expect(stored[0] === 0x1f && stored[1] === 0x8b).toBe(false)
    expect(await readReportFile(db as unknown as SupabaseClient, 'sessions', 's1')).toEqual(report)
  })

  it('brotli is smaller than gzip on a report-like JSON', async () => {
    const big = Buffer.from(JSON.stringify({ ...report, more: Array.from({ length: 2000 }, (_, i) => ({ t: i * 33, hp: i % 97 })) }))
    expect((await compressReport(big)).length).toBeLessThan(gzipSync(big).length)
  })
})
