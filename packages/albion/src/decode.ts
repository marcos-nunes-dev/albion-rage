// Turns raw Photon messages into normalized Albion events.
//
// Layout sources (see docs/data-catalog.md): "SA" = StatisticsAnalysisTool parses it in
// production; "real" = verified on our 2026-11-27 capture; "inferred" = plausible, to confirm.
// Every decoded event goes through a validator; failures are counted as anomalies and dropped, so a
// game patch that shifts parameters shows up as an anomaly spike instead of silently wrong data.

import type { GameData } from '@ang/game-data'
import type { EventData, OperationRequest, OperationResponse, Parameters, PhotonValue } from '@ang/protocol'
import type { AlbionEvent, CastEvent, CastKind, PartyEvent, Vec2 } from './events'
import { CAST_LAYOUTS, type CastLayout } from './layouts'
import { validateEvent } from './validate'

export type Direction = 'event' | 'request' | 'response'
export type PhotonMessage = EventData | OperationRequest | OperationResponse

export interface DecodedMessage {
  direction: Direction
  /** Albion event/operation name (from the generated codes). */
  name: string
  code: number
  ts: number
  params: Parameters
  /** Valid normalized events (possibly several, e.g. HealthUpdates). */
  events: AlbionEvent[]
  /** Decoded events dropped by validation (1 when a decodable message produced nothing). */
  invalid: number
}

type Decoder = (p: Parameters, ts: number) => AlbionEvent[]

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

export class AlbionDecoder {
  /** Messages per name that produced at least one event that failed validation. */
  readonly anomalies: Record<string, number> = {}

  constructor(private readonly gd: GameData) {}

  decode(direction: Direction, message: PhotonMessage, ts: number): DecodedMessage | null {
    const code = direction === 'event' ? albionEventCode(message as EventData) : albionOperationCode(message as OperationRequest)
    if (code < 0) return null
    const name = direction === 'event' ? this.gd.eventName(code) : this.gd.operationName(code)
    const params = message.parameters
    const decoder = DECODERS[`${direction}:${name}`]
    if (!decoder) return { direction, name, code, ts, params, events: [], invalid: 0 }

    const events: AlbionEvent[] = []
    let invalid = 0
    for (const event of safeDecode(decoder, params, ts)) {
      if (validateEvent(event, this.gd) === null) events.push(event)
      else invalid++
    }
    if (invalid === 0 && events.length === 0 && !EMPTY_OK.has(name)) invalid = 1
    if (invalid > 0) this.anomalies[name] = (this.anomalies[name] ?? 0) + invalid
    return { direction, name, code, ts, params, events, invalid }
  }
}

/** Messages that legitimately decode to zero events (e.g. an empty HealthUpdates batch). */
const EMPTY_OK = new Set(['HealthUpdates', 'CastHits', 'PartyDisbanded'])

/**
 * Decodes a stored raw message again with today's decoder (segments keep the whitelisted raw messages so
 * a decoder fixed after the recording can be applied to it on the server).
 */
export function redecode(direction: Direction, name: string, params: Parameters, ts: number): AlbionEvent[] {
  const decoder = DECODERS[`${direction}:${name}`]
  return decoder ? safeDecode(decoder, params, ts) : []
}

function safeDecode(decoder: Decoder, params: Parameters, ts: number): AlbionEvent[] {
  try {
    return decoder(params, ts)
  } catch {
    return []
  }
}

