// The breakdown of one player over the fight: its shapes, and the threshold both its reading and its notes use.

import type { Span } from '../presence'
import type { PlayerFeats } from '../side-feats'
import type { PlayerRole } from '../weapon-roles'

/** An enemy engage that hits at least this many of ours needs healing. */
export const ENGAGE_NEEDS_HEAL = 3
/** A kill counts for a player who hit the victim this shortly before it fell (or dealt the killing blow). */
export const KILL_ASSIST_S = 10
/** Health at or above this share is "high": a death from there in a second or two is a burst (the notes say it). */
export const HIGH_HP = 0.7

export interface SlotBreakdown {
  /** Q W E R D F 1 2, or C for the cape's passive. */
  key: string
  /** Unique name of the skill (icon, label). */
  spell: string | null
  recastS: number | null
  /** Seconds from the battle start of each use (cape: each proc). */
  uses: number[]
  /** Uses per minute in the fight. */
  perMin: number
  /** Stretches of 8 s or more the skill sat ready and unused while it mattered (see `held`, `situational`). */
  idle: Span[]
  idleS: number
  /** The player's drop skill (comp role): held for the call, judged by the drops instead. */
  held: boolean
  /** Chest, head, boots, potion, food, cape: used when the situation asks; never "idle". */
  situational: boolean
  /** Allies with the same weapon in this fight: their uses per minute (median, best). */
  peers: { n: number; median: number; best: number } | null
  damage: number
  healing: number
  overheal: number
  ccS: number
  /** Hits that landed: damage on the other side's players and heals on anyone. */
  hits: number
  /** Different players it hit or healed. */
  targets: number
  /** Its biggest single hit, or heal (effective) when it healed more than it damaged. */
  maxHit: number
}

/** Averages to read one player's numbers against (see PlayerBreakdown.average). */
export interface BreakdownAverage {
  /** Over whom: the player's guild, or every ally of ours when the guild was too small here. */
  scope: 'guild' | 'allies'
  name: string
  /** Players averaged (everyone) and of the same role. */
  players: number
  sameRole: number
  // everyone
  takenPerMin: number | null
  potions: number | null
  deaths: number | null
  /** Reports made before 2026-12-25: everyone's seconds under crowd control, in all (read by nothing now). */
  controlledS?: number | null
  // the same role
  damagePerMin: number | null
  healingPerMin: number | null
  ccPerMin: number | null
  /** The same role's damage taken and seconds under crowd control, per minute in combat (a backline's exposure). */
  takenPerMinRole?: number | null
  controlledPerMinRole?: number | null
  /** Reports made before 2026-12-25: the same role's seconds under crowd control, in all (read by nothing now). */
  controlledRole?: number | null
  /** Share of the drops done right (dropShare: the ones their CC opened count as right). */
  dropsGood: number | null
  dropDamage: number | null
  dropTargets: number | null
  /** Share of the enemy deaths with a hit in the 10 s before. */
  killShare: number | null
  /** Share of the big enemy engages healed (healers) / helped (supports). */
  healedShare: number | null
  supportedShare: number | null
  /** Per key (Q W E): share of the fighting time the skill sat ready and unused, where it is judged. */
  idleShare: Record<string, number>
}

/** A number's tone: good, worth a look, or neither. */
export type Tone = 'good' | 'warn' | null

/** One fact about the player: something to work on, something done well, or context. */
export interface BreakdownNote {
  tone: 'good' | 'warn' | 'bad' | 'info'
  text: string
  /** Seconds from the battle start the fact points at (the timeline jumps there). */
  at?: number
  /** 'drop': about our drops, read only with a count; 'brawl': read only without one (the held drop skill sitting idle). */
  topic?: 'drop' | 'brawl'
}

