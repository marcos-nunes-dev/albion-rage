// One of our players over the fight, only while there was fighting, judged only on what is fair and
// can be checked:
//
//  - drops: the comp-aware verdicts of every drop (on time, late, not used with the skill ready and in
//    reach); cooldown, out of reach, knocked down or out of sight never count against the player. A
//    drop executor's E is held for the call, so its idle time is never "wasted";
//  - enemy engages: hit and reacted (defensive, potion, boots); healers: healed in the engages that
//    caught several allies; front line: stopped the engage, or had CC ready with an opener in reach;
//  - deaths: which defensives were ready when they fell; low health with the potion ready and unused;
//  - skills sitting ready: only the job's own skills (a DPS's damage skills while in contact with the
//    enemy, a healer's heals while our side took heavy damage), stretches of 8 s or more, never under
//    CC, and never right after the player was out of sight (they may have used it unseen). Tanks and
//    supports are judged by drops and engages: their skills are timing tools, not rotations;
//  - comparisons only like for like: use rate against allies with the same weapon in the same fight;
//    output per minute ranked among the same role.
//
// There is no "theoretical maximum": nobody presses a skill the instant it comes back, walks and kites
// without casting, or heals people at full health. Cooldowns are conservative (full recast from
// spells.xml without reduction for players without the app; the server's own for recorders).

import type { GameData } from '@ang/game-data'
import { SLOTS, type SlotName } from './comp'
import { NOT_GRADED, type PhaseEvaluation, tally } from './evaluate'
import { ccHolds, type PlayerMetrics } from './metrics'
import {
  corroborated,
  covered,
  deadSpans,
  intersect,
  merge,
  SEEN_BARELY,
  SEEN_PARTIAL,
  SEEN_WELL,
  type Span,
  seenShare,
  sightSpans,
  subtract,
  total,
} from './presence'
import { consumableUse, effectiveHeal, inFamily, isHealthPotion, LOW_HP, overhealShare } from './util'
import { type PlayerRole, playerRole, ROLE_PLURAL, UNSEEN_WEAPON } from './weapon-roles'
import { type Cast, dropSpells, type Entity, type Hit, isDropSpell, type Mark, type Player, type World } from './world'

/** Loadout slots in the breakdown, with the key shown (R chest, D head, F shoes, 1 potion, 2 food). */
const KEYS: [SlotName, string][] = [
  ['Q', 'Q'],
  ['W', 'W'],
  ['E', 'E'],
  ['armor', 'R'],
  ['head', 'D'],
  ['shoes', 'F'],
  ['potion', '1'],
  ['food', '2'],
]
/** Defensive / escape slots checked at a death. */
const DEFENSIVE_KEYS = ['R', 'D', 'F', '1']
const CAPE_SLOT = 6

/** Fighting: a second with at least this many hits between the two sides (one stray hit is a poke). */
const FIGHT_HITS = 3
/** Pauses up to this long stay in the window. */
const FIGHT_GAP_MS = 6000
/** A window needs this many fighting seconds, and is padded by this much on each side. */
const FIGHT_MIN_SECONDS = 4
const FIGHT_PAD_MS = 2000
/** A skill ready and unused for less than this is positioning, waiting for targets, reaction time. */
const IDLE_GAP_MS = 8000
/** In contact: dealt damage to, or took damage from, the other side this recently (a target was there). */
const CONTACT_MS = 3000
/** The player is in the fight this close to something of their own (a skill, a hit dealt, taken or healed). */
export const NEAR_MS = 12_000
/** After going low, a potion this soon counts as taken. */
const POTION_REACTION_MS = 5000
/** An enemy engage that hits at least this many of ours needs healing. */
export const ENGAGE_NEEDS_HEAL = 3
/** A kill counts for a player who hit the victim this shortly before it fell. */
const ASSIST_MS = 10_000
/** Health at or above this share is "high": a death from there in a second or two is a burst. */
const HIGH_HP = 0.7
/** How far back a death looks for the player's last high health. */
const FALL_LOOKBACK_MS = 20_000
/** Crowd control over this share of the fall to a death (or, with no high health seen, in its last seconds): nothing could be pressed. */
const DEATH_CC_SHARE = 0.6
const DEATH_CC_MS = 2000
/** A fall from high health to dead in this long (a drop landing on them) left no time to react. */
const BURST_FALL_S = 3
/** Among the first this many of ours to die, in the first part of the fight: an early death. */
const EARLY_DEATHS = 3
const EARLY_SHARE = 0.25
/**
 * Comparisons need this much fighting time from each player (came late, fell early: too little behind the
 * numbers): no average, rank or rate against the others, theirs nor in the others'. The page script reads it.
 */
export const MIN_ACTIVE_S = 60
const SLICE_MS = 2000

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
  controlledS: number | null
  // the same role
  damagePerMin: number | null
  healingPerMin: number | null
  ccPerMin: number | null
  /** The same role's damage taken per minute and seconds under crowd control (a backline's exposure). */
  takenPerMinRole?: number | null
  controlledRole?: number | null
  /** Share of graded drops done right. */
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
  dead: Span[]
  /** Fighting while no recorder saw the player: nothing there is known. */
  unseen: Span[]
  /** The part of the fight (alive) in which a recorder saw the player: 1 for a recorder. */
  seenShare: number
  /**
   * When a recorder first saw the player in the fight (seconds), only when all of their unseen time was
   * before it: they came late (or out of every recorder's sight until then), not far from the recorders
   * while fighting. Absent otherwise and in older reports.
   */
  arrived?: number
  /** The group was fighting and this player did, dealt and took nothing for a while. */
  away: Span[]
  mounted: Span[]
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
  }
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
  } | null
  /** Enemy engages that hit this player, and in how many they used something to survive. */
  engages: { hit: number; reacted: number; died: number }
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
  } | null
  /** Our drops this player set up with CC or a purge on the enemies around it (not the drop skill). */
  setup: { drops: number; cc: number; purges: number } | null
  /** Supports: enemy engages that caught several allies, in how many the player helped them (shield, cleanse, buff, heal). */
  supportedEngages: { of: number; helped: number; allies: number } | null
  /**
   * Enemy deaths while this player fought, and in how many they had hit the victim in the last 10 s; `peer`:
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
  deaths: { t: number; ready: string[]; controlled?: boolean; fallS?: number | null; uncorroborated?: true }[]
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
  tones?: { drops?: Tone; overheal?: Tone; kills?: Tone; away?: Tone }
  /** Drops and enemy engages while the player was alive and in sight, and how many had no action of theirs. */
  quietPhases: { quiet: number; of: number }
  /** Output per minute ranked among the same role in this fight (damage, healing or CC). */
  rank: { metric: 'damage' | 'healing' | 'cc'; perMin: number; place: number; of: number; weapon?: boolean } | null
  /** Plain facts, most useful first, each with its tone and, when it points at a moment, the second. */
  notes: BreakdownNote[]
}

/** When the two sides were actually fighting (ms on the battle clock). */
export function fightWindows(world: World): Span[] {
  const { start, end } = world.battle
  const hits = new Map<number, number>()
  for (const h of world.hits) {
    if (h.change >= 0) continue
    const a = asPlayer(h.causerEntity)
    const b = asPlayer(h.targetEntity)
    if (!a || !b || a.friendly === b.friendly) continue
    const s = Math.floor((h.t - start) / 1000)
    hits.set(s, (hits.get(s) ?? 0) + 1)
  }
  const sorted = [...hits]
    .filter(([, n]) => n >= FIGHT_HITS)
    .map(([s]) => s)
    .sort((x, y) => x - y)
  const windows: { from: number; to: number; n: number }[] = []
  for (const s of sorted) {
    const t = start + s * 1000
    const last = windows[windows.length - 1]
    if (last && t - last.to <= FIGHT_GAP_MS) {
      last.to = t + 1000
      last.n++
    } else windows.push({ from: t, to: t + 1000, n: 1 })
  }
  return windows
    .filter((w) => w.n >= FIGHT_MIN_SECONDS)
    .map((w): Span => [Math.max(start, w.from - FIGHT_PAD_MS), Math.min(end, w.to + FIGHT_PAD_MS)])
}

/**
 * When our side was under heavy pressure: the seconds whose last-3-seconds damage taken was in the
 * upper half of the fight's. Healing skills are only "idle" here.
 */
function pressureOf(world: World, fight: Span[]): Span[] {
  const { start } = world.battle
  const taken = new Map<number, number>()
  for (const h of world.hits) {
    if (h.change >= 0) continue
    const target = asPlayer(h.targetEntity)
    if (!target?.friendly) continue
    const s = Math.floor((h.t - start) / 1000)
    taken.set(s, (taken.get(s) ?? 0) - h.change)
  }
  const seconds: { s: number; v: number }[] = []
  for (const [a, b] of fight)
    for (let s = Math.floor((a - start) / 1000); s < Math.ceil((b - start) / 1000); s++)
      seconds.push({ s, v: (taken.get(s) ?? 0) + (taken.get(s - 1) ?? 0) + (taken.get(s - 2) ?? 0) })
  if (!seconds.length) return []
  const values = seconds.map((x) => x.v).sort((x, y) => x - y)
  const median = values[Math.floor(values.length / 2)] ?? 0
  return merge(seconds.filter((x) => x.v > 0 && x.v >= median).map((x): Span => [start + x.s * 1000, start + (x.s + 1) * 1000]))
}

