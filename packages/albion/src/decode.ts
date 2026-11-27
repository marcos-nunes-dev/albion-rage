// Turns raw Photon messages into normalized Albion events.
//
// Parameter layouts marked "confirmed" come from StatisticsAnalysisTool / ao-loot-logger,
// which parse them in production. Cast layouts are NOT publicly documented: they come from
// ./layouts (calibrated on a real capture with `ang discover`).

import type { GameData } from '@ang/game-data'
import type { EventData, OperationRequest, OperationResponse, Parameters, PhotonValue } from '@ang/protocol'
import { CAST_LAYOUTS, type CastLayout, type CastLayouts } from './layouts'

export type Direction = 'event' | 'request' | 'response'

export interface JoinEvent {
  ts: number
  type: 'join'
  objectId: number | null
  name: string
  guild: string
  alliance: string
}

export interface CharacterEvent {
  ts: number
  type: 'character'
  objectId: number | null
  name: string
  guild: string
  alliance: string
  equipment: number[] | null
}

export interface EquipmentEvent {
  ts: number
  type: 'equipment'
  objectId: number | null
  equipment: number[] | null
}

export interface LeaveEvent {
  ts: number
  type: 'leave'
  objectId: number | null
}

export interface HealthEvent {
  ts: number
  type: 'health'
  target: number | null
  /** Negative = damage, positive = heal. */
  change: number
  newHealth: number | null
  effectType: number | null
  effectOrigin: number | null
  causer: number | null
  /** Spell index; <= 0 is an auto attack. */
  spell: number | null
}

export interface PartyEvent {
  ts: number
  type: 'party'
  names: string[]
}

export interface MoveEvent {
  ts: number
  type: 'move'
  objectId: number | null
}

export interface Position {
  param: number
  x: number
  y: number
}

export interface CastEvent {
  ts: number
  type: 'cast'
  name: string
  code: number
  caster: number | null
  spell: number | null
  target: number[] | null
  targetObject: number | null
  positions: Position[]
  params: Parameters
}

export interface RawEvent {
  ts: number
  type: 'event'
  name: string
  code: number
  params: Parameters
}

export interface RawOperation {
  ts: number
  type: 'request' | 'response'
  name: string
  code: number
  params: Parameters
}

export type AlbionEvent =
  | JoinEvent
  | CharacterEvent
  | EquipmentEvent
  | LeaveEvent
  | HealthEvent
  | PartyEvent
  | MoveEvent
  | CastEvent
  | RawEvent
  | RawOperation

const CAST_EVENTS = new Set([
  'CastStart',
  'CastCancel',
  'CastTimeUpdate',
  'CastFinished',
  'CastSpell',
  'CastSpells',
  'CastHit',
  'CastHits',
  'ChannelingEnded',
  'NewSpellEffectArea',
  'UpdateSpellEffectArea',
])

export function albionEventCode(event: EventData): number {
  const code = event.parameters[252]
  if (typeof code === 'number') return code
  // Move events are sent without parameter 252.
  if (event.code === 3) return 3
  return -1
}

export function albionOperationCode(message: OperationRequest | OperationResponse): number {
  const code = message.parameters[253]
  return typeof code === 'number' ? code : -1
}

export type PhotonMessage = EventData | OperationRequest | OperationResponse

/** Returns zero or more normalized events (HealthUpdates and CastHits fan out). */
export function decodeMessage(
  direction: Direction,
  message: PhotonMessage,
  ts: number,
  gd: GameData,
  layouts: CastLayouts = CAST_LAYOUTS,
): AlbionEvent[] {
  if (direction === 'event') {
    const event = message as EventData
    const code = albionEventCode(event)
    if (code < 0) return []
    return decodeEvent(gd.eventName(code), code, event.parameters, ts, layouts)
  }
  const operation = message as OperationRequest | OperationResponse
  const code = albionOperationCode(operation)
  if (code < 0) return []
  const name = gd.operationName(code)
  const p = operation.parameters

  // confirmed: JoinResponse.cs
  if (direction === 'response' && name === 'Join') {
    return [{ ts, type: 'join', objectId: num(p[0]), name: str(p[2]), guild: str(p[58]), alliance: str(p[79]) }]
  }
  return [{ ts, type: direction, name, code, params: p }]
}

