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
//
// Here: each player's reading. Its parts: breakdown/spans.ts (fight windows, "em combate"), slots.ts (the
// loadout and its cooldowns), peers.ts (the comparisons), notes.ts (the notes), types.ts (the shapes).

import type { GameData } from '@ang/game-data'
import { battleMountRides, battleMountWork, fightingRole, mountSpans, weaponTime } from './battle-mounts'
import { notesOf } from './breakdown/notes'
import { averages, compare, earlyDeaths, markHitsUnseen } from './breakdown/peers'
import { addPresence } from './breakdown/presence-share'
import { DEFENSIVE_KEYS, defensivesAtDeath, slotsOf } from './breakdown/slots'
import { asPlayer, fightWindows, indexOf, inFightOf, inside, pressureSpans } from './breakdown/spans'
import { type BreakdownPeers, ENGAGE_NEEDS_HEAL, HIGH_HP, KILL_ASSIST_S, type PlayerBreakdown } from './breakdown/types'
import { controlOf, couldAct, FREE_MIN_MS, unableOn } from './control'
import { onlyBoostsCooldowns } from './cooldown'
import { damageDownAt, fightDamageCut } from './damage-down'
import { NO_DATA, NOT_GRADED, type PhaseEvaluation, tally } from './evaluate'
import { ccHolds, type PlayerMetrics } from './metrics'
import {
  covered,
  formSpans,
  intersect,
  KILLING_BLOW_MS,
  merge,
  type Span,
  seenTime,
  shareOf,
  sightSpans,
  subtract,
  total,
} from './presence'
import { type FeatEvent, featEvents, type PlayerFeats, playerFeats } from './side-feats'
import { consumableUse, effectiveHeal, isHealthPotion, LOW_HP } from './util'
import { dropSpells, isDropSpell, type Player, type World } from './world'

export {
  AWAY_NOTE_S,
  AWAY_NOTE_SHARE,
  CC_CARD_MIN_S,
  DROP_OUTPUT_MIN,
  DROPS_GOOD,
  DROPS_WARN,
  KILLS_MIN,
  OVERHEAL_HIGH,
  SETUP_MIN,
} from './breakdown/notes'
export { MIN_ACTIVE_S, markHitsUnseen, PEERS_MIN, perMin, UNDERCOUNT_ALLIES } from './breakdown/peers'
export { addPresence, presenceShare } from './breakdown/presence-share'
export { FIGHT_GAP_MS, FIGHT_HITS, fightWindows, inFightOf, NEAR_MS } from './breakdown/spans'
export type { BreakdownAverage, BreakdownNote, BreakdownPeers, PlayerBreakdown, SlotBreakdown, Tone } from './breakdown/types'
export { damageSeconds, dropShare, ENGAGE_NEEDS_HEAL, KILL_ASSIST_S } from './breakdown/types'

/** A skill ready and unused for less than this is positioning, waiting for targets, reaction time. */
const IDLE_GAP_MS = 8000
/** In contact: dealt damage to, or took damage from, the other side this recently (a target was there). */
const CONTACT_MS = 3000
/** After going low, a potion this soon counts as taken. */
const POTION_REACTION_MS = 5000
/** Low health with a death this soon after it (ms) leaves no time to drink. */
const LOW_HP_REACT_MS = 1500
const ASSIST_MS = KILL_ASSIST_S * 1000
/** How far back a death looks for the player's last high health. */
const FALL_LOOKBACK_MS = 20_000
/** With no high health seen before a death, a CC in its last this long says nothing could be pressed (generous). */
const DEATH_CC_MS = 2000
/** An ally falling this soon after one of the healer's heals landed on full health. */
const OVERHEAL_FALL_MS = 5000
const SLICE_MS = 2000

/** A drop judged "montado" opening this soon before the mount came in (the drop's mount grace) is that stretch's. */
const MOUNT_DROP_SLACK_MS = 2000