export function playerBreakdowns(
  world: World,
  gd: GameData,
  coverageMs: number,
  evaluated: PhaseEvaluation[] = [],
  metrics: Map<string, PlayerMetrics> | null = null,
): Record<string, PlayerBreakdown> {
  const fight = fightWindows(world)
  const out: Record<string, PlayerBreakdown> = {}
  if (!fight.length) return out
  const context = { fight, pressure: pressureOf(world, fight), evaluated, coverageMs, metrics }
  for (const p of world.players.values()) {
    if (!p.friendly || (p.recorder == null && !p.seen.length)) continue
    out[p.name] = breakdownOf(p, world, gd, context)
  }
  finishBreakdowns(out, {
    playersInFight: world.players.size,
    wholeRecorders: world.battle.recorders.filter((r) => r.segments > 0 && !r.light).length,
    weaponOf: (name) => world.players.get(name)?.equipment[0]?.base ?? null,
    weaponLabel: (name) => {
      const weapon = world.players.get(name)?.equipment[0]
      return weapon ? gd.itemLabel(weapon).replace(/ \d\.\d$/, '') : null
    },
    spellLabel: (spell) => gd.spellLabel(spell),
  })
  return out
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
  spellLabel: (spell: string) => string
}

/**
 * The breakdowns read against each other: hits out of view, the same weapon's rhythm and the same role's
 * ranks, the guild's averages, then each player's notes. Anything left by an earlier reading is replaced
 * (several fights added up are read again as one).
 */
export function finishBreakdowns(all: Record<string, PlayerBreakdown>, peers: BreakdownPeers): void {
  for (const b of Object.values(all)) {
    delete b.hitsUnseen
    b.frontRank = null
    b.rank = null
    b.average = null
    if (b.dropOutput) b.dropOutput.peer = null
    delete b.kills.peer
    b.earlyDeath = null
    b.overhealPeer = null
    b.tones = {}
    for (const s of b.slots) s.peers = null
  }
  earlyDeaths(all)
  markHitsUnseen(all, peers.playersInFight, peers.wholeRecorders ?? 1)
  compare(peers.weaponOf, all)
  averages(all)
  for (const [name, b] of Object.entries(all)) b.notes = notesOf(b, peers.spellLabel, peers.weaponLabel(name))
}

interface Context {
  fight: Span[]
  pressure: Span[]
  evaluated: PhaseEvaluation[]
  coverageMs: number
  /** The players' numbers (metrics.ts): the stay's totals come from there, one sum for every surface. */
  metrics?: Map<string, PlayerMetrics> | null
}

/**
 * Each player's hits (dealt or taken, once each) and casts (made and received), in time order:
 * built in one pass per world. Every player's breakdown read the whole battle about eight times (18 s
 * of a 1M-hit fight, 2026-12-04 review); now each reads only its own lists.
 */
interface PlayerIndex {
  hits: Map<Player, Hit[]>
  castsBy: Map<Player, Cast[]>
  castsOn: Map<Player, Cast[]>
}
const indexes = new WeakMap<World, PlayerIndex>()
function indexOf(world: World): PlayerIndex {
  const cached = indexes.get(world)
  if (cached) return cached
  const add = <T>(map: Map<Player, T[]>, p: Player | null, item: T) => {
    if (!p) return
    const list = map.get(p)
    if (list) list.push(item)
    else map.set(p, [item])
  }
  const index: PlayerIndex = { hits: new Map(), castsBy: new Map(), castsOn: new Map() }
  for (const h of world.hits) {
    const causer = asPlayer(h.causerEntity)
    const target = asPlayer(h.targetEntity)
    add(index.hits, causer, h)
    if (target !== causer) add(index.hits, target, h)
  }
  for (const c of world.casts) {
    add(index.castsBy, asPlayer(c.casterEntity), c)
    add(index.castsOn, asPlayer(c.targetEntity), c)
  }
  indexes.set(world, index)
  return index
}

/**
 * "Em combate": when a player could act in the fight, the one definition for every surface (the player's page,
 * the role duel's rates, the Brawl tab): alive (presence.ts deadSpans), seen by some recorder, inside the
 * fight windows, and within NEAR_MS of something of their own (a skill, a hit dealt, taken or healed). Any
 * player, either side. `actions`: what they did themselves, in time order.
 */
export function inFightOf(
  world: World,
  p: Player,
  fight: Span[],
  coverageMs: number,
): { actions: number[]; dead: Span[]; alive: Span[]; visible: Span[]; near: Span[]; active: Span[] } {
  const { start, end } = world.battle
  const actions: number[] = (world.spellsByPlayer.get(p.name) ?? [])
    .filter((c) => c.spellInfo && (c.seq == null || c.seq > 0) && c.t >= start && c.t <= end)
    .map((c) => c.t)
  const involved: number[] = [...actions]
  for (const h of indexOf(world).hits.get(p) ?? []) {
    if (asPlayer(h.causerEntity) === p) {
      actions.push(h.t)
      involved.push(h.t)
    } else if (asPlayer(h.targetEntity) === p) involved.push(h.t)
  }
  actions.sort((a, b) => a - b)
  // dead, alive and seen: one definition with the players' "visto" (presence.ts)
  const dead = deadSpans(world, p)
  const alive = subtract(fight, dead)
  const visible = intersect(alive, sightSpans(world, p, alive, coverageMs))
  const near = merge(involved.map((t): Span => [t - NEAR_MS, t + NEAR_MS]))
  return { actions, dead, alive, visible, near, active: intersect(visible, near) }
}

/**
 * The stay's totals: the players' numbers (metrics.ts, the table's and the report's) when given, so the
 * player's page and the table never sum the same thing twice their own way; the breakdown's own sums
 * (the same definitions, per slot) otherwise. Self-healing and casts are the breakdown's own.
 */
function totalsOf(own: PlayerBreakdown['totals'], m: PlayerMetrics | undefined): PlayerBreakdown['totals'] {
  const round = { ...own, selfHealing: Math.round(own.selfHealing) }
  if (!m)
    return {
      ...round,
      damage: Math.round(own.damage),
      healing: Math.round(own.healing),
      overheal: Math.round(own.overheal),
      taken: Math.round(own.taken),
      ccS: Math.round(own.ccS * 10) / 10,
    }
  return {
    ...round,
    damage: Math.round(m.damageToPlayers),
    healing: Math.round(m.healing),
    overheal: Math.round(m.overhealing),
    taken: Math.round(m.damageFromOpponents),
    ccS: Math.round(m.ccTotalSeconds * 10) / 10,
    potions: m.potions,
    deaths: m.deaths,
  }
}

/** The game's silver amounts are in ten-thousandths of a silver (1,826,550 = 182 silver). */
const SILVER_UNIT = 10_000
/** Unseen stretches shorter than this are a sighting's edge, not time out of sight (listed from this length on). */
const UNSEEN_GAP_MS = 2000

