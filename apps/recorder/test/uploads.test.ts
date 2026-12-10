import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { type PendingUpload, readPending, Uploader, writePending } from '../src/main/uploads'

function queued(): { dir: string; file: string } {
  const dir = mkdtempSync(join(tmpdir(), 'up-'))
  const day = join(dir, '2026-12-10')
  mkdirSync(day)
  const file = join(day, 'Rec-2026-12-10T10-00-00.1-0309.sessao-aaaaaaaa-1000.p0.ndjson.gz')
  writeFileSync(file, gzipSync('{"meta":{}}\n{"e":{"type":"join"}}\n'))
  const p: PendingUpload = {
    fileName: 'x',
    character: 'Rec',
    guild: '',
    sessionId: 'aaaaaaaa-0000',
    server: null,
    cluster: '0309',
    start: 0,
    end: 1,
    meta: {},
    savedAt: 10,
    uploadedAt: null,
  }
  writePending(file, p)
  return { dir, file }
}

describe('the upload queue', () => {
  it("keeps the server's whole-or-light answer for the file, never a guess made while offline", async () => {
    const { dir, file } = queued()
    const offline = Object.assign(new Error('sem internet'), { code: 'network' })
    const up = new Uploader(
      dir,
      async () => {
        throw offline
      },
      () => {},
      async () => {
        throw offline
      },
    )
    await up.run()
    expect(readPending(file)?.mode).toBeUndefined()

    const sent: unknown[] = []
    const online = new Uploader(
      dir,
      async (u) => sent.push(u.meta),
      () => {},
      async () => 'light',
    )
    await online.run()
    expect(readPending(file)?.mode).toBe('light')
    expect(sent).toEqual([{ light: true }])
  })
})
