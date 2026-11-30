import type { AlbionEvent, RecordingSegment } from '@ang/albion'
import { createGameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import { buildWorld, mergeSegments, parseComp } from '../src'

const gd = createGameData({
  codes: { events: {}, operations: {} },
  spells: { 10: ['FROST_ULTIMATE', 0, ''] },
  items: {},
  weaponSpells: {},
  spellEffects: {},
  itemSpells: {},
  meta: { version: 'test' } as never,
})
const comp = parseComp({ guilds: ['OURS'], attack: { anchorRole: 'x', roles: [] } })

function battle(events: AlbionEvent[]) {
  const segment: RecordingSegment = {
    meta: {
      format: 'ang-segment',
      version: 1,
      recorder: { name: 'Rec', guid: null, objectId: 1 },
      appVersion: 'test',
      gameDataVersion: 'test',
      server: 'srv',
      cluster: '0309',
      start: 1000,
      end: 9000,
      clock: { offset: 1000, samples: 1, jitter: 0 },
      stats: { messages: 0, events: events.length, anomalies: {}, retransmissions: 0, fragmentsDropped: 0, decodeErrors: 0 },
    },
    events,
    raw: [],
  }
  return mergeSegments([segment])[0] as NonNullable<ReturnType<typeof mergeSegments>[number]>
}

const at = (tick: number) => ({ ts: tick + 1000, tick })
const foe = { ...at(100), type: 'character', objectId: 5, guid: null, name: 'Foe', guild: 'THEM', alliance: '', equipment: [], loadout: [] }
const hitOn = (target: number, tick: number) => ({
  ...at(tick),
  type: 'health',
  target,
  causer: 5,
  change: -300,
  newHealth: 100,
  effectType: 1,
  effectOrigin: 2,
  spell: 10,
})
const died = (victim: number, tick: number, name = 'Ally') => ({
  ...at(tick),
  type: 'death',
  victim,
  victimName: name,
  victimGuild: 'OURS',
  killer: 5,
  killerName: 'Foe',
  killerGuild: 'THEM',
})

describe('players already on screen when the recording started', () => {
  it('are named by their Died: the hits on them before the death count', () => {
    const w = buildWorld(battle([foe, hitOn(2, 500), hitOn(2, 600), died(2, 700)] as AlbionEvent[]), gd, comp)
    const onAlly = w.hits.filter((h) => h.targetEntity?.kind === 'player' && h.targetEntity.player.name === 'Ally')
    expect(onAlly).toHaveLength(2)
    expect(w.players.get('Ally')?.friendly).toBe(true)
  })

  it('an id a NewCharacter gave to someone else before the death is not renamed', () => {
    const other = { ...foe, ...at(200), objectId: 2, name: 'Other', guild: 'OURS' }
    const w = buildWorld(battle([foe, other, hitOn(2, 500), died(2, 700)] as AlbionEvent[]), gd, comp)
    expect(w.hits[0]?.targetEntity?.kind === 'player' && w.hits[0].targetEntity.player.name).toBe('Other')
  })
})
