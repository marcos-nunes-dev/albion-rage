import { describe, expect, it } from 'vitest'
import { weaponFor } from '../src/lib/battles'

const guilds = [{ name: 'Clap in Down', alliance: 'CLAP', players: 20, kills: 3, deaths: 2 }]
const weapons = { marcos: 'T8_MAIN_FIRESTAFF@2', marcolino: 'T6_2H_HOLYSTAFF', zed: 'T8_2H_CLAYMORE' }

describe("a searched player's weapon on the list", () => {
  it('the player called exactly that, or the only one whose name has it', () => {
    expect(weaponFor(weapons, guilds, ' Marcos ')).toBe('T8_MAIN_FIRESTAFF@2')
    expect(weaponFor(weapons, guilds, 'zE')).toBe('T8_2H_CLAYMORE')
  })

  it('none when several players match, a guild or alliance matches, or nothing is known', () => {
    expect(weaponFor(weapons, guilds, 'marc')).toBeNull()
    expect(weaponFor({ clapper: 'T8_2H_CLAYMORE' }, guilds, 'clap')).toBeNull()
    expect(weaponFor(weapons, guilds, '')).toBeNull()
    expect(weaponFor(null, guilds, 'zed')).toBeNull()
    expect(weaponFor(weapons, guilds, 'nobody')).toBeNull()
  })
})
