// Turns raw Photon messages into normalized Albion events.
//
// Parameter layouts marked "confirmed" come from StatisticsAnalysisTool / ao-loot-logger,
// which parse them in production. Cast layouts are NOT publicly documented: we keep the raw
// parameters and apply the layout from config/protocol-layouts.json (calibrated on a real
// capture with `npm run discover`).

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

export function albionEventCode(event) {
  const code = event.parameters[252]
  if (typeof code === 'number') return code
  // Move events are sent without parameter 252.
  if (event.code === 3) return 3
  return -1
}

export function albionOperationCode(message) {
  const code = message.parameters[253]
  return typeof code === 'number' ? code : -1
}

/**
 * @param {'event'|'request'|'response'} direction
 * @returns {Array<object>} zero or more normalized events (HealthUpdates fans out).
 */
export function decodeMessage(direction, message, ts, gd, layouts = {}) {
  if (direction === 'event') {
    const code = albionEventCode(message)
    if (code < 0) return []
    return decodeEvent(gd.eventName(code), code, message.parameters, ts, layouts)
  }
  const code = albionOperationCode(message)
  if (code < 0) return []
  const name = gd.operationName(code)
  const p = message.parameters

  // confirmed: JoinResponse.cs
  if (direction === 'response' && name === 'Join') {
    return [{ ts, type: 'join', objectId: num(p[0]), name: p[2], guild: str(p[58]), alliance: str(p[79]) }]
  }
  return [{ ts, type: direction, name, code, params: p }]
}

function decodeEvent(name, code, p, ts, layouts) {
  switch (name) {
    // confirmed: NewCharacterEvent.cs (+ ao-loot-logger ev-new-character.js)
    case 'NewCharacter':
      return [
        {
          ts,
          type: 'character',
          objectId: num(p[0]),
          name: p[1],
          guild: str(p[8]),
          alliance: str(p[51]),
          equipment: arr(p[40]),
        },
      ]

    case 'CharacterEquipmentChanged':
      return [{ ts, type: 'equipment', objectId: num(p[0]), equipment: arr(p[2]) }]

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
      const changes = arr(p[2]) ?? []
      const out = []
      for (let i = 0; i < changes.length; i++) {
        out.push({
          ts,
          type: 'health',
          target,
          change: num(changes[i]) ?? 0,
          newHealth: num(arr(p[3])?.[i]),
          effectType: num(arr(p[4])?.[i]),
          effectOrigin: num(arr(p[5])?.[i]),
          causer: num(arr(p[6])?.[i]),
          spell: num(arr(p[7])?.[i]),
        })
      }
      return out
    }

    // confirmed: PartyJoinedEvent.cs / PartyPlayerJoinedEvent.cs
    case 'PartyJoined':
      return [{ ts, type: 'party', names: arr(p[5]) ?? [] }]
    case 'PartyPlayerJoined':
      return [{ ts, type: 'party', names: [p[2]].filter(Boolean) }]

    // calibrated on a real capture: one target, parallel arrays of casters/spells
    case 'CastHits': {
      const target = num(p[0])
      const casters = arr(p[1]) ?? []
      const spells = arr(p[2]) ?? []
      return casters.map((caster, i) => ({
        ts,
        type: 'cast',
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

function decodeCast(name, code, p, ts, layout) {
  const positions = Object.entries(p)
    .filter(([, v]) => Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === 'number' && !Number.isInteger(x)))
    .map(([k, v]) => ({ param: Number(k), x: v[0], y: v[1] }))

  const caster = num(p[layout?.caster ?? 0])
  const spell = layout?.spell != null ? num(p[layout.spell]) : null
  const target = layout?.targetPosition != null ? arr(p[layout.targetPosition]) : null
  const targetObject = layout?.targetObject != null ? num(p[layout.targetObject]) : null

  return { ts, type: 'cast', name, code, caster, spell, target, targetObject, positions, params: p }
}

function num(v) {
  if (typeof v === 'number') return v
  if (typeof v === 'bigint') return Number(v)
  return v == null ? null : Number.isFinite(Number(v)) ? Number(v) : null
}

function str(v) {
  return typeof v === 'string' ? v : ''
}

function arr(v) {
  if (Array.isArray(v)) return v
  if (Buffer.isBuffer(v)) return [...v]
  return null
}
