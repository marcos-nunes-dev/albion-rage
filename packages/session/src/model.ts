// What a fight session is made of. Since 2026-12-04 the app has no live sessions: a session is opened
// on the server for the window of each fight a player sends (open_past_session), with who called its
// drops. The live-session RPCs stay on the server for the apps up to 0.8.x.

import type { SlotName } from '@ang/analysis'

/** An attack caller: their skill slot (and, in old apps, a key) marks a drop. Only a hint for the analysis. */
export interface AttackCaller {
  name: string
  dropSlot: SlotName | null
  dropKey: string | null
}

/** A defense caller (old apps): their skill slot or key marks the moment of a defense. */
export interface DefenseCaller {
  name: string
  slot: SlotName | null
  key: string | null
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

/** Must match public.slug() on the server (supabase/migrations). */
export function slug(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}