export interface PlayerBreakdown {
  /** The weapon's usual job; 'Arma não vista': out of every average, ranking and comparison. */
  role: PlayerRole
  guild: string
  /** 'app': exact (the player recorded); 'estimate': seen through the recorders, cooldowns from spells.xml. */
  source: 'app' | 'estimate'
  /** Stretches of the fight in which this player could act: alive, in sight and near the action. */
  active: Span[]
  activeS: number
  /**
   * Under an enemy's damage cut while fighting (a Tower Chariot's barrel, a Venom Basilisk's bolt): `s` seconds, which
   * cost `lostS` seconds of damage (each counted at its cut). Damage per minute divides by activeS - lostS
   * (damageSeconds). Absent when none, and in older reports.
   */
  damageCut?: {
    s: number
    lostS: number
    /** The stretches it counted ([from, to] in seconds from the fight's start, the cut): a stretch of the fight recuts by them. Absent in older reports. */
    lost?: [number, number, number][]
  }
  dead: Span[]
  /** Fighting while no recorder saw the player: nothing there is known. */
  unseen: Span[]
  /** The part of the fight (alive) in which a recorder saw the player: 1 for a recorder. */
  seenShare: number
  /** Its time (presence.ts seenTime): alive in the fight, and of it seen, in seconds. Absent in older reports. */
  aliveS?: number
  seenS?: number
  /**
   * When a recorder first saw the player in the fight (seconds), only when all of their unseen time was
   * before it: they came late (or out of every recorder's sight until then), not far from the recorders
   * while fighting. Absent otherwise and in older reports.
   */
  arrived?: number
  /** The group was fighting and this player did, dealt and took nothing for a while. */
  away: Span[]
  mounted: Span[]
  /**
   * Each stretch on the mount (seconds, whole: in sight or not) through the group's drops judged "montado", with how
   * many. Absent when none, and in older reports.
   */
  rides?: { at: Span; drops: number }[]
  /**
   * The stretches fought on a battle mount (Tower Chariot, Juggernaut…; seconds): fighting with its spells, never
   * "montado". Which mount and what it cast: the player's `battleMount` in the report. Absent when none, and in older reports.
   */
  battleMount?: Span[]
  /** Each time the player got on or off a mount in the battle (seconds), fighting or not. Absent in older reports. */
  mountChanges?: { at: number; mounted: boolean }[]
  /**
   * What the player took from the ground in the battle (seconds): items and silver from bodies and mobs. Absent when
   * no recorder that keeps the loot (apps 0.9.8 on, a whole recording) saw the player: unknown, not "nothing",
   * and in older reports.
   */
  loot?: { at: number; from: string; item: string | null; quantity: number; silver: boolean }[]
  /** Some recorder kept the loot, but none of those saw this player: their loot is unknown. Absent otherwise. */
  lootUnseen?: true
  /** Under crowd control from the other side (nominal durations). */
  controlled: Span[]
  /** Enemies they silenced and their Demon Armor's reflect (side-feats.ts playerFeats). Absent when none, and in older reports. */
  feats?: PlayerFeats
  slots: SlotBreakdown[]
  /** Basic attacks on the other side's players. */
  autoAttack: { hits: number; damage: number; targets: number; maxHit: number; perMin: number }
  /** What came from no slot nor the basic attack: weapon passives, item and mount procs, skills of a loadout
   * swapped earlier in the map. */
  other: { hits: number; damage: number; healing: number }
  /** [slice, damage dealt to players, effective healing, overheal, damage taken], 2 s slices, non-empty only. */
  series: number[][]
  sliceSeconds: number
  totals: {
    damage: number
    healing: number
    overheal: number
    /** Effective healing the player put on themselves. */
    selfHealing: number
    taken: number
    ccS: number
    casts: number
    potions: number
    deaths: number
    /** Damage the enemies took back from hitting them (a Demon Armor's reflect): never in `damage` (older reports: absent). */
    reflected?: number
  }
  /** Verdicts on this player (drops and defenses) with no data behind them (evaluate NO_DATA). Absent: none, or older reports. */
  noData?: number
  /** The comp's verdicts on the drops this player took part in (null: not a drop executor). */
  drops: {
    graded: number
    good: number
    late: number
    early: number
    notUsed: number
    missed: number
    /** On time but away from the drop's point or facing off it (evaluate.ts outlier / wrongDirection). Absent in older reports. */
    off?: number
    excused: number
    /** Drops their CC opened (the anchor, whose landing set the drop): neither graded nor excused. Absent in older reports. */
    opened?: number
  } | null
  /** Enemy engages that hit this player, and in how many they used something to survive. */
  engages: {
    hit: number
    reacted: number
    died: number
    /**
     * The ones they were in danger in (SurvivalEntry.pressed) with something to answer it (a defensive, the potion or the
     * boots ready, not held by a stun or silence for most of it; or they reacted), and in how many they reacted. Absent
     * in older reports.
     */
    pressed?: number
    pressedReacted?: number
  }
  /** Healers: enemy engages that caught several allies, in how many the player healed, and how much on average. */
  healedEngages: { of: number; healed: number; average: number } | null
  /** Front line: engages stopped with CC, and engages with CC ready and an opener in reach left unused. */
  stops: { did: number; could: number } | null
  /** The drops this player's drop skill went out in: average damage and enemies hit per drop. */
  dropOutput: {
    drops: number
    damage: number
    targets: number
    /** The same role's median (3+ drops each): damage per drop for DPS, enemies caught for the rest. */
    peer: number | null
    /** DPS: drops left out because the player was under an enemy's damage cut (a Tower Chariot's barrel) when they cast (only when that raised the average). */
    debuffed?: number
  } | null
  /** Our drops this player set up with CC or a purge on the enemies around it (not the drop skill). */
  setup: { drops: number; cc: number; purges: number } | null
  /** Supports: enemy engages that caught several allies, in how many the player helped them (shield, cleanse, buff, heal). */
  supportedEngages: { of: number; helped: number; allies: number } | null
  /**
   * Our side's kills while this player fought (alive and seen), and in how many they took part: hit the victim
   * in the KILL_ASSIST_S before (or the killing blow just after the death event), or killed it; `peer`:
   * the median share of the same role, when 10+ of them fought (a big fight: a fixed bar does not scale).
   */
  kills: { took: number; of: number; peer?: number }
  /**
   * A damage dealer casting a lot with almost no hit seen: its targets were out of the recorders' view (the
   * game sends the hits only to who is near them; in a 300-man fight one recorder sees part of the front).
   * Not ranked on damage nor on the kills it took part in: the numbers are not theirs to be judged on.
   */
  hitsUnseen?: boolean
  /** Front line: damage taken per minute ranked among the same role (who held the front). */
  frontRank: { perMin: number; place: number; of: number } | null
  /**
   * The same numbers averaged over the player's guild in this battle (the allies, when the guild had
   * fewer than 3 players here): role numbers over the same role only. Null fields: not enough to average.
   */
  average: BreakdownAverage | null
  /**
   * At each death: the defensive slots that were ready; whether the player was under crowd control in the seconds
   * before (nothing could be pressed), and how fast they fell: seconds from the last time at 70%+ health (a burst
   * of a second or two leaves no time to react). Absent fields: older reports.
   */
  /**
   * seen: the death and most of the 10 s before in a recorder's sight (absent in reports before 2026-12-22: seen).
   * ready: back from cooldown a reaction time (control.ts FREE_MIN_MS) before the death; justBack: back later than
   * that, surely agoS before the death; pinned: the server fixed it, else it may have been back since mayAgoS (null:
   * unknown) (slots.ts defensivesAtDeath; absent: none, or reports before 2026-12-28).
   */
  deaths: {
    t: number
    seen?: boolean
    ready: string[]
    justBack?: { key: string; agoS: number; pinned?: boolean; mayAgoS?: number | null }[]
    controlled?: boolean
    fallS?: number | null
  }[]
  /** Among the first of ours to die, early in the fight (finishBreakdowns): its order and when. */
  earlyDeath?: { at: number; order: number } | null
  /** Below 30% health with the potion ready and no potion right after. */
  lowHealth: { t: number; pct: number }[]
  /**
   * Healers: allies of ours who died while this player's heals were landing on full health (overheal in
   * the OVERHEAL_FALL_MS before). Absent in older reports.
   */
  overhealFalls?: number
  /** Healers: the overheal share of the others with the same weapon (median), when any fought. */
  overhealPeer?: number | null
  /**
   * The tone of each judged number, the one the notes give (finishBreakdowns): the player's page tones its
   * tiles with it, so a number never reads good on the tile and bad in the notes. Absent in older reports.
   */
  tones?: {
    drops?: Tone
    overheal?: Tone
    kills?: Tone
    away?: Tone
    /** Older reports (before 2026-12-10.110) have only the four above: the page then tones nothing else. */
    rank?: Tone
    output?: Tone
    healedEngages?: Tone
    supportedEngages?: Tone
    stops?: Tone
    presence?: Tone
  }
  /**
   * "Presença" (breakdown/presence-share.ts): the share of the fight's slices the player was seen in (alive) in
   * which they hit an enemy player, and our damage dealers' median in a big fight (null: none to read against).
   * Absent without a brawl reading and in older reports.
   */
  presence?: { share: number; median: number | null }
  /** Drops and enemy engages while the player was alive and in sight, and how many had no action of theirs. */
  quietPhases: { quiet: number; of: number }
  /** Output per minute ranked among the same role in this fight (damage, healing or CC). */
  rank: { metric: 'damage' | 'healing' | 'cc'; perMin: number; place: number; of: number; weapon?: boolean } | null
  /** Plain facts, most useful first, each with its tone and, when it points at a moment, the second. */
  notes: BreakdownNote[]
}

