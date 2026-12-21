// A battle's report is built from the instance the most accounts recorded: files that claim the battle's
// time and map but were never in its instance (another moment on the server's clock) cannot take its
// place, and their sessions stay out of the report.

import { type RecordingSegment, recordPcap } from '@ang/albion'
import { loadGameData, MINI_FIXTURE_DIR } from '@ang/game-data/node'
import { describe, expect, it } from 'vitest'
import { buildSimFightCaptures } from '../../cli/src/sim/zvz-fight'
import { corroborated, pickInstance } from '../src/corroboration'

const gd = loadGameData(MINI_FIXTURE_DIR)
const [caller, socador] = buildSimFightCaptures(gd)
const segmentOf = (pcap: Buffer) => recordPcap(pcap, gd).segments[0] as RecordingSegment

/**
 * The same file an hour later on the server's clock, its header's clock offset made up so that its fight
 * reads as the real moment (the times a report shows come from the recorder's offset).
 */
function elsewhere(s: RecordingSegment): RecordingSegment {
  const shift = 3600_000
  const offset = s.meta.clock.offset == null ? null : s.meta.clock.offset - shift
  return {
    ...s,
    meta: { ...s.meta, clock: { ...s.meta.clock, offset } },
    events: s.events.map((e) => (e.tick == null ? e : { ...e, tick: e.tick + shift })),
  }
}

describe('the battle is the instance most accounts recorded', () => {
  if (!caller || !socador) throw new Error('sim')
  const real1 = segmentOf(caller.pcap)
  const real2 = segmentOf(socador.pcap)
  const battle = {
    cluster: real1.meta.cluster,
    start_at: new Date(real1.meta.start).toISOString(),
    end_at: new Date(real1.meta.end).toISOString(),
  }

  it('two accounts in the real instance beat one account elsewhere, and its session stays out', () => {
    const forged = elsewhere(real1)
    const r = corroborated(
      [forged, real1, real2],
      [
        { session_id: 'forged', user_id: 'u3' },
        { session_id: 's1', user_id: 'u1' },
        { session_id: 's2', user_id: 'u2' },
      ],
      battle,
    )
    expect(r.segments).toEqual([real1, real2])
    expect([...r.sessions].sort()).toEqual(['s1', 's2'])
    expect(r.accounts).toBe(2)
  })

  it('one account opening several sessions counts once', () => {
    const f1 = elsewhere(real1)
    const f2 = elsewhere(real2)
    const r = corroborated(
      [f1, f2, real1, real2],
      [
        { session_id: 'forged-a', user_id: 'u3' },
        { session_id: 'forged-b', user_id: 'u3' },
        { session_id: 's1', user_id: 'u1' },
        { session_id: 's2', user_id: 'u2' },
      ],
      battle,
    )
    expect([...r.sessions].sort()).toEqual(['s1', 's2'])
  })
})

// seguranca review of the 2026-12-21 linking: a battle's map is the first file's word
describe("the battle's map never lets fewer accounts win", () => {
  if (!caller || !socador) throw new Error('sim')
  const real1 = segmentOf(caller.pcap)
  const real2 = segmentOf(socador.pcap)
  const relabel = (s: RecordingSegment, cluster: string): RecordingSegment => ({ ...s, meta: { ...s.meta, cluster } })
  it('one account on the map the battle names loses to three accounts on another map', () => {
    const battle = { cluster: 'X', start_at: new Date(real1.meta.start).toISOString(), end_at: new Date(real1.meta.end).toISOString() }
    const onX = relabel(elsewhere(real1), 'X')
    const y = [relabel(real1, 'Y'), relabel(real2, 'Y'), relabel(real1, 'Y')]
    const r = corroborated(
      [onX, ...y],
      [
        { session_id: 'forged', user_id: 'u9' },
        { session_id: 's1', user_id: 'u1' },
        { session_id: 's2', user_id: 'u2' },
        { session_id: 's3', user_id: 'u3' },
      ],
      battle,
    )
    expect([...r.sessions].sort()).toEqual(['s1', 's2', 's3'])
  })
})

describe('pickInstance', () => {
  it('distinct accounts first, overlap only breaks ties', () => {
    const instances = [['a', 'a', 'a'], ['b', 'c'], ['d']]
    expect(
      pickInstance(
        instances,
        (s) => s,
        () => 0,
      ),
    ).toBe(1)
    expect(
      pickInstance(
        [['a'], ['b']],
        (s) => s,
        (g) => (g[0] === 'b' ? 10 : 5),
      ),
    ).toBe(1)
    // same accounts: on the battle's map first, before the overlap
    expect(
      pickInstance(
        [['a'], ['b']],
        (s) => s,
        (g) => (g[0] === 'b' ? 10 : 5),
        (g) => g[0] === 'a',
      ),
    ).toBe(0)
    expect(
      pickInstance(
        [],
        (s: string) => s,
        () => 0,
      ),
    ).toBe(-1)
  })
})
