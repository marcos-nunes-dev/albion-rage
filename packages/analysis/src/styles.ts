// Fight styles: with a count (the caller counts, the team drops together: each drop is judged) or without
// one (brawl: the team goes in and hits the softest targets until they fall: judged by pressure, focus and
// presence). Big fights mix both (a brawl front, a bomb squad, a clap front with a count), so the style is
// read per player and per group, and the report keeps both readings: the page opens on the detected style
// and the reader can switch or regroup without any new analysis (docs/fight-styles.md).

import type { GameData } from '@ang/game-data'
import { battleMountOf, mountedAt } from './battle-mounts'
import { fightWindows } from './breakdown'
import { callConfirmsDrop } from './calls'
import { cleansedSomething, isCleanse, isPurge, ownUses, purgedSomething, purgeOfOurFight } from './cleanse'
import { SLOTS } from './comp'
import { ccKindOf } from './control'
import { MAX_COOLDOWN_REDUCTION, stageRecast } from './cooldown'
import type { PhaseEvaluation } from './evaluate'
import { ccHolds } from './metrics'
import { CORE_MS, inFront } from './phases'
import { actedBetween, deadAt } from './presence'
import { type FeatEvent, featEvents } from './side-feats'
import { effectiveHeal, formOwner, inFamily, LOW_HP, minOf, namedAfter } from './util'
import { BATTLE_MOUNT, type PlayerRole, weaponRole } from './weapon-roles'
import { acrossSides, type Cast, dropSpells, isPlayerCast, type Player, positionAt, type World } from './world'

export type FightStyle = 'count' | 'brawl' | 'mixed'
/** How a group played, read or marked: on a count, or brawling. */
export type Lens = 'count' | 'brawl'
/**
 * The sender's mark when sending the fight from the app ("Como foi o call?"): a clue for their guild, never a
 * rule (people of one guild mark different things; the fight's own timing outweighs it when clear).
 */
export interface DeclaredMark {
  style: Lens
  /** The sender's guild ('' none), or null when unknown: then it speaks for our whole side. */
  guild: string | null
}
/** How a player is read: by the drops (count), by the brawl numbers, or as a healer / support (both). */
/** heal, support, mount (a battle mount's rider): read by their job in either reading, never by the drops nor the brawl. */
export type PlayerStyle = 'count' | 'brawl' | 'heal' | 'support' | 'mount'
export type Armor = 'cloth' | 'leather' | 'plate'

export interface StyleReport {
  detected: FightStyle
  /** Too little to tell (few damage dealers, little damage seen): fell back to 'count', as before. */
  weak: boolean
  /**
   * In between the two styles: the bigger half decided (the reader is told to check). Only older reports set
   * it: since the evidence sum (2026-12-12) every fight is read as one of the three styles.
   */
  close: boolean
  /** Why, in short facts for the reader (pt-BR). */
  reasons: string[]
  /** Our drops found, and those with several players together (the mark of a count). */
  drops: number
  syncedDrops: number
  /** Our players: the lens, the share of their damage that landed in synced drops, their synced drops. */
  players: Record<string, { style: PlayerStyle; inDrops: number; synced: number }>
  /** Our guilds with damage dealers: the style read from their own damage, null when too little was seen to read it. */
  guilds?: Record<string, 'count' | 'brawl' | null>
  /**
   * Big fights only: our weapon groups (3+ dealers with the same weapon) and how they played. A 170-man
   * zerg is one guild with a brawl front and a perma (Permafrost) group dropping on a count: the guild
   * cannot tell them apart, the weapon can.
   */
  groups?: Record<string, 'count' | 'brawl'>
  /** The clues summed into the side's reading (styleOdds). Absent in older reports. */
  evidence?: StyleEvidence
  brawl: BrawlData
}

/** The clues of one reading (our side or one guild) and their sum, in log-odds of "on a count". */
export interface StyleEvidence {
  /** E rhythm of our damage dealers that are no tank (eRhythm); null with no E seen. */
  rhythm: number | null
  /** Their E casts seen around the fighting: the rhythm's weight grows with them. */
  eCasts: number
  /** Share of our damage in the synced drops, and of the fighting time those drops take. */
  dropShare: number
  timeShare: number
  /** Synced drops, and calls by the caller's key that confirmed one of our bursts (0 in the published report). */
  synced: number
  keyCalls: number
  /** What the senders marked: one style, 'conflict' when they disagree, null when nobody marked. */
  marks: Lens | 'conflict' | null
  /** The sum: 0 and above reads on a count. */
  odds: number
}

/** Our damage on each enemy and what saved them, per time slice, compact (the page sums it per group and stretch). */
export interface BrawlData {
  sliceSeconds: number
  /** Our players who hit an enemy (index → name). */
  allies: string[]
  /** Enemies we hit (index → who). */
  targets: { name: string; guild: string; armor: Armor | null; healer: boolean; died: boolean }[]
  /** [slice, ally, target, damage]: our damage on each enemy, per slice of the fight; target -1 = the small hits of that ally in that slice, summed. */
  hits: number[][]
  /** [slice, target, healing]: effective healing each target got from its side, per slice. */
  healed: number[][]
  /** [target, seconds from the start, lowest health %, died (1) or healed back (0), ...allies who hit it in the 10 s before]. */
  near: number[][]
  /** Crowd control kinds (index → stun, silence, root…), for the two CC tables. */
  ccTypes: string[]
  /** [slice, ally, kind, seconds]: CC each of ours put on them (nominal seconds of the skills that landed). */
  ccDealt: number[][]
  /** [slice, ally, kind, seconds]: CC they put on each of ours. */
  ccTaken: number[][]
  /** Their players who did something counted here (index → name): who put CC on us, used defensives… */
  foes: string[]
  /** [slice, foe, kind, seconds]: CC each of theirs put on us. */
  ccByFoe: number[][]
  /** [slice, side (0 ours, 1 theirs), ally or foe, uses]: armor and helmet skills used (the defensives). */
  defensives: number[][]
  /** [slice, side (0 ours, 1 theirs), ally or foe, what (0 purge, 1 cleanse), uses]. */
  cleans: number[][]
  /**
   * [slice, side, ally or foe, what (0 purge, 1 cleanse), players it served on]: the effective ones, where the
   * game took something off (an ally's CC or debuff, an enemy's buff or shield). Absent in older reports.
   */
  cleansDone?: number[][]
  /** [slice, side, ally or foe, enemies silenced]: silences that took (control.ts silenceLands). Absent in older reports. */
  silenced?: number[][]
  /**
   * [slice, side, ally or foe, damage]: what a Demon Armor sent back to the other side's players (reflect.ts), credited
   * to the Demon (several channeling together: an even share each); who -2 = no Demon's cast seen. Absent in older reports.
   */
  reflected?: number[][]
}

const SLICE_MS = 5000
/** Hits below this, summed per slice, are pings (dots, splashes): left out of the compact table. */
export const MIN_CELL = 300
/** The Brawl tab's focus reads only the 5 s slices where the group dealt at least this much (the rest is chasing). */
export const FOCUS_SLICE_MIN = 3000
/** A drop is synced when this share of the burst players (at least MIN_SYNCED, at most MAX_NEEDED) used their big skill in it… */
const SYNC_SHARE = 0.4
const MIN_SYNCED = 3
const MAX_NEEDED = 4
/** …and 80% of the skills landed this close together (or the session's call matched it). */
const SYNC_SPREAD_M = 12
/**
 * …and the needed players fired it within this long of each other. A brawl team diving one target lands in
 * the same spot too, but over the whole burst, each one as they arrive (2026-12-11: a 13-man brawl comp, E
 * spread over 6-13 s per burst, read "com contagem"); a count lands its core in a second or two, the tanks
 * opening a little ahead (perma comps: the perma group within ~1 s of each other, after the engage). By the
 * cast's start, like the big fight's SUBGROUP_MS (there 2 s around one cast; here the whole core inside 2 s).
 */