function breakdownOf(p: Player, world: World, gd: GameData, ctx: Context): PlayerBreakdown {
  const { start, end } = world.battle
  const own = indexOf(world)
  const myHits = own.hits.get(p) ?? []
  const sec = (t: number) => Math.round((t - start) / 100) / 10
  const span = (s: Span): Span => [sec(s[0]), sec(s[1])]
  // every cast up to the battle's end (cooldowns look back), and those of the battle itself: a fight cut from a
  // longer map stay (sliceWorld) keeps the earlier casts for the recharge only
  const allCasts = (world.spellsByPlayer.get(p.name) ?? []).filter((c) => c.spellInfo && (c.seq == null || c.seq > 0))
  const casts = allCasts.filter((c) => c.t >= start && c.t <= end)

  // ---- when the player could act: alive, in sight, during the fight, near their own action (inFight)
  const { actions, dead, alive, visible, near, active } = inFightOf(world, p, ctx.fight, ctx.coverageMs)
  const seenSpans = sightSpans(world, p, alive, ctx.coverageMs)
  const unseen = subtract(alive, seenSpans)
  // unseen only before they were first seen (a short gap after it, under UNSEEN_GAP_MS, is a sighting's
  // edge): they came late, the time before is not "far from the recorders"
  const firstSeen = seenSpans[0]?.[0]
  const unseenAfter = firstSeen == null ? 0 : total(intersect(unseen, [[firstSeen, end]]))
  const arrived =
    firstSeen != null && total(unseen) - unseenAfter > 0 && unseenAfter < UNSEEN_GAP_MS ? Math.round((firstSeen - start) / 1000) : null
  const away = subtract(visible, near).filter((s) => s[1] - s[0] >= 3000)
  const activeMs = total(active)
  const minutes = Math.max(1 / 60, activeMs / 60_000)

  // ---- under crowd control: nobody casts while stunned or silenced
  const controlled: Span[] = []
  for (const c of own.castsOn.get(p) ?? []) {
    if (c.kind !== 'hit' || !c.spellInfo) continue
    const caster = asPlayer(c.casterEntity)
    if (!caster || caster.friendly === p.friendly) continue
    const seconds = Math.max(0, ...gd.spellEffects(c.spellInfo.name).cc.map(([, s]) => s))
    if (seconds > 0) controlled.push([c.t, c.t + seconds * 1000])
  }
  const free = subtract(active, controlled)
  // in contact with the enemy: dealt or took their damage in the last few seconds
  const contactTimes: number[] = []
  for (const h of myHits) {
    if (h.change >= 0) continue
    const a = asPlayer(h.causerEntity)
    const b = asPlayer(h.targetEntity)
    if (!a || !b || a.friendly === b.friendly) continue
    if (a === p || b === p) contactTimes.push(h.t)
  }
  const contact = merge(contactTimes.map((t): Span => [t, t + CONTACT_MS]))
  // out of sight: what happened is unknown, so a skill may have been used there
  // (a recorder's own skills are known, even from a light copy)
  const blind =
    p.recorder != null ? [] : subtract([[start, end]], seenSpans.length ? sightSpans(world, p, [[start, end]], ctx.coverageMs) : [])

  // ---- the drop skill (comp role): held for the call
  const dropSpell = p.attackRole ? p.loadout[SLOTS.E] : -1

  // ---- per slot: uses, cooldown, what it did, stretches ready and unused
  const busyBySlot = new Map<string, Span[]>()
  const loadout = KEYS.map(([slot, key]) => ({ key, slot: SLOTS[slot], index: p.loadout[SLOTS[slot]] ?? -1 })).filter((s) => s.index > 0)
  const slots: SlotBreakdown[] = loadout.map(({ key, slot, index }) => {
    const spell = gd.spell(index)
    const uses = casts.filter((c) => c.spell === index)
    const recastMs = spell.recast * 1000
    const busy =
      recastMs > 0
        ? merge([
            ...cooldowns(
              p,
              world,
              slot,
              allCasts.filter((c) => c.spell === index),
              recastMs,
            ),
            ...blind.map((b): Span => [b[0], b[1] + recastMs]),
          ])
        : []
    busyBySlot.set(key, busy)
    return {
      key,
      spell: spell.name,
      recastS: recastMs > 0 ? Math.round(recastMs / 100) / 10 : null,
      uses: uses.map((c) => sec(c.t)),
      perMin: Math.round((uses.filter((c) => inside(active, c.t)).length / minutes) * 10) / 10,
      idle: [],
      idleS: 0,
      held: key === 'E' && index === dropSpell,
      situational: !['Q', 'W', 'E'].includes(key),
      peers: null,
      damage: 0,
      healing: 0,
      overheal: 0,
      ccS: 0,
      hits: 0,
      targets: 0,
      maxHit: 0,
    }
  })
  const cape = p.equipment[CAPE_SLOT]
  const capeSpells = cape ? gd.itemSpells(cape.base) : []
  if (capeSpells.length) {
    const procs = allCasts.filter((c) => c.t >= start && c.t <= end && capeSpells.some((s) => inFamily(c.spellInfo?.name ?? '', s)))
    slots.push({
      key: 'C',
      spell: capeSpells[0] ?? null,
      recastS: null,
      uses: procs.map((c) => sec(c.t)),
      perMin: 0,
      idle: [],
      idleS: 0,
      held: false,
      situational: true,
      peers: null,
      damage: 0,
      healing: 0,
      overheal: 0,
      ccS: 0,
      hits: 0,
      targets: 0,
      maxHit: 0,
    })
  }
  const slotOf = (spellName: string): SlotBreakdown | null => {
    for (const s of slots)
      if (s.key === 'C' ? capeSpells.some((c) => inFamily(spellName, c)) : s.spell && inFamily(spellName, s.spell)) return s
    return null
  }

  // ---- what the player did: hits, heals, CC, per slot and per 2 s slice
  const series = new Map<number, number[]>()
  const row = (t: number) => {
    const i = Math.max(0, Math.floor((t - start) / SLICE_MS))
    let r = series.get(i)
    if (!r) {
      r = [i, 0, 0, 0, 0]
      series.set(i, r)
    }
    return r
  }
  const totals = {
    damage: 0,
    healing: 0,
    overheal: 0,
    selfHealing: 0,
    taken: 0,
    ccS: 0,
    casts: casts.length,
    potions: 0,
    deaths: dead.length,
  }
  const autoAttack = { hits: 0, damage: 0, activeHits: 0 }
  const other = { hits: 0, damage: 0, healing: 0 }
  // per slot (and the basic attack): who it landed on, and its biggest hit and heal
  const targetsOf = new Map<object, Set<Player>>()
  const biggest = new Map<object, { damage: number; healing: number }>()
  const landed = (x: object, target: Player | null, amount: number, kind: 'damage' | 'healing') => {
    const top = biggest.get(x) ?? { damage: 0, healing: 0 }
    top[kind] = Math.max(top[kind], amount)
    biggest.set(x, top)
    if (!target) return
    const set = targetsOf.get(x) ?? new Set<Player>()
    set.add(target)
    targetsOf.set(x, set)
  }
  const hitVictims = new Map<string, number[]>()
  // when this player's heals landed on full health (a healer's allies falling meanwhile)
  const overhealTimes: number[] = []
  // the player's health share after each hit or heal on them: how fast each death came
  const health: { t: number; share: number }[] = []
  const lowHealth: { t: number; pct: number }[] = []
  const potionBusy = busyBySlot.get('1') ?? null
  const potions = slots.find((s) => s.key === '1')
  // only a potion that gives health back is the answer to low health (a Cleanse potion in the slot is not)
  const healthPotion = isHealthPotion(potions?.spell)
  for (const h of myHits) {
    const causer = asPlayer(h.causerEntity)
    const target = asPlayer(h.targetEntity)
    if (target === p && h.max && h.newHealth != null) health.push({ t: h.t, share: h.newHealth / h.max })
    if (target === p && h.change < 0) {
      // taken: from the other side's players (their reflect too), as metrics.damageFromOpponents and the
      // page's "Recebido"; mobs and third parties stay out
      if (causer && causer.friendly !== p.friendly) {
        totals.taken += -h.change
        ;(row(h.t)[4] as number) += -h.change
      }
      // low health with the potion ready, and no potion right after
      const max = h.max
      if (
        potions &&
        healthPotion &&
        potionBusy &&
        max &&
        h.newHealth != null &&
        h.newHealth > 0 &&
        h.newHealth / max < LOW_HP &&
        !inside(potionBusy, h.t) &&
        !inside(controlled, h.t) &&
        corroborated(world, p, h.seenBy)
      ) {
        const drank = potions.uses.some((u) => u * 1000 + start >= h.t && u * 1000 + start <= h.t + POTION_REACTION_MS)
        const last = lowHealth[lowHealth.length - 1]
        if (!drank && (!last || h.t - (last.t * 1000 + start) > 20_000))
          lowHealth.push({ t: sec(h.t), pct: Math.round((h.newHealth / max) * 100) })
      }
    }
    if (causer !== p) continue
    const auto = h.spell <= 0 || h.spellInfo.name === 'AUTO_ATTACK'
    const s = auto ? null : slotOf(h.spellInfo.name)
    if (h.change < 0 && target && target.friendly !== p.friendly && h.origin !== 'reflect') {
      const times = hitVictims.get(target.name) ?? []
      times.push(h.t)
      hitVictims.set(target.name, times)
      totals.damage += -h.change
      ;(row(h.t)[1] as number) += -h.change
      if (s) {
        s.damage += -h.change
        s.hits++
        landed(s, target, -h.change, 'damage')
      } else if (auto) {
        autoAttack.damage += -h.change
        autoAttack.hits++
        if (inside(active, h.t)) autoAttack.activeHits++
        landed(autoAttack, target, -h.change, 'damage')
      } else {
        other.damage += -h.change
        other.hits++
      }
    } else if (h.change > 0) {
      const effective = effectiveHeal(h)
      totals.healing += effective
      totals.overheal += h.change - effective
      if (h.change - effective > 0) overhealTimes.push(h.t)
      if (target === p) totals.selfHealing += effective
      const r = row(h.t)
      ;(r[2] as number) += effective
      ;(r[3] as number) += h.change - effective
      if (s) {
        s.healing += effective
        s.overheal += h.change - effective
        s.hits++
        landed(s, target, effective, 'healing')
      } else if (!auto) {
        other.healing += effective
        other.hits++
      }
    }
  }
  const ccHold = ccHolds(gd)
  for (const c of own.castsBy.get(p) ?? []) {
    if (c.kind !== 'hit' || !c.spellInfo) continue
    const target = asPlayer(c.targetEntity)
    if (!target || target.friendly === p.friendly) continue
    const cc = ccHold(c, p)?.seconds ?? 0
    if (!cc) continue
    totals.ccS += cc
    const s = slotOf(c.spellInfo.name)
    if (s) s.ccS += cc
  }
  totals.potions = potions?.uses.length ?? casts.filter((c) => c.spellInfo && consumableUse(c.spellInfo.name) === 'potion').length

  // ---- mounted during the fight
  const mounted: Span[] = []
  let since: number | null = null
  for (const m of world.mounts.get(p.name) ?? []) {
    if (m.mounted && since == null) since = m.t
    else if (!m.mounted && since != null) {
      mounted.push([since, m.t])
      since = null
    }
  }
  if (since != null) mounted.push([since, end])

  // ---- weapon skills sitting ready: 8 s or more, not under CC; healing skills only under pressure. The held
  // drop skill gets it too: never judged with a count, it is plain damage in a brawl (the page picks the lens)
  const role = playerRole(p.equipment[0]?.base)
  for (const s of slots) {
    if (s.situational) continue
    const heals = s.healing > s.damage
    // the job's own output: a healer's heals, a DPS's damage; tanks and supports are judged elsewhere
    if (!(role === 'Cura' && heals && s.healing > 0) && !(role === 'Dano' && !heals && s.damage > 0)) continue
    const busy = busyBySlot.get(s.key) ?? []
    // mounted, no skill can be used: not idle
    const usable = subtract(free, mounted)
    const window = heals ? intersect(usable, ctx.pressure) : intersect(usable, contact)
    const idle = subtract(window, busy).filter((x) => x[1] - x[0] >= IDLE_GAP_MS)
    s.idle = idle.map(span)
    s.idleS = Math.round(total(idle) / 1000)
  }

  // ---- deaths: which defensives were ready
  // (busy already covers the stretches out of sight, so "ready" means seen ready)
  // the gear's defensives, and any weapon skill that is one of their defense jobs (a Guard Rune, Fallen's E)
  const defenseRoles = p.defenseRoles.map((r) => dropSpells(p, r, gd))
  const defensiveKeys = [
    ...DEFENSIVE_KEYS,
    ...loadout
      .filter(({ key, index }) => !DEFENSIVE_KEYS.includes(key) && defenseRoles.some((d) => isDropSpell(gd.spell(index), d)))
      .map(({ key }) => key),
  ]
  health.sort((a, b) => a.t - b.t)
  const deathMarks = world.marks.filter(
    (m) => m.type === 'death' && (m.victim?.kind === 'player' ? m.victim.player === p : m.victimName === p.name),
  )
  const deaths = dead.map(([t]) => {
    // the last moment at 70%+ health in the 20 s before: from there to the death is how fast it came
    const high = health.findLast((x) => x.t < t && x.t >= t - FALL_LOOKBACK_MS && x.share >= HIGH_HP)
    return {
      t: sec(t),
      ready: defensiveKeys.filter((k) => busyBySlot.has(k) && !inside(busyBySlot.get(k) ?? [], t - 500)),
      // held by CC for most of the fall (a stun at the very end of a slow fall left time to react before it);
      // with no high health in reach, CC in the last seconds
      controlled: high
        ? total(intersect(controlled, [[high.t, t]])) >= (t - high.t) * DEATH_CC_SHARE
        : controlled.some((c) => c[1] > t - DEATH_CC_MS && c[0] < t),
      fallS: high ? Math.round((t - high.t) / 100) / 10 : null,
      // told only by one recording of the other side: a fact, never a fault (presence.ts corroborated)
      ...(corroborated(world, p, deathMarks.find((m) => m.t === t)?.seenBy) ? {} : { uncorroborated: true as const }),
    }
  })

  // ---- drops, enemy engages, quiet phases (from the phase verdicts)
  let drops: PlayerBreakdown['drops'] = null
  const engages = { hit: 0, reacted: 0, died: 0 }
  let healedEngages: PlayerBreakdown['healedEngages'] = null
  let stops: PlayerBreakdown['stops'] = null
  const quietPhases = { quiet: 0, of: 0 }
  const isHealer = role === 'Cura'
  const healed: number[] = []
  const dropDamage: number[] = []
  const dropTargets: number[] = []
  let setup: PlayerBreakdown['setup'] = null
  let supportedEngages: PlayerBreakdown['supportedEngages'] = null
  const supportedAllies: number[] = []
  // a support whose kit puts nothing on allies (a CC support: Staff of Balance) is never judged on helping
  // them: once in the fight on another ally (a shield, a cleanse, a buff, a heal) says it could
  const helpsAllies =
    role === 'Suporte' &&
    ((own.castsBy.get(p) ?? []).some((c) => {
      if (c.kind !== 'hit' || !c.spellInfo) return false
      const target = asPlayer(c.targetEntity)
      const name = c.spellInfo.name
      return !!target && target !== p && target.friendly === p.friendly && name !== 'AUTO_ATTACK' && !name.startsWith('PASSIVE_')
    }) ||
      myHits.some((h) => {
        if (h.change <= 0 || asPlayer(h.causerEntity) !== p) return false
        const target = asPlayer(h.targetEntity)
        return !!target && target !== p && target.friendly === p.friendly
      }))
  for (const ev of ctx.evaluated) {
    const r = ev.attack?.results.find((x) => x.player === p)
    if (r && r.castT != null && ['ok', 'late', 'early', 'missed', 'anchor'].includes(r.status)) {
      dropDamage.push(r.damage)
      dropTargets.push(r.targets)
    }
    const mine = (ev.attack?.setup ?? []).filter((x) => x.player === p)
    if (mine.length) {
      setup ??= { drops: 0, cc: 0, purges: 0 }
      setup.drops++
      for (const x of mine) {
        if (x.effect === 'purge') setup.purges++
        else setup.cc++
      }
    }
    // the drop's own grade (evaluate.ts tally), one player at a time: the same right and wrong as the fight's
    // accuracy; the anchor (whose landing set the drop's point) is neither graded nor excused
    if (r && !ev.attack?.otherGroup) {
      drops ??= { graded: 0, good: 0, late: 0, early: 0, notUsed: 0, missed: 0, off: 0, excused: 0 }
      const one = tally([r])
      drops.excused += one.excused
      if (one.graded) {
        drops.graded++
        if (one.good) drops.good++
        else if (r.status === 'late') drops.late++
        else if (r.status === 'early') drops.early++
        else if (r.status === 'notUsed') drops.notUsed++
        else if (r.status === 'missed') drops.missed++
        else if (!NOT_GRADED.has(r.status)) drops.off = (drops.off ?? 0) + 1
      }
    }
    const d = ev.defense
    if (d) {
      const s = d.survival.find((x) => x.player === p)
      if (s?.hit) {
        engages.hit++
        if (s.actions.length) engages.reacted++
        if (s.died) engages.died++
      }
      if (isHealer && d.ourPlayersHit >= ENGAGE_NEEDS_HEAL && inside(alive, d.enemyStart)) {
        healedEngages ??= { of: 0, healed: 0, average: 0 }
        healedEngages.of++
        const help = d.help.helpers.find((x) => x.player === p)
        if (help && help.healing > 0) {
          healedEngages.healed++
          healed.push(help.healing)
        }
      }
      if (helpsAllies && d.ourPlayersHit >= ENGAGE_NEEDS_HEAL && inside(alive, d.enemyStart)) {
        supportedEngages ??= { of: 0, helped: 0, allies: 0 }
        supportedEngages.of++
        const help = d.help.helpers.find((x) => x.player === p)
        if (help && (help.support.length || help.healing > 0)) {
          supportedEngages.helped++
          supportedAllies.push(Math.max(0, ...help.support.map((x) => x.allies)))
        }
      }
      const did = d.stoppers.did.some((x) => x.player === p)
      const could = d.stoppers.could.some((x) => x.player === p)
      if (did || could) {
        stops ??= { did: 0, could: 0 }
        if (did) stops.did++
        else stops.could++
      }
    }
    // a drop or engage while alive and in sight: did the player do anything in it?
    const { start: a, end: b } = ev.phase
    const mid = (a + b) / 2
    if (inside(alive, mid) && covered(world, p, mid, ctx.coverageMs)) {
      quietPhases.of++
      if (!actions.some((t) => t >= a - 3000 && t <= b + 3000)) quietPhases.quiet++
    }
  }
  if (healedEngages) healedEngages.average = healed.length ? Math.round(healed.reduce((x, y) => x + y, 0) / healed.length) : 0
  const avg = (v: number[]) => (v.length ? v.reduce((x, y) => x + y, 0) / v.length : 0)
  if (supportedEngages) supportedEngages.allies = Math.round(avg(supportedAllies) * 10) / 10
  const dropOutput = dropDamage.length
    ? { drops: dropDamage.length, damage: Math.round(avg(dropDamage)), targets: Math.round(avg(dropTargets) * 10) / 10, peer: null }
    : null
  // the player's loot is known when a recorder that keeps it (it saw some loot in the battle) saw the player:
  // recorded them, or saw a hit they dealt or took. null: no recorder kept the loot (apps before 0.9.8)
  const lootRecorders = new Set((world.loots ?? []).filter((l) => l.t >= start && l.t <= end).flatMap((l) => l.seenBy ?? []))
  const lootKnown = !lootRecorders.size
    ? null
    : (p.recorder != null && lootRecorders.has(p.recorder)) || myHits.some((h) => h.seenBy.some((r) => lootRecorders.has(r)))
  // a healer: allies of ours who died while this player's healing was landing on full health
  let overhealFalls: number | undefined
  if (role === 'Cura') {
    overhealFalls = 0
    for (const m of world.marks) {
      if (m.type !== 'death' || m.t < start || m.t > end) continue
      const victim = asPlayer(m.victim) ?? world.players.get(m.victimName) ?? null
      if (!victim || victim === p || victim.friendly !== p.friendly) continue
      if (overhealTimes.some((x) => x >= m.t - OVERHEAL_FALL_MS && x <= m.t)) overhealFalls++
    }
  }
  // enemy deaths while this player fought, and the ones they had a hand in
  const kills = { took: 0, of: 0 }
  for (const m of world.marks) {
    if (m.type !== 'death') continue
    const victim = asPlayer(m.victim) ?? world.players.get(m.victimName) ?? null
    // the kill that ends the battle sits on the last instant of the fight window (its end is exclusive)
    if (!victim || victim.friendly === p.friendly || !(inside(alive, m.t) || inside(alive, m.t - 1))) continue
    kills.of++
    if ((hitVictims.get(victim.name) ?? []).some((t) => t >= m.t - ASSIST_MS && t <= m.t)) kills.took++
  }

  return {
    role,
    guild: p.guild,
    source: p.recorder != null ? 'app' : 'estimate',
    active: active.map(span),
    activeS: Math.round(activeMs / 1000),
    dead: dead.map(span),
    unseen: unseen.filter((s) => s[1] - s[0] >= UNSEEN_GAP_MS).map(span),
    seenShare: seenShare(world, p, ctx.fight, ctx.coverageMs, dead),
    ...(arrived != null ? { arrived } : {}),
    away: away.map(span),
    mounted: intersect(mounted, active).map(span),
    // the first state is where the battle began (sliceWorld), not a change
    mountChanges: (world.mounts.get(p.name) ?? [])
      .filter((m, i, list) => m.t > start && m.t <= end && (i === 0 || list[i - 1]?.mounted !== m.mounted))
      .map((m) => ({ at: sec(m.t), mounted: m.mounted })),
    // known only when a recorder that keeps the loot saw the player: else unknown, not none
    ...(lootKnown === false ? { lootUnseen: true as const } : {}),
    loot: lootKnown
      ? (world.loots ?? [])
          .filter((l) => l.looter === p.name && l.t >= start && l.t <= end)
          .map((l) => ({
            at: sec(l.t),
            from: l.from,
            item: l.silver || l.item <= 0 ? null : (gd.item(l.item)?.uniqueName ?? null),
            // the game counts silver in ten-thousandths
            quantity: l.silver ? Math.round(l.quantity / SILVER_UNIT) : l.quantity,
            silver: l.silver,
          }))
      : undefined,
    controlled: intersect(controlled, active).map(span),
    slots: slots.map((s) => ({
      ...s,
      damage: Math.round(s.damage),
      healing: Math.round(s.healing),
      overheal: Math.round(s.overheal),
      ccS: Math.round(s.ccS * 10) / 10,
      targets: targetsOf.get(s)?.size ?? 0,
      maxHit: Math.round((s.healing > s.damage ? biggest.get(s)?.healing : biggest.get(s)?.damage) ?? 0),
    })),
    autoAttack: {
      hits: autoAttack.hits,
      damage: Math.round(autoAttack.damage),
      targets: targetsOf.get(autoAttack)?.size ?? 0,
      maxHit: Math.round(biggest.get(autoAttack)?.damage ?? 0),
      perMin: Math.round((autoAttack.activeHits / minutes) * 10) / 10,
    },
    other: { hits: other.hits, damage: Math.round(other.damage), healing: Math.round(other.healing) },
    series: [...series.values()].sort((a, b) => (a[0] as number) - (b[0] as number)).map((r) => r.map(Math.round)),
    sliceSeconds: SLICE_MS / 1000,
    totals: totalsOf(totals, ctx.metrics?.get(p.name)),
    drops,
    engages,
    healedEngages,
    stops,
    dropOutput,
    setup,
    supportedEngages,
    kills,
    frontRank: null,
    average: null,
    deaths,
    lowHealth,
    ...(overhealFalls == null ? {} : { overhealFalls }),
    quietPhases,
    rank: null,
    notes: [],
  }
}