function decodeEvent(name: string, code: number, p: Parameters, ts: number, layouts: CastLayouts): AlbionEvent[] {
  switch (name) {
    // confirmed: NewCharacterEvent.cs (+ ao-loot-logger ev-new-character.js)
    case 'NewCharacter':
      return [
        { ts, type: 'character', objectId: num(p[0]), name: str(p[1]), guild: str(p[8]), alliance: str(p[51]), equipment: numbers(p[40]) },
      ]

    case 'CharacterEquipmentChanged':
      return [{ ts, type: 'equipment', objectId: num(p[0]), equipment: numbers(p[2]) }]

    case 'Leave':
      return [{ ts, type: 'leave', objectId: num(p[0]) }]

    // confirmed: HealthUpdateEvent.cs
    case 'HealthUpdate':
      return [
        {
          ts,
          type: 'health',
          target: num(p[0]),
          change: num(p[2]) ?? 0,
          newHealth: num(p[3]),
          effectType: num(p[4]),
          effectOrigin: num(p[5]),
          causer: num(p[6]),
          spell: num(p[7]),
        },
      ]

    // confirmed: HealthUpdatesEvent.cs (parallel arrays)
    case 'HealthUpdates': {
      const target = num(p[0])
      const changes = list(p[2]) ?? []
      return changes.map((change, i) => ({
        ts,
        type: 'health' as const,
        target,
        change: num(change) ?? 0,
        newHealth: num(list(p[3])?.[i]),
        effectType: num(list(p[4])?.[i]),
        effectOrigin: num(list(p[5])?.[i]),
        causer: num(list(p[6])?.[i]),
        spell: num(list(p[7])?.[i]),
      }))
    }

    // confirmed: PartyJoinedEvent.cs / PartyPlayerJoinedEvent.cs
    case 'PartyJoined':
      return [{ ts, type: 'party', names: (list(p[5]) ?? []).filter((n): n is string => typeof n === 'string') }]
    case 'PartyPlayerJoined':
      return [{ ts, type: 'party', names: typeof p[2] === 'string' ? [p[2]] : [] }]

    // calibrated on a real capture: one target, parallel arrays of casters/spells
    case 'CastHits': {
      const target = num(p[0])
      const casters = list(p[1]) ?? []
      const spells = list(p[2]) ?? []
      return casters.map((caster, i) => ({
        ts,
        type: 'cast' as const,
        name: 'CastHit',
        code,
        caster: num(caster),
        spell: num(spells[i]),
        target: null,
        targetObject: target,
        positions: [],
        params: p,
      }))
    }

    case 'Move':
      // Player positions in Move/NewCharacter are XOR-obfuscated with a key that is only
      // delivered inside AES-encrypted traffic, so we only keep "who moved, when".
      return [{ ts, type: 'move', objectId: num(p[0]) }]

    default:
      if (CAST_EVENTS.has(name)) return [decodeCast(name, code, p, ts, layouts[name])]
      return [{ ts, type: 'event', name, code, params: p }]
  }
}

function decodeCast(name: string, code: number, p: Parameters, ts: number, layout: CastLayout | undefined): CastEvent {
  const positions = Object.entries(p)
    .filter(
      (entry): entry is [string, number[]] =>
        Array.isArray(entry[1]) && entry[1].length === 2 && entry[1].every((x) => typeof x === 'number' && !Number.isInteger(x)),
    )
    .map(([k, v]) => ({ param: Number(k), x: v[0] as number, y: v[1] as number }))

  return {
    ts,
    type: 'cast',
    name,
    code,
    caster: num(p[layout?.caster ?? 0]),
    spell: layout?.spell != null ? num(p[layout.spell]) : null,
    target: layout?.targetPosition != null ? numbers(p[layout.targetPosition]) : null,
    targetObject: layout?.targetObject != null ? num(p[layout.targetObject]) : null,
    positions,
    params: p,
  }
}

function num(v: PhotonValue | undefined): number | null {
  if (typeof v === 'number') return v
  if (typeof v === 'bigint') return Number(v)
  if (v == null) return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

function str(v: PhotonValue | undefined): string {
  return typeof v === 'string' ? v : ''
}

function list(v: PhotonValue | undefined): PhotonValue[] | null {
  if (Array.isArray(v)) return v
  if (Buffer.isBuffer(v)) return [...v]
  return null
}

function numbers(v: PhotonValue | undefined): number[] | null {
  const items = list(v)
  return items ? items.map((x) => num(x) ?? 0) : null
}