const DECODERS: Record<string, Decoder> = {
  // --- identity / context ---
  // SA JoinResponse.cs + real (p8 cluster, p9 position)
  'response:Join': (p, ts) => [
    {
      ts,
      type: 'join',
      objectId: int(p[0]),
      guid: guid(p[1]),
      name: str(p[2]),
      guild: str(p[58]),
      alliance: str(p[79]),
      cluster: optStr(p[8]),
      position: vec2(p[9]),
    },
  ],
  // real
  'response:ChangeCluster': (p, ts) => (typeof p[0] === 'string' ? [{ ts, type: 'cluster', cluster: p[0] }] : []),
  // real
  'response:GetGameServerByCluster': (p, ts) => (typeof p[0] === 'string' ? [{ ts, type: 'gameServer', host: p[0] }] : []),
  // real (p0 tick, ~every 10 s)
  'event:TimeSync': (p, ts) => [{ ts, type: 'timeSync', tick: int(p[0]) }],
  // SA NewCharacterEvent.cs + real (p7 guid, p43 loadout). p18 is the tick of the last state
  // change (can be minutes old), not the current tick.
  'event:NewCharacter': (p, ts) => [
    {
      ts,
      type: 'character',
      objectId: int(p[0]),
      guid: guid(p[7]),
      name: str(p[1]),
      guild: str(p[8]),
      alliance: str(p[51]),
      equipment: ints(p[40]) ?? [],
      loadout: ints(p[43]),
    },
  ],
  // real (p2 equipment, p7 loadout)
  'event:CharacterEquipmentChanged': (p, ts) => [
    { ts, tick: optTick(p[1]), type: 'equipment', objectId: int(p[0]), equipment: ints(p[2]) ?? [], loadout: ints(p[7]) },
  ],
  'event:Leave': (p, ts) => [{ ts, type: 'leave', objectId: int(p[0]) }],
  // SA PartyJoinedEvent.cs: p8 guids, p9 names
  'event:PartyJoined': (p, ts) => [party(ts, 'joined', strings(p[9]), guids(p[8]))],
  // SA PartyPlayerJoinedEvent.cs: p1 guid, p2 name
  'event:PartyPlayerJoined': (p, ts) => [party(ts, 'playerJoined', strings([p[2] ?? null]), guids([p[1] ?? null]))],
  // SA PartyPlayerLeftEvent.cs: p1 guid
  'event:PartyPlayerLeft': (p, ts) => [party(ts, 'playerLeft', [], guids([p[1] ?? null]))],
  'event:PartyDisbanded': (_p, ts) => [party(ts, 'disbanded', [], [])],
  // real: sent for every visible character; the position is not read (only presence)
  'event:Move': (p, ts) => [{ ts, type: 'presence', objectId: int(p[0]) }],
  // SA NewMobEvent.cs + real (p7 position)
  'event:NewMob': (p, ts) => [{ ts, tick: optTick(p[9]), type: 'mob', objectId: int(p[0]), mobType: int(p[1]), position: vec2(p[7]) }],
  // real
  // Real capture (2026-11-29): the same event marks mounting AND dismounting, p7 is true in both; only a
  // mount carries the mount item (p2/p3, with p10 = -1). Dismounts have no p2.
  'event:Mounted': (p, ts) => [{ ts, tick: optTick(p[1]), type: 'mounted', objectId: int(p[0]), mounted: p[2] != null }],

  // --- combat ---
  // SA HealthUpdateEvent.cs + real (p1 tick)
  'event:HealthUpdate': (p, ts) => [
    {
      ts,
      tick: optTick(p[1]),
      type: 'health',
      target: int(p[0]),
      change: num(p[2]),
      newHealth: optNum(p[3]),
      effectType: optInt(p[4]),
      effectOrigin: optInt(p[5]),
      causer: int(p[6]),
      spell: optInt(p[7]) ?? 0,
    },
  ],
  // SA HealthUpdatesEvent.cs (parallel arrays) + real
  'event:HealthUpdates': (p, ts) => {
    const target = int(p[0])
    const changes = list(p[2]) ?? []
    return changes.map((change, i) => ({
      ts,
      tick: optTick(at(p[1], i)),
      type: 'health' as const,
      target,
      change: num(change),
      newHealth: optNum(at(p[3], i)),
      effectType: optInt(at(p[4], i)),
      effectOrigin: optInt(at(p[5], i)),
      causer: int(at(p[6], i)),
      spell: optInt(at(p[7], i)) ?? 0,
    }))
  },
  // real
  'event:RegenerationHealthChanged': (p, ts) => [
    { ts, tick: optTick(p[1]), type: 'hitPoints', objectId: int(p[0]), current: num(p[2]), max: num(p[3]) },
  ],
  // real: p0 attacker, p1 tick, p2 target
  'event:Attack': (p, ts) => [{ ts, tick: optTick(p[1]), type: 'attack', attacker: int(p[0]), target: int(p[2]) }],

  // --- casts (layouts calibrated on a real capture) ---
  'event:CastStart': (p, ts) => [cast(p, ts, 'start', CAST_LAYOUTS.CastStart)],
  'event:CastSpell': (p, ts) => [cast(p, ts, 'spell', CAST_LAYOUTS.CastSpell)],
  'event:CastFinished': (p, ts) => [cast(p, ts, 'finished', CAST_LAYOUTS.CastFinished)],
  'event:CastHit': (p, ts) => [cast(p, ts, 'hit', CAST_LAYOUTS.CastHit)],
  'event:NewSpellEffectArea': (p, ts) => [cast(p, ts, 'area', CAST_LAYOUTS.NewSpellEffectArea)],
  'event:CastCancel': (p, ts) => [cast(p, ts, 'cancel', CAST_LAYOUTS.CastCancel)],
  'event:ChannelingEnded': (p, ts) => [cast(p, ts, 'channelEnd', CAST_LAYOUTS.ChannelingEnded)],
  // real: one target, parallel arrays of casters (p1) / spells (p2); no seq
  'event:CastHits': (p, ts) => {
    const target = int(p[0])
    const casters = list(p[1]) ?? []
    return casters.map((caster, i) => ({
      ts,
      type: 'cast' as const,
      kind: 'hit' as const,
      caster: int(caster),
      spell: optInt(at(p[2], i)),
      seq: null,
      target: null,
      targetObject: target,
    }))
  },
  // real: p0 caster, p1 targets, p2 position, p4 spell, p5 tick. ONE cast with several targets.
  'event:CastSpells': (p, ts) => {
    const targets = ints(p[1]) ?? []
    return [
      {
        ts,
        tick: optTick(p[5]),
        type: 'cast',
        kind: 'spell',
        caster: int(p[0]),
        spell: optInt(p[4]),
        seq: null,
        target: vec2(p[2]),
        targetObject: targets[0] ?? null,
        targetObjects: targets,
      },
    ]
  },
  // real: p0 moved entity, p3 end tick of the movement, p5 [x0, y0, x1, y1], p7 spell, p9 caster
  'event:ForcedMovement': (p, ts) => {
    const path = numbers(p[5])
    if (!path || path.length < 4) return []
    return [
      {
        ts,
        type: 'forcedMovement',
        endTick: optTick(p[3]) ?? null,
        objectId: int(p[0]),
        from: [path[0] as number, path[1] as number],
        to: [path[2] as number, path[3] as number],
        spell: optInt(p[7]),
        caster: optInt(p[9]),
      },
    ]
  },
  // SA ActiveSpellEffectsUpdateEvent.cs + real (p1 = all active effects)
  'event:ActiveSpellEffectsUpdate': (p, ts) => [{ ts, type: 'effects', objectId: int(p[0]), spells: ints(p[1]) ?? [] }],
  // SA KilledPlayerEvent.cs
  'event:KilledPlayer': (p, ts) => [{ ts, type: 'kill', killer: int(p[0]), victim: int(p[1]), victimName: str(p[2]) }],
  // SA DiedEvent.cs
  'event:Died': (p, ts) => [
    {
      ts,
      type: 'death',
      victim: int(p[1]),
      victimName: str(p[2]),
      victimGuild: optStr(p[3]) ?? '',
      killer: optInt(p[9]),
      killerName: optStr(p[10]) ?? '',
      killerGuild: optStr(p[11]) ?? '',
    },
  ],
  // real (2026-12-09 capture: 2,065 of them, 487 from players' bodies): p1 whose (a player's name, or @MOB_…),
  // p2 who took it, p3 silver, p4 item index (none for silver), p5 quantity (silver: the amount)
  'event:OtherGrabbedLoot': (p, ts) => [
    {
      ts,
      type: 'loot',
      looter: str(p[2]),
      from: optStr(p[1]) ?? '',
      item: optInt(p[4]) ?? 0,
      quantity: optInt(p[5]) ?? 1,
      silver: p[3] === true,
    },
  ],
  // real (2026-12-09 capture, one trade): the invitation's p0 inviter object, p1 inviter's name, p6 trade id; the
  // finish's p0 trade id. Sent only to the two in the trade: the recorder's own.
  'event:InvitationPlayerTrade': (p, ts) => [{ ts, type: 'tradeInvite', tradeId: int(p[6]), partner: str(p[1]) }],
  'event:PlayerTradeFinished': (p, ts) => [{ ts, type: 'tradeDone', tradeId: int(p[0]) }],
  // SA KnockedDownEvent.cs
  'event:KnockedDown': (p, ts) => [{ ts, type: 'knockdown', victim: int(p[0]), by: optInt(p[2]), byName: optStr(p[3]) ?? '' }],

  // --- recorder only ---
  // SA MoveOperation.cs + real: p1 position, p3 destination
  'request:Move': (p, ts) => {
    const position = vec2(p[1])
    return position ? [{ ts, type: 'selfMove', position, destination: vec2(p[3]) }] : []
  },
  // real: p1 slot, p4 spell, p5 target object, p6 aim
  // real: p0 slots (bytes), p1 end ticks, p2 start ticks (optional), p3 durations in .NET ticks (optional).
  // Verified: after a cooldown-reduction food the E slot end moved from cast+30 s to cast+26.8 s.
  'event:SpellCooldownUpdate': (p, ts) => {
    const slots = ints(p[0]) ?? []
    const ends = ints(p[1]) ?? []
    return slots.length && slots.length === ends.length ? [{ ts, type: 'cooldown', slots, ends }] : []
  },
  'request:CastStart': (p, ts) => [
    { ts, type: 'selfCast', slot: int(p[1]), spell: int(p[4]), aim: vec2(p[6]), targetObject: optInt(p[5]) },
  ],
}