/**
 * The first of ours to die, early in the fight: a caller's first question about positioning. Early = in the first
 * quarter of the fighting (from the first ally in it to the last), among the first three deaths of ours.
 */
function earlyDeaths(all: Record<string, PlayerBreakdown>): void {
  const list = Object.values(all)
  const starts = list.flatMap((b) => b.active.map((s) => s[0]))
  const ends = list.flatMap((b) => b.active.map((s) => s[1]))
  if (!starts.length) return
  const from = Math.min(...starts)
  const to = Math.max(...ends)
  const firsts = list
    .flatMap((b) => (b.deaths[0] ? [{ b, t: b.deaths[0].t }] : []))
    .sort((x, y) => x.t - y.t)
    .slice(0, EARLY_DEATHS)
  firsts.forEach((x, i) => {
    if (x.t - from <= (to - from) * EARLY_SHARE) x.b.earlyDeath = { at: x.t, order: i + 1 }
  })
}

/** A damage dealer with this many casts of damaging skills and less damage than this: its hits were out of view (hitsUnseen). */
const UNSEEN_CASTS = 20
const UNSEEN_DAMAGE = 500
/**
 * Players in the fight (both sides) per recorder of the whole fight from which the recorders can miss part
 * of it: one recorder misses part of a 100-player fight, three see most of a 200-player one.
 */
