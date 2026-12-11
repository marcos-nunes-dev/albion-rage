import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('../src/lib/battles', () => ({ battle: vi.fn(), resolveBattleId: vi.fn() }))
const reads: string[] = []
let release: () => void = () => {}
vi.mock('../src/lib/stored-reports', () => ({
  battleReport: async (id: string, lado?: string | null) => {
    reads.push(`${id}|${lado ?? ''}`)
    await new Promise<void>((done) => {
      release = done
    })
    return null
  },
}))

const { MultiBusy, multiReport, multiSide } = await import('../src/lib/multi-report')

const row = (id: string, guilds: string[] = [], sides: string[] = []) => ({
  row: {
    id,
    cluster: null,
    startAt: '',
    endAt: '',
    summary: { guilds: guilds.map((name) => ({ name })) } as never,
    confirmed: true,
    version: '1',
    sides: sides.map((key) => ({ key, label: key, accounts: 1, sessions: [], players: [] })),
  },
  ready: true,
})

/** Runs a build to its end (each battle's read released as it comes). */
let released = 0
async function finish(job: Promise<unknown>, battles: number) {
  for (let i = 0; i < battles; i++) {
    await vi.waitFor(() => expect(reads.length).toBeGreaterThan(released))
    released++
    release()
  }
  return job
}

describe('several battles read together: builds', () => {
  it('one at a time, a few a minute per visitor and for the server; the same report waits for the one build', async () => {
    const first = multiReport([row('b1'), row('b2')], null, 'v1')
    // the same battles: the same build, not a new one
    expect(multiReport([row('b1'), row('b2')], null, 'v2')).toBe(first)
    // another set while one is built: busy
    await expect(multiReport([row('b3')], null, 'v2')).rejects.toBeInstanceOf(MultiBusy)
    expect(await finish(first, 2)).toBeNull()
    expect(reads).toEqual(['b2|', 'b1|'])

    // one visitor: their own budget (3 at once), whatever the server has left
    await finish(multiReport([row('c1')], null, 'v1'), 1)
    await finish(multiReport([row('c2')], null, 'v1'), 1)
    await expect(multiReport([row('c3')], null, 'v1')).rejects.toBeInstanceOf(MultiBusy)

    // the server's budget (6 a minute, the first included): busy for everyone, with when to try again
    await finish(multiReport([row('d1')], null, 'v3'), 1)
    await finish(multiReport([row('d2')], null, 'v4'), 1)
    await finish(multiReport([row('d3')], null, 'v5'), 1)
    const busy = await multiReport([row('d4')], null, 'v6').catch((e: unknown) => e)
    expect(busy).toBeInstanceOf(MultiBusy)
    expect((busy as InstanceType<typeof MultiBusy>).retryAfter).toBeGreaterThan(0)
  })

  it('a side asked for counts only when the battles know it: made-up values are no preference', () => {
    const battles = [row('e1', ['Os Brabos', 'Guild2'], ['os-brabos', 'guild2'])]
    expect(multiSide(battles, 'Os Brabos')).toBe('os-brabos')
    expect(multiSide(battles, 'OS-BRABOS  ')).toBe('os-brabos')
    expect(multiSide([row('e2', ['Guild 3'])], 'guild 3')).toBe('guild-3')
    expect(multiSide(battles, 'zzz')).toBeNull()
    expect(multiSide(battles, null)).toBeNull()
  })
})
