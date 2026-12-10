// What the worker refuses before parsing a recording (its memory is the target): a line longer than any
// real event, a file that inflates past the cap; and the header it keeps only when it has a real shape.

import { gzipSync } from 'node:zlib'
import { type AlbionEvent, serializeSegment } from '@ang/albion'
import { loadGameData, MINI_FIXTURE_DIR } from '@ang/game-data/node'
import { describe, expect, it } from 'vitest'
import { cleanMeta, lineStats, MAX_LINE_BYTES, readSegment } from '../src/analyze'

const gd = loadGameData(MINI_FIXTURE_DIR)
const meta = {
  format: 'ang-segment',
  version: 1,
  recorder: { name: 'Rec', guid: null, objectId: 1 },
  appVersion: '0.9.8',
  gameDataVersion: 't',
  server: 'live01-win-01.dc02.albiononline.com:5056',
  cluster: '4000',
  start: 1000,
  end: 2000,
  clock: { offset: 0, samples: 0, jitter: 0 },
  stats: { messages: 0, events: 0, anomalies: {}, retransmissions: 0, fragmentsDropped: 0, decodeErrors: 0 },
}
const presence = (ts: number, objectId: number): AlbionEvent => ({ ts, tick: ts, type: 'presence', objectId })
const file = (events: AlbionEvent[], m: object = meta) => gzipSync(serializeSegment({ meta: m, events, raw: [] } as never))

describe('reading a recording file', () => {
  it('a real-shaped file is read, with its size', () => {
    const r = readSegment(file([presence(1000, 1), presence(1500, 2)]), gd)
    expect(r?.segment.events).toHaveLength(2)
    expect(r?.bytes).toBeGreaterThan(0)
  })

  it('a line longer than any real event is refused before it is parsed', () => {
    const fat = { ts: 1500, tick: 1500, type: 'party', names: Array.from({ length: 9000 }, (_, i) => `Player${i}`) } as AlbionEvent
    expect(readSegment(file([presence(1000, 1), fat]), gd)).toBeNull()
  })

  it('counts lines and the longest one without decoding', () => {
    expect(lineStats(Buffer.from('ab\ncdef\ng'))).toEqual({ lines: 2, longest: 4 })
    expect(lineStats(Buffer.from(`${'x'.repeat(MAX_LINE_BYTES + 1)}`)).longest).toBe(MAX_LINE_BYTES + 1)
  })

  it('a header with shapes no app writes keeps none of them', () => {
    const m = {
      ...meta,
      server: 'x'.repeat(5000),
      cluster: '<img src=x>',
      recorder: { name: 'Rec<script>', guid: null, objectId: 1 },
      appVersion: 'a'.repeat(200),
      clock: { offset: Number.NaN, samples: 0, jitter: 0 },
    }
    const r = readSegment(file([presence(1000, 1)], m), gd)
    expect(r?.segment.meta).toMatchObject({ server: null, cluster: null, recorder: null, appVersion: '' })
    expect(r?.segment.meta.clock.offset ?? null).toBeNull()
  })

  it('a real header stays as it is', () => {
    const m = structuredClone(meta) as never
    cleanMeta(m)
    expect(m).toEqual(meta)
  })
})
