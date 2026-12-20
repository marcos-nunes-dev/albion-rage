import { describe, expect, it } from 'vitest'
import { buildBattleMounts } from '../scripts/battle-mounts'
import { createGameData } from '../src/index'

// Cut from items.xml: a battle mount (its sprint is every mount's) and an ordinary one (its jump is riding).
const ITEMS = `<items>
  <mount uniquename="UNIQUE_MOUNT_TOWER_CHARIOT_SILVER" shopcategory="mounts" shopsubcategory1="battle_mount" tier="6">
    <craftingrequirements silver="0" time="0" />
    <mountspelllist>
      <mountspell uniquename="MOUNTSPELL_CHARIOT_CONSTANTBUFF" spellslot="mainhand1" />
      <mountspell uniquename="MOUNTSPELL_CHARIOT_BARREL_DEPLOY" spellslot="mainhand2" />
      <mountspell uniquename="MOUNTSPELL_CHARIOT_DEFENSESTATION" spellslot="offhandormainhand3" />
      <mountspell uniquename="MOUNTSPELL_SPRINT_RHINO_T6" spellslot="shoes" />
    </mountspelllist>
  </mount>
  <mount uniquename="T5_MOUNT_GIANTSTAG" shopcategory="mounts" shopsubcategory1="raremounts" tier="5">
    <mountspelllist>
      <mountspell uniquename="MOUNTSPELL_GIANTSTAG_LEAP" spellslot="mainhand1" />
    </mountspelllist>
  </mount>
</items>`

describe('battle mounts', () => {
  it('the battle mounts and their work, the sprint and the ordinary mounts left out', () => {
    expect(buildBattleMounts(ITEMS)).toEqual({
      UNIQUE_MOUNT_TOWER_CHARIOT_SILVER: [
        'MOUNTSPELL_CHARIOT_CONSTANTBUFF',
        'MOUNTSPELL_CHARIOT_BARREL_DEPLOY',
        'MOUNTSPELL_CHARIOT_DEFENSESTATION',
      ],
    })
  })

  it('a spell names the battle mounts it is the work of; a channel’s second index too; any other: none', () => {
    const gd = createGameData({
      codes: { events: {}, operations: {} },
      spells: {},
      items: {},
      weaponSpells: {},
      spellEffects: {},
      itemSpells: {},
      battleMounts: buildBattleMounts(ITEMS),
      meta: { version: 'test' } as never,
    })
    expect(gd.battleMountsOf('MOUNTSPELL_CHARIOT_DEFENSESTATION#CHANNEL')).toEqual(['UNIQUE_MOUNT_TOWER_CHARIOT_SILVER'])
    expect(gd.battleMountsOf('MOUNTSPELL_GIANTSTAG_LEAP')).toEqual([])
    expect(gd.battleMountsOf('MOUNTSPELL_SPRINT_RHINO_T6')).toEqual([])
  })
})
