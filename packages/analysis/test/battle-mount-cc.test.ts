import { createGameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import { type Burst, joinMountCc, type MajorAction, type Player, parseComp } from '../src'
import { ccOfHit, HOLDS_POSITION_CC } from '../src/control'

// albion-expert, 2026-12-19: the battle mounts' CC (a Juggernaut's Earth Tornado) in the drops and engages
const gd = createGameData({
  codes: { events: {}, operations: {} },
  spells: {},
  items: {},
  weaponSpells: {},
  spellEffects: { MOUNTSPELL_JUGGERNAUT_EARTH_TORNADO_EFFECT: { t: 'self', cc: [['pull', 0]] } },
  itemSpells: {},
  meta: { version: 'test' } as never,
})
const comp = parseComp({ guilds: ['OURS'], attack: { anchorRole: 'x', roles: [] } })

describe("a battle mount's CC", () => {
  it('the Earth Tornado drags for its channel, though the game data lists its pull as 0 s', () => {
    expect(ccOfHit(gd, 'MOUNTSPELL_JUGGERNAUT_EARTH_TORNADO_EFFECT', HOLDS_POSITION_CC)).toEqual({ kind: 'pull', ms: 2400 })
  })

  it('joins the engage it landed in (opening it earlier), never makes one of its own', () => {
    const rider = { name: 'Player1' } as Player
    const tornado = (castT: number): MajorAction => ({
      player: rider,
      side: 'theirs',
      castT,
      effectT: castT + 800,
      spell: 'MOUNTSPELL_JUGGERNAUT_EARTH_TORNADO',
      cast: null,
      targets: new Set([7]),
      engage: false,
    })
    const engage = { side: 'theirs', start: 10_000, end: 12_000, actions: [] } as unknown as Burst
    joinMountCc([engage], [tornado(9_000), tornado(60_000)], comp)
    expect(engage.start).toBe(9_000)
    expect(engage.mountCc?.map((a) => a.castT)).toEqual([9_000])
  })
})
