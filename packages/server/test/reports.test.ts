import { brotliCompressSync, constants, gzipSync } from 'node:zlib'
import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { inflateReportBytes, readReportFile, reportPath } from '../src/reports'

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
})
