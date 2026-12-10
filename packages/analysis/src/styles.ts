// Fight styles: with a count (the caller counts, the team drops together: each drop is judged) or without
// one (brawl: the team goes in and hits the softest targets until they fall: judged by pressure, focus and
// presence). Big fights mix both (a brawl front, a bomb squad, a clap front with a count), so the style is
// read per player and per group, and the report keeps both readings: the page opens on the detected style
// and the reader can switch or regroup without any new analysis (docs/fight-styles.md).

import type { GameData } from '@ang/game-data'
import { fightWindows } from './breakdown'
import { cleansedSomething, isCleanse, isPurge, ownUses, purgedSomething } from './cleanse'
import { SLOTS } from './comp'
import type { PhaseEvaluation } from './evaluate'
import { ccHolds } from './metrics'
import { effectiveHeal, inFamily } from './util'
import { weaponRole } from './weapon-roles'
import { dropSpells, type Player, type World } from './world'

export type FightStyle = 'count' | 'brawl' | 'mixed'
/** How a player is read: by the drops (count), by the brawl numbers, or as a healer / support (both). */
export type PlayerStyle = 'count' | 'brawl' | 'heal' | 'support'
export type Armor = 'cloth' | 'leather' | 'plate'

export interface StyleReport {
  detected: FightStyle
  /** Too little to tell (few damage dealers, little damage seen): fell back to 'count', as before. */
  weak: boolean
  /** In between the two styles: the bigger half decided (the reader is told to check). */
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
  brawl: BrawlData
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
}

const SLICE_MS = 5000
/** Hits below this, summed per slice, are pings (dots, splashes): left out of the compact table. */
const MIN_CELL = 300
/** A drop is synced when this share of the burst players (at least MIN_SYNCED, at most MAX_NEEDED) used their big skill in it… */
const SYNC_SHARE = 0.4
const MIN_SYNCED = 3
const MAX_NEEDED = 4
/** …and 80% of the skills landed this close together (or the session's call matched it). */
const SYNC_SPREAD_M = 12
/** This many times the needed players dropping together is synced whatever the spread (see where it is used). */
const CROWD_FACTOR = 2
/** Damage counted as part of a drop: from just before the burst to a little after it. */
const DROP_BEFORE_MS = 1000
const DROP_AFTER_MS = 3000
/** A drop skill's hits this long after its cast still come from it (areas, channels, damage over time). */
const E_LINGER_MS = 12_000
/**
 * With a count, most of the damage lands in the synced drops, and the damage per second inside them is
 * far above the one outside ("contrast"). Calibrated on 9 labelled fights (2026-12): Kite comps 57-89% of
 * the damage in 25-44% of the time (contrast 2.6-11); brawls 22-32% in 21-25% (contrast 0.8-1.8). A Kite
 * that drops very often fills half the fight with drops: the old rule (damage share / time share >= 1.9)
 * could not reach its threshold there and read two Kite fights as brawls.
 */
const COUNT_SHARE_FIGHT = 0.55
const COUNT_CONTRAST = 2.5
/**
 * A brawl: little of the damage in drops, no contrast, or "drops" that fill most of the fight (hitting
 * all the time, not on a call: a brawl with 86% of the damage in bursts that took 60% of the time).
 */
const BRAWL_SHARE_FIGHT = 0.35
const BRAWL_CONTRAST = 2
const COUNT_MAX_TIME = 0.5
const BRAWL_MIN_TIME = 0.55
/** Too little to tell. */
const MIN_DEALERS = 3
/** A guild decides its own style (in a mixed fight) only with this share of the side's damage. */
const MIN_GROUP_SHARE = 0.15
const MIN_DAMAGE = 20_000
/** Near kill: under this health share, with our damage on the target in the WHO_MS before. */
const LOW_HP = 0.3
const RECOVERED_HP = 0.6
const WHO_MS = 10_000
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
const SUBGROUP_MS = 2000
/** A big fight's player (or weapon group, by its median) dropped on a count in this many synced subgroups. */
const COUNT_SYNCED_USES = 2
/** A weapon group reads on its own with this many dealers. */
const GROUP_MIN = 3
/** A player in a brawl weapon group still reads on a count with this many synced subgroups and this share of their damage in them. */
const OWN_COUNT_SYNCED = 4
const OWN_COUNT_SHARE = 0.5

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

const armorOf = (p: Player): Armor | null => {
  const chest = p.equipment[3]?.base ?? ''
  return chest.includes('CLOTH') ? 'cloth' : chest.includes('LEATHER') ? 'leather' : chest.includes('PLATE') ? 'plate' : null
}

