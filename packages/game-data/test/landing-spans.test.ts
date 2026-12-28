import { describe, expect, it } from 'vitest'
import { buildCastDelays, buildLandingSpans } from '../scripts/spell-effects'
import { createGameData } from '../src/index'

// Cut from spells.xml: the Spirit Hunter's E (its cast, a 0,81 s strike, then a 4 s trail on the ground), a quick
// strike, a channel, an area that sets off an area of its own, and a mine left on the map for 30 s.
const SPELLS = `<spells>
  <activespell uniquename="TAINTED_STEEL" target="ground" castingtime="0.3" hitdelay="0">
    <spelleffectarea time="0.81" effect="TAINTED_STEEL_EFFECT" target="enemy"/>
    <spelleffectarea time="4" effect="TAINTED_STEEL_AREA" target="enemy" removeonleave="true"/>
  </activespell>
  <activespell uniquename="TAINTED_STEEL_EFFECT" target="enemy" castingtime="0" hitdelay="0"/>
  <activespell uniquename="TAINTED_STEEL_AREA" target="enemy" castingtime="0" hitdelay="0"/>
  <activespell uniquename="QUICK_SLASH" target="enemy" castingtime="0.2" hitdelay="0.1"/>
  <activespell uniquename="BEAM" target="ground" castingtime="0">
    <channelingspell effectinterval="0.5" effectcount="6"/>
  </activespell>
  <activespell uniquename="SEED" target="ground" castingtime="0.5">
    <spelleffectarea time="1" effect="SEED_BLOOM" target="enemy"/>
  </activespell>
  <activespell uniquename="SEED_BLOOM" target="enemy"><spelleffectarea time="2" effect="SEED_HIT" target="enemy"/></activespell>
  <activespell uniquename="HEAL_ZONE" target="ground"><spelleffectarea time="5" effect="HEAL" target="friendall"/></activespell>
  <activespell uniquename="MINE" target="ground"><spelleffectarea time="30" effect="MINE_HIT" target="enemy"/></activespell>
</spells>`

describe('landing spans', () => {
  const spans = buildLandingSpans(SPELLS)
  it("a skill's cast and its longest area on enemies, through what those set off", () => {
    expect(spans.TAINTED_STEEL).toBe(4.3)
    expect(spans.BEAM).toBe(3)
    // its area's own area starts as the first one ends
    expect(spans.SEED).toBe(3.5)
  })
  it('a short one and an area on allies only are left out; a field left on the map is capped', () => {
    expect(spans.QUICK_SLASH).toBeUndefined()
    expect(spans.HEAL_ZONE).toBeUndefined()
    expect(spans.MINE).toBe(8)
  })
  it('read by spell, a variant by its base; 0 without the data', () => {
    const gd = createGameData({
      codes: { events: {}, operations: {} },
      spells: {},
      items: {},
      weaponSpells: {},
      spellEffects: {},
      itemSpells: {},
      landingSpans: spans,
      meta: { version: 'test' } as never,
    })
    expect(gd.landingSeconds('TAINTED_STEEL#2')).toBe(4.3)
    expect(gd.landingSeconds('QUICK_SLASH')).toBe(0)
  })
})

const MINIMAL = {
  codes: { events: {}, operations: {} },
  spells: {},
  items: {},
  weaponSpells: {},
  spellEffects: {},
  itemSpells: {},
  meta: { version: 'test' } as never,
}

describe('cast delays', () => {
  it("a skill's nominal cast time plus its hit delay, nothing of its areas; none when instant", () => {
    const delays = buildCastDelays(SPELLS)
    expect(delays.TAINTED_STEEL).toBe(0.3)
    expect(delays.QUICK_SLASH).toBe(0.3)
    expect(delays.BEAM).toBeUndefined()
    expect(createGameData({ ...MINIMAL, castDelays: delays }).castDelaySeconds('QUICK_SLASH')).toBe(0.3)
    expect(createGameData(MINIMAL).castDelaySeconds('QUICK_SLASH')).toBe(0)
  })
})
