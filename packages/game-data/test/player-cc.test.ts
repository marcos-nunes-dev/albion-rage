import { describe, expect, it } from 'vitest'
import { buildDamageDown, buildPlayerCc, buildSpellEffects } from '../scripts/spell-effects'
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
  <activespell uniquename="SACRED_GROUND" target="ground"><spelleffectarea effect="SACRED_GROUND_EFFECT" removeonleave="true" time="3"/></activespell>
</spells>`

describe('CC on players', () => {
  it('leaves out the CC put only on mobs, and lists only the spells where it differs', () => {
    expect(buildSpellEffects(SPELLS).ARCANEORB2_EFFECT?.cc).toEqual([
      ['silence', 1.68],
      ['silence', 3.36],
    ])
    expect(buildPlayerCc(SPELLS)).toEqual({
      ARCANEORB2_EFFECT: [['silence', 1.68]],
      SACRED_GROUND: [['silence', 5]],
      SACRED_GROUND_EFFECT: [['silence', 5]],
    })
  })

  // 2026-12-21: a Sacred Ground's silence lasts only while standing in it, and the area 3 s (players read silenced 5 s
  // cast right through it): the CC's zone is kept, as a cooldown buff's
  it('keeps the area that holds a CC effect (removeonleave), with its seconds', () => {
    expect(buildSpellEffects(SPELLS).SACRED_GROUND_EFFECT?.z).toEqual([['SACRED_GROUND', 3]])
    expect(buildSpellEffects(SPELLS).STUN_ONLY?.z).toBeUndefined()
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

  // Cut from spells.xml (2026-12-19 review): a Bastion beam's stun only at its 3rd stack, a Battle Spider's cocoon 2 s,
  // 6 s on a battle mount rider or a 5 s silence on a rider of another mount. The hit does not tell which: none of it
  // is the beam's or the cocoon's CC (4,240 beam hits, 31 stuns in a week). The one that lands comes as its own hit.
  const CONDITIONAL = `<spells>
  <activespell uniquename="BEAM_EFFECT" target="enemy">
    <buffovertime target="enemy" type="physicalattackdamagebonus" value="-0.15" time="10" />
    <applyspell spell="BEAM_MAXSTACK" target="enemy">
      <and>
        <IfTargetType type="player"/>
        <IfSpellActive spell="BEAM_EFFECT" atleastcharges="3" casterchargesonly="true" who="EffectTarget"/>
      </and>
    </applyspell>
  </activespell>
  <activespell uniquename="BEAM_MAXSTACK" target="enemy"><stun target="enemy" time="1" /></activespell>
  <activespell uniquename="COCOON_CONDITION" target="enemy">
    <applyspell target="enemy" spell="COCOON_EFFECT">
      <not><IfSpellCategoryActive category="mountbuff" who="EffectTarget"/></not>
    </applyspell>
    <applyspell target="enemy" spell="COCOON_EFFECT2">
      <and>
        <IfSpellCategoryActive category="mountbuff" who="EffectTarget"/>
        <IfTargetItemTypeEquipped slottype="mount" shopsubcategory1="battle_mount"/>
      </and>
    </applyspell>
  </activespell>
  <activespell uniquename="COCOON_EFFECT" target="enemy"><stun target="enemy" time="2"/></activespell>
  <activespell uniquename="COCOON_EFFECT2" target="enemy"><stun target="enemy" time="6"/></activespell>
  <activespell uniquename="PLAYERS_NOT_MOBS" target="enemy">
    <applyspell spell="COCOON_EFFECT" target="enemy"><not><IfTargetType type="mob"/></not></applyspell>
  </activespell>
</spells>`

  it('leaves out the CC put only under a condition the hit does not tell (stacks, what the target rides)', () => {
    const cc = buildPlayerCc(CONDITIONAL)
    expect(cc.BEAM_EFFECT).toEqual([])
    expect(cc.COCOON_CONDITION).toEqual([])
    // the effects themselves keep theirs, and a test the hit tells (not a mob) keeps it
    expect(cc.BEAM_MAXSTACK).toBeUndefined()
    expect(buildSpellEffects(CONDITIONAL).BEAM_MAXSTACK?.cc).toEqual([['stun', 1]])
    expect(cc.PLAYERS_NOT_MOBS).toBeUndefined()
    expect(buildSpellEffects(CONDITIONAL).PLAYERS_NOT_MOBS?.cc).toEqual([['stun', 2]])
  })

  it('reads the damage cuts a spell puts on the enemy it is on', () => {
    expect(buildDamageDown(CONDITIONAL)).toEqual({ BEAM_EFFECT: [0.15, 10] })
  })

  it('knows the longest CC of the skills players bring', () => {
    const gd = createGameData({
      codes: { events: {}, operations: {} },
      spells: {},
      items: {},
      weaponSpells: { BEHEMOTH: ['STICKY_BARREL'] },
      spellEffects: {
        STICKY_BARREL: { t: 'ground' },
        BARREL_EFFECT: { t: 'unit', cc: [['silence', 6.7]] },
        MOB_LONG: { t: 'unit', cc: [['stun', 30]] },
      },
      spellTree: { BARREL_EFFECT: ['STICKY_BARREL'] },
      itemSpells: {},
      meta: { version: 'test' } as never,
    })
    expect(gd.longestPlayerCc(new Set(['stun', 'silence']))).toBe(6.7)
  })

  it('marks a CC no cleanse removes: the spell carrying it is not of category crowdcontrol or debuff (Time Freeze)', () => {
    const xml = `<spells>
  <activespell uniquename="TIME_FREEZE_EFFECT" target="enemy" category="instant"><stun target="enemy" time="2.5"/></activespell>
  <activespell uniquename="MACELEAP_EFFECT" target="all" category="crowdcontrol"><applyspell spell="MACELEAP_STUN" target="enemy"/></activespell>
  <activespell uniquename="MACELEAP_STUN" target="enemy" category="instant"><stun target="enemy" time="1.8"/></activespell>
  <activespell uniquename="SLOW_ROOT" target="enemy" category="debuff"><root target="enemy" time="2"/></activespell>
</spells>`
    const fx = buildSpellEffects(xml)
    expect(fx.TIME_FREEZE_EFFECT?.nc).toBe(true)
    expect(fx.SLOW_ROOT?.nc).toBeUndefined()
    // the stun is the active effect of the instant spell it sits on, not of the crowdcontrol one that applies it
    expect(fx.MACELEAP_EFFECT?.nc).toBe(true)
    const gd = createGameData({
      codes: { events: {}, operations: {} },
      spells: {},
      items: {},
      weaponSpells: {},
      spellEffects: fx,
      itemSpells: {},
      meta: { version: 'test' } as never,
    })
    expect(gd.spellEffects('TIME_FREEZE_EFFECT').cleansable).toBe(false)
    expect(gd.spellEffects('SLOW_ROOT').cleansable).toBe(true)
  })
})
