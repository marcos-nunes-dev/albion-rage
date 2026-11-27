// The caller's drop calls: a strong hint of WHEN a drop was meant to happen, never proof.
// Sources (only for callers recording with the app):
//  - slot: the caller cast the skill in the slot they configured as their "drop skill" (any weapon);
//  - key:  the caller pressed the key they configured (app-side, works even when silenced).
// A call matches our burst when it falls in [burst start - before, burst start + after]. A burst
// with a call needs fewer players to count; a call without a burst is only a "check this" note
// (the caller may fake calls, cancel, or the guild may be out of every recorder's view).

import { z } from 'zod'
import { SLOTS, type SlotName } from './comp'
import type { Battle } from './merge'
import { covered, type World } from './world'

export const callerSchema = z.object({
  /** Character name of the caller. */
  name: z.string().min(1).max(40),
  /** Slot whose cast counts as a drop call (null = key/voice only). */
  dropSlot: z
    .enum(Object.keys(SLOTS) as [SlotName, ...SlotName[]])
    .nullable()
    .default(null),
  /** Key the app listens to as a drop call (null = none). Informational: the app records it as `signal`. */
  dropKey: z.string().max(32).nullable().default(null),
})

export type CallerSetup = z.input<typeof callerSchema>

export type CallSource = 'slot' | 'key'

export interface Call {
  t: number
  by: string
  source: CallSource
}

/** A call this close to the previous one (same caller) is the same call (double press, slot + key). */
const SAME_CALL_MS = 1500
/** Window around our burst start in which a call is considered "the" call of that drop. */
export const CALL_BEFORE_MS = 5000
export const CALL_AFTER_MS = 2000

export function findCalls(battle: Battle, callers: CallerSetup[]): Call[] {
  const setup = new Map(callers.map((c) => [c.name, c]))
  const calls: Call[] = []
  battle.recorders.forEach((r, i) => {
    const caller = setup.get(r.name)
    if (!caller) return
    const slot = caller.dropSlot ? SLOTS[caller.dropSlot] : null
    let last = Number.NEGATIVE_INFINITY
    const own = [...(battle.own.get(i) ?? [])].sort((a, b) => a.t - b.t)
    for (const e of own) {
      const source: CallSource | null =
        e.type === 'signal' ? 'key' : e.type === 'selfCast' && slot != null && e.slot === slot ? 'slot' : null
      if (!source) continue
      if (e.t - last > SAME_CALL_MS) calls.push({ t: e.t, by: r.name, source })
      last = e.t
    }
  })
  return calls.sort((a, b) => a.t - b.t)
}

export function callNear(calls: Call[], start: number): Call | null {
  return calls.find((c) => c.t >= start - CALL_BEFORE_MS && c.t <= start + CALL_AFTER_MS) ?? null
}

/**
 * Pairs each of our bursts (by start time, in order) with at most one call: the one closest to
 * ~1 s before the burst, inside the window. Returns the call per burst start and the unmatched calls.
 */
export function matchCalls(calls: Call[], burstStarts: number[]): { byStart: Map<number, Call>; unmatched: Call[] } {
  const used = new Set<Call>()
  const byStart = new Map<number, Call>()
  for (const start of [...burstStarts].sort((a, b) => a - b)) {
    let best: Call | null = null
    for (const c of calls) {
      if (used.has(c) || c.t < start - CALL_BEFORE_MS || c.t > start + CALL_AFTER_MS) continue
      if (!best || Math.abs(c.t - (start - 1000)) < Math.abs(best.t - (start - 1000))) best = c
    }
    if (best) {
      used.add(best)
      byStart.set(start, best)
    }
  }
  return { byStart, unmatched: calls.filter((c) => !used.has(c)) }
}

/** Allies some recorder could see around t (to tell "nobody dropped" from "nobody was in view"). */
export function alliesInView(world: World, t: number, windowMs: number): number {
  let n = 0
  for (const p of world.players.values()) if (p.friendly && covered(p, t, windowMs)) n++
  return n
}
