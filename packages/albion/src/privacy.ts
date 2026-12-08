// What may leave the player's machine. Only messages with a decoder (combat/context, see decode.ts)
// can produce events, and only validated events are kept, so hardware stats, chat, silver, mail,
// market, IPs etc. never get into a segment. Raw parameters are kept for re-decoding after layout
// fixes, except for:
//  - Join: the response also carries the account's silver, gold, fame, home and settings;
//  - Move: other players' positions, which the game keeps hidden.
// What the game keeps hidden is never kept, not even in the file on this PC: the position bytes of
// NewCharacter (p16/p17) are dropped. (The upload carries no raw messages at all: recorder uploads.ts.)
// Positions come only from what the game shows on screen: where skills land, pulls.

import type { Parameters } from '@ang/protocol'
import type { DecodedMessage } from './decode'

const NO_RAW = new Set(['Join', 'Move'])
/** Parameters the game keeps hidden, by message: never kept. */
const HIDDEN: Record<string, number[]> = { NewCharacter: [16, 17] }

export function keepRaw(message: DecodedMessage): boolean {
  return message.events.length > 0 && !NO_RAW.has(message.name)
}

/** The raw parameters that may be kept: without the hidden ones. */
export function rawParams(name: string, params: Parameters): Parameters {
  const hidden = HIDDEN[name]
  if (!hidden) return params
  const out = { ...params }
  for (const key of hidden) delete out[key]
  return out
}
