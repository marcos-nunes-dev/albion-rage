// The breakdowns read against each other: early deaths, hits out of view, the same weapon's rhythm and the
// same role's ranks, the guild's averages. Comparisons only like for like, and only with enough fighting time.

import { median } from '@ang/albion'
import { SEEN_PARTIAL } from '../presence'
import { maxOf, minOf, overhealShare } from '../util'
import { comparableRole } from '../weapon-roles'
import { type BreakdownAverage, damageSeconds, dropShare, type PlayerBreakdown, type SlotBreakdown } from './types'

/** Among the first this many of ours to die, in the first part of the fight: an early death. */
const EARLY_DEATHS = 3
const EARLY_SHARE = 0.25
/**
 * Comparisons need this much fighting time from each player (came late, fell early: too little behind the
 * numbers): no average, rank or rate against the others, theirs nor in the others'. The page script reads it.
 */
export const MIN_ACTIVE_S = 60
/**
 * An average, or a skill's rhythm against the same weapon, needs this many players behind it (one other player's few
 * uses read "W 0 × 0,6/min"). The page script reads it.
 */
export const PEERS_MIN = 2

/** A death counts as in the fight when the player was in it (active, in sight) up to this close before it (s: the breakdown's clock). */
const DIED_IN_FIGHT_S = 1

/**
 * The first of ours to die, early in the fight: a caller's first question about positioning. Early = in the first
 * quarter of the fighting (from the first ally in it to the last), among the first three deaths of ours. Only deaths
 * in the fight: one nobody saw happen (2026-12-14: two healers killed by third parties before the fight, known only
 * from the kill feed, read "vale rever a posição") is no question about positioning.
 */
export function earlyDeaths(all: Record<string, PlayerBreakdown>): void {
  const list = Object.values(all)
  const starts = list.flatMap((b) => b.active.map((s) => s[0]))
  const ends = list.flatMap((b) => b.active.map((s) => s[1]))
  if (!starts.length) return
  const from = minOf(starts)
  const to = maxOf(ends)
  const firsts = list
    .flatMap((b) => {
      const d = b.deaths.find((x) => b.active.some((a) => a[0] < x.t && a[1] >= x.t - DIED_IN_FIGHT_S))
      return d ? [{ b, t: d.t }] : []
    })
    .sort((x, y) => x.t - y.t)
    .slice(0, EARLY_DEATHS)
  firsts.forEach((x, i) => {
    if (x.t >= from && x.t - from <= (to - from) * EARLY_SHARE) x.b.earlyDeath = { at: x.t, order: i + 1 }
  })
}

/** A damage dealer with this many casts of damaging skills and less damage than this: its hits were out of view (hitsUnseen). */
const UNSEEN_CASTS = 20
const UNSEEN_DAMAGE = 500
/**
 * A damage dealer with less damage seen than UNSEEN_DAMAGE: too little of their hits reached the recordings to fault
 * what follows from them (kills, the weapon's rhythm), hitsUnseen or not (a short fight never reaches UNSEEN_CASTS:
 * 2026-12-24 review, "0 de dano em 8 casts" read a warning on its kills). Without data, never a fault.
 */
export const fewHitsSeen = (b: PlayerBreakdown): boolean => b.role === 'Dano' && b.totals.damage < UNSEEN_DAMAGE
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
/** A player's `v` per minute in combat (the minute floor keeps a short fight from blowing it up): one division everywhere. */
export const perMin = (x: Pick<PlayerBreakdown, 'activeS'>, v: number): number => v / Math.max(1, x.activeS / 60)

