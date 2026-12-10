import type { AlbionEvent, DecodedMessage } from '@ang/albion'
import { describe, expect, it } from 'vitest'
import { LiveTracker, PACKET_TIMEOUT_MS } from '../src/main/live'

const msg = (events: AlbionEvent[], invalid = 0): DecodedMessage =>
  ({ direction: 'event', name: 'X', code: 1, ts: 0, params: {}, events, invalid }) as DecodedMessage

const character = (objectId: number, name: string, guild: string, alliance = ''): AlbionEvent =>
  ({ type: 'character', ts: 0, objectId, guid: null, name, guild, alliance, equipment: [], loadout: null }) as AlbionEvent

describe('LiveTracker', () => {
  it('knows who I am and when there is combat', () => {
    const now = 1_000
    const live = new LiveTracker(() => now)
    live.onMessage(
      msg([
        {
          type: 'join',
          ts: 0,
          objectId: 1,
          guid: null,
          name: 'Caller',
          guild: 'SLICED',
          alliance: 'ALLY',
          cluster: '0309',
          position: null,
        },
        character(2, 'Socador', 'SLICED', 'ALLY'),
        character(3, 'Amigo', 'OUTRA', 'ALLY'),
        character(4, 'Inimigo', 'RIVAIS'),
      ]),
    )
    expect(live.identity).toEqual({ name: 'Caller', guild: 'SLICED', alliance: 'ALLY' })
    expect(live.cluster).toBe('0309')

    // damage inside the alliance is not combat; against the enemy it is
    const hit = (causer: number, target: number) =>
      msg([{ type: 'health', ts: 0, target, causer, change: -100, newHealth: 1, effectType: 1, effectOrigin: 0, spell: 0 } as AlbionEvent])
    live.onMessage(hit(2, 3))
    expect(live.lastCombatAt).toBeNull()
    live.onMessage(hit(4, 2))
    expect(live.lastCombatAt).toBe(1_000)
  })

  it('derives the local status', () => {
    let now = 0
    const live = new LiveTracker(() => now)
    expect(live.status({ captureError: true, gameRunning: true })).toBe('noCapture')
    expect(live.status({ captureError: false, gameRunning: false })).toBe('outOfGame')
    expect(live.status({ captureError: false, gameRunning: true })).toBe('noTraffic')
    live.onDatagram()
    expect(live.status({ captureError: false, gameRunning: true })).toBe('recording')
    now += PACKET_TIMEOUT_MS + 1
    expect(live.status({ captureError: false, gameRunning: true })).toBe('noTraffic')
    live.onDatagram()
    for (let i = 0; i < 200; i++) live.onMessage(msg([], i % 2))
    expect(live.status({ captureError: false, gameRunning: true })).toBe('outdated')
    // the rate is of the last 500 messages: 500 good ones later it is back to recording
    expect(live.anomalyRate()).toBe(0.5)
    for (let i = 0; i < 400; i++) live.onMessage(msg([]))
    expect(live.anomalyRate()).toBeCloseTo(50 / 500)
    for (let i = 0; i < 100; i++) live.onMessage(msg([]))
    expect(live.anomalyRate()).toBe(0)
    expect(live.status({ captureError: false, gameRunning: true })).toBe('recording')
  })
})
