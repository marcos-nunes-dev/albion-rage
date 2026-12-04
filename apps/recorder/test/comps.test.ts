// The app sends the automatic comp with every session: read from its comps folder, never a broken one.

import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { AUTO_COMP } from '@ang/analysis'
import { describe, expect, it } from 'vitest'
import { loadAutoComp } from '../src/main/comps'

describe('loadAutoComp', () => {
  it('reads the automatic comp shipped in configs/comps', () => {
    const comp = loadAutoComp(join(import.meta.dirname, '..', '..', '..', 'configs', 'comps'))
    expect(comp?.name).toBe(AUTO_COMP)
    expect(comp?.attack.kiteAnchor).toBe('perma')
  })
  it('null when the folder or the file is missing, or the file is broken', () => {
    expect(loadAutoComp(null)).toBeNull()
    const dir = mkdtempSync(join(tmpdir(), 'comps-'))
    expect(loadAutoComp(dir)).toBeNull()
    writeFileSync(join(dir, 'zvz-generica.json'), '{ broken')
    expect(loadAutoComp(dir)).toBeNull()
  })
})
