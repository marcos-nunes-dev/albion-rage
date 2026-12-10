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

const { MultiBusy, multiReport } = await import('../src/lib/multi-report')

const row = (id: string) => ({
  row: { id, cluster: null, startAt: '', endAt: '', summary: {} as never, confirmed: true, version: '1', sides: [] },
  ready: true,
})

describe('several battles read together: builds', () => {
  it('one at a time and a few a minute; the same report asked again waits for the one build', async () => {
    const first = multiReport([row('b1'), row('b2')])
    // the same battles: the same build, not a new one
    expect(multiReport([row('b1'), row('b2')])).toBe(first)
    // another set while one is built: busy
    await expect(multiReport([row('b3')])).rejects.toBeInstanceOf(MultiBusy)
    // each battle's report is read once per build
    for (let i = 0; i < 2; i++) {
      await vi.waitFor(() => expect(reads.length).toBe(i + 1))
      release()
    }
    expect(await first).toBeNull()
    expect(reads).toEqual(['b1|', 'b2|'])

    // past the minute's budget (6, the first included): busy, with when to try again
    for (let i = 0; i < 5; i++) {
      const job = multiReport([row(`c${i}`)])
      await vi.waitFor(() => expect(reads.length).toBe(3 + i))
      release()
      await job
    }
    const busy = await multiReport([row('d1')]).catch((e: unknown) => e)
    expect(busy).toBeInstanceOf(MultiBusy)
    expect((busy as InstanceType<typeof MultiBusy>).retryAfter).toBeGreaterThan(0)
  })
})
