// A player in the report: who took part in the fight (inFight), their gear, skills, swaps and numbers.

import type { GameData } from '@ang/game-data'
import { battleMountWork, fightingRole } from '../battle-mounts'
import { type Comp, SLOTS } from '../comp'
import type { PlayerMetrics } from '../metrics'
import { defenseRolesHeld, type Player, type World } from '../world'

import { GEAR_SLOTS, type GearSlot, type GearSwap, type PlayerReport } from './types'

/** The slots whose change is a swap worth showing (a new potion stack or a mount is not). */
const SWAP_SLOTS: GearSlot[] = ['main', 'off', 'head', 'chest', 'shoes', 'cape']

/**
 * Someone who took part in the fight: hurt or was hurt by the other side, healed, controlled or was
 * controlled, killed, died or went down. Idle players stay when their guild fought (summarize); the rest
 * only passed by (a lone ganker on a mount, a gatherer, a scout) and leave the report, its counts and comps.
 * One rule for every "who fought" (PlayerReport.fought; the page script counts a stretch the same way).
 */
export function inFight(m: Partial<PlayerMetrics> | undefined): boolean {
  return (
    m != null &&
    ((m.damageToPlayers ?? 0) > 0 ||
      (m.damageFromOpponents ?? 0) > 0 ||
      (m.healing ?? 0) + (m.overhealing ?? 0) > 0 ||
      (m.ccTotalSeconds ?? 0) > 0 ||
      (m.ccReceivedSeconds ?? 0) > 0 ||
      (m.kills ?? 0) + (m.deaths ?? 0) + (m.knockdowns ?? 0) + (m.knockedDown ?? 0) > 0)
  )
}

/** In-game key of each loadout slot. */
const SLOT_KEYS: [keyof typeof SLOTS, string][] = [
  ['Q', 'Q'],
  ['W', 'W'],
  ['E', 'E'],
  ['armor', 'R'],
  ['head', 'D'],
  ['shoes', 'F'],
  ['potion', '1'],
  ['food', '2'],
]

/** `fight`: when the sides were fighting (fightWindows), for the jobs held in it (a kit worn in the map before is not one). */
export function playerReport(
  p: Player,
  metrics: PlayerMetrics | undefined,
  gd: GameData,
  world: World,
  comp: Comp,
  fight: readonly [number, number],
): PlayerReport {
  const battle = world.battle
  const battleMount = battleMountWork(world, p.name)
  const gear: Partial<Record<GearSlot, string>> = {}
  GEAR_SLOTS.forEach((slot, i) => {
    const item = p.equipment[i]
    if (item && !item.guessed) gear[slot] = item.uniqueName
  })
  const loadout: Record<string, string> = {}
  for (const [slot, key] of SLOT_KEYS) {
    const index = p.loadout[SLOTS[slot]]
    if (index != null && index > 0) loadout[key] = gd.spell(index).name
  }
  return {
    name: p.name,
    guild: p.guild,
    alliance: p.alliance,
    friendly: p.friendly,
    hasApp: p.recorder != null,
    weapon: p.equipment[0] ? gd.itemLabel(p.equipment[0]) : null,
    weaponId: p.equipment[0]?.uniqueName || null,
    weaponRole: fightingRole(world, p),
    loadout,
    gear,
    swaps: swapsOf(p, gd, battle),
    ...(battleMount ? { battleMount } : {}),
    attackRole: p.attackRole?.label ?? null,
    // every defense they held in the fight (a tank's Guard Rune besides its armor): one player can do several jobs
    defenseRole:
      defenseRolesHeld(p, fight[0], fight[1], comp, gd)
        .map((r) => r.label)
        .join(' + ') || null,
    metrics: metrics as PlayerMetrics,
    fought: inFight(metrics),
  }
}

/**
 * The gear a player changed while in the map: each update of theirs against the one before, on the
 * slots that matter in a fight. The stay only (a fight cut from a longer stay keeps its own window).
 */
function swapsOf(p: Player, gd: GameData, battle: World['battle']): GearSwap[] {
  const log = [...p.gearLog].sort((a, b) => a.t - b.t)
  const out: GearSwap[] = []
  const name = (i: number | undefined) => (i && i > 0 ? (gd.item(i)?.uniqueName ?? null) : null)
  for (let k = 1; k < log.length; k++) {
    const before = log[k - 1] as (typeof log)[number]
    const now = log[k] as (typeof log)[number]
    if (now.t < battle.start || now.t > battle.end) continue
    for (const slot of SWAP_SLOTS) {
      const i = GEAR_SLOTS.indexOf(slot)
      const from = name(before.equipment[i]),
        to = name(now.equipment[i])
      if (from !== to) out.push({ offsetMs: Math.round(now.t - battle.start), slot, from, to })
    }
  }
  return out
}