const SYNC_WINDOW_MS = CORE_MS
/** This many times the needed players dropping together is synced whatever the spread (see where it is used). */
const CROWD_FACTOR = 2
/** A front's drop: this share of its live damage dealers fired inside SYNC_WINDOW_MS (readDrops wholeFront). */
const FRONT_TOGETHER_SHARE = 0.75
/** …of those acting this long around the drop (a front's player riding elsewhere is not in it). */
const FRONT_AROUND_MS = 10_000
/** A front's drop with a point: this share of its ready drop members firing inside SYNC_WINDOW_MS within FRONT_POINT_M… */
const FRONT_POINT_SHARE = 0.6
const FRONT_POINT_M = 13
/** …with this many of them damage dealers (a tank's CC with one dps does not close a drop). */
const FRONT_POINT_DEALERS = 2
/** A drop member fired the drop skill with this many others of their front inside SYNC_WINDOW_MS at least once. */
const MEMBER_WITH = 2
/** Damage counted as part of a drop: from just before the burst to a little after it. */
const DROP_BEFORE_MS = 1000
const DROP_AFTER_MS = 3000
/** A drop skill's hits this long after its cast still come from it (areas, channels, damage over time). */
const E_LINGER_MS = 12_000
/**
 * The fight's style is a sum of clues in log-odds of "on a count" (styleOdds): no clue decides alone. Measured
 * 2026-12-12 on 17 labelled small and medium fights (3-24 damage dealers, two guilds, a brawl, a perma and a
 * meteor comp): the E rhythm of the dealers that are no tank (eRhythm, the big fight's "together against around"
 * without the spot) was 0.6-1.4 in every brawl and 5.3-29 in every count. The old if-ladder (2+ synced drops,
 * damage share and contrast thresholds, drops over 55% of the time = brawl) got 3 counts wrong and flipped 7 of
 * 26 fights over two days of small fixes.
 * The rhythm's middle, where it says nothing (between the brawl and count ranges).
 */
const RHYTHM_MID = 3.2
/** Log-odds per unit of log(rhythm), and the most the rhythm can say. */
const RHYTHM_SLOPE = 2.5
const RHYTHM_MAX = 4
/** The rhythm counts nothing under this many E casts of non-tanks, in full from RHYTHM_FULL_CASTS (few casts are noise). */
const RHYTHM_MIN_CASTS = 8
const RHYTHM_FULL_CASTS = 15
/** E casts this long around the fighting count too: a count's opening drop lands before the damage starts. */
const RHYTHM_LEAD_MS = 5000
/** The damage clue: the synced drops' contrast (damage per second in them over outside) against its middle. */
const CONTRAST_MID = 2.2
const DAMAGE_MAX = 1.5
/** No synced drop at all leans brawl this much. */
const NO_DROP_ODDS = -1
/** Each burst confirmed by the caller's key leans count, up to a cap. */
const KEY_CALL_ODDS = 0.5
const KEY_CALL_MAX = 1.5
/**
 * The senders' marks, when they agree: brawl weighs more than a caller (a brawl guild also has a caller shouting
 * "go"). Strong enough to settle an unclear rhythm, never a clear one (marked brawl with the E landing together
 * 10x is a count). In a big fight a guild holds parties of different styles: there the mark does not move the side.
 * Its weight falls with how clear the rhythm is (markWeight), to nothing once the rhythm is inside the range every
 * labelled fight of that style had (2026-12-15 audit: a guild that plays on a count, marked brawl, its E together 5,7x
 * over 389 casts and 38 of 64 drops synced, read brawl by the mark alone).
 */
const MARK_BRAWL_ODDS = -2
const MARK_COUNT_ODDS = 1
/** The edges of the rhythm's measured ranges (see RHYTHM_MID): every count at or over 5.3, every brawl at or under 1.4. */
const COUNT_RHYTHM = 5.3
const BRAWL_RHYTHM = 1.4
/** A guild makes the fight mixed only when its own reading is this clear against the other's. */
const MIXED_ODDS = 1
/** Too little to tell. */
const MIN_DEALERS = 3
/** A guild decides its own style (in a mixed fight) only with this share of the side's damage. */
const MIN_GROUP_SHARE = 0.15
const MIN_DAMAGE = 20_000
/**
 * Near kill (under LOW_HP, with our damage on the target in the WHO_MS before) healed back: back above this
 * health share. The Brawl tab's near kills say it (payload recoveredHp).
 */
export const RECOVERED_HP = 0.6
export const WHO_MS = 10_000
/** A low ends as saved after this long above LOW_HP (healed partly, out of the fight); a death counts within DEATH_MS of the lowest point. */
const LOW_MS = 15_000
const DEATH_MS = 15_000
/** After a death, the target's health is not read for this long (the downed body, the respawn). */
const AFTER_DEATH_MS = 20_000

/**
 * A big fight: our side has this many damage dealers. There a burst mixes the whole zerg (a brawl front
 * going in, a perma group dropping behind): what marks a count is a subgroup landing together inside it.
 */
const BIG_SIDE_DEALERS = 25
/** A subgroup dropping together: this many of ours, their skill areas within SUBGROUP_M of one of them and SUBGROUP_MS apart. */
const SUBGROUP_MIN = 4
const SUBGROUP_M = 10
/** The same seconds a core is read in (phases.ts CORE_MS). */
const SUBGROUP_MS = CORE_MS
/**
 * In a big fight dozens of ours fire their E all the time, so a tight subgroup turns up by chance too (up to
 * 10-12 together in a simulated 100-a-side brawl, every burst with 8+ casting). What tells a count is that
 * a player's E lands with others far more than the fight's rhythm explains: around each E cast, the other
 * E casts of ours in the same spot (SUBGROUP_M) within SUBGROUP_MS, against those in the same spot in the
 * seconds just before and after (SUBGROUP_MS to CONTROL_MS away), scaled to the same length. A brawler
 * fires when the cooldown is back: about as many land with them as around them (1-2.6 times in the
 * simulated brawls, 0.7-3.3 for the Rift Glaive, arcane and Bedrock players of real zergs); a group
 * holding E for the call lands together and leaves the spot empty around it (5-14 times on the perma,
 * bomb and bow squads of the same zergs). The control is taken in the same spot seconds apart, so a
 * moving zerg weighs the same on both sides (the brawlers of the same blob stay low).
 */
const CONTROL_MS = 10_000
const SYNC_RATIO = 4
/** A weapon group (or a player) needs this many E casts seen in the fight to be read by its own rhythm. */
const SYNC_MIN_USES = 3
/** A weapon group reads on its own with this many dealers. */
const GROUP_MIN = 3
/**
 * A player of a weapon of one or two reads by their own rhythm from this many E casts seen; one in a
 * brawling weapon group still reads on a count when their own rhythm is OWN_COUNT_FACTOR times the line.
 */
const OWN_COUNT_USES = 4
const OWN_COUNT_FACTOR = 1.5

/** A front's drop (readDrops): its drop members and where its part landed. */
export interface FrontDrop {
  members: ReadonlySet<string>
  at: [number, number] | null
}

/** A drop read as synced (readDrops): its burst, the damage window, who dropped together. */
export interface SyncedDrop {
  ev: PhaseEvaluation
  from: number
  to: number
  users: Set<string>
  front?: FrontDrop
}

function centerOf(list: { at: [number, number] }[]): [number, number] | null {
  if (!list.length) return null
  return [list.reduce((n, c) => n + c.at[0], 0) / list.length, list.reduce((n, c) => n + c.at[1], 0) / list.length]
}

/** The largest set of our uses landing together (same spot, same moment): a count's mark inside a big burst. */
export function syncedSubgroup(uses: { name: string; at: [number, number]; t: number }[]): Set<string> {
  let best = new Set<string>()
  for (const u of uses) {
    const near = new Set<string>()
    for (const v of uses)
      if (Math.hypot(v.at[0] - u.at[0], v.at[1] - u.at[1]) <= SUBGROUP_M && Math.abs(v.t - u.t) <= SUBGROUP_MS) near.add(v.name)
    if (near.size > best.size) best = near
  }
  return best
}

/** The most of these players whose first use falls within `ms` of each other. */
export function togetherWithin(uses: { player: { name: string }; castT: number }[], ms: number): number {
  const first = new Map<string, number>()
  for (const u of uses) first.set(u.player.name, Math.min(u.castT, first.get(u.player.name) ?? u.castT))
  const times = [...first.values()].sort((x, y) => x - y)
  let best = 0
  for (let i = 0, lo = 0; i < times.length; i++) {
    while ((times[i] as number) - (times[lo] as number) > ms) lo++
    best = Math.max(best, i - lo + 1)
  }
  return best
}

const armorOf = (p: Player): Armor | null => {
  const chest = p.equipment[3]?.base ?? ''
  return chest.includes('CLOTH') ? 'cloth' : chest.includes('LEATHER') ? 'leather' : chest.includes('PLATE') ? 'plate' : null
}

/**
 * E rhythm: around each E cast, the casts of the others within SUBGROUP_MS against those SUBGROUP_MS to CONTROL_MS
 * away, scaled to the same length. A count lands together and leaves the seconds around it empty (high); a brawl
 * fires each E when it is back (about 1). Casts: [player, time].
 */
