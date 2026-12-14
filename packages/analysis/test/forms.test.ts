import { describe, expect, it } from 'vitest'
import { formSpans } from '../src/presence'
import type { Cast } from '../src/world'

const cast = (t: number, name: string) => ({ t, kind: 'spell', spellInfo: { name } }) as unknown as Cast
const gd = { formSeconds: (name: string) => (name === 'SHAPESHIFT_AVALONIAN_EAGLE' ? 20 : null) }

describe("a shapeshifter's form", () => {
  // in the form the human Q, W and E cannot be used: no "pronta e parada" there (the form's spells are its E's)
  it('lasts until the way back, the death or its length', () => {
    const casts = [
      cast(0, 'SHAPESHIFT_AVALONIAN_EAGLE'),
      cast(2_000, 'AVALON_EAGLE_LASER'),
      cast(5_000, 'SHAPESHIFT_HUMAN'),
      cast(10_000, 'SHAPESHIFT_AVALONIAN_EAGLE'),
      cast(40_000, 'SHAPESHIFT_AVALONIAN_EAGLE'),
    ]
    expect(formSpans(casts, gd, [[15_000, 30_000]])).toEqual([
      [0, 5_000],
      [10_000, 15_000],
      [40_000, 60_000],
    ])
  })
  it('no transform, no form', () => {
    expect(formSpans([cast(0, 'SHAPE_Q_DAMAGE_AND_SHIELD')], gd, [])).toEqual([])
  })
})