export function playerBreakdowns(
  world: World,
  gd: GameData,
  coverageMs: number,
  evaluated: PhaseEvaluation[] = [],
  metrics: Map<string, PlayerMetrics> | null = null,
  /** The report's series, fight (seconds) and style, and our players in it: each one's "Presença" (presence-share.ts). */
  brawl: Parameters<typeof addPresence>[1] & { ours: string[] } = { ours: [] },
  /** The fight's silences and Demon reflect (side-feats.ts), read once by the report. */
  feats: FeatEvent[] = featEvents(world, gd),
): Record<string, PlayerBreakdown> {
  const fight = fightWindows(world)
  const out: Record<string, PlayerBreakdown> = {}
  if (!fight.length) return out
  const context = { fight, pressure: pressureSpans(world, fight), evaluated, coverageMs, metrics, feats: playerFeats(feats) }
  for (const p of world.players.values()) {
    if (!p.friendly || (p.recorder == null && !p.seen.length)) continue
    out[p.name] = breakdownOf(p, world, gd, context)
  }
  addPresence(out, brawl, brawl.ours)
  finishBreakdowns(out, {
    playersInFight: world.players.size,
    wholeRecorders: world.battle.recorders.filter((r) => r.segments > 0 && !r.light).length,
    weaponOf: (name) => world.players.get(name)?.equipment[0]?.base ?? null,
    weaponLabel: (name) => {
      const weapon = world.players.get(name)?.equipment[0]
      return weapon ? gd.itemLabel(weapon).replace(/ \d\.\d$/, '') : null
    },
    mountLabel: (name) => {
      const mount = battleMountWork(world, name)?.mount
      return mount ? gd.itemLabel({ index: -1, uniqueName: mount, name: mount, base: mount }) : null
    },
    spellLabel: (spell) => gd.spellLabel(spell),
  })
  return out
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
  for (const [name, b] of Object.entries(all))
    b.notes = notesOf(b, peers.spellLabel, peers.weaponLabel(name), peers.mountLabel?.(name) ?? null)
}

interface Context {
  fight: Span[]
  pressure: Span[]
  evaluated: PhaseEvaluation[]
  coverageMs: number
  /** The players' numbers (metrics.ts): the stay's totals come from there, one sum for every surface. */
  metrics?: Map<string, PlayerMetrics> | null
  /** Each player's silences and Demon reflect (side-feats.ts playerFeats). */
  feats?: Map<string, PlayerFeats>
}

/**
 * The stay's totals: the players' numbers (metrics.ts, the table's and the report's) when given, so the
 * player's page and the table never sum the same thing twice their own way; the breakdown's own sums
 * (the same definitions, per slot) otherwise. Self-healing and casts are the breakdown's own.
 */