const UNSEEN_PER_RECORDER = 100
/** This many of our allies with their hits out of view: our damage is undercounted (no winner on damage). */
export const UNDERCOUNT_ALLIES = 3
/** Players of the same role from which kill participation is judged against their median. */
const KILL_PEERS = 10

/** A guild with fewer players than this in the battle is averaged with every ally instead. */
const GUILD_MIN_PLAYERS = 3

/** Each player's numbers against the average of their guild in this battle (or every ally of ours). */
function averages(all: Record<string, PlayerBreakdown>): void {
  // the averages' players: enough fighting time, a weapon seen, seen in most of the fight, and their hits in
  // view (a player whose damage never reached the recordings would pull the guild's down)
  const list = Object.values(all).filter(
    (b) => b.activeS >= MIN_ACTIVE_S && b.role !== UNSEEN_WEAPON && b.seenShare >= SEEN_PARTIAL && !b.hitsUnseen,
  )
  const mean = (values: (number | null | undefined)[]) => {
    const v = values.filter((x): x is number => x != null && Number.isFinite(x))
    return v.length >= 2 ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 100) / 100 : null
  }
  const perMin = (x: PlayerBreakdown, v: number) => v / Math.max(1, x.activeS / 60)
  for (const b of Object.values(all)) {
    // whose weapon nobody saw, or who fought under a minute, is compared with no one
    if (b.role === UNSEEN_WEAPON || b.activeS < MIN_ACTIVE_S) continue
    const guild = list.filter((x) => x.guild === b.guild && b.guild)
    const scope: BreakdownAverage['scope'] = guild.length >= GUILD_MIN_PLAYERS ? 'guild' : 'allies'
    const group = scope === 'guild' ? guild : list
    if (group.length < 2) continue
    const same = group.filter((x) => x.role === b.role)
    const idleShare: Record<string, number> = {}
    for (const key of ['Q', 'W', 'E']) {
      const shares = same.map((x) => {
        const s = x.slots.find((y) => y.key === key)
        return s && judged(x, s) && x.activeS ? s.idleS / x.activeS : null
      })
      const m = mean(shares)
      if (m != null) idleShare[key] = m
    }
    b.average = {
      scope,
      name: scope === 'guild' ? b.guild : 'aliados',
      players: group.length,
      sameRole: same.length,
      takenPerMin: mean(group.map((x) => perMin(x, x.totals.taken))),
      potions: mean(group.map((x) => x.totals.potions)),
      deaths: mean(group.map((x) => x.totals.deaths)),
      controlledS: mean(group.map((x) => x.controlled.reduce((n, s) => n + s[1] - s[0], 0))),
      takenPerMinRole: mean(same.map((x) => perMin(x, x.totals.taken))),
      controlledRole: mean(same.map((x) => x.controlled.reduce((n, s) => n + s[1] - s[0], 0))),
      damagePerMin: mean(same.map((x) => perMin(x, x.totals.damage))),
      healingPerMin: mean(same.map((x) => perMin(x, x.totals.healing))),
      ccPerMin: mean(same.map((x) => perMin(x, x.totals.ccS))),
      dropsGood: mean(same.map((x) => (x.drops?.graded ? x.drops.good / x.drops.graded : null))),
      dropDamage: mean(same.map((x) => (x.dropOutput && x.dropOutput.drops >= 2 ? x.dropOutput.damage : null))),
      dropTargets: mean(same.map((x) => (x.dropOutput && x.dropOutput.drops >= 2 ? x.dropOutput.targets : null))),
      killShare: mean(same.map((x) => (x.kills.of >= 3 ? x.kills.took / x.kills.of : null))),
      healedShare: mean(same.map((x) => (x.healedEngages?.of ? x.healedEngages.healed / x.healedEngages.of : null))),
      supportedShare: mean(same.map((x) => (x.supportedEngages?.of ? x.supportedEngages.helped / x.supportedEngages.of : null))),
      idleShare,
    }
  }
}

