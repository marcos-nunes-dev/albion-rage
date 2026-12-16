import { describe, expect, it } from 'vitest'
import { buildPlayerCc, buildSpellEffects } from '../scripts/spell-effects'
import { createGameData } from '../src/index'

// Cut from spells.xml: a spell's CC on players and on mobs side by side, in the spell itself (Sacred Ground: longer on
// players) or in the spells it applies (the Arcane Orb's silence: 1,68 s on players, 3,36 s on mobs).
const SPELLS = `<spells>
  <activespell uniquename="ARCANEORB2_EFFECT" target="enemy">
    <applyspell spell="ARCANEORB2_SILENCE_PLAYERS" target="enemy">
      <IfTargetType type="player"/>
    </applyspell>
    <applyspell spell="ARCANEORB2_SILENCE_MOBS" target="enemy">
      <IfTargetType type="mob"/>
    </applyspell>
  </activespell>
  <activespell uniquename="ARCANEORB2_SILENCE_PLAYERS" target="enemy"><silence target="enemy" time="1.68"/></activespell>
  <activespell uniquename="ARCANEORB2_SILENCE_MOBS" target="enemy"><silence target="enemy" time="3.36"/></activespell>
  <activespell uniquename="SACRED_GROUND_EFFECT" target="enemy">
    <silence target="enemy" time="5"><IfTargetType type="player"/></silence>
    <silence target="enemy" time="3"><IfTargetType type="mob"/></silence>
  </activespell>
  <activespell uniquename="STUN_ONLY" target="enemy"><stun target="enemy" time="2"/></activespell>
</spells>`

describe('CC on players', () => {
  it('leaves out the CC put only on mobs, and lists only the spells where it differs', () => {
    expect(buildSpellEffects(SPELLS).ARCANEORB2_EFFECT?.cc).toEqual([
      ['silence', 1.68],
      ['silence', 3.36],
    ])
    expect(buildPlayerCc(SPELLS)).toEqual({ ARCANEORB2_EFFECT: [['silence', 1.68]], SACRED_GROUND_EFFECT: [['silence', 5]] })
  })

  it("replaces spellEffects' CC, never the version's data", () => {
    const gd = createGameData({
      codes: { events: {}, operations: {} },
      spells: {},
      items: {},
      weaponSpells: {},
      spellEffects: buildSpellEffects(SPELLS),
      itemSpells: {},
      playerCc: buildPlayerCc(SPELLS),
      meta: { version: 'test' } as never,
    })
    expect(gd.spellEffects('ARCANEORB2_EFFECT').cc).toEqual([['silence', 1.68]])
    expect(gd.spellEffects('STUN_ONLY').cc).toEqual([['stun', 2]])
  })
})