function totalsOf(own: PlayerBreakdown['totals'], m: PlayerMetrics | undefined): PlayerBreakdown['totals'] {
  const round = { ...own, selfHealing: Math.round(own.selfHealing), reflected: Math.round(own.reflected ?? 0) }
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
/** A death is seen when most of the 10 s before it were in a recorder's sight. */
const DEATH_SEEN_MS = 10_000
const DEATH_SEEN_SHARE = 0.6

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
  const seen = seenTime(world, p, ctx.fight, ctx.coverageMs, dead)
  // ---- mounted during the fight (world.ts mountSpans: the verdicts' own "montado"; a battle mount is fighting, not in it)
  const mounted: Span[] = mountSpans(world, p.name).map(([a, b]): Span => [a, Math.min(b, end)])
  const role = fightingRole(world, p)
  // on a battle mount: fighting with its spells, the weapon's skills out of reach (not idle)
  const onBattleMount: Span[] = battleMountRides(world, p.name)
    .map((r): Span => [Math.max(r.from, start), Math.min(r.to, end)])
    .filter(([a, b]) => b > a)
  // away from the action: never the time on a mount (riding between fights, or to reposition in a brawl, is no
  // fault: Marcos, 2026-12-21; 2026-12-22 audit: 34 of 36 "longe da ação" were mostly mounted), nor on a battle mount
  // (piloting a Bastion is the fight: 2026-12-25 review J3, "68 s longe da ação... a pé" for its rider)
  const away = subtract(subtract(subtract(visible, near), mounted), onBattleMount).filter((s) => s[1] - s[0] >= 3000)
  // the weapon's job judged on the weapon's time (battle-mounts.ts weaponTime)
  const weaponTimeOf = (spans: Span[]) => weaponTime(world, p, spans)
  const activeMs = total(weaponTimeOf(active))
  const minutes = Math.max(1 / 60, activeMs / 60_000)
  // the time an enemy's damage cut took from this player's damage (damage per minute leaves it out: damageSeconds);
  // the same reading for every player of both sides (damage-down.ts fightDamageCut, the role duel's)
  const damageCut = fightDamageCut(world, p, gd, active)

  // ---- under crowd control: nobody casts while stunned or silenced (a root or a slow stops no skill nor potion), until
  // a cleanse on them: the drop's and the defense's "Sob CC" (control.ts), one rule (2026-12-16)
  const controlled: Span[] = merge(
    controlOf(own.castsOn.get(p) ?? [], p, gd, world.spellsByPlayer.get(p.name), world).map((c): Span => [c.t, c.end]),
  )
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

  // ---- per slot: uses, cooldown, the drop skill held for the call (slots.ts)
  const { loadout, slots, busyBySlot, slotOf } = slotsOf(p, world, gd, {
    casts,
    allCasts,
    blind,
    active,
    minutes,
    sec,
    coverageMs: ctx.coverageMs,
  })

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
    reflected: 0,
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
        !inside(controlled, h.t)
      ) {
        const drank = potions.uses.some((u) => u * 1000 + start >= h.t && u * 1000 + start <= h.t + POTION_REACTION_MS)
        // dead before anyone could drink: the death's note says it (2026-12-14: "24% de vida com a poção pronta" 0,3 s
        // before a burst death that read "sem tempo de reagir"). The Died event comes a few ms before the hit that
        // kills (KILLING_BLOW_MS): a death just before the hit is that one too (2026-12-25 review J2: 10 such notes in
        // 6 fights, at the very second of the death)
        const diedAtOnce = dead.some(([d]) => d >= h.t - KILLING_BLOW_MS && d - h.t <= LOW_HP_REACT_MS)
        const last = lowHealth[lowHealth.length - 1]
        if (!drank && !diedAtOnce && (!last || h.t - (last.t * 1000 + start) > 20_000))
          lowHealth.push({ t: sec(h.t), pct: Math.round((h.newHealth / max) * 100) })
      }
    }
    if (causer !== p) continue
    const auto = h.spell <= 0 || h.spellInfo.name === 'AUTO_ATTACK'
    const s = auto ? null : slotOf(h.spellInfo.name)
    // the damage the enemies took back from hitting them (a Demon Armor): said apart, never their damage dealt
    if (h.change < 0 && target && target.friendly !== p.friendly && h.origin === 'reflect') totals.reflected += -h.change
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
  const ccHold = ccHolds(gd, world)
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

  // each stretch on the mount (whole: the player may ride out of sight) through the group's drops judged "montado"
  const rides = mounted.flatMap(([a, b]) => {
    const drops = ctx.evaluated.filter((ev) => {
      const r = ev.attack?.otherGroup ? undefined : ev.attack?.results.find((x) => x.player.name === p.name)
      return r?.status === 'mounted' && ev.phase.start >= a - MOUNT_DROP_SLACK_MS && ev.phase.start < b
    }).length
    return drops ? [{ at: span([Math.max(a, start), b]), drops }] : []
  })

  // ---- weapon skills sitting ready: 8 s or more, not under CC; healing skills only under pressure. The held
  // drop skill gets it too: never judged with a count, it is plain damage in a brawl (the page picks the lens)
  // in a shapeshifter's form, the human skills cannot be used: not idle (the form's own spells are its E's)
  const inForm = formSpans(allCasts, gd, dead)
  for (const s of slots) {
    if (s.situational) continue
    const heals = s.healing > s.damage
    // the job's own output: a healer's heals, a DPS's damage; tanks and supports are judged elsewhere
    if (!(role === 'Cura' && heals && s.healing > 0) && !(role === 'Dano' && !heals && s.damage > 0)) continue
    const busy = busyBySlot.get(s.key) ?? []
    // mounted, no skill can be used; in a form, no human weapon skill: not idle
    const usable = subtract(subtract(subtract(free, mounted), onBattleMount), ['Q', 'W', 'E'].includes(s.key) ? inForm : [])
    const window = heals ? intersect(usable, ctx.pressure) : intersect(usable, contact)
    const idle = subtract(window, busy).filter((x) => x[1] - x[0] >= IDLE_GAP_MS)
    s.idle = idle.map(span)
    s.idleS = Math.round(total(idle) / 1000)
  }

  // ---- deaths: which defensives were ready
  // (busy already covers the stretches out of sight, so "ready" means seen ready)
  // the gear's defensives, and any weapon skill that is one of their defense jobs (a Guard Rune, Fallen's E)
  const defenseRoles = p.defenseRoles.map((r) => dropSpells(p, r, gd))
  // a gear skill that only boosts cooldowns (the Assassin Hood) protects nobody: never "disponível" at a death
  const defensiveKeys = [
    ...DEFENSIVE_KEYS.filter((k) => {
      const index = loadout.find((s) => s.key === k)?.index
      return index == null || !onlyBoostsCooldowns(gd, gd.spell(index).name)
    }),
    ...loadout
      .filter(({ key, index }) => !DEFENSIVE_KEYS.includes(key) && defenseRoles.some((d) => isDropSpell(gd.spell(index), d)))
      .map(({ key }) => key),
  ]
  health.sort((a, b) => a.t - b.t)
  const deaths = dead.map(([t]) => {
    // the last moment at 70%+ health in the 20 s before: from there to the death is how fast it came
    const high = health.findLast((x) => x.t < t && x.t >= t - FALL_LOOKBACK_MS && x.share >= HIGH_HP)
    // a defensive counts at a death when it was back (busy: readyBounds, the one "when was it ready") the reaction
    // time of the one "could act" rule before it (control.ts FREE_MIN_MS); back later than that, it is said as such
    // (2026-12-28 audit: "morreu com peito disponível" with the chest back 0.92 s, a second rule of 500 ms here)
    const { ready, justBack } = defensivesAtDeath(defensiveKeys, busyBySlot, t)
    return {
      t: sec(t),
      // the death and most of the 10 s before seen by a recorder: only then is "nothing ready" a fact (out of sight,
      // busy covers the unseen stretch and every defensive reads used)
      seen: p.recorder != null || total(intersect(seenSpans, [[t - DEATH_SEEN_MS, t]])) >= DEATH_SEEN_MS * DEATH_SEEN_SHARE,
      ready,
      ...(justBack.length ? { justBack } : {}),
      // could not act in the fall, from the last high health to the death (control.ts couldAct, the drop's and the
      // defense's rule: a stun at the very end of a slow fall left time to react before it; 2026-12-25 review, one
      // rule for "could not act for CC"). A fall shorter than FREE_MIN_MS left no time whatever held them: a burst, not
      // the CC (the note says so). With no high health in reach, CC in the last seconds
      controlled: high
        ? t - high.t >= FREE_MIN_MS && !couldAct(unableOn(world, p, high.t, t, gd), high.t, t)
        : controlled.some((c) => c[1] > t - DEATH_CC_MS && c[0] < t),
      fallS: high ? Math.round((t - high.t) / 100) / 10 : null,
    }
  })

  // an engage they could answer: some defensive ready at its start (the same reading as the deaths') and able to act
  // in it (control.ts couldAct, one rule for "could not act for CC")
  const couldAnswer = (from: number, to: number) =>
    defensiveKeys.some((k) => busyBySlot.has(k) && !inside(busyBySlot.get(k) ?? [], from)) &&
    (!(to > from) || couldAct(unableOn(world, p, from, to, gd), from, to))

  // ---- drops, enemy engages, quiet phases (from the phase verdicts)
  let drops: PlayerBreakdown['drops'] = null
  const engages: PlayerBreakdown['engages'] = { hit: 0, reacted: 0, died: 0, pressed: 0, pressedReacted: 0 }
  let healedEngages: PlayerBreakdown['healedEngages'] = null
  let stops: PlayerBreakdown['stops'] = null
  const quietPhases = { quiet: 0, of: 0 }
  const isHealer = role === 'Cura'
  const healed: number[] = []
  /** Each drop the player's drop skill went out in: damage, enemies hit, under an enemy's damage cut when cast (DPS). */
  const dropRows: { damage: number; targets: number; cut: boolean }[] = []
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
  // verdicts on them with no data (NO_DATA): never judged, shown with how many (the user's decision, 2026-12-10)
  let noData = 0
  for (const ev of ctx.evaluated) {
    const r = ev.attack?.results.find((x) => x.player === p)
    if (r && !ev.attack?.otherGroup && NO_DATA.has(r.status)) noData++
    noData += ev.defense?.results.filter((x) => x.player === p && NO_DATA.has(x.status)).length ?? 0
    if (r && r.castT != null && ['ok', 'late', 'early', 'missed', 'anchor'].includes(r.status)) {
      // a DPS hitting under a Tower Chariot's barrel (-40%): that drop may be left out (below)
      dropRows.push({ damage: r.damage, targets: r.targets, cut: role === 'Dano' && damageDownAt(world, p, r.castT, gd) != null })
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
    // accuracy; the anchor (whose landing set the drop's point) is neither graded nor excused, only counted (opened)
    if (r && !ev.attack?.otherGroup) {
      drops ??= { graded: 0, good: 0, late: 0, early: 0, notUsed: 0, missed: 0, off: 0, excused: 0, opened: 0 }
      if (r.status === 'anchor') drops.opened = (drops.opened ?? 0) + 1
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
      // in danger, and something to answer it with: a defensive, the potion or the boots ready as their engage came
      // (the death note's own "ready", defensiveKeys out of busyBySlot) and free to cast for most of it (control.ts
      // couldAct, from their start to the fall or the reactions' window end). 2026-12-25 review (J1): engages with all of it on cooldown, or held in a stun, read
      // "usou defensiva, poção ou bota em M" beside a death note saying "defensivas em recarga"; one they answered
      // counts whatever the rest
      if (s?.pressed && (s.actions.length > 0 || couldAnswer(d.enemyStart, Math.min(d.survivalUntil, s.fall?.t ?? d.survivalUntil)))) {
        engages.pressed = (engages.pressed ?? 0) + 1
        if (s.actions.length) engages.pressedReacted = (engages.pressedReacted ?? 0) + 1
      }
      // judged only on the engages the player was alive AND seen in (an unseen one may have had their heal), not
      // riding (no skill on a mount), and on their own front: the engage hit someone of their guild, or they helped
      // in it (an alliance's other front, 50 m away, asks nothing of them: 2026-12-22 audit)
      const ownFront =
        d.survival.some((x) => x.hit && x.player !== p && x.player.guild === p.guild) ||
        d.help.helpers.some((x) => x.player === p && (x.healing > 0 || x.support.length > 0))
      const askedEngage = ownFront && inside(visible, d.enemyStart) && !inside(mounted, d.enemyStart)
      if (isHealer && d.ourPlayersHit >= ENGAGE_NEEDS_HEAL && askedEngage) {
        healedEngages ??= { of: 0, healed: 0, average: 0 }
        healedEngages.of++
        const help = d.help.helpers.find((x) => x.player === p)
        if (help && help.healing > 0) {
          healedEngages.healed++
          healed.push(help.healing)
        }
      }
      if (helpsAllies && d.ourPlayersHit >= ENGAGE_NEEDS_HEAL && askedEngage) {
        supportedEngages ??= { of: 0, helped: 0, allies: 0 }
        supportedEngages.of++
        // helped: a shield, cleanse, buff or area on any ally of ours (hit or not), a heal on a victim, or their own
        // defense in it graded right (one truth with the phase's verdict: 2026-12-23 audit, "0 de 1" beside "ok")
        const help = d.help.helpers.find((x) => x.player === p)
        const aided = d.help.aided.get(p.name)?.size ?? 0
        if (aided > 0 || (help && help.healing > 0) || d.results.some((x) => x.player === p && x.status === 'ok')) {
          supportedEngages.helped++
          supportedAllies.push(Math.max(aided, ...(help?.support ?? []).map((x) => x.allies)))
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
    // only the phases asked of them: their group's drops (another front's drop judges nobody of ours) and the
    // engages they were judged in; never while riding (2026-12-22 audit: 110 such notes came from other fronts)
    // (judged in it: a row of theirs in the drop, not another front's; the flag is the recorder's group's, so a
    // player of another guild of the alliance has no row in it)
    const asked = (r != null && !ev.attack?.otherGroup) || (ev.defense?.results.some((x) => x.player === p) ?? false)
    // a phase their own verdict read on a battle mount ("Montaria de batalha"): fighting with its spells, never "sem
    // nenhuma skill" (2026-12-25 review J3)
    const onMount = r?.status === 'battleMount' || (ev.defense?.results.some((x) => x.player === p && x.status === 'battleMount') ?? false)
    if (asked && !onMount && !inside(mounted, mid) && inside(alive, mid) && covered(world, p, mid, ctx.coverageMs)) {
      quietPhases.of++
      if (!actions.some((t) => t >= a - 3000 && t <= b + 3000)) quietPhases.quiet++
    }
  }
  if (healedEngages) healedEngages.average = healed.length ? Math.round(healed.reduce((x, y) => x + y, 0) / healed.length) : 0
  const avg = (v: number[]) => (v.length ? v.reduce((x, y) => x + y, 0) / v.length : 0)
  if (supportedEngages) supportedEngages.allies = Math.round(avg(supportedAllies) * 10) / 10
  // the drops under an enemy's damage cut are left out when that raises the average (2026-12-19 review: a DPS under
  // a Tower Chariot's barrel read below the median); never to lower it (a good drop under one stays in)
  const clean = dropRows.filter((x) => !x.cut)
  const rows =
    clean.length && clean.length < dropRows.length && avg(clean.map((x) => x.damage)) > avg(dropRows.map((x) => x.damage))
      ? clean
      : dropRows
  const dropOutput = rows.length
    ? {
        drops: rows.length,
        damage: Math.round(avg(rows.map((x) => x.damage))),
        targets: Math.round(avg(rows.map((x) => x.targets)) * 10) / 10,
        peer: null,
        ...(rows !== dropRows ? { debuffed: dropRows.length - rows.length } : {}),
      }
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
  // our kills while this player fought (alive and seen), and the ones they had a hand in: a hit on the victim in
  // the ASSIST_MS before its death, or the killing blow (it lands a tick after the death event), or being the killer
  const kills = { took: 0, of: 0 }
  // the kill that ends the battle sits on the last instant of the fight window (its end is exclusive)
  const fought = weaponTimeOf(visible)
  const inFought = (t: number) => inside(fought, t) || inside(fought, t - 1)
  for (const m of world.marks) {
    if (m.type !== 'death') continue
    const victim = asPlayer(m.victim) ?? world.players.get(m.victimName) ?? null
    if (!victim || victim.friendly === p.friendly) continue
    // only our side's kills: an enemy falling to a third party or a mob was nobody's of ours to take part in
    const killer = asPlayer(m.by) ?? world.players.get(m.byName) ?? null
    if (!killer || killer.friendly !== p.friendly) continue
    // their own kill is theirs wherever it fell in the battle: seen or not, on a mount or not (Died reaches the recorder
    // from anywhere; 2026-12-23 audit A-23-15: "Participou de 0 dos 3 abates" for one who killed a player out of view)
    const own = killer === p
    if (own ? m.t < start || m.t > end : !inFought(m.t)) continue
    kills.of++
    if (own || (hitVictims.get(victim.name) ?? []).some((t) => t >= m.t - ASSIST_MS && t <= m.t + KILLING_BLOW_MS)) kills.took++
  }

  return {
    role,
    guild: p.guild,
    source: p.recorder != null ? 'app' : 'estimate',
    active: active.map(span),
    activeS: Math.round(activeMs / 1000),
    ...(damageCut.lostS >= 1
      ? {
          damageCut: {
            s: damageCut.s,
            lostS: damageCut.lostS,
            lost: damageCut.lost.map(([a, b, cut]): [number, number, number] => [sec(a), sec(b), cut]),
          },
        }
      : {}),
    dead: dead.map(span),
    unseen: unseen.filter((s) => s[1] - s[0] >= UNSEEN_GAP_MS).map(span),
    seenShare: shareOf(seen),
    aliveS: seen.aliveS,
    seenS: seen.seenS,
    ...(arrived != null ? { arrived } : {}),
    away: away.map(span),
    mounted: intersect(mounted, active).map(span),
    // where they rode through the group's drops (judged "montado")
    ...(rides.length ? { rides } : {}),
    // fighting on a battle mount, while in the fight (the report's player says which and what it cast)
    ...(onBattleMount.length ? { battleMount: intersect(onBattleMount, active).map(span) } : {}),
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
    ...(ctx.feats?.get(p.name) ? { feats: ctx.feats.get(p.name) } : {}),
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
    ...(noData ? { noData } : {}),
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