export function averages(all: Record<string, PlayerBreakdown>): void {
  // the averages' players: enough fighting time, a weapon seen, seen in most of the fight, and their hits in
  // view (a player whose damage never reached the recordings would pull the guild's down)
  const list = Object.values(all).filter(
    (b) => b.activeS >= MIN_ACTIVE_S && comparableRole(b.role) && b.seenShare >= SEEN_PARTIAL && !b.hitsUnseen,
  )
  const mean = (values: (number | null | undefined)[]) => {
    const v = values.filter((x): x is number => x != null && Number.isFinite(x))
    return v.length >= PEERS_MIN ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 100) / 100 : null
  }
  for (const b of Object.values(all)) {
    // whose weapon nobody saw, a battle mount's rider, or who fought under a minute, is compared with no one
    if (!comparableRole(b.role) || b.activeS < MIN_ACTIVE_S) continue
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
      takenPerMinRole: mean(same.map((x) => perMin(x, x.totals.taken))),
      // per minute in combat, as the damage taken: a player who fought twice as long is not twice as exposed
      controlledPerMinRole: mean(
        same.map((x) =>
          perMin(
            x,
            x.controlled.reduce((n, s) => n + s[1] - s[0], 0),
          ),
        ),
      ),
      damagePerMin: mean(same.map((x) => x.totals.damage / Math.max(1, damageSeconds(x) / 60))),
      healingPerMin: mean(same.map((x) => perMin(x, x.totals.healing))),
      ccPerMin: mean(same.map((x) => perMin(x, x.totals.ccS))),
      dropsGood: mean(same.map((x) => dropShare(x.drops))),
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
export function compare(weapon: (name: string) => string | null, all: Record<string, PlayerBreakdown>): void {
  const enough = Object.entries(all).filter(([, b]) => b.activeS >= MIN_ACTIVE_S && comparableRole(b.role))
  for (const [name, b] of enough) {
    const same = enough.filter(([n]) => n !== name && weapon(n) && weapon(n) === weapon(name)).map(([, x]) => x)
    for (const s of b.slots) {
      if (s.situational || !same.length) continue
      const rates = same
        .map((x) => x.slots.find((y) => y.key === s.key && y.spell === s.spell)?.perMin)
        .filter((v): v is number => v != null)
      if (rates.length >= PEERS_MIN) s.peers = { n: rates.length, median: median(rates), best: maxOf(rates) }
    }
    // a healer's overheal against the others with the same weapon (a channeled heal overheals by design)
    if (b.role === 'Cura') {
      const shares = same
        .filter((x) => x.totals.healing + x.totals.overheal > 0)
        .map((x) => overhealShare(x.totals.healing, x.totals.overheal))
      b.overhealPeer = shares.length ? Math.round(median(shares) * 100) / 100 : null
    }
    const metric = b.role === 'Cura' ? 'healing' : b.role === 'Dano' ? 'damage' : 'cc'
    const value = (x: PlayerBreakdown) =>
      metric === 'damage'
        ? x.totals.damage / Math.max(1, damageSeconds(x) / 60)
        : (metric === 'healing' ? x.totals.healing : x.totals.ccS) / Math.max(1, x.activeS / 60)
    // a damage dealer whose hits were out of view is neither ranked nor a peer to rank the others against
    const role = enough.filter(([, x]) => x.role === b.role && !(metric === 'damage' && x.hitsUnseen)).map(([, x]) => value(x))
    const out = b.dropOutput
    if (out && out.drops >= 3) {
      // DPS by damage per drop; tanks and supports by the enemies their drop skill caught (CC, not damage)
      const metric = (x: PlayerBreakdown) => (b.role === 'Dano' ? (x.dropOutput?.damage ?? 0) : (x.dropOutput?.targets ?? 0))
      const others = enough.filter(([n, x]) => n !== name && x.role === b.role && (x.dropOutput?.drops ?? 0) >= 3).map(([, x]) => metric(x))
      if (others.length >= 2) out.peer = Math.round(median(others) * 10) / 10
    }
    // kill participation against the same role's, in a big fight (with 45 kills nobody takes part in many)
    if (b.kills.of >= 3) {
      const shares = enough
        .filter(([, x]) => x.role === b.role && x.kills.of >= 3 && !x.hitsUnseen)
        .map(([, x]) => x.kills.took / x.kills.of)
      if (shares.length >= KILL_PEERS) b.kills.peer = Math.round(median(shares) * 100) / 100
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
    // a rank of nothing says nothing: 0 per minute, or all the same (2026-12-14: three Rootbounds with no CC
    // measured each read "1º de 3" in a good tone)
    const tells = value(b) > 0 && new Set(pool.map((v) => Math.round(v * 10))).size > 1
    if (pool.length >= 3 && tells && !(metric === 'damage' && b.hitsUnseen))
      b.rank = {
        metric,
        perMin: Math.round(value(b) * 10) / 10,
        place: pool.filter((v) => v > value(b)).length + 1,
        of: pool.length,
        ...(pool === sameWeapon ? { weapon: true } : {}),
      }
  }
}
