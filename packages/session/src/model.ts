// A fight session: opened by a caller, joined by anyone who has its code (link), whatever their guild.
// The session (roles, comp) lives on the server; while it runs, every recorder app publishes its
// presence on the session's private channel, which feeds the caller's roster.

import type { SlotName } from '@ang/analysis'

/** An attack caller (the caller first, then sub-callers): their skill slot and/or key marks a drop. */
export interface AttackCaller {
  name: string
  dropSlot: SlotName | null
  dropKey: string | null
}

/** A defense caller: their skill slot (e.g. Demon Armor) and/or key marks the moment of a defense. */
export interface DefenseCaller {
  name: string
  slot: SlotName | null
  key: string | null
}

export interface SessionInfo {
  id: string
  /** Comp name (the full comp travels in compConfig). */
  comp: string
  compConfig: unknown | null
  /** Character name of the caller (may be handed over). */
  caller: string | null
  callers: AttackCaller[]
  defenseCallers: DefenseCaller[]
  openedBy: string
  openedAt: number
  closedAt: number | null
  /** Last sign of life of the caller's app (a sub-caller may take over after a minute without it). */
  callerSeenAt: number | null
  /** This account runs the session (decided by account on the server, not by character name). */
  iAmCaller: boolean
}

/**
 * 'caller' = runs the session (code, roster, roles; whoever opened it, or took over). 'subCaller' = in
 * the callers list: their drop signal helps the analysis find drops (the owner may or may not be one,
 * and players without the app can be). 'defense' = their skill/key marks defenses. Roles are hints that
 * may be wrong: the report never shows them.
 */
export type Role = 'caller' | 'subCaller' | 'defense'

export function rolesOf(session: SessionInfo, character: string | null): Role[] {
  if (!character) return []
  const roles: Role[] = []
  if (session.caller === character) roles.push('caller')
  if (session.callers.some((c) => c.name === character)) roles.push('subCaller')
  if (session.defenseCallers.some((c) => c.name === character)) roles.push('defense')
  return roles
}

/**
 * Local health of a recorder:
 *  - recording:  Albion packets are flowing;
 *  - noTraffic:  the game is running but no packet is seen (NoPing / WTFast / VPN / wrong adapter; ExitLag is unwrapped);
 *  - outOfGame:  the app is open, the game is not;
 *  - noCapture:  capture could not start (Npcap missing, no permission);
 *  - outdated:   too many messages fail validation (game patch): data would be garbage.
 */
export type LocalStatus = 'recording' | 'noTraffic' | 'outOfGame' | 'noCapture' | 'outdated'

export interface RecorderPresence {
  /** Random id of this app install (one person may run it on two PCs). */
  clientId: string
  /** Account on the server (the caller removes players by it). */
  userId: string | null
  /** Character detected from the game traffic (null until the player enters the game). */
  character: string | null
  guild: string
  alliance: string
  appVersion: string
  gameDataVersion: string
  status: LocalStatus
  cluster: string | null
  lastPacketAt: number | null
  /** Last time this recorder saw damage between players. */
  lastCombatAt: number | null
  /** Guild/alliance mates this recorder sees right now (for "in the fight without the app"). */
  seen: string[]
  /** Segments recorded and not uploaded yet. */
  queued: number
  updatedAt: number
}

export const PRESENCE_LIMITS = {
  /** Without an update for this long a recorder is shown as dropped. */
  staleMs: 30_000,
  /** An unchanged presence is re-sent this often (a keepalive, well within staleMs). */
  keepaliveMs: 15_000,
  /** A small change (who is on screen, the upload queue) waits this long after the last send. */
  minGapMs: 5_000,
  /** The caller's app silent this long: a sub-caller may take over. */
  callerSilentMs: 60_000,
  /** At most this many names in `seen` (presence payloads must stay small). */
  maxSeen: 120,
} as const
