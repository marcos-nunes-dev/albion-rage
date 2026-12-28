// A long map recorded in pieces (SegmentBuilderOptions.piece): each piece written once closed, the next
// carrying the map's state. What reads the pieces must see the map whole: the analysis' merge (one
// battle, the same events), the fights list (the same fights, windows not cut at a piece's edge) and the
// parts of a sent fight.

import { CaptureSession, parseSegment, type RecordingSegment, serializeSegment } from '@ang/albion'
import { mergeSegments } from '@ang/analysis'
import { loadGameData, MINI_FIXTURE_DIR } from '@ang/game-data/node'
import { readAlbionUdp } from '@ang/protocol'
import { describe, expect, it } from 'vitest'
import { buildSimFightCaptures } from '../../cli/src/sim/zvz-fight'
import { findFights } from '../src/main/past-fights'
import { sessionParts } from '../src/main/recorder'

const gd = loadGameData(MINI_FIXTURE_DIR)
const [caller] = buildSimFightCaptures(gd)
if (!caller) throw new Error('sim')
const pcap = caller.pcap

function record(piece?: { ms: number; events: number }): RecordingSegment[] {
  const session = new CaptureSession(gd, { keepRaw: false, segments: piece ? { piece } : {} })
  for (const udp of readAlbionUdp(pcap)) session.handleDatagram(udp)
  return session.finish()
}

const whole = record()
const map = whole.at(-1) as RecordingSegment
const pieces = record({ ms: 30 * 60_000, events: Math.ceil(map.events.length / 4) })
const ownOf = (s: RecordingSegment) => s.events.filter((e) => s.meta.pieceStart == null || e.ts >= s.meta.pieceStart)

describe('a long map closed in pieces', () => {
  it('splits the map, each later piece carrying the state and its own start', () => {
    const mine = pieces.slice(whole.length - 1)
    expect(mine.length).toBeGreaterThanOrEqual(4)
    expect(mine[0]?.meta.pieceStart).toBeUndefined()
    for (const p of mine.slice(1)) {
      expect(p.meta.pieceStart).toBeGreaterThan(p.meta.start)
      expect(p.meta.cluster).toBe(map.meta.cluster)
      expect(p.meta.server).toBe(map.meta.server)
      // the recorder's own join and who the players are come along
      expect(p.events.some((e) => e.type === 'join' && e.ts < (p.meta.pieceStart as number))).toBe(true)
      expect(p.events.some((e) => e.type === 'character' && e.ts < (p.meta.pieceStart as number))).toBe(true)
      // a file like any other: read back whole
      expect(parseSegment(serializeSegment(p), gd).segment.events).toHaveLength(p.events.length)
    }
    // every event once, in one piece of its own
    expect(mine.reduce((n, p) => n + ownOf(p).length, 0)).toBe(map.events.length)
  })

  it('merges back into the same battle, with the same events', () => {
    const one = mergeSegments([map])
    const many = mergeSegments(pieces.slice(whole.length - 1))
    expect(many).toHaveLength(1)
    expect(many[0]?.recorders).toHaveLength(1)
    expect(many[0]?.stats.mergedEvents).toBe(one[0]?.stats.mergedEvents)
    // the stay starts at its first happening (Battle.start skips the state each piece carries): an estimated tick,
    // which each piece's own clock may put a few ms apart
    expect(Math.abs((many[0]?.start ?? 0) - (one[0]?.start ?? 0))).toBeLessThanOrEqual(5)
    expect(many[0]?.end).toBe(one[0]?.end)
  })

  it('lists the same fights, their windows not cut at a piece edge, and sends the same events', () => {
    const before = findFights(whole)
    const after = findFights(pieces)
    expect(after.map((f) => [f.from, f.to, f.deaths])).toEqual(before.map((f) => [f.from, f.to, f.deaths]))
    const [fight] = after
    if (!fight) throw new Error('no fight')
    // the parts of the pieces in the fight's window hold every event of the whole map's parts
    const window = { from: fight.from, to: fight.to }
    // each piece estimates its own clock: an estimated tick may differ by a few ms, the event is the same
    const key = ({ tick: _t, tickEstimated: _e, ...e }: RecordingSegment['events'][number]) => JSON.stringify(e)
    const events = (segments: RecordingSegment[]) =>
      new Set(segments.flatMap((s) => sessionParts(s, window).flatMap(([, p]) => p.events.map(key))))
    const fromWhole = events([map])
    const fromPieces = events(pieces.slice(whole.length - 1))
    expect([...fromWhole].filter((e) => !fromPieces.has(e))).toEqual([])
  })
})

describe('a day AFK on one map', () => {
  it('never writes a piece longer than a recording may be (the state carried is moved forward)', async () => {
    const { SegmentBuilder, segmentMeta, toJson } = await import('@ang/albion')
    const b = new SegmentBuilder(gd, 'test', { keepRaw: false, piece: { ms: 30 * 60_000, events: 1e9 } })
    const t0 = Date.UTC(2026, 11, 10, 8)
    const at = (ts: number, e: object) => ({ ts, ...e }) as Parameters<typeof b.addLocal>[0]
    b.addLocal(at(t0, { type: 'cluster', cluster: '0000' }))
    b.addLocal(at(t0 + 1, { type: 'join', objectId: 1, guid: null, name: 'Rec', guild: '', alliance: '', cluster: '0000' }))
    for (let t = t0 + 60_000; t < t0 + 8 * 3600_000; t += 10 * 60_000) b.addLocal(at(t, { type: 'signal', key: 'F1', kind: 'attack' }))
    const out = [...b.drain(), ...b.finish({ retransmissions: 0, fragmentsDropped: 0, decodeErrors: 0 })]
    expect(out.length).toBeGreaterThanOrEqual(15)
    for (const s of out) {
      expect(() => segmentMeta(toJson({ meta: s.meta }))).not.toThrow()
      expect(s.events.filter((e) => e.type === 'join')).toHaveLength(1)
    }
  })
})
