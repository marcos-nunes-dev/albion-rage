// Parameter indices of the cast events. Not publicly documented: calibrated on a real capture
// (2026-11-27, Hallowfall vs keeper mobs) with `ang discover` and manual inspection, e.g.
// CastHit.seq (p4) matched CastSpell.seq (p6) for every direct hit. Re-check after game patches.

export interface CastLayout {
  caster: number
  spell?: number
  /** float[2] world position. */
  target?: number
  targetObject?: number
  /** Per-caster cast counter. */
  seq?: number
  /** Server tick (ms). */
  tick?: number
}

export const CAST_LAYOUTS = {
  CastStart: { caster: 0, tick: 1, target: 2, spell: 5, targetObject: 7, seq: 8 },
  CastSpell: { caster: 0, targetObject: 1, target: 2, spell: 3, tick: 4, seq: 6 },
  CastFinished: { caster: 0, targetObject: 1, spell: 2, seq: 4 },
  CastHit: { caster: 1, targetObject: 0, spell: 2, seq: 4 },
  NewSpellEffectArea: { caster: 1, target: 2, spell: 4 },
  CastCancel: { caster: 0 },
  ChannelingEnded: { caster: 0 },
} satisfies Record<string, CastLayout>