/** What the breakdowns' comparisons and notes need to know about the fight's players. */
export interface BreakdownPeers {
  /** Everyone in the fight (both sides): a big fight hides hits out of the recorders' view. */
  playersInFight: number
  /** Recorders that sent their whole recording (a light copy sees no one): each sees part of a big fight. */
  wholeRecorders?: number
  /** A player's weapon, whatever its tier (the same weapon's rhythm is compared). */
  weaponOf: (name: string) => string | null
  /** The weapon's name as the notes say it ("Bastão Sagrado"), without its tier. */
  weaponLabel: (name: string) => string | null
  /** The battle mount they fought on, as the notes say it ("Carruagem de Torre de Prata"); null when none. */
  mountLabel?: (name: string) => string | null
  spellLabel: (spell: string) => string
}

/** The seconds damage per minute is divided by: the fight time without what an enemy's damage cut took (damageCut). */
export function damageSeconds(b: Pick<PlayerBreakdown, 'activeS' | 'damageCut'>): number {
  return Math.max(0, b.activeS - (b.damageCut?.lostS ?? 0))
}

/**
 * Share of a player's drops done right, the one definition the notes' tone, the guild's average, the page's tile
 * and the /ia read: the drops their CC opened count as right (2026-12-24 audit A-24-5). Null with nothing to judge.
 */
export function dropShare(d: PlayerBreakdown['drops'] | undefined): number | null {
  if (!d) return null
  const opened = d.opened ?? 0
  const of = d.graded + opened
  return of ? (d.good + opened) / of : null
}
