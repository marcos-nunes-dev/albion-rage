import type { AlbionEvent, RecordingSegment } from '@ang/albion'
import { describe, expect, it } from 'vitest'
import { PART_MS, sessionParts } from '../src/main/recorder'

const MIN = 60_000
const seg = (events: AlbionEvent[]) =>
  ({
    meta: { start: events[0]?.ts ?? 0, end: events.at(-1)?.ts ?? 0, recorder: { name: 'Rec' } },
    events,
    raw: [],
  }) as unknown as RecordingSegment

describe('a sent fight uploaded in parts', () => {
  const join = { ts: 1 * MIN, type: 'join', objectId: 1, name: 'Rec' } as unknown as AlbionEvent
  const who = { ts: 2 * MIN, type: 'character', objectId: 7, name: 'Enemy' } as unknown as AlbionEvent
  const hits = Array.from({ length: 30 }, (_, i) => ({ ts: (3 + i) * MIN, type: 'health', target: 7 }) as unknown as AlbionEvent)
  const segment = seg([join, who, ...hits])

  it('splits by PART_MS from the window start, every event in exactly one part', () => {
    const parts = sessionParts(segment, { from: 0, to: null })
    expect(PART_MS).toBe(10 * MIN)
    expect(parts.map(([k]) => k)).toEqual([0, 1, 2, 3])
    const own = parts.flatMap(([k, p]) => p.events.filter((e) => e.ts >= k * PART_MS))
    expect(own).toEqual(segment.events)
  })

  it('a later part starts with who is still on screen and the recorder itself', () => {
    const [, second] = sessionParts(segment, { from: 0, to: null })[1] as [number, RecordingSegment, number]
    expect(second.events.slice(0, 2).map((e) => e.type)).toEqual(['join', 'character'])
    expect(second.events[2]?.ts).toBe(10 * MIN)
  })

  it('the file starts at the state it carries (the worker rejects events before meta.start); its own start goes to start_at', () => {
    const [, second, ownStart] = sessionParts(segment, { from: 0, to: null })[1] as [number, RecordingSegment, number]
    expect(second.events[0]?.ts).toBe(1 * MIN)
    expect(second.meta.start).toBe(1 * MIN)
    expect(second.events.every((e) => e.ts >= second.meta.start && e.ts <= second.meta.end)).toBe(true)
    expect(ownStart).toBe(10 * MIN)
  })

  it('only inside the window', () => {
    const parts = sessionParts(segment, { from: 15 * MIN, to: 25 * MIN })
    expect(parts.map(([k]) => k)).toEqual([0])
    const own = (parts[0]?.[1].events ?? []).filter((e) => e.type === 'health')
    expect(own.map((e) => e.ts / MIN)).toEqual([15, 16, 17, 18, 19, 20, 21, 22, 23, 24])
    expect(sessionParts(segment, { from: 40 * MIN, to: null })).toEqual([])
  })
})
