import type { RecordingSegment } from '@ang/albion'
import { describe, expect, it } from 'vitest'
import { fillServers } from '../src/analyze'

const seg = (server: string | null, cluster: string | null, start: number, end: number, name = 'Rec') =>
  ({ meta: { server, cluster, start, end, recorder: { name } }, events: [], raw: [] }) as unknown as RecordingSegment

describe('missing game servers', () => {
  it('a part saved mid-map takes the server of the same recorder in the same map', () => {
    const parts = [
      seg('live01-win-23.dc02', '3312', 0, 60_000),
      seg(null, '3312', 300_000, 1_700_000),
      seg('live01-win-17.dc02', '2359', 1_700_000, 1_800_000),
    ]
    fillServers(parts)
    expect(parts[1]?.meta.server).toBe('live01-win-23.dc02')
  })

  it('never from another map, another recorder, or hours away', () => {
    const parts = [
      seg('a', '3312', 0, 60_000, 'Other'),
      seg('b', '2359', 0, 60_000),
      seg('c', '3312', 0, 1000),
      seg(null, '3312', 5 * 3600_000, 6 * 3600_000),
    ]
    fillServers(parts)
    expect(parts[3]?.meta.server).toBeNull()
  })
})