/**
 * Damage dealers whose hits were out of view (hitsUnseen): many casts of damaging skills (someone dealt
 * damage with them in this fight) with almost no damage seen, or, in a big fight, many casts with no
 * output of any kind (every player of that weapon out of view). In a small fight everyone is in view: a
 * support build of a DPS weapon (an Occult staff with a shield, Mimic and Arcane Corridor) really deals
 * no damage and stays judged.
 */
export function markHitsUnseen(all: Record<string, PlayerBreakdown>, playersInFight: number, wholeRecorders = 1): void {
  // how much of the fight the recorders could miss: its size for each recorder of the whole fight
  const crowded = playersInFight >= UNSEEN_PER_RECORDER * Math.max(1, wholeRecorders)
  const damaging = new Set(Object.values(all).flatMap((b) => b.slots.filter((s) => s.damage > 0).map((s) => s.spell)))
  for (const b of Object.values(all)) {
    const t = b.totals
    if (b.role !== 'Dano' || t.damage >= UNSEEN_DAMAGE) continue
    const damagingCasts = b.slots.filter((s) => damaging.has(s.spell)).reduce((n, s) => n + s.uses.length, 0)
    const nothingSeen = crowded && t.casts >= UNSEEN_CASTS && t.healing < UNSEEN_DAMAGE && t.ccS < 1
    if (damagingCasts >= UNSEEN_CASTS || nothingSeen) b.hitsUnseen = true
  }
}

/** Is a skill's idle time judged for this player (the job's own output: a healer's heals, a DPS's damage)? */
function judged(b: PlayerBreakdown, s: SlotBreakdown): boolean {
  if (s.situational || s.held) return false
  const heals = s.healing > s.damage
  return (b.role === 'Cura' && heals && s.healing > 0) || (b.role === 'Dano' && !heals && s.damage > 0)
}

/** Like for like: skill use rate against the same weapon, output per minute within the same role. */
function compare(weapon: (name: string) => string | null, all: Record<string, PlayerBreakdown>): void {
  const enough = Object.entries(all).filter(([, b]) => b.activeS >= MIN_ACTIVE_S && b.role !== UNSEEN_WEAPON)
  for (const [name, b] of enough) {
    const same = enough.filter(([n]) => n !== name && weapon(n) && weapon(n) === weapon(name)).map(([, x]) => x)
    for (const s of b.slots) {
      if (s.situational || !same.length) continue
      const rates = same
        .map((x) => x.slots.find((y) => y.key === s.key && y.spell === s.spell)?.perMin)
        .filter((v): v is number => v != null)
      if (rates.length) s.peers = { n: rates.length, median: medianOf(rates), best: Math.max(...rates) }
    }
    // a healer's overheal against the others with the same weapon (a channeled heal overheals by design)
    if (b.role === 'Cura') {
      const shares = same
        .filter((x) => x.totals.healing + x.totals.overheal > 0)
        .map((x) => overhealShare(x.totals.healing, x.totals.overheal))
      b.overhealPeer = shares.length ? Math.round(medianOf(shares) * 100) / 100 : null
    }
    const metric = b.role === 'Cura' ? 'healing' : b.role === 'Dano' ? 'damage' : 'cc'
    const value = (x: PlayerBreakdown) =>
      (metric === 'healing' ? x.totals.healing : metric === 'damage' ? x.totals.damage : x.totals.ccS) / Math.max(1, x.activeS / 60)
    // a damage dealer whose hits were out of view is neither ranked nor a peer to rank the others against
    const role = enough.filter(([, x]) => x.role === b.role && !(metric === 'damage' && x.hitsUnseen)).map(([, x]) => value(x))
    const out = b.dropOutput
    if (out && out.drops >= 3) {
      // DPS by damage per drop; tanks and supports by the enemies their drop skill caught (CC, not damage)
      const metric = (x: PlayerBreakdown) => (b.role === 'Dano' ? (x.dropOutput?.damage ?? 0) : (x.dropOutput?.targets ?? 0))
      const others = enough.filter(([n, x]) => n !== name && x.role === b.role && (x.dropOutput?.drops ?? 0) >= 3).map(([, x]) => metric(x))
      if (others.length >= 2) out.peer = Math.round(medianOf(others) * 10) / 10
    }
    // kill participation against the same role's, in a big fight (with 45 kills nobody takes part in many)
    if (b.kills.of >= 3) {
      const shares = enough
        .filter(([, x]) => x.role === b.role && x.kills.of >= 3 && !x.hitsUnseen)
        .map(([, x]) => x.kills.took / x.kills.of)
      if (shares.length >= KILL_PEERS) b.kills.peer = Math.round(medianOf(shares) * 100) / 100
    }
    if (b.role === 'Tanque / engage') {
      const taken = (x: PlayerBreakdown) => x.totals.taken / Math.max(1, x.activeS / 60)
      const tanks = enough.filter(([, x]) => x.role === b.role).map(([, x]) => taken(x))
      if (tanks.length >= 3)
        b.frontRank = { perMin: Math.round(taken(b)), place: tanks.filter((v) => v > taken(b)).length + 1, of: tanks.length }
    }
    // the same weapon first: each weapon deals its own way (a Perma's burst, a bow's stream); the role when too few
    const sameWeapon = enough
      .filter(([n, x]) => x.role === b.role && weapon(n) && weapon(n) === weapon(name) && !(metric === 'damage' && x.hitsUnseen))
      .map(([, x]) => value(x))
    const pool = sameWeapon.length >= 3 ? sameWeapon : role
    if (pool.length >= 3 && !(metric === 'damage' && b.hitsUnseen))
      b.rank = {
        metric,
        perMin: Math.round(value(b) * 10) / 10,
        place: pool.filter((v) => v > value(b)).length + 1,
        of: pool.length,
        ...(pool === sameWeapon ? { weapon: true } : {}),
      }
  }
}

/** Cooldown stretches of one slot: from each use until the skill was ready again. */
function cooldowns(p: Player, world: World, slot: number, uses: Cast[], recastMs: number): Span[] {
  const updates = (world.cooldownUpdates.get(p.name) ?? []).filter((u) => u.slot === slot)
  const boosts = world.boosts.get(p.name) ?? []
  // before the first use we don't know: assume the skill was on cooldown for one recast from the start
  const out: Span[] = [[world.battle.start - 1, world.battle.start + recastMs]]
  uses.forEach((c, i) => {
    const next = uses[i + 1]?.t ?? Number.POSITIVE_INFINITY
    let ready = c.t + recastMs
    // the server's recalculation (recorders): the latest one before the next use wins
    for (const u of updates) if (u.t >= c.t && u.t < next) ready = u.end
    for (const b of boosts) {
      if (b.t <= c.t || b.t >= ready) continue
      for (const [resetSlot, amount, relative] of b.reset) {
        if (resetSlot !== 'all' && SLOTS[resetSlot as SlotName] !== slot) continue
        ready = Math.max(b.t, ready - (relative ? amount * (ready - b.t) : amount * 1000))
      }
      for (const [value, seconds] of b.haste) ready = Math.max(b.t, ready - seconds * 1000 * value)
    }
    out.push([c.t, ready])
  })
  return merge(out)
}

const asPlayer = (e: Entity | null): Player | null => (e?.kind === 'player' ? e.player : null)
const inside = (spans: Span[], t: number) => spans.some((s) => t >= s[0] && t < s[1])
const medianOf = (values: number[]) => {
  const v = [...values].sort((a, b) => a - b)
  const m = Math.floor(v.length / 2)
  return v.length % 2 ? (v[m] as number) : ((v[m - 1] as number) + (v[m] as number)) / 2
}

const k = (n: number) => (n >= 10_000 ? `${Math.round(n / 1000)}k` : Math.round(n).toLocaleString('pt-BR'))
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const rate = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })
const SLOT_WORD: Record<string, string> = { R: 'peito', D: 'cabeça', F: 'bota', '1': 'poção' }
/** A role's players in a sentence ("a média dos curadores"): weapon-roles.ts ROLE_PLURAL. */
const roleGroup = (role: PlayerRole) =>
  role === UNSEEN_WEAPON ? '' : role === 'Dano' ? ROLE_PLURAL[role] : ROLE_PLURAL[role].toLowerCase()
const METRIC_WORD = { healing: 'Cura', damage: 'Dano', cc: 'CC' } as const

