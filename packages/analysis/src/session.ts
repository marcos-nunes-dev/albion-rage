// Builds the fight state from normalized events: who is who (name, guild, weapon, role),
// which side they are on, and the combat log with entities resolved at event time
// (object ids are reused after zone changes, so resolution must happen in order).

import type { AlbionEvent, CastEvent, HealthEvent } from '@ang/albion'
import type { GameData, Item, Spell } from '@ang/game-data'
import { type CompConfig, type Role, roleForWeapon } from './comp'

export const EFFECT_ORIGIN: Record<number, string> = {
  0: 'melee',
  1: 'ranged',
  2: 'spell',
  3: 'area',
  4: 'passive',
  5: 'dot',
  6: 'reflect',
  7: 'cost',
  8: 'server',
}

export interface Player {
  name: string
  guild: string
  alliance: string
  weapon: Item | null
  role: Role | null
  friendly: boolean
  /** Capture timestamps of anything this player did or suffered. */
  activity: number[]
}

export interface Hit extends HealthEvent {
  causerPlayer: Player | null
  targetPlayer: Player | null
  spellInfo: Spell
  origin: string
}

export interface Cast extends CastEvent {
  casterPlayer: Player | null
  spellInfo: Spell | null
}

export interface Session {
  /** Keyed by character name (stable across object ids). */
  players: Map<string, Player>
  hits: Hit[]
  casts: Cast[]
  local: Player | null
  partyNames: Set<string>
}

const AUTO_ATTACK: Spell = { index: 0, name: 'AUTO_ATTACK', recast: 0, category: '' }

export function buildSession(events: AlbionEvent[], gd: GameData, config: CompConfig): Session {
  const entities = new Map<number | null, Player>()
  const players = new Map<string, Player>()
  const partyNames = new Set<string>()
  const hits: Hit[] = []
  const casts: Cast[] = []
  const pendingEquipment = new Map<number | null, number[] | null>()
  let local: Player | null = null

  const player = (name: string): Player => {
    let p = players.get(name)
    if (!p) {
      p = { name, guild: '', alliance: '', weapon: null, role: null, friendly: false, activity: [] }
      players.set(name, p)
    }
    return p
  }

  const setWeapon = (p: Player, equipment: number[] | null | undefined) => {
    const mainHand = equipment?.[0] ?? 0
    const item = mainHand > 0 ? gd.item(mainHand) : null
    if (!item) return
    p.weapon = item
    p.role = roleForWeapon(config, item.base)
  }

  for (const ev of events) {
    switch (ev.type) {
      case 'join': {
        const p = player(ev.name)
        p.guild = ev.guild || p.guild
        p.alliance = ev.alliance || p.alliance
        // The local player's equipment arrives right before the Join response.
        if (pendingEquipment.has(ev.objectId)) setWeapon(p, pendingEquipment.get(ev.objectId))
        entities.set(ev.objectId, p)
        local = p
        break
      }
      case 'character': {
        const p = player(ev.name)
        p.guild = ev.guild
        p.alliance = ev.alliance
        setWeapon(p, ev.equipment)
        entities.set(ev.objectId, p)
        break
      }
      case 'equipment': {
        const p = entities.get(ev.objectId)
        if (p) setWeapon(p, ev.equipment)
        else pendingEquipment.set(ev.objectId, ev.equipment)
        break
      }
      case 'leave':
        entities.delete(ev.objectId)
        break
      case 'party':
        for (const name of ev.names) partyNames.add(name)
        break
      case 'health': {
        const causer = entities.get(ev.causer) ?? null
        const target = entities.get(ev.target) ?? null
        const spellInfo = ev.spell != null && ev.spell > 0 ? gd.spell(ev.spell) : AUTO_ATTACK
        hits.push({ ...ev, causerPlayer: causer, targetPlayer: target, spellInfo, origin: EFFECT_ORIGIN[ev.effectOrigin ?? -1] ?? '?' })
        causer?.activity.push(ev.ts)
        target?.activity.push(ev.ts)
        break
      }
      case 'cast': {
        const caster = entities.get(ev.caster) ?? null
        casts.push({ ...ev, casterPlayer: caster, spellInfo: ev.spell != null ? gd.spell(ev.spell) : null })
        caster?.activity.push(ev.ts)
        break
      }
      case 'move':
        entities.get(ev.objectId)?.activity.push(ev.ts)
        break
      default:
        break
    }
  }

  const friendly = friendlyPredicate(config, local, partyNames)
  for (const p of players.values()) p.friendly = friendly(p)

  return { players, hits, casts, local, partyNames }
}

function friendlyPredicate(config: CompConfig, local: Player | null, partyNames: Set<string>): (p: Player) => boolean {
  const guilds = new Set(config.guilds ?? [])
  const alliances = new Set(config.alliances ?? [])
  if (!guilds.size && !alliances.size && local) {
    if (local.alliance) alliances.add(local.alliance)
    else if (local.guild) guilds.add(local.guild)
  }
  return (p) =>
    p === local || partyNames.has(p.name) || (p.guild !== '' && guilds.has(p.guild)) || (p.alliance !== '' && alliances.has(p.alliance))
}
