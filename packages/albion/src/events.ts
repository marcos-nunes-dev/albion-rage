// Normalized Albion events. Field sources and confidence are documented in docs/data-catalog.md.
// `ts` = capture time (ms since epoch, recorder clock); `tick` = game server clock (ms), identical
// for every recorder on the same server instance, used to order and deduplicate across recorders.

export type Vec2 = [x: number, y: number]

interface Base {
  ts: number
  tick?: number
  /** True when `tick` was derived from `ts` and the recorder's clock offset (see clock.ts). */
  tickEstimated?: boolean
}

// --- identity, context -------------------------------------------------------------------

export interface JoinEvent extends Base {
  type: 'join'
  objectId: number
  guid: string | null
  name: string
  guild: string
  alliance: string
  cluster: string | null
  position: Vec2 | null
}

export interface CharacterEvent extends Base {
  type: 'character'
  objectId: number
  guid: string | null
  name: string
  guild: string
  alliance: string
  /** 10 item indices: main hand, off hand, head, chest, shoes, bag, cape, mount, potion, food. */
  equipment: number[]
  /** 14 spell indices by slot (0 Q, 1 W, 2 E, 3 armor, 4 head, 5 shoes, 12 potion, 13 food); -1 = empty. */
  loadout: number[] | null
}

export interface EquipmentEvent extends Base {
  type: 'equipment'
  objectId: number
  equipment: number[]
  loadout: number[] | null
}

export interface LeaveEvent extends Base {
  type: 'leave'
  objectId: number
}

export interface ClusterEvent extends Base {
  type: 'cluster'
  cluster: string
}

export interface GameServerEvent extends Base {
  type: 'gameServer'
  host: string
}

export interface TimeSyncEvent extends Base {
  type: 'timeSync'
  tick: number
}

export interface PartyEvent extends Base {
  type: 'party'
  kind: 'joined' | 'playerJoined' | 'playerLeft' | 'disbanded'
  names: string[]
  guids: string[]
}

/** Any visible character moved. Only presence is kept: other players' positions are not read. */
export interface PresenceEvent extends Base {
  type: 'presence'
  objectId: number
}

export interface MobEvent extends Base {
  type: 'mob'
  objectId: number
  mobType: number
  position: Vec2 | null
}

export interface MountedEvent extends Base {
  type: 'mounted'
  objectId: number
  mounted: boolean
}

// --- combat ---------------------------------------------------------------------------------

export interface HealthEvent extends Base {
  type: 'health'
  target: number
  causer: number
  /** Negative = damage, positive = heal. */
  change: number
  newHealth: number | null
  /** 1 physical, 2 magic. */
  effectType: number | null
  /** 0 melee, 1 ranged, 2 spell, 3 area, 4 passive, 5 DoT, 6 reflected, 7 cost, 8 server. */
  effectOrigin: number | null
  /** Spell index; <= 0 is an auto attack. */
  spell: number
}

export interface HitPointsEvent extends Base {
  type: 'hitPoints'
  objectId: number
  current: number
  max: number
}

export interface AttackEvent extends Base {
  type: 'attack'
  attacker: number
  target: number
}

export type CastKind = 'start' | 'spell' | 'finished' | 'hit' | 'area' | 'cancel' | 'channelEnd'

export interface CastEvent extends Base {
  type: 'cast'
  kind: CastKind
  caster: number
  spell: number | null
  /** Per-caster cast counter: links CastStart/CastSpell/CastFinished/CastHit of the same cast. 0 = sub-effect. */
  seq: number | null
  /** World position the spell was aimed at (CastSpell/CastStart/area). */
  target: Vec2 | null
  targetObject: number | null
  /** All target entities of a multi-target cast (CastSpells). */
  targetObjects?: number[]
}

export interface ForcedMovementEvent extends Base {
  type: 'forcedMovement'
  objectId: number
  /** Server tick when the movement ends. */
  endTick: number | null
  from: Vec2
  to: Vec2
  spell: number | null
  caster: number | null
}

export interface EffectsEvent extends Base {
  type: 'effects'
  objectId: number
  /** Spell indices of the buffs/debuffs currently active on the entity. */
  spells: number[]
}

export interface KillEvent extends Base {
  type: 'kill'
  killer: number
  victim: number
  victimName: string
}

export interface DeathEvent extends Base {
  type: 'death'
  victim: number
  victimName: string
  victimGuild: string
  killer: number | null
  killerName: string
  killerGuild: string
}

/**
 * Someone took an item (or silver) from a body or a mob on the ground (OtherGrabbedLoot). The game sends it
 * to everyone around, not only the looter.
 */
export interface LootEvent extends Base {
  type: 'loot'
  /** Who took it (a player's name). */
  looter: string
  /** Whose it was: a player's name, or a mob's text tag (@MOB_…). */
  from: string
  /** Item index; 0 for silver. */
  item: number
  /** How many (silver: the amount, in ten-thousandths of a silver). */
  quantity: number
  silver: boolean
}

/**
 * The recorder's own trades (the game sends a trade only to the two in it). An invitation names who asked;
 * the end says the trade went through. What was traded is not kept (only one real trade seen so far, 2026-12-09:
 * silver amounts without the side that gave them).
 */
export interface TradeInviteEvent extends Base {
  type: 'tradeInvite'
  tradeId: number
  /** Who invited the recorder. */
  partner: string
}

export interface TradeDoneEvent extends Base {
  type: 'tradeDone'
  tradeId: number
}

export interface KnockdownEvent extends Base {
  type: 'knockdown'
  victim: number
  by: number | null
  byName: string
}

// --- recorder only (requests the local client sends) ------------------------------------

export interface SelfMoveEvent extends Base {
  type: 'selfMove'
  position: Vec2
  destination: Vec2 | null
}

/**
 * Recalculated cooldowns of the recorder's own spell slots (sent on spawn and when cooldown reduction
 * changes, NOT on every cast). `ends` = server tick when each slot is ready again.
 */
export interface CooldownEvent extends Base {
  type: 'cooldown'
  slots: number[]
  ends: number[]
}

export interface SelfCastEvent extends Base {
  type: 'selfCast'
  /** 0 Q, 1 W, 2 E, 3 armor, 4 head, 5 shoes, 12 potion, 13 food… */
  slot: number
  spell: number
  aim: Vec2 | null
  targetObject: number | null
}

/**
 * Not from the network: the recorder app saw the caller press the key configured as the drop call
 * (a strong hint of a drop, never proof: the caller may fake it, be silenced, or call by voice only).
 */
export interface SignalEvent extends Base {
  type: 'signal'
  key: string
  /** attack = a drop call (caller, sub-callers); defense = a defense mark (defense callers). Missing = attack. */
  kind?: 'attack' | 'defense'
}

export type AlbionEvent =
  | JoinEvent
  | CharacterEvent
  | EquipmentEvent
  | LeaveEvent
  | ClusterEvent
  | GameServerEvent
  | TimeSyncEvent
  | PartyEvent
  | PresenceEvent
  | MobEvent
  | MountedEvent
  | HealthEvent
  | HitPointsEvent
  | AttackEvent
  | CastEvent
  | ForcedMovementEvent
  | EffectsEvent
  | KillEvent
  | DeathEvent
  | KnockdownEvent
  | LootEvent
  | TradeInviteEvent
  | TradeDoneEvent
  | SelfMoveEvent
  | SelfCastEvent
  | CooldownEvent
  | SignalEvent

export type AlbionEventType = AlbionEvent['type']