/** Plain facts, most useful first: only what the player can act on, with the context to read it. */
function notesOf(b: PlayerBreakdown, spellLabel: (spell: string) => string, weapon: string | null): BreakdownNote[] {
  const notes: BreakdownNote[] = []
  const tones: NonNullable<PlayerBreakdown['tones']> = {}
  b.tones = tones
  const add = (tone: BreakdownNote['tone'], text: string, at?: number, topic?: BreakdownNote['topic']) =>
    notes.push({ tone, text, ...(at == null ? {} : { at }), ...(topic ? { topic } : {}) })
  const name = (s: SlotBreakdown) => `${s.key} (${s.spell ? spellLabel(s.spell) : '?'})`
  // a weapon skill that is a defense (a Guard Rune on W): its key and name
  const slotWord = (key: string) => {
    const s = b.slots.find((x) => x.key === key)
    return s ? name(s) : key
  }
  const t = b.totals

  // drops: the comp's own verdicts
  const d = b.drops
  if (d?.graded) {
    const off = [
      d.late && `${d.late} atrasado${d.late > 1 ? 's' : ''}`,
      d.early && `${d.early} adiantado${d.early > 1 ? 's' : ''}`,
      d.missed && `${d.missed} sem acertar ninguém`,
      d.off && `${d.off} longe do ponto do drop`,
      d.notUsed && `${d.notUsed} sem usar com a skill pronta e no alcance`,
    ]
      .filter(Boolean)
      .join(', ')
    const share = d.good / d.graded
    const tone = share >= DROPS_GOOD ? 'good' : share >= DROPS_WARN ? 'info' : 'warn'
    tones.drops = tone === 'info' ? null : tone
    add(
      tone,
      `Drops: certo em ${d.good} de ${d.graded}${off ? ` (${off})` : ''}${d.excused ? `; outros ${d.excused} não contam (recarga, longe, derrubado ou fora de vista)` : ''}.`,
      undefined,
      'drop',
    )
  }
  // the role's job in enemy engages
  const he = b.healedEngages
  if (he?.of)
    add(
      he.healed / he.of >= 0.8 ? 'good' : 'warn',
      `Engages inimigos que pegaram ${ENGAGE_NEEDS_HEAL}+ aliados: curou em ${he.healed} de ${he.of}${he.healed ? ` (média ${k(he.average)} por engage)` : ''}.`,
    )
  const st = b.stops
  if (st && (st.did || st.could) && (b.role === 'Tanque / engage' || b.role === 'Suporte')) {
    if (st.did) add('good', `Parou ${st.did} engage${st.did > 1 ? 's' : ''} inimigo${st.did > 1 ? 's' : ''} com CC.`)
    if (st.could)
      add(
        'warn',
        `Em ${st.could} engage${st.could > 1 ? 's' : ''} inimigo${st.could > 1 ? 's' : ''} tinha CC pronto e quem abria no alcance, e não usou nem logo depois.`,
      )
  }
  // the role's job in our drops and kills
  const out = b.dropOutput
  if (out && out.drops >= 2) {
    const dps = b.role === 'Dano'
    const mine = dps ? out.damage : out.targets
    const tone = out.peer == null || out.peer <= 0 ? 'info' : mine >= out.peer * 1.2 ? 'good' : mine < out.peer * 0.4 ? 'warn' : 'info'
    add(
      tone,
      dps
        ? `Nos ${out.drops} drops em que soltou a skill: média de ${k(out.damage)} de dano e ${rate(out.targets)} inimigos acertados por drop${out.peer ? `; mediana dos DPS: ${k(out.peer)}` : ''}.`
        : `Nos ${out.drops} drops em que soltou a skill: pegou em média ${rate(out.targets)} inimigos por drop${out.peer ? `; mediana dos ${roleGroup(b.role)}: ${rate(out.peer)}` : ''}.`,
      undefined,
      'drop',
    )
  }
  const su = b.setup
  if (su && su.drops >= 2 && b.role !== 'Cura')
    add(
      'good',
      `Preparou ${su.drops} drop${su.drops > 1 ? 's' : ''} com ${[su.cc && `${su.cc} CC`, su.purges && `${su.purges} purge${su.purges > 1 ? 's' : ''}`].filter(Boolean).join(' e ')} nos inimigos em volta.`,
      undefined,
      'drop',
    )
  const se = b.supportedEngages
  if (se?.of)
    add(
      se.helped / se.of >= 0.7 ? 'good' : 'warn',
      `Engages inimigos que pegaram ${ENGAGE_NEEDS_HEAL}+ aliados: ajudou (escudo, limpeza, buff ou cura) em ${se.helped} de ${se.of}${se.allies ? ` (até ${rate(se.allies)} aliados por vez, em média)` : ''}.`,
    )
  if (b.hitsUnseen)
    add(
      'info',
      `Usou ${t.casts} skills, mas quase nenhum acerto dele chegou a quem gravou: os alvos estavam longe da gravação (o jogo só manda os acertos para quem está perto). O dano dele não entra no ranking nem nos abates.`,
    )
  if (b.kills.of >= 3 && b.role !== 'Cura' && !b.hitsUnseen) {
    const share = b.kills.took / b.kills.of
    const peer = b.kills.peer
    const tone =
      b.role !== 'Dano'
        ? 'info'
        : peer != null
          ? share >= peer * 1.5 && share > 0
            ? 'good'
            : share < peer * 0.5
              ? 'warn'
              : 'info'
          : share >= KILLS_GOOD
            ? 'good'
            : share < KILLS_WARN
              ? 'warn'
              : 'info'
    tones.kills = tone === 'info' ? null : tone
    add(
      tone,
      `Acertou a vítima nos 10 s antes de ${b.kills.took} dos ${b.kills.of} abates inimigos enquanto lutava${peer != null ? `; mediana dos ${roleGroup(b.role)}: ${Math.round(peer * 100)}%` : ''}.`,
    )
  }
  const fr = b.frontRank
  if (fr) add('info', `Dano recebido por minuto: ${fr.place}º de ${fr.of} tanques (quem mais segurou a frente).`)
  // the first of ours to fall, early: where they stood
  const early = b.earlyDeath
  const front = b.role === 'Tanque / engage' || b.role === 'Suporte'
  if (early)
    add(
      front ? 'info' : 'warn',
      `Foi ${early.order === 1 ? 'o primeiro' : `o ${early.order}º`} dos nossos a morrer, aos ${clock(early.at)}, no começo da luta: ${front ? 'comum para quem abre na frente' : 'vale rever a posição'}.`,
      early.at,
    )
  // deaths: a fault only when something could have been pressed (not under CC, not a burst of a second or two)
  for (const x of b.deaths) {
    const ready = x.ready.map((key) => SLOT_WORD[key] ?? slotWord(key)).join(', ')
    const avail = x.ready.length > 1 ? 'disponíveis' : 'disponível'
    const burst = x.fallS != null && x.fallS <= BURST_FALL_S
    if (!x.ready.length) add('info', `Morreu aos ${clock(x.t)} com as defensivas em recarga.`, x.t)
    else if (x.uncorroborated)
      add('info', `Morreu aos ${clock(x.t)}; só uma gravação do outro lado viu a queda, então ela não conta como erro.`, x.t)
    else if (x.controlled) add('info', `Morreu aos ${clock(x.t)} sob CC: ${ready} ${avail}, mas sem como usar.`, x.t)
    else if (burst)
      add(
        'info',
        `Morreu aos ${clock(x.t)} numa rajada (de 70% de vida a morto em ${rate(x.fallS ?? 0)} s): ${ready} ${avail}, sem tempo de reagir.`,
        x.t,
      )
    else
      add(
        'bad',
        `Morreu aos ${clock(x.t)} com ${ready} ${avail}${x.fallS != null ? ` (caiu de 70% de vida em ${rate(x.fallS)} s)` : ''}.`,
        x.t,
      )
  }
  for (const x of b.lowHealth.slice(0, 2)) add('warn', `Chegou a ${x.pct}% de vida aos ${clock(x.t)} com a poção pronta e não tomou.`, x.t)
  if (b.lowHealth.length > 2)
    add('warn', `E mais ${b.lowHealth.length - 2} vez${b.lowHealth.length > 3 ? 'es' : ''} com vida baixa e poção pronta.`)
  if (b.engages.hit >= 3)
    b.engages.reacted / b.engages.hit < 0.5
      ? add('warn', `Atingido em ${b.engages.hit} engages inimigos; usou defensiva, poção ou bota em ${b.engages.reacted}.`)
      : add('good', `Reagiu (defensiva, poção ou bota) em ${b.engages.reacted} dos ${b.engages.hit} engages inimigos em que foi atingido.`)
  // weapon skills: long stretches ready, and the same weapon's rhythm
  for (const s of b.slots) {
    if (s.situational || s.idleS < (s.healing > s.damage ? 30 : 20)) continue
    const longest = s.idle.reduce((m, x) => (x[1] - x[0] > m[1] - m[0] ? x : m), [0, 0] as Span)
    const heals = s.healing > s.damage
    add(
      'warn',
      `${name(s)} ficou pronta e parada por trechos de 8 s ou mais ${heals ? 'enquanto os aliados tomavam muito dano' : 'em contato com o inimigo'}: ${s.idleS} s no total (maior ${Math.round(longest[1] - longest[0])} s, aos ${clock(longest[0])}).`,
      longest[0],
      // the drop skill held for the call: idle only in a brawl
      s.held ? 'brawl' : undefined,
    )
  }
  for (const s of b.slots) {
    const peers = s.peers
    if (!peers || s.perMin >= peers.median * 0.6 || peers.median < 0.5) continue
    add(
      'warn',
      `${name(s)}: ${rate(s.perMin)} usos/min; ${peers.n === 1 ? 'o outro' : `os outros ${peers.n}`} com ${weapon ?? 'a mesma arma'}: ${rate(peers.median)}/min.`,
      undefined,
      // the drop skill is held for the call with a count: its rhythm matters only in a brawl
      s.held ? 'brawl' : undefined,
    )
  }
  // presence: alive and in sight but away from the action, or mounted in the middle of it
  const awayS = Math.round(total(b.away))
  if (awayS >= AWAY_NOTE_S && awayS >= (b.activeS + awayS) * AWAY_NOTE_SHARE) tones.away = 'warn'
  if (tones.away)
    add('warn', `Ficou ${awayS} s longe da ação durante a luta (vivo e à vista, sem usar skill, bater, curar ou apanhar).`, b.away[0]?.[0])
  const mountedS = Math.round(total(b.mounted))
  if (mountedS >= MOUNTED_NOTE_S)
    add(
      b.role === 'Tanque / engage' || mountedS < b.activeS * 0.15 ? 'info' : 'warn',
      `Ficou ${mountedS} s montado durante a luta (montado não usa skill).`,
      b.mounted[0]?.[0],
    )
  // exposure: the backline under CC or taking damage far beyond the same role (the front is meant to take it)
  const A = b.average
  const ccS = Math.round(total(b.controlled))
  if ((b.role === 'Cura' || b.role === 'Dano') && A?.controlledRole && ccS >= EXPOSED_MIN_CC_S && ccS >= A.controlledRole * EXPOSED_FACTOR)
    add(
      'warn',
      `Ficou ${ccS} s sob CC, ${rate(ccS / A.controlledRole)}× a média dos ${roleGroup(b.role)} ${A.scope === 'guild' ? 'da guild' : 'aliados'} (${Math.round(A.controlledRole)} s): posição exposta.`,
    )
  const takenPerMin = t.taken / Math.max(1, b.activeS / 60)
  if (b.role === 'Cura' && A?.takenPerMinRole && b.activeS >= MIN_ACTIVE_S && takenPerMin >= A.takenPerMinRole * EXPOSED_FACTOR)
    add(
      'warn',
      `Recebeu ${k(takenPerMin)} de dano por minuto, ${rate(takenPerMin / A.takenPerMinRole)}× a média dos curadores ${A.scope === 'guild' ? 'da guild' : 'aliados'}: foi muito focado, posição exposta.`,
    )
  // role context
  if (b.role === 'Cura') {
    const self = t.selfHealing / Math.max(1, t.healing)
    if (t.healing > 0 && self >= SELF_HEAL_SHARE)
      add('info', `${Math.round(self * 100)}% da cura efetiva dele foi nele mesmo (apanhou muito, sobrou menos para o grupo).`)
    const over = overhealShare(t.healing, t.overheal)
    // half the healing on full bars is ordinary in a ZvZ (heals over time, area heals): only far past it, past
    // the others with the same weapon (a channeled heal overheals by design), and with allies falling while
    // it went on full health, is a fault
    const pct = Math.round(over * 100)
    const peer = b.overhealPeer
    const peerText = peer != null ? `; com a mesma arma: ${Math.round(peer * 100)}%` : ''
    const falls = b.overhealFalls ?? 0
    if (over >= OVERHEAL_HIGH) {
      // nobody else with the weapon to compare with: a channeled or area heal overheals by design, so context
      if (peer == null) add('info', `${pct}% da cura foi overheal (comum com cura contínua e em área numa luta grande).`)
      else if (falls && over >= peer + OVERHEAL_PEER_GAP) {
        tones.overheal = 'warn'
        add(
          'warn',
          `${pct}% da cura foi overheal e ${falls} aliado${falls > 1 ? 's' : ''} morre${falls > 1 ? 'ram' : 'u'} enquanto ela caía em quem já estava cheio${peerText}.`,
        )
      } else if (over < peer + OVERHEAL_PEER_GAP)
        add('info', `${pct}% da cura foi overheal, como os outros com a mesma arma (${Math.round(peer * 100)}%).`)
      else add('info', `${pct}% da cura foi overheal, sem aliado morrendo enquanto ela sobrava${peerText}.`)
    } else if (over >= OVERHEAL_NOTE) add('info', `${pct}% da cura foi overheal (comum com cura contínua e em área numa luta grande).`)
  }
  const q = b.quietPhases
  if (q.quiet >= 3 && q.quiet / Math.max(1, q.of) >= 0.25)
    add(
      'warn',
      `Sem nenhuma skill ou acerto em ${q.quiet} de ${q.of} drops e engages em que estava vivo e à vista: pode estar reposicionando, mas vale conferir.`,
    )
  const r = b.rank
  if (r)
    add(
      r.place <= Math.ceil(r.of / 3) ? 'good' : 'info',
      r.weapon
        ? `${METRIC_WORD[r.metric]} por minuto na luta: ${r.place}º de ${r.of} com ${weapon ?? 'a mesma arma'}.`
        : `${METRIC_WORD[r.metric]} por minuto na luta: ${r.place}º de ${r.of} ${roleGroup(b.role)}${r.metric === 'cc' ? '' : ' (cada arma rende diferente: compare com cuidado)'}.`,
    )
  // what was used, for reference
  const potion = b.slots.find((s) => s.key === '1')
  const boots = b.slots.find((s) => s.key === 'F')
  const cape = b.slots.find((s) => s.key === 'C')
  const used = [
    potion && (potion.uses.length ? `poção ${potion.uses.length}× (${potion.uses.map(clock).join(', ')})` : 'nenhuma poção'),
    boots && `bota ${boots.uses.length}×`,
    cape?.uses.length && `capa ${cape.uses.length} ativaç${cape.uses.length > 1 ? 'ões' : 'ão'}`,
  ].filter(Boolean)
  if (used.length) add('info', `Na luta: ${used.join(' · ')}.`)
  if (b.source === 'estimate') add('info', 'Sem o app: visto pelos gravadores; recargas pela base do jogo, sem redução.')
  // little fighting time (came late, fell early): the numbers have little behind them, and no comparisons
  if (b.activeS < MIN_ACTIVE_S)
    notes.unshift({
      tone: 'info',
      text: `Esteve na luta só ${b.activeS} s: pouco tempo para os números dizerem muito, e sem comparação com os outros.`,
    })
  // seen only from the moment they came: said so, not "far from the recorders"
  const seen = Math.round(b.seenShare * 100)
  if (b.seenShare >= SEEN_BARELY && b.seenShare < SEEN_WELL)
    notes.unshift({
      tone: 'info',
      text:
        b.arrived != null
          ? `Chegou aos ${clock(b.arrived)}: visto só a partir dali (${seen}% da luta), então dano, cura e acertos contam só dali em diante.`
          : `Visto em ${seen}% da luta: o que fez longe de quem gravava não aparece, então dano, cura e acertos podem estar abaixo do real.`,
    })
  // barely seen: what is missing is unknown, so nothing is held against them (a player seen in 24% of the
  // fight read "hit 0 of the 24 kills", 2026-12-04)
  if (b.seenShare != null && b.seenShare < SEEN_BARELY) {
    for (const note of notes) if (note.tone === 'warn' || note.tone === 'bad') note.tone = 'info'
    for (const k of Object.keys(tones) as (keyof typeof tones)[]) tones[k] = null
    notes.unshift({
      tone: 'info',
      text:
        b.arrived != null
          ? `Chegou aos ${clock(b.arrived)}: visto só a partir dali (${seen}% da luta), então os números dele são parciais e nada aqui conta como erro.`
          : `Visto em só ${seen}% da luta (longe de quem gravava): os números dele são parciais, então nada aqui conta como erro.`,
    })
  }
  return notes
}

