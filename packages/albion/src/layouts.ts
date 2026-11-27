// Parameter indices of the cast events. Not publicly documented: calibrated on a real capture
// (2026-11-27, Hallowfall vs keeper mobs) with `ang discover` and manual inspection.
// Re-check after game patches.

export interface CastLayout {
  caster: number
  spell?: number
  /** float[2] world position. */
  targetPosition?: number
  targetObject?: number
}

export type CastLayouts = Partial<Record<string, CastLayout>>

export const CAST_LAYOUTS: CastLayouts = {
  CastStart: { caster: 0, targetPosition: 2, spell: 5, targetObject: 7 },
  CastFinished: { caster: 0, targetObject: 1, spell: 2 },
  CastSpell: { caster: 0, targetObject: 1, targetPosition: 2, spell: 3 },
  CastHit: { caster: 1, targetObject: 0, spell: 2 },
  NewSpellEffectArea: { caster: 1, targetPosition: 2, spell: 4 },
}