export function eRhythm(casts: [string, number][]): number | null {
  if (!casts.length) return null
  const list = [...casts].sort((x, y) => x[1] - y[1])
  let together = 0
  let around = 0
  for (let i = 0, lo = 0; i < list.length; i++) {
    const [who, t] = list[i] as [string, number]
    while ((list[lo] as [string, number])[1] < t - CONTROL_MS) lo++
    for (let j = lo; j < list.length; j++) {
      const [other, u] = list[j] as [string, number]
      if (u > t + CONTROL_MS) break
      if (other === who) continue
      if (Math.abs(u - t) <= SUBGROUP_MS) together++
      else around++
    }
  }
  return together / ((around * 2 * SUBGROUP_MS) / (2 * CONTROL_MS - 2 * SUBGROUP_MS) + 1)
}

/** A session's stored mark as a clue (allow-list: anything else is no mark). `guild` is the sender's ('' none). */
export function declaredMark(style: unknown, guild: string | null | undefined): DeclaredMark | null {
  return style === 'count' || style === 'brawl' ? { style, guild: guild ?? '' } : null
}

/** The marks that speak for a reading: one style when they agree, 'conflict' when not, null when none. */
export function markOf(marks: DeclaredMark[]): Lens | 'conflict' | null {
  const styles = new Set(marks.map((m) => m.style))
  return styles.size === 0 ? null : styles.size > 1 ? 'conflict' : ([...styles][0] as Lens)
}

/** The rhythm's log-odds at `r` E together over around, all its casts seen. */
const rhythmOdds = (r: number) => RHYTHM_SLOPE * Math.log((r + 0.05) / RHYTHM_MID)

/** The clues summed, in log-odds of "on a count" (see RHYTHM_MID and the constants after it). */
export function styleOdds(e: Omit<StyleEvidence, 'odds'>, big = false): number {
  const clamp = (v: number, max: number) => Math.max(-max, Math.min(max, v))
  const weight = Math.max(0, Math.min(1, (e.eCasts - RHYTHM_MIN_CASTS) / (RHYTHM_FULL_CASTS - RHYTHM_MIN_CASTS)))
  const rhythm = e.rhythm == null ? 0 : clamp(rhythmOdds(e.rhythm), RHYTHM_MAX) * weight
  // damage per second inside the synced drops over the one outside them
  const contrast =
    e.timeShare <= 0
      ? 0
      : e.timeShare >= 1 || e.dropShare >= 1
        ? Number.POSITIVE_INFINITY
        : e.dropShare / e.timeShare / ((1 - e.dropShare) / (1 - e.timeShare))
  const damage = e.synced === 0 ? NO_DROP_ODDS : contrast <= 0 ? -DAMAGE_MAX : clamp(Math.log(contrast / CONTRAST_MID), DAMAGE_MAX)
  const calls = Math.min(KEY_CALL_MAX, KEY_CALL_ODDS * e.keyCalls)
  const mark = big ? 0 : (e.marks === 'brawl' ? MARK_BRAWL_ODDS : e.marks === 'count' ? MARK_COUNT_ODDS : 0) * markWeight(rhythm)
  return rhythm + damage + calls + mark
}

/**
 * How much the senders' mark still says next to the rhythm's log-odds (`rhythm`, its casts' weight in): all of it when
 * the rhythm says nothing, falling to none at the edge of the measured range of the style it points to.
 */
function markWeight(rhythm: number): number {
  const edge = rhythm >= 0 ? rhythmOdds(COUNT_RHYTHM) : -rhythmOdds(BRAWL_RHYTHM)
  return Math.max(0, 1 - Math.abs(rhythm) / edge)
}

const asPlayer = (e: unknown) => ((e as { kind?: string } | null)?.kind === 'player' ? (e as { player: Player }).player : null)

/** A cast of the drop's opener (the comp's anchor role, a tank) this long before a group lands with it still counts as together. */
const OPEN_LEAD_MS = 4000

/** Our drops as the analysis reads them: which bursts were synced drops, and who dropped together in each. */
export type DropReading = ReturnType<typeof readDrops>

/**
 * A cast of the drop skill itself, for its rhythm: the E and the casts named after it, never a spell the game's tree
 * hangs under it (inFamily): the Spirit Hunter's charges and the Shattered glaive's SPIRIT_CHARGE repeat many times
 * a drop (2026-12-14: 340 "E" of a glaive with 38 read its count group as brawl). One rule, small fight and big.
 */
function isECast(c: Cast, skills: string[]): boolean {
  const name = c.spellInfo?.name ?? ''
  // a form's skill by its own name only: its hits arrive as casts named after it (AVALON_EAGLE_AIR_STRIKE_HIT)
  return !(c.seq != null && c.seq <= 0) && skills.some((e) => (formOwner(e) ? name === e : namedAfter(name, e)))
}

/**
 * Which of our bursts were drops (synced: several of our burst players together, tight, or on a call; in a
 * big fight, the group read on a count landing together) and who was in each. The one source for the
 * fight's style (fightStyles) and for which drops are judged (evaluate.ts judgeDrops).
 * `anchorRole`: the comp's role that opens drops: a tank opening up to OPEN_LEAD_MS before the group lands
 * dropped with it, in a big fight's rhythm.
 */
