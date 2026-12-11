// The download cache after a restart: the files left on disk are indexed again (they used to be
// re-downloaded and never counted against the cache's size).

import { existsSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { cacheUsage, indexCache } from '../src/analyze'

describe('download cache index', () => {
  it('rebuilt from the cache directory, cache files only', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ang-cache-test-'))
    writeFileSync(join(dir, 'a'.repeat(40)), Buffer.alloc(10))
    writeFileSync(join(dir, 'b'.repeat(40)), Buffer.alloc(5))
    writeFileSync(join(dir, 'notes.txt'), 'x')
    // a write a restart cut short: only its temp file, never indexed, removed
    const temp = join(dir, `${'c'.repeat(40)}.123.abc.tmp`)
    writeFileSync(temp, Buffer.alloc(7))
    await indexCache(dir)
    expect(cacheUsage()).toEqual({ files: 2, bytes: 15 })
    expect(existsSync(temp)).toBe(false)
  })
})
