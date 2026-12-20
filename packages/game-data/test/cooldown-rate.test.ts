import { describe, expect, it } from 'vitest'
import { buildSpellEffects } from '../scripts/spell-effects'

// Cut from spells.xml: the Royal Jacket's banner (an aura of 5 m that keeps +50% cooldown rate on the allies inside
// it for its 7 s) and the Dragon hood's Flare (an area that slows the enemies' cooldowns by 66% for 5 s).
const SPELLS = `<spells>
  <activespell uniquename="ROYAL_BANNER" target="self">
    <aura target="self" spell="ROYAL_BANNER_EFFECT" removeonleave="true" auraradius="5" time="7" maxauratargets="10" />
    <buffovertime target="self" type="magiccooldownreduction" value="0.30" time="7" />
  </activespell>
  <activespell uniquename="ROYAL_BANNER_EFFECT" target="friendother">
    <buffovertime target="friendother" type="magiccooldownreduction" value="0.50" time="7" />
  </activespell>
  <activespell uniquename="FLARE" target="ground">
    <spelleffectarea target="enemy" time="5" visible="true" effect="FLARE_EFFECT" removeonleave="true" />
  </activespell>
  <activespell uniquename="FLARE_EFFECT" target="enemy">
    <buffovertime target="enemy" type="magiccooldownratemodifier" value="-0.66" time="5" />
  </activespell>
</spells>`

describe('cooldown rate changes', () => {
  const effects = buildSpellEffects(SPELLS)
  it("an ally's buff held by an aura: its rate, and the aura that holds it", () => {
    expect(effects.ROYAL_BANNER_EFFECT?.haste).toEqual([[0.5, 7, 'ally']])
    expect(effects.ROYAL_BANNER_EFFECT?.z).toEqual([['ROYAL_BANNER', 7]])
    expect(effects.ROYAL_BANNER?.haste).toEqual([[0.3, 7, 'self']])
  })
  it("an enemy's slow on the cooldowns, held by its area", () => {
    expect(effects.FLARE_EFFECT?.haste).toEqual([[-0.66, 5, 'enemy']])
    expect(effects.FLARE_EFFECT?.z).toEqual([['FLARE', 5]])
  })
})
