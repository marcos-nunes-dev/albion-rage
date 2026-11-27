// What every recorder app publishes while it runs (presence), and the fight session a caller opens.
// There is no server-side state: a session lives in the presence of its callers (each caller carries
// a copy, so it survives one of them dropping), and every app derives the same view from the same
// presence list with the pure functions in rules.ts.

import type { SlotName } from '@ang/analysis'

export type ScopeKind = 'guild' | 'alliance'

export interface Scope {
  kind: ScopeKind
  /** Guild or alliance name as the game sends it. */
  name: string
}

export interface SessionCaller {
  /** Character name. */
  name: string
  /** Slot whose cast counts as a drop call (any weapon); null = key or voice only. */
  dropSlot: SlotName | null
  /** Key the caller's app listens to as a drop call (works when silenced); null = none. */
  dropKey: string | null
}

export interface SessionInfo {
  id: string
  scope: Scope
  /** Comp name (configs/comps). */
  comp: string
  openedAt: number
  openedBy: string
  /** Guild of the opener: in an alliance session its members join automatically, other guilds confirm. */
  openerGuild: string
  callers: SessionCaller[]
  /** Game data version of the opener: recorders on another version are flagged as outdated. */
  gameDataVersion: string
}

/**
 * Local health of a recorder:
 *  - recording:  Albion packets are flowing and the character is known;
 *  - noTraffic:  the game is running but no packet is seen (ExitLag / VPN / wrong adapter);
 *  - outOfGame:  the app is open, the game is not;
 *  - noCapture:  capture could not start (Npcap missing, no permission);
 *  - outdated:   too many messages fail validation (game patch): data would be garbage.
 */
export type LocalStatus = 'recording' | 'noTraffic' | 'outOfGame' | 'noCapture' | 'outdated'

export interface RecorderPresence {
  /** Random id of this app install (one person may run it on two PCs). */
  clientId: string
  /** Character detected from the game traffic (null until the player enters the game). */
  character: string | null
  guild: string
  alliance: string
  appVersion: string
  gameDataVersion: string
  status: LocalStatus
  /** Map the character is on. */
  cluster: string | null
  lastPacketAt: number | null
  /** Last time this recorder saw damage between players (keeps the session alive). */
  lastCombatAt: number | null
  /** Session this recorder records for. */
  sessionId: string | null
  /** Set by callers only: the session they run. */
  session: SessionInfo | null
  /** Same-scope players this recorder sees right now (for "in the fight without the app"). */
  seen: string[]
  /** Segments recorded and not uploaded yet. */
  queued: number
  updatedAt: number
}

export const PRESENCE_LIMITS = {
  /** Without an update for this long a recorder is shown as dropped. */
  staleMs: 30_000,
  /** A session with no combat seen by anyone for this long closes by itself. */
  idleCloseMs: 30 * 60_000,
  /** At most this many names in `seen` (presence payloads must stay small). */
  maxSeen: 120,
} as const
