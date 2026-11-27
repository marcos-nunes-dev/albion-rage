// Manual corrections made after the fight (report page / site): relabel a phase, say it was not a
// drop, or set where the drop should have landed (several points = split drop on purpose).
// They are re-applied on every analysis, so re-analysing with more recordings keeps them.

import { z } from 'zod'
import { type CallerSetup, callerSchema } from './calls'
import type { Phase } from './phases'

export const CORRECTIONS_FORMAT = 'ang-corrections'

const vec2 = z.tuple([z.number(), z.number()])

export const phaseCorrectionSchema = z.object({
  /** BattleSummary.key (server|cluster). */
  battle: z.string(),
  /** PhaseReport.t (server tick of the phase start). */
  t: z.number(),
  kind: z.enum(['attack', 'defense', 'counter', 'trade', 'none']).optional(),
  /** Where the drop should have landed, in world coordinates. */
  references: z.array(vec2).min(1).max(4).optional(),
  note: z.string().max(500).optional(),
})

export const correctionsSchema = z.object({
  format: z.literal(CORRECTIONS_FORMAT),
  version: z.literal(1),
  callers: z.array(callerSchema).default([]),
  phases: z.array(phaseCorrectionSchema).default([]),
})

export type PhaseCorrection = z.infer<typeof phaseCorrectionSchema>
export type Corrections = z.infer<typeof correctionsSchema>

export function parseCorrections(value: unknown): Corrections {
  return correctionsSchema.parse(value)
}

export function emptyCorrections(callers: CallerSetup[] = []): Corrections {
  return { format: CORRECTIONS_FORMAT, version: 1, callers: callers.map((c) => callerSchema.parse(c)), phases: [] }
}

/** Phases are matched by start tick with this tolerance (a new recording may shift the start a bit). */
const MATCH_MS = 1500

export function battleKey(server: string | null, cluster: string | null): string {
  return `${server ?? '?'}|${cluster ?? '?'}`
}

/** Applies the corrections of one battle in place: drops "not a drop" phases, relabels, sets references. */
export function applyCorrections(phases: Phase[], key: string, corrections: PhaseCorrection[]): Phase[] {
  const mine = corrections.filter((c) => c.battle === key)
  if (!mine.length) return phases
  const out: Phase[] = []
  for (const phase of phases) {
    const c = mine.find((x) => Math.abs(x.t - phase.start) <= MATCH_MS)
    if (!c) {
      out.push(phase)
      continue
    }
    if (c.kind === 'none') continue
    if (c.kind && c.kind !== phase.kind) {
      phase.kind = c.kind
      phase.labelSource = 'manual'
    }
    if (c.references) phase.references = c.references
    out.push(phase)
  }
  return out
}
