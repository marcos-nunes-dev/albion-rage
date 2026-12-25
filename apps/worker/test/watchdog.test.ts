// A job that holds the worker's only thread (a crafted recording): the watchdog parks it and ends the process.
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/** Runs the stalling fixture on `table` against a server that records every request. */
async function stall(table: 'reports' | 'battles') {
  const seen: { method: string; url: string; body: string }[] = []
  const server = createServer((req, res) => {
    let body = ''
    req.on('data', (c) => {
      body += c
    })
    req.on('end', () => {
      seen.push({ method: req.method as string, url: req.url as string, body })
      res.end()
    })
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const port = (server.address() as AddressInfo).port
  const child = spawn(process.execPath, ['--import', 'tsx', join(__dirname, 'fixtures', 'stall.ts')], {
    env: { ...process.env, ANG_STALL_MS: '1000', STALL_DB: `http://127.0.0.1:${port}`, STALL_TABLE: table },
    stdio: 'ignore',
  })
  const exit = await new Promise<{ code: number | null; signal: string | null }>((r) =>
    child.on('exit', (code, signal) => r({ code, signal })),
  )
  server.close()
  return { exit, seen, patch: seen.find((x) => x.method === 'PATCH') }
}

describe('the watchdog', () => {
  it('parks the job a stalled thread is on, writes the stall and ends the process', async () => {
    const { exit, seen, patch } = await stall('reports')
    expect(exit.code === 0).toBe(false)
    expect(patch).toMatchObject({ url: '/rest/v1/reports?session_id=eq.session-1' })
    const body = JSON.parse(patch?.body ?? '{}')
    expect(body).toMatchObject({ attempts: 3 })
    // reports have no park mark of their own
    expect(body.parked_at).toBeUndefined()
    expect(JSON.parse(seen.find((x) => x.url === '/rest/v1/ops_runs')?.body ?? '{}')).toMatchObject({
      kind: 'stalled',
      ref: 'session-1',
      ok: false,
    })
  }, 30_000)

  it('a battle gets its own park mark: a join never undoes it, 3 failures in passing are not one', async () => {
    const { patch } = await stall('battles')
    expect(patch).toMatchObject({ url: '/rest/v1/battles?id=eq.battle-1' })
    const body = JSON.parse(patch?.body ?? '{}')
    expect(body).toMatchObject({ attempts: 3 })
    expect(typeof body.parked_at).toBe('string')
  }, 30_000)
})
