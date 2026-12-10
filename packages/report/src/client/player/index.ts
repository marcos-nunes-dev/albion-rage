// The player's page of the report's browser script, in parts (all run in client.ts's scope, in this order:
// a part uses only what the parts before it define, or what the page defines anywhere).
//   context  — the numbers every section reads, the section frame, shared helpers
//   summary  — what to work on / strengths / context (tabs) and the numbers
//   loot     — what the player took from the ground (also on the timeline)
//   timeline — skills, situation and moments over time (PB_MOMENTS: swaps, mounts, loot)
//   skills   — every skill used and what it did
//   page     — the page itself: open, back, header, and the sections in order (PB_SECTIONS)

import { PLAYER_CONTEXT_JS } from './context'
import { PLAYER_LOOT_JS } from './loot'
import { PLAYER_PAGE_JS } from './page'
import { PLAYER_SKILLS_JS } from './skills'
import { PLAYER_SUMMARY_JS } from './summary'
import { PLAYER_TIMELINE_JS } from './timeline'

export const PLAYER_JS = [PLAYER_CONTEXT_JS, PLAYER_SUMMARY_JS, PLAYER_LOOT_JS, PLAYER_TIMELINE_JS, PLAYER_SKILLS_JS, PLAYER_PAGE_JS].join(
  '\n',
)
