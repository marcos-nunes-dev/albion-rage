// Shape/range checks for decoded events. Returns a short reason when invalid, null when valid.
// They exist to catch layout drift after game patches (wrong parameter = wrong type/range), and are
// part of the privacy guarantee: an unexpected message that happens to reuse a known code is dropped.

import type { GameData } from '@ang/game-data'
import type { AlbionEvent, Vec2 } from './events'

const MAX_OBJECT_ID = 2 ** 31
/** World coordinates seen so far are within a few hundred meters; be generous. */
const MAX_COORDINATE = 5000
const MAX_HEALTH_CHANGE = 1_000_000
/**
 * A player's name: letters and digits of any alphabet, no space nor symbol (the 2452 names in the recordings of 2026-12
 * are all [A-Za-z0-9]{3,16}). A name with a space could carry a sentence into a report or the AI document.
 */
const NAME = /^[\p{L}\p{N}]{1,40}$/u
/**
 * A guild or alliance name. Real ones (recordings of 2026-12) use letters, digits, spaces, "-" and "_",
 * 25 characters at most; "." and "'" are allowed too. Empty = none.
 */
const GUILD = /^[\p{L}\p{N}_ .'-]{1,40}$/u
/** A mob's text tag (a knockdown or death by a mob). */
const MOB_TAG = /^@\w{1,80}$/

/** A player's name as the game allows it. */
export const isPlayerName = (v: unknown): v is string => typeof v === 'string' && NAME.test(v)
/** A guild or alliance name (empty: none). */
export const isGuildName = (v: unknown): v is string => typeof v === 'string' && (v === '' || GUILD.test(v))

/**
 * Checks an event; a guild or alliance name that no real one could be is cleared (the event stays: the
 * rest of it is still good) so it never reaches a report, a list or a search.
 */
export function validateEvent(e: AlbionEvent, gd: GameData): string | null {
  if (e.tick != null && !isTick(e.tick)) return 'tick'
  switch (e.type) {
    case 'join':
      clearGuilds(e)
      return check(isId(e.objectId), 'objectId') ?? check(isName(e.name), 'name') ?? optVec(e.position)
    case 'character':
      clearGuilds(e)
      return (
        check(isId(e.objectId), 'objectId') ??
        check(isName(e.name), 'name') ??
        check(e.equipment.length === 0 || e.equipment.every((i) => Number.isInteger(i) && i >= 0), 'equipment') ??
        check(e.loadout == null || e.loadout.every((s) => isSpell(s, gd, true)), 'loadout')
      )
    case 'equipment':
      return (
        check(isId(e.objectId), 'objectId') ??
        check(
          e.equipment.every((i) => Number.isInteger(i) && i >= 0),
          'equipment',
        )
      )
    case 'leave':
    case 'presence':
    case 'effects':
      return (
        check(isId(e.objectId), 'objectId') ??
        (e.type === 'effects'
          ? check(
              e.spells.every((s) => isSpell(s, gd, false)),
              'spells',
            )
          : null)
      )
    case 'cluster':
      return check(/^[\w@.-]{1,64}$/.test(e.cluster), 'cluster')
    case 'gameServer':
      return check(/^[\w.-]+(:\d+)?$/.test(e.host), 'host')
    case 'timeSync':
      return check(isTick(e.tick), 'tick')
    case 'party':
      return check(e.names.every(isName), 'names')
    case 'mob':
      return check(isId(e.objectId), 'objectId') ?? check(Number.isInteger(e.mobType) && e.mobType >= 0, 'mobType') ?? optVec(e.position)
    case 'mounted':
      return check(isId(e.objectId), 'objectId')
    case 'health':
      return (
        check(isId(e.target), 'target') ??
        check(isId(e.causer), 'causer') ??
        check(Number.isFinite(e.change) && Math.abs(e.change) < MAX_HEALTH_CHANGE, 'change') ??
        check(isSpell(e.spell, gd, true), 'spell')
      )
    case 'hitPoints':
      return check(isId(e.objectId), 'objectId') ?? check(Number.isFinite(e.current) && Number.isFinite(e.max) && e.max >= 0, 'hp')
    case 'attack':
      return check(isId(e.attacker), 'attacker') ?? check(isId(e.target), 'target')
    case 'cast':
      return (
        check(isId(e.caster), 'caster') ??
        check(e.spell == null || isSpell(e.spell, gd, false), 'spell') ??
        check(e.seq == null || (Number.isInteger(e.seq) && e.seq >= 0), 'seq') ??
        check(e.targetObject == null || isId(e.targetObject), 'targetObject') ??
        optVec(e.target)
      )
    case 'forcedMovement':
      return (
        check(isId(e.objectId), 'objectId') ??
        optVec(e.from) ??
        optVec(e.to) ??
        check(e.spell == null || isSpell(e.spell, gd, true), 'spell')
      )
    case 'kill':
      if (!isName(e.victimName)) e.victimName = ''
      return check(isId(e.killer), 'killer') ?? check(isId(e.victim), 'victim')
    case 'death':
      // the names travel with the death (a player never seen otherwise is named by it): one no player or
      // mob could have is cleared, the death stays
      if (!isName(e.victimName)) e.victimName = ''
      if (!isName(e.killerName) && !MOB_TAG.test(e.killerName)) e.killerName = ''
      if (!isGuildName(e.victimGuild)) e.victimGuild = ''
      if (!isGuildName(e.killerGuild)) e.killerGuild = ''
      return check(isId(e.victim), 'victim') ?? check(e.killer == null || isId(e.killer), 'killer')
    case 'knockdown':
      if (!isName(e.byName) && !MOB_TAG.test(e.byName)) e.byName = ''
      return check(isId(e.victim), 'victim')
    case 'loot':
      return (
        check(isName(e.looter), 'looter') ??
        check(e.from === '' || isName(e.from) || /^@[A-Z0-9_]{1,80}$/.test(e.from), 'from') ??
        check(Number.isInteger(e.item) && e.item >= 0, 'item') ??
        check(Number.isInteger(e.quantity) && e.quantity > 0, 'quantity')
      )
    case 'selfMove':
      return optVec(e.position) ?? optVec(e.destination)
    case 'cooldown':
      return (
        check(
          e.slots.every((s) => Number.isInteger(s) && s >= 0 && s < 64),
          'slots',
        ) ?? check(e.ends.every(isTick), 'ends')
      )
    case 'signal':
      return check(/^[\w+ -]{1,32}$/.test(e.key), 'key') ?? check(e.kind == null || e.kind === 'attack' || e.kind === 'defense', 'kind')
    case 'selfCast':
      return (
        check(Number.isInteger(e.slot) && e.slot >= 0 && e.slot < 64, 'slot') ??
        check(isSpell(e.spell, gd, false), 'spell') ??
        optVec(e.aim)
      )
  }
}

function check(ok: boolean, reason: string): string | null {
  return ok ? null : reason
}

function isId(v: number): boolean {
  return Number.isInteger(v) && v >= 0 && v < MAX_OBJECT_ID
}

function isTick(v: number): boolean {
  return Number.isInteger(v) && v >= 0
}

function isName(v: string): boolean {
  return typeof v === 'string' && NAME.test(v)
}

/** Guild and alliance names no real one could be: cleared. */
function clearGuilds(e: { guild: string; alliance: string }): void {
  if (!isGuildName(e.guild)) e.guild = ''
  if (!isGuildName(e.alliance)) e.alliance = ''
}

/** Spell index within the known table; `allowEmpty` accepts -1/0 (auto attack / empty slot). */
function isSpell(v: number, gd: GameData, allowEmpty: boolean): boolean {
  if (!Number.isInteger(v)) return false
  if (allowEmpty && v <= 0) return v >= -1
  return v > 0 && v < gd.spellCount
}

function optVec(v: Vec2 | null): string | null {
  if (v == null) return null
  return v.every((c) => Number.isFinite(c) && Math.abs(c) < MAX_COORDINATE) ? null : 'position'
}