export function readDrops(world: World, gd: GameData, evaluated: PhaseEvaluation[], anchorRole: string | null = null) {
  const player = asPlayer

  // ---- our damage on enemy players: per player, and per slice × ally × target
  const fight = fightWindows(world)
  const inFight = (t: number) => fight.some(([a, b]) => t >= a && t <= b)
  const damageOf = new Map<string, number>()
  const ourHits: { t: number; ally: string; target: Player; damage: number; spell: string }[] = []
  for (const h of world.hits) {
    if (h.change >= 0 || h.origin === 'reflect') continue
    const c = player(h.causerEntity)
    const t = player(h.targetEntity)
    if (!c || !t || !c.friendly || t.friendly) continue
    damageOf.set(c.name, (damageOf.get(c.name) ?? 0) - h.change)
    ourHits.push({ t: h.t, ally: c.name, target: t, damage: -h.change, spell: h.spellInfo.name })
  }

  // ---- our drops: which ones were synced (several burst players together, tight, or called)
  // the weapon's usual job; a battle mount's rider (world.ts battleMountOf) fights with the mount's spells: no drop
  // of theirs to count, never a damage dealer the drop needs
  const roleOf = (p: Player): PlayerRole => (battleMountOf(world, p.name) ? BATTLE_MOUNT : weaponRole(p.equipment[0]?.base))
  const allies = [...world.players.values()].filter((p) => p.friendly)
  const dealers = allies.filter(
    (p) =>
      (damageOf.get(p.name) ?? 0) > 0 &&
      roleOf(p) !== BATTLE_MOUNT &&
      (roleOf(p) === 'Dano' || roleOf(p) === 'Tanque / engage' || p.attackRole),
  )
  const needOf = (list: Player[]) => Math.max(MIN_SYNCED, Math.min(MAX_NEEDED, Math.ceil(list.length * SYNC_SHARE)))
  /** The same share of our damage dealers that are no tank: the core of a small fight's drop (below). */
  const coreNeedOf = (list: Player[]) => needOf(list.filter((p) => roleOf(p) !== 'Tanque / engage'))
  const sideNeed = needOf(dealers)
  const sideCoreNeed = coreNeedOf(dealers)
  const big = dealers.length >= BIG_SIDE_DEALERS
  // (a drop spent on nothing is shown, never read: phases.ts emptyDrops)
  const attacks = evaluated.filter((ev) => ev.attack && ev.phase.ours && !ev.phase.ours.empty)
  const eSkills = new Map<string, string[]>()
  const eOf = (name: string): string[] => {
    let list = eSkills.get(name)
    if (!list) {
      const p = world.players.get(name)
      const index = p?.loadout[SLOTS.E] ?? -1
      list = index > 0 ? [gd.spell(index).name] : gd.weaponESpells(p?.equipment[0]?.base)
      // a transform's drop is its form's big skill (the eagle's Judgment, cast seconds after the transform): read by it
      const e = list[0]
      const form = e && gd.formSeconds(e) != null ? (p?.attackRole?.drop.spells ?? []).filter((x) => formOwner(x) === e) : []
      if (form.length) list = form
      eSkills.set(name, list)
    }
    return list
  }
  const weaponOf = (p: Player) => p.equipment[0]?.base ?? ''
  /** A player's drop skill's recast, less what a cooldown reduction may take (cooldown.ts: the shortest it may be back in). */
  const eRecastMs = (p: Player): number => {
    const index = p.loadout[SLOTS.E] ?? -1
    // a multi-stage E's recast is its stages' (BLOOD_BLADE's own is 0: cooldown.ts stageRecast)
    const recast = index > 0 ? stageRecast(gd, gd.spell(index)).recast : 0
    return recast > 0 ? recast * 1000 * (1 - MAX_COOLDOWN_REDUCTION) : 0
  }
  // A big fight: every drop-skill cast of our damage dealers while fighting, where it was aimed (else where
  // the caster stood), and how many of ours landed with it against how many land in that spot around it
  type ECast = { name: string; weapon: string; t: number; at: [number, number]; opener: boolean }
  const bigCasts: ECast[] = []
  if (big)
    for (const p of dealers) {
      const skills = eOf(p.name)
      const opener = anchorRole != null && p.attackRole?.id === anchorRole
      for (const c of world.spellsByPlayer.get(p.name) ?? []) {
        if (!inFight(c.t) || !isECast(c, skills)) continue
        const at = (c.target ?? positionAt(world, p.name, c.t)) as [number, number] | null
        if (at) bigCasts.push({ name: p.name, weapon: weaponOf(p), t: c.t, at, opener })
      }
    }
  bigCasts.sort((x, y) => x.t - y.t)
  // per player: their casts, the others landing with them, and the chance of that from the spot's rhythm
  const rhythm = new Map<string, { uses: number; together: number; around: number }>()
  for (let i = 0, lo = 0; i < bigCasts.length; i++) {
    const u = bigCasts[i] as ECast
    while ((bigCasts[lo] as ECast).t < u.t - CONTROL_MS) lo++
    let together = 0
    let around = 0
    for (let j = lo; j < bigCasts.length; j++) {
      const v = bigCasts[j] as ECast
      if (v.t > u.t + CONTROL_MS) break
      if (v.name === u.name || Math.hypot(v.at[0] - u.at[0], v.at[1] - u.at[1]) > SUBGROUP_M) continue
      // a tank opens the drop: the group landing in the seconds after its cast dropped with it
      // (2026-12-10: a tank opening ~3 s ahead of a synced group read "sem contagem" in a mixed zerg)
      if (Math.abs(v.t - u.t) <= SUBGROUP_MS || (u.opener && v.t > u.t && v.t - u.t <= OPEN_LEAD_MS)) together++
      else around++
    }
    const r = rhythm.get(u.name) ?? { uses: 0, together: 0, around: 0 }
    r.uses++
    r.together += together
    // the seconds around, scaled to the length of "together" (an opener's window reaches further after it)
    const span = u.opener ? SUBGROUP_MS + OPEN_LEAD_MS : 2 * SUBGROUP_MS
    r.around += (around * span) / (2 * CONTROL_MS - span)
    rhythm.set(u.name, r)
  }
  /** E landing with others this many times more than the spot's rhythm explains (smoothed for few casts). */
  const syncOf = (list: { uses: number; together: number; around: number }[]) => {
    const uses = list.reduce((n, r) => n + r.uses, 0)
    if (uses < SYNC_MIN_USES) return null
    return list.reduce((n, r) => n + r.together, 0) / (list.reduce((n, r) => n + r.around, 0) + 1)
  }
  // Each weapon group (3+ dealers) by its players' rhythm together, a weapon of one or two by the player's
  // own; mixed (below) when both styles carry a real share of the damage. A player whose own rhythm is
  // clearly a count outweighs a brawling group: a Damnation staff that dropped with the perma squad.
  const weaponGroups = new Map<string, Player[]>()
  if (big) for (const p of dealers) weaponGroups.set(weaponOf(p), [...(weaponGroups.get(weaponOf(p)) ?? []), p])
  const rhythmOf = (list: Player[]) => syncOf(list.flatMap((p) => rhythm.get(p.name) ?? []))
  const weaponStyle = new Map<string, 'count' | 'brawl'>()
  for (const [w, list] of weaponGroups) {
    const sync = w && list.length >= GROUP_MIN ? rhythmOf(list) : null
    if (sync != null) weaponStyle.set(w, sync >= SYNC_RATIO ? 'count' : 'brawl')
  }
  const own = (p: Player) => ((rhythm.get(p.name)?.uses ?? 0) >= OWN_COUNT_USES ? (rhythmOf([p]) ?? 0) : 0)
  /** A big fight's player read by a rhythm: their weapon group's, or their own with enough E seen. */
  const readable = (p: Player) => weaponStyle.has(weaponOf(p)) || (rhythm.get(p.name)?.uses ?? 0) >= OWN_COUNT_USES
  const bigStyle = (p: Player): 'count' | 'brawl' => {
    const group = weaponStyle.get(weaponOf(p))
    if (group === 'count' || own(p) >= SYNC_RATIO * (group ? OWN_COUNT_FACTOR : 1)) return 'count'
    return 'brawl'
  }
  const countByName = new Map(dealers.map((p) => [p.name, big && bigStyle(p) === 'count']))
  const onCount = (name: string) => countByName.get(name) === true
  const usersPerDrop: number[] = []
  const synced: SyncedDrop[] = []
  // each player's drop-skill casts (seq > 0) in the fight, where aimed (else where they stood): who drops with their
  // front, and who landed together in a front's drop (below)
  const eCastsOf = new Map<string, ECast[]>()
  const eCasts = (p: Player): ECast[] => {
    let list = eCastsOf.get(p.name)
    if (!list) {
      const skills = eOf(p.name)
      list = []
      for (const c of world.spellsByPlayer.get(p.name) ?? []) {
        if (!isECast(c, skills)) continue
        const at = (c.target ?? positionAt(world, p.name, c.t)) as [number, number] | null
        list.push({ name: p.name, weapon: weaponOf(p), t: c.t, at: at ?? [Number.NaN, Number.NaN], opener: false })
      }
      eCastsOf.set(p.name, list)
    }
    return list
  }
  // a front's drop members (2026-12-22, albion-expert): those who fired their drop skill with MEMBER_WITH others of their
  // front inside SYNC_WINDOW_MS at least once in the fight; one with no drop skill seen, by their weapon's job (a damage
  // dealer drops). A Bloodletter who used it once alone all fight is no member: never blamed in its drops
  const membersOf = new Map<string, Set<string>>()
  const members = (burst: NonNullable<PhaseEvaluation['phase']['ours']>, list: Player[]): Set<string> => {
    const key = burst.front ?? ''
    let set = membersOf.get(key)
    if (!set) {
      set = new Set<string>()
      const all = list.flatMap((p) => eCasts(p)).sort((x, y) => x.t - y.t)
      for (const p of list) {
        const own = eCasts(p)
        if (!own.length) {
          if (roleOf(p) === 'Dano' || p.attackRole) set.add(p.name)
          continue
        }
        const withOthers = own.some(
          (c) =>
            new Set(all.filter((o) => o.name !== p.name && Math.abs(o.t - c.t) <= SYNC_WINDOW_MS).map((o) => o.name)).size >= MEMBER_WITH,
        )
        if (withOthers) set.add(p.name)
      }
      membersOf.set(key, set)
    }
    return set
  }
  for (const ev of attacks) {
    const a = ev.attack as NonNullable<PhaseEvaluation['attack']>
    // the drop players who used their drop skill: a healer's jump or a support's corridor in the same seconds is
    // no one dropping (2026-12-10: a trade of 3 E read as a synced drop of 6 with two Hallowfalls and two Arcanes)
    const drops = (p: Player) => roleOf(p) !== 'Cura' && (p.attackRole != null || roleOf(p) !== 'Suporte')
    const burst = ev.phase.ours as NonNullable<PhaseEvaluation['phase']['ours']>
    // a front's drop (an alliance's guild, phases.ts frontsOf) is read on its own players only: its dealers, its uses,
    // who landed together. Another front firing in the same second is never this front's drop (2026-12-22 audit: a
    // guild of 9's drops read as the 9 of the guild next to it, "drop de outro grupo", 7 of 8 unjudged)
    const ofFront = (p: Pick<Player, 'name' | 'guild'>) => inFront(burst, p)
    // a drop skill started and cut by their CC (evaluate/attack.ts cutKind 'interrupted') was pressed on the call: it
    // counts with the uses (2026-12-22 audit: a Prism cut by a stun left a clean clap of 3 one short of a drop)
    const cut = a.results
      .filter((r) => r.status === 'interrupted' && r.castT != null && r.player.friendly && drops(r.player) && ofFront(r.player))
      .map((r) => ({ player: r.player, castT: r.castT as number }))
    const ourUses: { player: Player; castT: number }[] = [
      ...a.sequence.filter((u) => u.player.friendly && drops(u.player) && ofFront(u.player)),
      ...cut,
    ]
    const users = new Set(ourUses.map((u) => u.player.name))
    usersPerDrop.push(users.size)
    const span = { from: burst.start - DROP_BEFORE_MS, to: burst.end + DROP_AFTER_MS }
    // a front needs its own share of its own dealers, not the side's
    const front = burst.front ? dealers.filter(ofFront) : null
    // and only those in it when it dropped: alive, and acting around it (a front of 6 with 2 dead or away drops with 4)
    const alive = front
      ? front.filter(
          (p) =>
            deadAt(world, p, burst.start) == null && actedBetween(world, p, burst.start - FRONT_AROUND_MS, burst.end + FRONT_AROUND_MS),
        )
      : []
    const need = alive.length ? needOf(alive) : sideNeed
    const coreNeed = alive.length ? coreNeedOf(alive) : sideCoreNeed
    // a front of a big side that is no big fight on its own (a guild of 9 in a 250-player alliance) drops like a small
    // fight: its few players together, in one spot, the rule below; the zerg's rhythm (onCount) is the whole side's,
    // never this guild's (its bows read "brawl" in a side of brawlers)
    const bigHere = big && !(front?.length && front.length < BIG_SIDE_DEALERS)
    if (!bigHere) {
      // the drop, or its core alone (phases.ts syncedCores, attack.ts coreSpread), landing in one spot: a straggler or a
      // first wave elsewhere does not spread it. `timed` below is a different question on purpose: how many damage
      // dealers (tanks left out) landed inside the same seconds. A core counts the CC players (tanks, mostly) and
      // asks 4-5; a brawl comp's tanks opening together with one dps would be a core, never a count (2026-12-12).
      const spread = minOf([a.spread80, a.coreSpread80].filter((x): x is number => x != null))
      const tight = spread <= SYNC_SPREAD_M
      // twice the needed players dropping together is a count however wide it landed: a kite's perma and its
      // ranged drops cover a spread zerg (21-24 m on a real perma comp), and that many of one side firing the
      // drop skill inside one burst by chance is rare (one in ~50 windows below a big fight's size)
      const crowd = users.size >= need * CROWD_FACTOR
      // the core in the same seconds, whatever the spot: the crowd rule counts the whole burst (a perma comp's
      // drop is wide and its follow-ups land after the perma group), the time only asks for the needed few
      // and the core is the damage landing together, not the engage: a brawl comp's tanks open together too
      // (hammer, polehammer, heavy mace in the same second), then the dps arrive one by one (2026-12-12: the
      // same 13-man brawl comp, its tanks plus one dps inside 2 s, read "com contagem" again)
      const timed =
        togetherWithin(
          ourUses.filter((u) => roleOf(u.player) !== 'Tanque / engage'),
          SYNC_WINDOW_MS,
        ) >= coreNeed
      // a front's whole live attack (a guild of 5-9 in an alliance) firing inside the core's seconds is its drop wherever
      // the skills landed: a bow comp's arrows and a Black Hole spread 13-24 m, and all of one guild's dealers inside 2 s
      // is no brawl rhythm (2026-12-22 audit: 5 of 5 inside 0.9 s read "rajada"). Only for a front: a small fight of
      // one side keeps the spot rule, where a brawl team's dive lands together too.
      // (its players who drop: a healer's or a support's skill is no part of it, as above)
      // a front's ready: its drop members alive, on foot, acting around the drop, their drop skill back (albion-expert,
      // 2026-12-22: the denominator is who could drop, never a bow dead or a player riding in)
      const memberSet = front?.length ? members(burst, front.filter(drops)) : new Set<string>()
      const ready = alive.filter(
        (p) =>
          drops(p) &&
          memberSet.has(p.name) &&
          !mountedAt(world, p.name, burst.start) &&
          !eCasts(p).some((c) => c.t < burst.start - DROP_BEFORE_MS && c.t + eRecastMs(p) > burst.start),
      )
      const wholeFront =
        ready.length >= MIN_SYNCED &&
        togetherWithin(ourUses, SYNC_WINDOW_MS) >= Math.max(MIN_SYNCED, Math.ceil(ready.length * FRONT_TOGETHER_SHARE))
      // or with a point: FRONT_POINT_SHARE of the ready (3 at least) firing inside SYNC_WINDOW_MS within FRONT_POINT_M of
      // each other, FRONT_POINT_DEALERS of them damage dealers (a Black Hole and two bows on it, a third bow dead)
      const landed = [...users].flatMap((n) => {
        const p = world.players.get(n)
        const c = p ? eCasts(p).find((x) => x.t >= span.from && x.t <= burst.end + DROP_BEFORE_MS && Number.isFinite(x.at[0])) : null
        return c ? [c] : []
      })
      let point: Set<string> = new Set()
      for (const u of landed) {
        const near = landed.filter(
          (v) => Math.abs(v.t - u.t) <= SYNC_WINDOW_MS && Math.hypot(v.at[0] - u.at[0], v.at[1] - u.at[1]) <= FRONT_POINT_M,
        )
        if (near.length > point.size) point = new Set(near.map((v) => v.name))
      }
      const dealersIn = [...point].filter((n) => {
        const p = world.players.get(n)
        return p != null && roleOf(p) !== 'Tanque / engage'
      }).length
      const pointDrop =
        front?.length != null &&
        front.length > 0 &&
        point.size >= Math.max(MIN_SYNCED, Math.ceil(ready.length * FRONT_POINT_SHARE)) &&
        dealersIn >= FRONT_POINT_DEALERS
      const frontDrop = front?.length ? wholeFront || pointDrop : false
      if ((timed && (tight || crowd)) || frontDrop || (callConfirmsDrop(ev.phase.call) && users.size >= MIN_SYNCED))
        synced.push({
          ev,
          ...span,
          users,
          // a front's drop asks the drop skill only of its drop members (evaluate.ts trimHeldDrops)
          ...(front?.length ? { front: { members: memberSet, at: centerOf(landed.filter((c) => point.has(c.name))) } } : {}),
        })
      continue
    }
    // A big fight: the whole zerg never lands in one spot, and with dozens firing all the time a crowd in one
    // burst, or a tight group of a few, is chance. A drop is the group of those on the count (by their E rhythm,
    // above) that landed together in it (same spot, same second).
    const firsts = new Map<string, ECast>()
    for (const c of bigCasts) {
      if (c.t < span.from || c.t > burst.end + DROP_BEFORE_MS || !onCount(c.name) || firsts.has(c.name)) continue
      const p = world.players.get(c.name)
      if (p && ofFront(p)) firsts.set(c.name, c)
    }
    const group = syncedSubgroup([...firsts.values()])
    if (group.size >= SUBGROUP_MIN || (callConfirmsDrop(ev.phase.call) && group.size >= MIN_SYNCED))
      synced.push({ ev, ...span, users: group })
  }
  const total = dealers.reduce((n, p) => n + (damageOf.get(p.name) ?? 0), 0)
  return {
    synced,
    /** Too little to tell (few damage dealers, little damage seen): no drop is judged on the style alone. */
    weak: dealers.length < MIN_DEALERS || total < MIN_DAMAGE,
    total,
    damageOf,
    ourHits,
    dealers,
    allies,
    attacks,
    need: sideNeed,
    coreNeed: sideCoreNeed,
    big,
    usersPerDrop,
    weaponStyle,
    bigStyle,
    readable,
    eOf,
    roleOf,
    fight,
    inFight,
  }
}

