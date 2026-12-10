// The report's browser script (charts, search, filters, theme, the player's page, the tour), inlined in the
// HTML. Plain JavaScript in parts (client/), joined here in order into one scope: a part uses only what the
// parts before it define, or what the page defines anywhere (a function runs later, when every part is in).

import { BRAWL_CARDS_JS } from './client/brawl/cards'
import { BRAWL_NUMBERS_JS } from './client/brawl/numbers'
import { BRAWL_VIEW_JS } from './client/brawl/view'
import { COMPS_JS } from './client/comps'
import { CONFIG_JS } from './client/config'
import { CONTROLS_JS } from './client/controls'
import { CORE_JS } from './client/core'
import { FILTER_JS } from './client/filter'
import { MAP_BACKDROP_JS } from './client/map/backdrop'
import { MAP_ENEMY_JS } from './client/map/enemy'
import { MAP_VIEW_JS } from './client/map/view'
import { OVERVIEW_DUEL_JS } from './client/overview/duel'
import { OVERVIEW_MATCHUP_JS } from './client/overview/matchup'
import { OVERVIEW_NUMBERS_JS } from './client/overview/numbers'
import { RHYTHM_JS } from './client/overview/rhythm'
import { OVERVIEW_VERSUS_JS } from './client/overview/versus'
import { PHASE_DEFENSE_JS } from './client/phase/defense'
import { PHASE_LANES_JS } from './client/phase/lanes'
import { PHASE_TIMELINE_JS } from './client/phase/timeline'
import { PLAYER_JS } from './client/player'
import { PLAYERS_TABLE_JS } from './client/players'
import { RADAR_JS } from './client/radar'
import { RENDER_JS } from './client/render'
import { SETTINGS_JS } from './client/settings'
import { SHARE_JS } from './client/share'
import { TABS_JS } from './client/tabs'
import { TIPS_JS } from './client/tips'
import { TOUR_JS } from './client/tour'

/** The whole script: one function run as the page opens, its parts in this order. */
export const CLIENT_JS = [
  '',
  CORE_JS,
  RHYTHM_JS,
  MAP_VIEW_JS,
  PHASE_LANES_JS,
  PHASE_TIMELINE_JS,
  PHASE_DEFENSE_JS,
  MAP_ENEMY_JS,
  MAP_BACKDROP_JS,
  RADAR_JS,
  RENDER_JS,
  OVERVIEW_NUMBERS_JS,
  OVERVIEW_DUEL_JS,
  OVERVIEW_VERSUS_JS,
  PLAYERS_TABLE_JS,
  PLAYER_JS,
  COMPS_JS,
  OVERVIEW_MATCHUP_JS,
  SETTINGS_JS,
  BRAWL_NUMBERS_JS,
  BRAWL_CARDS_JS,
  BRAWL_VIEW_JS,
  CONFIG_JS,
  TABS_JS,
  CONTROLS_JS,
  FILTER_JS,
  TIPS_JS,
  SHARE_JS,
  TOUR_JS,
  '',
].join('\n')
