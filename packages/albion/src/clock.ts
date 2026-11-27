// Relates a recorder's capture clock (ts) to the game server clock (tick).
// Merging across recorders only needs ticks (identical for everyone on the instance); the offset is
// used to give a tick to events that do not carry one and to show wall-clock times.

import type { AlbionEvent } from './events'

export interface ClockEstimate {
  /** Median of (ts - tick); null when no event carried a tick. */
  offset: number | null
  samples: number
  /** Median absolute deviation of the samples (ms): network jitter of this recorder. */
  jitter: number | null
}

export function estimateClock(events: AlbionEvent[]): ClockEstimate {
  const samples = events.filter((e) => e.tick != null).map((e) => e.ts - (e.tick as number))
  if (!samples.length) return { offset: null, samples: 0, jitter: null }
  const offset = median(samples)
  return { offset, samples: samples.length, jitter: median(samples.map((s) => Math.abs(s - offset))) }
}

/** Gives every event a tick: the one it carries, or `ts - offset` (flagged as estimated). */
export function assignTicks(events: AlbionEvent[], clock: ClockEstimate): AlbionEvent[] {
  if (clock.offset == null) return events
  const offset = clock.offset
  return events.map((e) => (e.tick != null ? e : { ...e, tick: Math.round(e.ts - offset), tickEstimated: true }))
}

export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? (sorted[mid] as number) : ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2
}
