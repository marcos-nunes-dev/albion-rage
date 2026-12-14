import { describe, expect, it } from 'vitest'
import { buildForms, buildSpellTree } from '../scripts/spell-tree'
import { createGameData } from '../src/index'

// Cut from spells.xml / transformations.xml: the Lightcaller's E turns into the eagle, whose dive and
// laser do the damage; SHAPESHIFT_HUMAN (the way back) ends every form.
const SPELLS = `<spells>
  <activespell uniquename="SHAPESHIFT_AVALONIAN_EAGLE" target="self">
    <transformation target="self" type="AVALONIAN_EAGLE" time="20" />
    <applyspell target="self" spell="PASSIVE_SHAPE_EAGLE_IMMUNITY"/>
  </activespell>
  <activespell uniquename="SHAPESHIFT_HUMAN" target="self">
    <nop target="self"/>
    <endtransformation target="self"/>
  </activespell>
  <activespell uniquename="AVALON_EAGLE_AIR_STRIKE" target="ground">
    <applyspell target="enemies" spell="AVALON_EAGLE_AIR_STRIKE_HIT"/>
  </activespell>
  <activespell uniquename="AVALON_EAGLE_AIR_STRIKE_HIT" target="enemy"/>
  <activespell uniquename="AVALON_EAGLE_LASER" target="enemy"/>
  <passivespell uniquename="PASSIVE_SHAPE_EAGLE"/>
  <passivespell uniquename="PASSIVE_SHAPE_EAGLE_IMMUNITY"/>
</spells>`
const FORMS = `<transformations>
  <transformation uniquename="AVALONIAN_EAGLE" attacktype="magic">
    <spells>
      <spell uniquename="AVALON_EAGLE_LASER" slot="mainhand1" />
      <spell uniquename="AVALON_EAGLE_AIR_STRIKE" slot="mainhand2" />
      <spell uniquename="SHAPESHIFT_HUMAN" slot="offhandormainhand3" />
    </spells>
    <passivespells>
      <passivespell uniquename="PASSIVE_SHAPE_EAGLE" />
    </passivespells>
  </transformation>
</transformations>`

describe('shapeshifter forms', () => {
  it("a transform's form: its length and its spells, not the way back", () => {
    expect(buildForms(SPELLS, FORMS)).toEqual({
      SHAPESHIFT_AVALONIAN_EAGLE: { time: 20, spells: ['AVALON_EAGLE_LASER', 'AVALON_EAGLE_AIR_STRIKE', 'PASSIVE_SHAPE_EAGLE'] },
    })
  })
  it("the tree stays the game's references only: a form spell is no effect of the E", () => {
    const tree = buildSpellTree(SPELLS)
    expect(tree.AVALON_EAGLE_AIR_STRIKE_HIT).toEqual(['AVALON_EAGLE_AIR_STRIKE'])
    expect(tree.AVALON_EAGLE_AIR_STRIKE).toBeUndefined()
  })
  it('the game data answers which transform a form spell is, and how long the form lasts', () => {
    const gd = createGameData({
      codes: { events: {}, operations: {} },
      spells: [],
      items: {},
      weaponSpells: {},
      spellEffects: {},
      itemSpells: {},
      forms: buildForms(SPELLS, FORMS),
      meta: { version: 'test', generatedAt: '', spellCount: 0 },
    })
    expect(gd.formOf('AVALON_EAGLE_AIR_STRIKE')).toBe('SHAPESHIFT_AVALONIAN_EAGLE')
    expect(gd.formOf('SHAPESHIFT_HUMAN')).toBeNull()
    expect(gd.formSeconds('SHAPESHIFT_AVALONIAN_EAGLE')).toBe(20)
    expect(gd.formSeconds('AVALON_EAGLE_LASER')).toBeNull()
  })
})