function cast(p: Parameters, ts: number, kind: CastKind, layout: CastLayout): CastEvent {
  return {
    ts,
    tick: layout.tick != null ? optTick(p[layout.tick]) : undefined,
    type: 'cast',
    kind,
    caster: int(p[layout.caster]),
    spell: layout.spell != null ? optInt(p[layout.spell]) : null,
    seq: layout.seq != null ? (optInt(p[layout.seq]) ?? null) : null,
    target: layout.target != null ? vec2(p[layout.target]) : null,
    targetObject: layout.targetObject != null ? optInt(p[layout.targetObject]) : null,
  }
}

function party(ts: number, kind: PartyEvent['kind'], names: string[], guids: string[]): PartyEvent {
  return { ts, type: 'party', kind, names, guids }
}

// --- value coercion (invalid values become NaN / null and are caught by the validators) ---

function num(v: PhotonValue | undefined): number {
  if (typeof v === 'number') return v
  if (typeof v === 'bigint') return Number(v)
  return Number.NaN
}

function optNum(v: PhotonValue | undefined): number | null {
  return v == null ? null : num(v)
}

function int(v: PhotonValue | undefined): number {
  const n = num(v)
  return Number.isInteger(n) ? n : Number.NaN
}

function optInt(v: PhotonValue | undefined): number | null {
  return v == null ? null : int(v)
}