export function fightStyles(
  world: World,
  gd: GameData,
  evaluated: PhaseEvaluation[],
  reading: DropReading = readDrops(world, gd, evaluated),
  declared: DeclaredMark[] = [],
  /** The fight's silences and Demon reflect (side-feats.ts): the phases' too, read once. */
  feats: FeatEvent[] = featEvents(world, gd),
): StyleReport {
  const start = world.battle.start
  const slice = (t: number) => Math.floor((t - start) / SLICE_MS)
  const player = asPlayer
  const {
    synced,
    weak,
    total,
    damageOf,
    ourHits,
    dealers,
    allies,
    attacks,
    coreNeed,
    big,
    usersPerDrop,
    weaponStyle,
    bigStyle,
    readable,
    eOf,
    roleOf,
    fight,
    inFight,
  } = reading
  const inDrop = (t: number) => synced.some((d) => t >= d.from && t <= d.to)
  // A drop's damage by its cause, not only its seconds: the drop skill (E) a player cast inside a synced drop
  // keeps hurting after it (a perma's prism, a Rotcaller's or a Longbow's area, burns and bleeds): those hits
  // are the drop's too. Measured 2026-12-10 on a perma comp: 67% of our damage from E skills, 36% inside the
  // drops' seconds, read as "no count".
  // each ally's drop-skill casts, in time order, and the synced drops (by index) each one was cast in
  const eCasts = new Map<string, { t: number; drops: number[] }[]>()
  for (const name of new Set(ourHits.map((x) => x.ally))) {
    const skills = eOf(name)
    if (!skills.length) continue
    const list = (world.spellsByPlayer.get(name) ?? [])
      .filter((c) => c.spellInfo != null && skills.some((e) => inFamily(c.spellInfo?.name ?? '', e)))
      .map((c) => ({ t: c.t, drops: synced.flatMap((d, i) => (c.t >= d.from && c.t <= d.to ? [i] : [])) }))
    eCasts.set(name, list)
  }
  /** The synced drops a hit belongs to: its seconds, or the drop-skill cast it came from. */
  const dropsOf = (x: (typeof ourHits)[number]): number[] => {
    const byTime = synced.flatMap((d, i) => (x.t >= d.from && x.t <= d.to ? [i] : []))
    if (!eOf(x.ally).some((e) => inFamily(x.spell, e))) return byTime
    const cast = (eCasts.get(x.ally) ?? []).findLast((c) => c.t <= x.t && x.t - c.t <= E_LINGER_MS)
    return cast?.drops.length ? [...new Set([...byTime, ...cast.drops])] : byTime
  }
  const dropDamage = new Map<string, number>()
  // a big fight always has some group dropping: a player's share counts only the drops they were part of
  const ownDropDamage = new Map<string, number>()
  for (const x of ourHits) {
    const drops = dropsOf(x)
    if (!drops.length) continue
    dropDamage.set(x.ally, (dropDamage.get(x.ally) ?? 0) + x.damage)
    if (big && drops.some((i) => synced[i]?.users.has(x.ally))) ownDropDamage.set(x.ally, (ownDropDamage.get(x.ally) ?? 0) + x.damage)
  }
  // Share of the fighting time the synced drops take: a long brawl has bursts of 4 by chance too, so what
  // tells a count is the damage piling into the drops beyond the time they take (styleOdds).
  const fightMs = fight.reduce((n, [a, b]) => n + b - a, 0)
  let dropMs = 0
  for (const [a, b] of fight) for (let t = a; t < b; t += 250) if (inDrop(t)) dropMs += Math.min(250, b - t)
  const timeShare = fightMs ? Math.min(1, dropMs / fightMs) : 0

  // ---- the reading: a sum of clues for our side, and for each guild that really fought (styleOdds)
  const dropTotal = (list: Player[]) => list.reduce((n, p) => n + (dropDamage.get(p.name) ?? 0), 0)
  const damageTotal = (list: Player[]) => list.reduce((n, p) => n + (damageOf.get(p.name) ?? 0), 0)
  const dropShare = total ? dropTotal(dealers) / total : 0
  // the E casts of the dealers that are no tank, while fighting (a brawl comp's tanks open together too)
  const castsOf = (list: Player[]): [string, number][] =>
    list
      .filter((p) => roleOf(p) !== 'Tanque / engage')
      .flatMap((p) =>
        (world.spellsByPlayer.get(p.name) ?? [])
          // the E cast itself, not the spells of its family (a Spirit Hunter's charges repeat it many times a drop)
          .filter((c) => nearFight(c.t) && isECast(c, eOf(p.name)))
          .map((c): [string, number] => [p.name, c.t]),
      )
  const nearFight = (t: number) => fight.some(([a, b]) => t >= a - RHYTHM_LEAD_MS && t <= b + RHYTHM_LEAD_MS)
  const keyCalled = attacks.filter((ev) => ev.phase.call?.source === 'key' && callConfirmsDrop(ev.phase.call))
  const ourGuilds = new Set(dealers.map((p) => p.guild))
  const evidenceOf = (list: Player[], marks: DeclaredMark[]): StyleEvidence => {
    const names = new Set(list.map((p) => p.name))
    const casts = castsOf(list)
    const dmg = damageTotal(list)
    const e = {
      rhythm: eRhythm(casts),
      eCasts: casts.length,
      dropShare: dmg ? dropTotal(list) / dmg : 0,
      timeShare,
      synced: synced.filter((d) => [...d.users].some((n) => names.has(n))).length,
      keyCalls: keyCalled.filter((ev) => (ev.phase.ours?.actions ?? []).some((x) => names.has(x.player.name))).length,
      marks: markOf(marks),
    }
    return { ...e, odds: Math.round(styleOdds(e, big) * 100) / 100 }
  }
  // the marks of our side: a sender of a guild of our side speaks for it, one with no known guild for the side
  const sideMarks = declared.filter((m) => m.guild == null || ourGuilds.has(m.guild))
  const evidence = evidenceOf(dealers, sideMarks)
  const lensOfOdds = (odds: number): Lens => (odds >= 0 ? 'count' : 'brawl')
  // A guild that really fought (enough dealers, enough damage, a real share of the side's) is read on its own
  // too: two guilds reading clearly opposite ways make the fight mixed. A small guild that arrived late or barely
  // fought does not decide anything.
  const guilds = new Map<string, Player[]>()
  for (const p of dealers) guilds.set(p.guild, [...(guilds.get(p.guild) ?? []), p])
  const guildStyle = new Map<string, 'count' | 'brawl' | null>()
  const guildOdds = new Map<string, number>()
  for (const [g, list] of guilds) {
    const dmg = damageTotal(list)
    const counts = list.length >= MIN_DEALERS && dmg >= MIN_DAMAGE && total > 0 && dmg / total >= MIN_GROUP_SHARE
    if (!counts) {
      guildStyle.set(g, null)
      continue
    }
    const odds =
      guilds.size === 1
        ? evidence.odds
        : evidenceOf(
            list,
            declared.filter((m) => m.guild == null || m.guild === g),
          ).odds
    guildOdds.set(g, odds)
    guildStyle.set(g, lensOfOdds(odds))
  }
  const clearGuilds = new Set([...guildOdds.values()].filter((o) => Math.abs(o) >= MIXED_ODDS).map(lensOfOdds))
  const overall = lensOfOdds(evidence.odds)
  const groupName = (base: string) => gd.itemLabel({ index: 0, uniqueName: base, name: base, base })
  let bigDetected: FightStyle | null = null
  let countShare = 0
  // a big fight: the share of the damage read by a rhythm (a weapon group's, or the player's own) that came from
  // players on a count; a player with too few E seen to read is no brawl, just unknown (judge on data). Tanks and
  // supports do not vote: their E opens, peels or answers by job, off the count (2026-12-14: a 7-mark count fight
  // read "misto" from its Bedrock Maces, Hammers and Arcane Staffs). The small fight's rhythm leaves the tanks out
  // only: there a support's E in the drop (an Arcane's orb) is one of the few clues
  const votes = (p: Player) => roleOf(p) !== 'Tanque / engage' && roleOf(p) !== 'Suporte'
  const read = big ? dealers.filter((p) => readable(p) && votes(p)) : []
  const readDmg = damageTotal(read)
  if (big && !weak) {
    const dmg = (p: Player) => damageOf.get(p.name) ?? 0
    const onCount = read.filter((p) => bigStyle(p) === 'count')
    const loose = read.filter((p) => bigStyle(p) !== 'count')
    const countDmg = damageTotal(onCount)
    countShare = readDmg ? countDmg / readDmg : 0
    // each side's share without its biggest player: one player is no part of the zerg (2026-12-14: a Lightcaller
    // diving alone with 20% of our damage read a count fight "misto", and the banner blamed its Maces and Hammers)
    const without = (list: Player[]) => (readDmg ? (damageTotal(list) - Math.max(0, ...list.map(dmg))) / readDmg : 0)
    const countSide = without(onCount)
    const brawlSide = without(loose)
    bigDetected = !readDmg
      ? overall
      : countSide >= MIN_GROUP_SHARE && brawlSide >= MIN_GROUP_SHARE
        ? 'mixed'
        : countSide > brawlSide
          ? 'count'
          : 'brawl'
  }
  // too little seen to read: what the senders marked, else a count (and no drop judged on the style alone)
  const weakMark: Lens = evidence.marks === 'brawl' ? 'brawl' : 'count'
  const detected: FightStyle = weak ? weakMark : (bigDetected ?? (clearGuilds.size > 1 ? 'mixed' : overall))
  const close = false

  // ---- then each of ours: the fight's style; in a mixed fight, their guild's (their weapon group's in a big one)
  const players: StyleReport['players'] = {}
  for (const p of allies) {
    const dmg = damageOf.get(p.name) ?? 0
    const share = dmg ? ((big ? ownDropDamage : dropDamage).get(p.name) ?? 0) / dmg : 0
    const syncedUses = synced.filter((d) => d.users.has(p.name)).length
    const role = roleOf(p)
    const style: PlayerStyle =
      role === BATTLE_MOUNT
        ? 'mount'
        : role === 'Cura'
          ? 'heal'
          : role === 'Suporte' && !p.attackRole
            ? 'support'
            : bigDetected
              ? bigDetected === 'mixed'
                ? readable(p)
                  ? bigStyle(p)
                  : // too few E of theirs seen to read: their guild's reading
                    (guildStyle.get(p.guild) ?? overall)
                : bigDetected
              : detected === 'mixed'
                ? (guildStyle.get(p.guild) ?? overall)
                : detected
    players[p.name] = { style, inDrops: Math.round(share * 100) / 100, synced: syncedUses }
  }

  const mean = usersPerDrop.length ? usersPerDrop.reduce((a, b) => a + b, 0) / usersPerDrop.length : 0
  const pct = (v: number) => `${Math.round(v * 100)}%`
  const dec = (v: number) => (v >= 10 ? String(Math.round(v)) : v.toFixed(1).replace('.', ','))
  // the marks are said, neutrally, only when they moved the reading (who marked is never shown)
  const unmarked = styleOdds({ ...evidence, marks: null }, big)
  const markMoved =
    (evidence.marks === 'brawl' || evidence.marks === 'count') &&
    (weak ? evidence.marks === 'brawl' : !big && lensOfOdds(unmarked) !== overall)
  const reasons = weak
    ? [
        dealers.length < MIN_DEALERS
          ? `só ${dealers.length} jogador${dealers.length === 1 ? '' : 'es'} de dano visto${dealers.length === 1 ? '' : 's'}: pouco para deduzir`
          : 'pouco dano visto para deduzir',
        ...(markMoved ? ['estilo informado no envio'] : []),
      ]
    : bigDetected && readDmg
      ? [
          `${synced.length} de ${attacks.length} drops nossos com um grupo de ${SUBGROUP_MIN}+ soltando junto (mesmo ponto, mesmo segundo)`,
          bigDetected === 'mixed'
            ? `luta grande: ${
                [...weaponStyle]
                  .filter(([w, st]) => st === 'count' && read.some((p) => (p.equipment[0]?.base ?? '') === w))
                  .map(([w]) => groupName(w))
                  .join(', ') || 'jogadores soltos'
              } no ritmo de contagem (${pct(countShare)} do nosso dano); o resto sem contagem`
            : // what it measures: the E's rhythm (E together in time) of weapon groups or players, never drops at one
              // point, which the line above counts (2026-12-15 audit: "0 de 5 drops" next to "74% … dropando juntos")
              bigDetected === 'count'
              ? `luta grande: ${pct(countShare)} do nosso dano veio de quem soltava a E no ritmo de contagem`
              : `luta grande: só ${pct(countShare)} do nosso dano veio de quem soltava a E no ritmo de contagem`,
        ]
      : [
          evidence.rhythm == null || evidence.eCasts < RHYTHM_MIN_CASTS
            ? `poucas E vistas para ler o ritmo (${evidence.eCasts})`
            : `ritmo da E: ${dec(evidence.rhythm)}x mais E juntas do que em volta (${evidence.eCasts} E de quem não é tanque)`,
          `${synced.length} de ${attacks.length} drops nossos com ${coreNeed}+ jogadores juntos${attacks.length ? ` (média de ${mean.toFixed(1).replace('.', ',')} por rajada)` : ''}`,
          `os drops juntos ocupam ${pct(timeShare)} do tempo de luta e concentram ${pct(dropShare)} do nosso dano`,
          ...(markMoved ? ['estilo informado no envio'] : []),
          ...(detected === 'mixed'
            ? [
                [...guildStyle]
                  .filter(([, st]) => st)
                  .map(([g, st]) => `${g || 'sem guilda'}: ${st === 'count' ? 'com contagem' : 'sem contagem'}`)
                  .join(' · '),
              ]
            : []),
        ]

  // ---- the compact tables: who we hit, how much, what healed them, who almost fell
  const targetIndex = new Map<string, number>()
  const targets: BrawlData['targets'] = []
  const allyIndex = new Map<string, number>()
  const allyNames: string[] = []
  const died = new Set(world.marks.filter((m) => m.type === 'death').map((m) => m.victimName))
  const indexOf = (p: Player) => {
    let i = targetIndex.get(p.name)
    if (i == null) {
      i = targets.length
      targetIndex.set(p.name, i)
      targets.push({ name: p.name, guild: p.guild, armor: armorOf(p), healer: roleOf(p) === 'Cura', died: died.has(p.name) })
    }
    return i
  }
  const allyOf = (name: string) => {
    let i = allyIndex.get(name)
    if (i == null) {
      i = allyNames.length
      allyIndex.set(name, i)
      allyNames.push(name)
    }
    return i
  }
  const cells = new Map<string, number[]>()
  for (const x of ourHits) {
    if (!inFight(x.t)) continue
    const key = `${slice(x.t)}|${allyOf(x.ally)}|${indexOf(x.target)}`
    const cell = cells.get(key) ?? [slice(x.t), allyOf(x.ally), indexOf(x.target), 0]
    cell[3] = (cell[3] as number) + x.damage
    cells.set(key, cell)
  }
  // the pings left out of the per-target cells still count: one "rest" row per slice and ally (target -1).
  // Dropping them lost half our damage in a big AoE fight (302k of 578k), and the Brawl tab read 0,9×.
  const rest = new Map<string, number[]>()
  for (const c of cells.values()) {
    if ((c[3] as number) >= MIN_CELL) continue
    const key = `${c[0]}|${c[1]}`
    const r = rest.get(key) ?? [c[0] as number, c[1] as number, -1, 0]
    r[3] = (r[3] as number) + (c[3] as number)
    rest.set(key, r)
  }
  const hits = [...cells.values()]
    .filter((c) => (c[3] as number) >= MIN_CELL)
    .concat([...rest.values()].filter((r) => (r[3] as number) >= 1))
    .map((c) => [c[0], c[1], c[2], Math.round(c[3] as number)] as number[])

  const healedCells = new Map<string, number[]>()
  for (const h of world.hits) {
    if (h.change <= 0) continue
    const c = player(h.causerEntity)
    const t = player(h.targetEntity)
    if (!c || !t || c.friendly || t.friendly || !targetIndex.has(t.name) || !inFight(h.t)) continue
    const key = `${slice(h.t)}|${targetIndex.get(t.name)}`
    const cell = healedCells.get(key) ?? [slice(h.t), targetIndex.get(t.name) as number, 0]
    cell[2] = (cell[2] as number) + effectiveHeal(h)
    healedCells.set(key, cell)
  }
  const healed = [...healedCells.values()]
    .filter((c) => (c[2] as number) >= MIN_CELL)
    .map((c) => [c[0], c[1], Math.round(c[2] as number)] as number[])

  // near kills: health from every hit on the target (any side), low after our damage, then healed back or dead
  const near: number[][] = []
  const byTarget = new Map<string, { t: number; pct: number }[]>()
  for (const h of world.hits) {
    const t = player(h.targetEntity)
    const max = h.max
    if (!t || t.friendly || !targetIndex.has(t.name) || h.newHealth == null || !max) continue
    // a low another enemy put them at (a third party's fight) is no near kill of ours (Marcos, 2026-12-22)
    const by = player(h.causerEntity)
    if (h.change < 0 && by && !acrossSides(by, t)) continue
    const list = byTarget.get(t.name) ?? []
    list.push({ t: h.t, pct: h.newHealth / max })
    byTarget.set(t.name, list)
  }
  const deadAt = new Map<string, number[]>()
  for (const m of world.marks) if (m.type === 'death' && m.victimName) deadAt.set(m.victimName, [...(deadAt.get(m.victimName) ?? []), m.t])
  // our hits per target, in time order: who hit it in the seconds before its lowest point
  const hitsOn = new Map<string, { t: number; ally: string }[]>()
  for (const x of ourHits) {
    const list = hitsOn.get(x.target.name) ?? []
    list.push({ t: x.t, ally: x.ally })
    hitsOn.set(x.target.name, list)
  }
  for (const list of hitsOn.values()) list.sort((a, b) => a.t - b.t)
  const record = (name: string, low: { t: number; pct: number }, outcome: number) => {
    const list = hitsOn.get(name) ?? []
    let lo = 0
    let hi = list.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if ((list[mid] as { t: number }).t < low.t - WHO_MS) lo = mid + 1
      else hi = mid
    }
    const who = new Set<number>()
    for (let i = lo; i < list.length && (list[i] as { t: number }).t <= low.t; i++) who.add(allyOf((list[i] as { ally: string }).ally))
    if (who.size)
      near.push([targetIndex.get(name) as number, Math.round((low.t - start) / 100) / 10, Math.round(low.pct * 100), outcome, ...who])
  }
  for (const [name, list] of byTarget) {
    list.sort((a, b) => a.t - b.t)
    const deaths = deadAt.get(name) ?? []
    // the death that ends a low: within DEATH_MS of its lowest point
    const deathAfter = (low: { t: number }, until: number) => deaths.find((d) => d >= low.t && d <= Math.min(until, low.t + DEATH_MS))
    const diedAfter = (low: { t: number }, until: number) => deathAfter(low, until) != null
    let low: { t: number; pct: number } | null = null
    // after a death the target's health still moves for a moment (the downed body): no new low until it is back
    let deadUntil = Number.NEGATIVE_INFINITY
    for (const x of list) {
      if (x.t <= deadUntil) continue
      if (low) {
        const died = deathAfter(low, x.t)
        if (died != null) {
          record(name, low, 1)
          low = null
          deadUntil = died + AFTER_DEATH_MS
          if (x.t <= deadUntil) continue
        } else if (x.pct >= RECOVERED_HP || (x.t - low.t > LOW_MS && x.pct >= LOW_HP)) {
          // healed back, or out of danger for a while: saved
          record(name, low, 0)
          low = null
        }
      }
      if (x.pct <= 0) continue
      if (!low) {
        if (x.pct < LOW_HP) low = { t: x.t, pct: x.pct }
      } else if (x.pct < low.pct) low = { t: x.t, pct: x.pct }
    }
    const last = low as { t: number; pct: number } | null
    if (last && diedAfter(last, Number.POSITIVE_INFINITY)) record(name, last, 1)
  }

  // ---- control and defensives: CC both ways by kind, armor/helmet skills used
  const ccTypes: string[] = []
  const kindOf = (k: string) => {
    let i = ccTypes.indexOf(k)
    if (i < 0) i = ccTypes.push(k) - 1
    return i
  }
  const ccCells = (cells: Map<string, number[]>, slot: number, ally: number, kind: number, sec: number) => {
    const key = `${slot}|${ally}|${kind}`
    const c = cells.get(key) ?? [slot, ally, kind, 0]
    c[3] = (c[3] as number) + sec
    cells.set(key, c)
  }
  const dealtCells = new Map<string, number[]>()
  const takenCells = new Map<string, number[]>()
  const byFoeCells = new Map<string, number[]>()
  const defCells = new Map<string, number[]>()
  const cleanCells = new Map<string, number[]>()
  const doneCells = new Map<string, number[]>()
  const foes: string[] = []
  const foeOf = (name: string) => {
    let i = foes.indexOf(name)
    if (i < 0) i = foes.push(name) - 1
    return i
  }
  // one more use in the cell of these keys (the row is the keys plus the count)
  const count = (cells: Map<string, number[]>, key: number[]) => {
    const k = key.join('|')
    const c = cells.get(k) ?? [...key, 0]
    c[c.length - 1] = (c[c.length - 1] as number) + 1
    cells.set(k, c)
  }
  const defensiveSpells = new Map<string, string[]>()
  const defensivesOf = (p: Player) => {
    let list = defensiveSpells.get(p.name)
    if (!list) {
      // head (2) and chest (3): the armor and helmet skills; and every defense job's skill (a Guard Rune, a
      // cleanse, Fallen's E…), ours from the comp, theirs from the catalog
      list = [
        ...[p.equipment[2]?.base, p.equipment[3]?.base].flatMap((b) => gd.itemSpells(b)),
        ...[...p.defenseRoles, ...p.answers].flatMap((r) => dropSpells(p, r, gd).prefixes),
      ]
      defensiveSpells.set(p.name, list)
    }
    return list
  }
  // the whole fight, like the overview's CC, potions, purges and cleanses (only the fight windows here
  // made the Brawl tab say 2.097,8 s of CC where the overview said 2.106 s)
  const uses = ownUses(world)
  const purgeOurs = purgeOfOurFight(world)
  const ccHold = ccHolds(gd, world)
  const silencedCells = new Map<string, number[]>()
  for (const c of world.casts) {
    if (!c.spellInfo) continue
    const caster = player(c.casterEntity)
    if (!caster) continue
    if (c.kind === 'hit') {
      const target = player(c.targetEntity)
      if (!target) continue
      // the cleanses and purges that served: the game put their work on someone who had something to take off
      const name = c.spellInfo.name
      const side = caster.friendly ? 0 : 1
      const who = caster.friendly ? allyOf(caster.name) : foeOf(caster.name)
      if (cleansedSomething(name) && target.friendly === caster.friendly) count(doneCells, [slice(c.t), side, who, 1])
      if (purgedSomething(name) && target.friendly !== caster.friendly) count(doneCells, [slice(c.t), side, who, 0])
      if (target.friendly === caster.friendly) continue
      const held = ccHold(c, caster)
      if (held) {
        // a freeze is told apart from a stun, as every surface says it (control.ts ccKindOf)
        const kind = ccKindOf(c.spellInfo.name, held.type)
        const sec = held.seconds
        if (caster.friendly) ccCells(dealtCells, slice(c.t), allyOf(caster.name), kindOf(kind), sec)
        else {
          ccCells(takenCells, slice(c.t), allyOf(target.name), kindOf(kind), sec)
          ccCells(byFoeCells, slice(c.t), foeOf(caster.name), kindOf(kind), sec)
        }
      }
    } else if (isPlayerCast(c)) {
      const side = caster.friendly ? 0 : 1
      const who = caster.friendly ? allyOf(caster.name) : foeOf(caster.name)
      const name = c.spellInfo.name
      if (defensivesOf(caster).some((d) => inFamily(name, d))) count(defCells, [slice(c.t), side, who])
      // the same skills and uses as the side totals (report.ts, cleanse.ts)
      if (uses.has(c) && isPurge(name) && purgeOurs(c)) count(cleanCells, [slice(c.t), side, who, 0])
      if (uses.has(c) && isCleanse(name)) count(cleanCells, [slice(c.t), side, who, 1])
    }
  }
  // the silences that took and what the Demon Armors sent back, credited to the Demon (side-feats.ts)
  const reflectCells = new Map<string, number[]>()
  for (const e of feats) {
    const side = e.friendly ? 0 : 1
    const who = e.who === 'unseen' ? -2 : e.who.friendly ? allyOf(e.who.name) : foeOf(e.who.name)
    if (e.kind === 'silenced') {
      count(silencedCells, [slice(e.t), side, who])
      continue
    }
    const key = `${slice(e.t)}|${side}|${who}`
    const c = reflectCells.get(key) ?? [slice(e.t), side, who, 0]
    c[3] = (c[3] as number) + e.n
    reflectCells.set(key, c)
  }
  const tenths = (cells: Map<string, number[]>) =>
    [...cells.values()].map((c) => [c[0], c[1], c[2], Math.round((c[3] as number) * 10) / 10] as number[])

  return {
    detected,
    weak,
    close,
    reasons,
    drops: attacks.length,
    syncedDrops: synced.length,
    players,
    guilds: Object.fromEntries(guildStyle),
    ...(bigDetected ? { groups: Object.fromEntries([...weaponStyle].map(([w, st]) => [groupName(w), st])) } : {}),
    // the calls stay out of the published report, in the sum too: where a signal came from is never shown (roles are hints)
    evidence: {
      ...evidence,
      keyCalls: 0,
      odds: Math.round(styleOdds({ ...evidence, keyCalls: 0 }, big) * 100) / 100,
      rhythm: evidence.rhythm == null ? null : Math.round(evidence.rhythm * 10) / 10,
      dropShare: Math.round(evidence.dropShare * 100) / 100,
      timeShare: Math.round(evidence.timeShare * 100) / 100,
    },
    brawl: {
      sliceSeconds: SLICE_MS / 1000,
      allies: allyNames,
      targets,
      hits,
      healed,
      near,
      ccTypes,
      ccDealt: tenths(dealtCells),
      ccTaken: tenths(takenCells),
      foes,
      ccByFoe: tenths(byFoeCells),
      defensives: [...defCells.values()],
      cleans: [...cleanCells.values()],
      cleansDone: [...doneCells.values()],
      silenced: [...silencedCells.values()],
      reflected: [...reflectCells.values()].map((c) => [c[0], c[1], c[2], Math.round(c[3] as number)] as number[]),
    },
  }
}