/**
 * Away from the action this long, and this share of the fight, is worth a word: the note, the player's
 * page and the Brawl tab's presence table read the same rule (PlayerBreakdown.tones.away).
 */
const AWAY_NOTE_S = 20
const AWAY_NOTE_SHARE = 0.15
/** Drops right: from this share good, under the other worth a look (the note, the page's tile and the overview's ring). */
export const DROPS_GOOD = 0.7
export const DROPS_WARN = 0.5
/** Kill participation of a damage dealer when too few of the same role fought to take their median. */
const KILLS_GOOD = 0.4
const KILLS_WARN = 0.15
/** A healer's overheal: said from OVERHEAL_NOTE; a fault only from OVERHEAL_HIGH, above the same weapon by OVERHEAL_PEER_GAP, with allies falling meanwhile. */
const OVERHEAL_NOTE = 0.5
const OVERHEAL_HIGH = 0.7
const OVERHEAL_PEER_GAP = 0.1
/** An ally falling this soon after one of the healer's heals landed on full health. */
const OVERHEAL_FALL_MS = 5000
/** Mounted this long while fighting. */
const MOUNTED_NOTE_S = 15
/** A backline player this many times the same role's CC or damage taken stood exposed. */
const EXPOSED_FACTOR = 1.6
const EXPOSED_MIN_CC_S = 10
/** A healer's own share of their healing from which it is said. */
const SELF_HEAL_SHARE = 0.4