function str(v: PhotonValue | undefined): string {
  return typeof v === 'string' ? v : ''
}

function optStr(v: PhotonValue | undefined): string | null {
  return typeof v === 'string' ? v : null
}

function list(v: PhotonValue | undefined): PhotonValue[] | null {
  if (Array.isArray(v)) return v
  if (Buffer.isBuffer(v)) return [...v]
  return null
}

function at(v: PhotonValue | undefined, i: number): PhotonValue | undefined {
  return list(v)?.[i]
}

function numbers(v: PhotonValue | undefined): number[] | null {
  const items = list(v)
  return items ? items.map((x) => num(x)) : null
}

function ints(v: PhotonValue | undefined): number[] | null {
  const items = list(v)
  return items ? items.map((x) => int(x)) : null
}

function strings(v: PhotonValue | undefined): string[] {
  return (list(v) ?? []).filter((x): x is string => typeof x === 'string' && x.length > 0)
}

function guid(v: PhotonValue | undefined): string | null {
  return Buffer.isBuffer(v) && v.length === 16 ? v.toString('hex') : null
}

function guids(v: PhotonValue | undefined): string[] {
  return (list(v) ?? []).map((x) => guid(x)).filter((x): x is string => x !== null)
}

function vec2(v: PhotonValue | undefined): Vec2 | null {
  const n = numbers(v)
  return n && n.length >= 2 ? [n[0] as number, n[1] as number] : null
}

/** Ticks are optional on the event (undefined, not null) so `e.tick != null` reads naturally. */
function optTick(v: PhotonValue | undefined): number | undefined {
  return v == null ? undefined : int(v)
}
