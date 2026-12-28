// The app's fights list counts a death no Died told the same way the analysis does (@ang/albion untoldDeaths):
// a recorder that died gets no Died after its own death (2026-12-28 audit), so without it the list showed fewer
// deaths than the site, or none of a fight at all (MIN_DEATHS).

import type { AlbionEvent } from '@ang/albion'
import { describe, expect, it } from 'vitest'
import { DigestBuilder } from '../src/main/digest'

const ev = (e: Record<string, unknown>) => e as unknown as AlbionEvent
const people = [
  ev({ ts: 0, type: 'join', objectId: 1, name: 'Player1', guild: 'Guild1', alliance: '' }),
  ev({ ts: 0, type: 'character', objectId: 2, name: 'Player2', guild: 'Guild1', alliance: '' }),
  ev({ ts: 0, type: 'character', objectId: 3, name: 'Enemy1', guild: 'Guild2', alliance: '' }),
]
const lethal = (ts: number) => ev({ ts, type: 'health', target: 2, causer: 3, change: -400, newHealth: null })
const zeroed = (ts: number) => ev({ ts, type: 'equipment', objectId: 2, equipment: [0, 0, 0, 0], loadout: null })
const deaths = (events: AlbionEvent[]) => {
  const b = new DigestBuilder()
  for (const e of [...people, ...events]) b.add(e)
  return b.result().points.flatMap((p) => (p.death ? [`${p.death.victim}<-${p.death.killer}@${p.t}`] : []))
}

describe('a death no Died told (the recorder had died)', () => {
  it("the lethal hit with the victim's gear zeroed is a death, its causer the killer", () => {
    expect(deaths([lethal(39_510), zeroed(39_575)])).toEqual(['Player2<-Enemy1@39510'])
  })

  it('never twice: a Died near it is the same death; a lethal hit without zeroed gear is none', () => {
    const died = ev({
      ts: 39_600,
      type: 'death',
      victimName: 'Player2',
      killerName: 'Enemy1',
      victimGuild: 'Guild1',
      killerGuild: 'Guild2',
    })
    expect(deaths([lethal(39_510), zeroed(39_575), died])).toEqual(['Player2<-Enemy1@39600'])
    expect(deaths([lethal(39_510)])).toEqual([])
  })
})
