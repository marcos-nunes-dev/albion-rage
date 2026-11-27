// What may leave the player's machine. Only messages with a decoder (combat/context, see decode.ts)
// can produce events, and only validated events are kept, so hardware stats, chat, silver, mail,
// market, IPs etc. never get into a segment. Raw parameters are kept for re-decoding after layout
// fixes, except for:
//  - Join: the response also carries the account's silver, gold, fame, home and settings;
//  - Move: high volume, and the position payload is obfuscated anyway.

import type { DecodedMessage } from './decode'

const NO_RAW = new Set(['Join', 'Move'])

export function keepRaw(message: DecodedMessage): boolean {
  return message.events.length > 0 && !NO_RAW.has(message.name)
}
