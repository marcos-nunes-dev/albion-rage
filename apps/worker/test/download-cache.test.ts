// The download cache after a restart: the files left on disk are indexed again (they used to be
// re-downloaded and never counted against the cache's size).

import { mkdtempSync, writeFileSync } from 'node:fs'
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
    await indexCache(dir)
    expect(cacheUsage()).toEqual({ files: 2, bytes: 15 })
  })
})