/**
 * A side (or a guild) read from where its damage went: `share` of it inside the synced drops, which took
 * `timeShare` of the fighting time. Null: in between (the bigger half decides, flagged as close).
 */
export function readStyle(share: number, timeShare: number): 'count' | 'brawl' | null {
  // damage per second inside the synced drops over the one outside them
  const contrast =
    timeShare <= 0 ? 0 : timeShare >= 1 || share >= 1 ? Number.POSITIVE_INFINITY : share / timeShare / ((1 - share) / (1 - timeShare))
  if (share >= COUNT_SHARE_FIGHT && contrast >= COUNT_CONTRAST && timeShare <= COUNT_MAX_TIME) return 'count'
  if (share < BRAWL_SHARE_FIGHT || contrast < BRAWL_CONTRAST || timeShare > BRAWL_MIN_TIME) return 'brawl'
  return null
}

export function fightStyles(world: World, gd: GameData, evaluated: PhaseEvaluation[]): StyleReport {
  const start = world.battle.start
  const slice = (t: number) => Math.floor((t - start) / SLICE_MS)
  const player = (e: unknown) => ((e as { kind?: string } | null)?.kind === 'player' ? (e as { player: Player }).player : null)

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
  const roleOf = (p: Player) => weaponRole(p.equipment[0]?.base)
  const allies = [...world.players.values()].filter((p) => p.friendly)
  const dealers = allies.filter(
    (p) => (damageOf.get(p.name) ?? 0) > 0 && (roleOf(p) === 'Dano' || roleOf(p) === 'Tanque / engage' || p.attackRole),
  )
  const need = Math.max(MIN_SYNCED, Math.min(MAX_NEEDED, Math.ceil(dealers.length * SYNC_SHARE)))
  const big = dealers.length >= BIG_SIDE_DEALERS
  const attacks = evaluated.filter((ev) => ev.attack && ev.phase.ours)
  const usersPerDrop: number[] = []
  const synced: { from: number; to: number; users: Set<string> }[] = []
  for (const ev of attacks) {
    const a = ev.attack as NonNullable<PhaseEvaluation['attack']>
    const users = new Set(a.sequence.filter((u) => u.player.friendly).map((u) => u.player.name))
    usersPerDrop.push(users.size)
    const tight = a.spread80 != null && a.spread80 <= SYNC_SPREAD_M
    const burst = ev.phase.ours as NonNullable<PhaseEvaluation['phase']['ours']>
    // twice the needed players dropping together is a count however wide it landed: a kite's perma and its
    // ranged drops cover a spread zerg (21-24 m on a real perma comp), and that many of one side firing the
    // drop skill inside one burst by chance is rare (one in ~50 windows below a big fight's size)
    const crowd = users.size >= need * CROWD_FACTOR
    if ((users.size >= need && (tight || crowd)) || (ev.phase.call && users.size >= MIN_SYNCED)) {
      synced.push({ from: burst.start - DROP_BEFORE_MS, to: burst.end + DROP_AFTER_MS, users })
    } else if (big) {
      // the whole zerg never lands in one spot: the group that dropped together inside the burst
      const firsts = new Map<string, { name: string; at: [number, number]; t: number }>()
      for (const u of a.sequence)
        if (u.player.friendly && u.at && u.effectT != null && !firsts.has(u.player.name))
          firsts.set(u.player.name, { name: u.player.name, at: u.at as [number, number], t: u.effectT })
      const group = syncedSubgroup([...firsts.values()])
      if (group.size >= SUBGROUP_MIN) synced.push({ from: burst.start - DROP_BEFORE_MS, to: burst.end + DROP_AFTER_MS, users: group })
    }
  }
  const inDrop = (t: number) => synced.some((d) => t >= d.from && t <= d.to)
  // A drop's damage by its cause, not only its seconds: the drop skill (E) a player cast inside a synced drop
  // keeps hurting after it (a perma's prism, a Rotcaller's or a Longbow's area, burns and bleeds): those hits
  // are the drop's too. Measured 2026-12-10 on a perma comp: 67% of our damage from E skills, 36% inside the
  // drops' seconds, read as "no count".
  const eSkills = new Map<string, string[]>()
  const eOf = (name: string): string[] => {
    let list = eSkills.get(name)
    if (!list) {
      const p = world.players.get(name)
      const index = p?.loadout[SLOTS.E] ?? -1
      list = index > 0 ? [gd.spell(index).name] : gd.weaponESpells(p?.equipment[0]?.base)
      eSkills.set(name, list)
    }
    return list
  }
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
  // tells a count is the damage piling into the drops beyond the time they take (readStyle).
  const fightMs = fight.reduce((n, [a, b]) => n + b - a, 0)
  let dropMs = 0
  for (const [a, b] of fight) for (let t = a; t < b; t += 250) if (inDrop(t)) dropMs += Math.min(250, b - t)
  const timeShare = fightMs ? Math.min(1, dropMs / fightMs) : 0

  // ---- the fight first, by the whole side's damage: does it pile into the synced drops beyond the time they take?
  const total = dealers.reduce((n, p) => n + (damageOf.get(p.name) ?? 0), 0)
  const dropTotal = (list: Player[]) => list.reduce((n, p) => n + (dropDamage.get(p.name) ?? 0), 0)
  const damageTotal = (list: Player[]) => list.reduce((n, p) => n + (damageOf.get(p.name) ?? 0), 0)
  const dropShare = total ? dropTotal(dealers) / total : 0
  const reads = (share: number) => readStyle(share, timeShare)
  const weak = dealers.length < MIN_DEALERS || total < MIN_DAMAGE
  // A big fight can be both: a guild dropping on a count next to a guild brawling. Each guild that really
  // fought (enough dealers, enough damage, a real share of the side's) is read on its own, with the same
  // rules as the fight (a count needs 2+ synced drops of its own); two guilds reading opposite ways make the
  // fight mixed. A small guild that arrived late or barely fought does not decide anything.
  const guilds = new Map<string, Player[]>()
  for (const p of dealers) guilds.set(p.guild, [...(guilds.get(p.guild) ?? []), p])
  const guildStyle = new Map<string, 'count' | 'brawl' | null>()
  for (const [g, list] of guilds) {
    const dmg = damageTotal(list)
    const names = new Set(list.map((p) => p.name))
    const ownDrops = synced.filter((d) => [...d.users].some((n) => names.has(n))).length
    const counts = list.length >= MIN_DEALERS && dmg >= MIN_DAMAGE && total > 0 && dmg / total >= MIN_GROUP_SHARE
    guildStyle.set(g, counts ? (ownDrops < 2 ? 'brawl' : reads(dropTotal(list) / dmg)) : null)
  }
  const groupStyles = new Set([...guildStyle.values()].filter(Boolean))
  // in between (a count used now and then, a brawl with some synced bursts): the bigger half decides, and the
  // reader is told it was close. Mixed only when groups really played opposite ways.
  const clear = synced.length < 2 ? 'brawl' : reads(dropShare)
  const overall = clear ?? (dropShare >= 0.5 ? 'count' : 'brawl')
  // A big fight: each weapon group by how its players dropped (the median of their synced subgroups),
  // a weapon of one or two by the player's own; mixed when both styles carry a real share of the damage.
  const weaponOf = (p: Player) => p.equipment[0]?.base ?? ''
  const groupName = (base: string) => gd.itemLabel({ index: 0, uniqueName: base, name: base, base })
  const syncedOf = (name: string) => synced.filter((d) => d.users.has(name)).length
  const weaponGroups = new Map<string, Player[]>()
  if (big) for (const p of dealers) weaponGroups.set(weaponOf(p), [...(weaponGroups.get(weaponOf(p)) ?? []), p])
  const weaponStyle = new Map<string, 'count' | 'brawl'>()
  for (const [w, list] of weaponGroups) {
    if (!w || list.length < GROUP_MIN) continue
    const counts = list.map((p) => syncedOf(p.name)).sort((x, y) => x - y)
    weaponStyle.set(w, (counts[Math.floor((counts.length - 1) / 2)] ?? 0) >= COUNT_SYNCED_USES ? 'count' : 'brawl')
  }
  // a player's own strong evidence outweighs the group's: a Damnation staff that dropped with the perma squad
  const ownCount = (p: Player) =>
    syncedOf(p.name) >= OWN_COUNT_SYNCED &&
    (ownDropDamage.get(p.name) ?? 0) >= OWN_COUNT_SHARE * (damageOf.get(p.name) ?? Number.POSITIVE_INFINITY)
  const bigStyle = (p: Player): 'count' | 'brawl' =>
    ownCount(p) ? 'count' : (weaponStyle.get(weaponOf(p)) ?? (syncedOf(p.name) >= COUNT_SYNCED_USES ? 'count' : 'brawl'))
  let bigDetected: FightStyle | null = null
  let countShare = 0
  if (big && !weak) {
    const countDmg = dealers.filter((p) => bigStyle(p) === 'count').reduce((n, p) => n + (damageOf.get(p.name) ?? 0), 0)
    countShare = total ? countDmg / total : 0
    bigDetected = countShare >= MIN_GROUP_SHARE && countShare <= 1 - MIN_GROUP_SHARE ? 'mixed' : countShare > 0.5 ? 'count' : 'brawl'
  }
  const detected: FightStyle = weak ? 'count' : (bigDetected ?? (groupStyles.size > 1 ? 'mixed' : overall))
  // a big fight is close when the dropping groups' share of the damage sits near the mixed line
  const close =
    !weak && (big ? Math.abs(countShare - MIN_GROUP_SHARE) < 0.05 || Math.abs(countShare - (1 - MIN_GROUP_SHARE)) < 0.05 : clear == null)

  // ---- then each of ours: the fight's style; in a mixed fight, their guild's, else their own pattern
  const players: StyleReport['players'] = {}
  for (const p of allies) {
    const dmg = damageOf.get(p.name) ?? 0
    const share = dmg ? ((big ? ownDropDamage : dropDamage).get(p.name) ?? 0) / dmg : 0
    const syncedUses = synced.filter((d) => d.users.has(p.name)).length
    const role = roleOf(p)
    const own = syncedUses >= 2 ? (reads(share) ?? 'count') : 'brawl'
    const style: PlayerStyle =
      role === 'Cura'
        ? 'heal'
        : role === 'Suporte' && !p.attackRole
          ? 'support'
          : bigDetected
            ? bigDetected === 'mixed'
              ? bigStyle(p)
              : bigDetected
            : detected === 'mixed'
              ? (guildStyle.get(p.guild) ?? own)
              : detected
    players[p.name] = { style, inDrops: Math.round(share * 100) / 100, synced: syncedUses }
  }

  const mean = usersPerDrop.length ? usersPerDrop.reduce((a, b) => a + b, 0) / usersPerDrop.length : 0
  const pct = (v: number) => `${Math.round(v * 100)}%`
  const reasons = weak
    ? [
        dealers.length < MIN_DEALERS
          ? `só ${dealers.length} jogador${dealers.length === 1 ? '' : 'es'} de dano visto${dealers.length === 1 ? '' : 's'}: pouco para deduzir`
          : 'pouco dano visto para deduzir',
      ]
    : bigDetected
      ? [
          `${synced.length} de ${attacks.length} drops nossos com um grupo de ${SUBGROUP_MIN}+ soltando junto (mesmo ponto, mesmo segundo)`,
          bigDetected === 'mixed'
            ? `luta grande: ${
                [...weaponStyle]
                  .filter(([, st]) => st === 'count')
                  .map(([w]) => groupName(w))
                  .join(', ') || 'jogadores soltos'
              } dropando juntos com contagem (${pct(countShare)} do nosso dano); o resto sem contagem`
            : bigDetected === 'count'
              ? `luta grande: ${pct(countShare)} do nosso dano veio de grupos dropando juntos`
              : `luta grande: só ${pct(countShare)} do nosso dano veio de grupos dropando juntos`,
          ...(close ? ['no limite entre os dois estilos: confira e troque se precisar'] : []),
        ].filter(Boolean)
      : [
          `${synced.length} de ${attacks.length} drops nossos com ${need}+ jogadores juntos${attacks.length ? ` (média de ${mean.toFixed(1).replace('.', ',')} por rajada)` : ''}`,
          `os drops juntos ocupam ${pct(timeShare)} do tempo de luta e concentram ${pct(dropShare)} do nosso dano`,
          ...(detected === 'mixed'
            ? [
                [...guildStyle]
                  .filter(([, st]) => st)
                  .map(([g, st]) => `${g || 'sem guilda'}: ${st === 'count' ? 'com contagem' : 'sem contagem'}`)
                  .join(' · '),
              ]
            : []),
          ...(close ? ['no limite entre os dois estilos: confira e troque se precisar'] : []),
        ].filter(Boolean)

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
  const ccHold = ccHolds(gd)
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
        const { type: kind, seconds: sec } = held
        if (caster.friendly) ccCells(dealtCells, slice(c.t), allyOf(caster.name), kindOf(kind), sec)
        else {
          ccCells(takenCells, slice(c.t), allyOf(target.name), kindOf(kind), sec)
          ccCells(byFoeCells, slice(c.t), foeOf(caster.name), kindOf(kind), sec)
        }
      }
    } else if (c.kind === 'spell' && (c.seq == null || c.seq > 0)) {
      const side = caster.friendly ? 0 : 1
      const who = caster.friendly ? allyOf(caster.name) : foeOf(caster.name)
      const name = c.spellInfo.name
      if (defensivesOf(caster).some((d) => inFamily(name, d))) count(defCells, [slice(c.t), side, who])
      // the same skills and uses as the side totals (report.ts, cleanse.ts)
      if (uses.has(c) && isPurge(name)) count(cleanCells, [slice(c.t), side, who, 0])
      if (uses.has(c) && isCleanse(name)) count(cleanCells, [slice(c.t), side, who, 1])
    }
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
    },
  }
}
