// Who is who in a battle: players (stable by name across object ids), their gear, loadout, role,
// side, and when some recorder could see them (coverage). Object ids are resolved in time order
// because the server reuses them after a Leave.

import {
  type CastEvent,
  FALL_TOLERANCE_MS,
  type ForcedMovementEvent,
  type HealthEvent,
  isLethalHit,
  untoldDeaths,
  type Vec2,
  wornGear,
} from '@ang/albion'
import type { CooldownReset, GameData, Item, Spell } from '@ang/game-data'
import { type AttackRole, type Comp, type DefenseRole, type Role, SLOTS } from './comp'
import { ENEMY_ANSWERS } from './defense-catalog'
import type { Battle, MergedEvent } from './merge'
import { between, firstAt, formOwner, inFamily, lowerBound, maxOf, namedAfter, stageRoot, useSpellTree } from './util'

export const EFFECT_ORIGIN: Record<number, string> = {
  0: 'melee',
  1: 'ranged',
  2: 'spell',
  3: 'area',
  4: 'passive',
  5: 'dot',
  6: 'reflect',
  7: 'cost',
  8: 'server',
}

export interface Player {
  name: string
  guid: string | null
  guild: string
  alliance: string
  /** Item per equipment slot (main hand, off hand, head, chest, shoes, bag, cape, mount, potion, food). */
  equipment: (Item | null)[]
  /** Spell index per loadout slot (see SLOTS), -1 = empty. */
  loadout: number[]
  attackRole: AttackRole | null
  /**
   * The drop key this player (a caller) declared for themselves, tied to the skill it held when the fight started
   * (report.ts declaredDrops): their drop skill for their attack role while that slot holds it (dropSpells).
   */
  declaredDrop?: { slot: number; spell: string }
  /** First matching defensive role (display); `defenseRoles` has all of them (Demon Armor + Guardian Helmet…). */
  defenseRole: DefenseRole | null
  defenseRoles: DefenseRole[]
  /** ZvZ defenses the player carries from the fixed catalog (used for the enemy, whose comp we don't know). */
  answers: DefenseRole[]
  friendly: boolean
  /** Has the app: own positions and key presses available. */
  recorder: number | null
  /** Server ticks at which some recorder saw anything about this player (sorted). */
  seen: number[]
  /** Every gear the game sent for them, in time order (item indices per slot; a dead player's all-zero update left out). */
  gearLog: { t: number; equipment: number[]; loadout?: number[] | null }[]
  /**
   * Skills seen cast by them, the Mimic's copies left out, with their loadout slot when known: the jobs of a slot the
   * loadout known at the time leaves open (kitSkills).
   */
  castSkills?: { name: string; slot: number | null }[]
  /**
   * A recorder: the stretches its recording covers (server ticks). It sees itself only while recording: a
   * recording that ended before the fight did says nothing about what its player did after.
   */
  recording?: [number, number][]
}

export type Entity = { kind: 'player'; player: Player } | { kind: 'mob'; mobType: number }

export type Hit = MergedEvent &
  HealthEvent & {
    causerEntity: Entity | null
    targetEntity: Entity | null
    spellInfo: Spell
    origin: string
    /** A heal: the health it really gave back (the rest was overheal). 0 for damage. */
    healed: number
    /**
     * The target's max health when the hit landed (null when never seen). Taken in time order: the
     * server reuses object ids, and the last max seen in the whole battle could be another object's.
     */
    max: number | null
  }

export type Cast = MergedEvent &
  CastEvent & {
    casterEntity: Entity | null
    targetEntity: Entity | null
    spellInfo: Spell | null
  }

export type Push = MergedEvent &
  ForcedMovementEvent & {
    movedEntity: Entity | null
    casterEntity: Entity | null
    /** The skill that moved it (a Black Hole's pull): a landed effect of that skill, like a hit (2026-12-22 audit). */
    spellInfo: Spell | null
  }

export interface Mark {
  t: number
  type: 'kill' | 'death' | 'knockdown'
  victim: Entity | null
  victimName: string
  by: Entity | null
  byName: string
}

/**
 * The report is one guild's point of view: "nós × eles". Enemies may fight each other (a third party in another
 * enemy's fight), and that never feeds our numbers nor our judgments (Marcos, 2026-12-22): only what crossed the line.
 * Two players on opposite sides; one unknown counts as crossing (a hit or a death whose other end nobody saw).
 */
export function acrossSides(a: Player | null | undefined, b: Player | null | undefined): boolean {
  return a == null || b == null || a.friendly !== b.friendly
}

/** A mark's victim and killer as players (either may be unknown). */
export function markPlayers(world: Pick<World, 'players'>, m: Mark): { victim: Player | undefined; by: Player | undefined } {
  return {
    victim: m.victim?.kind === 'player' ? m.victim.player : m.victimName ? world.players.get(m.victimName) : undefined,
    by: m.by?.kind === 'player' ? m.by.player : m.byName ? world.players.get(m.byName) : undefined,
  }
}

/** A fall of our fight: one of ours, or an enemy downed by one of ours (an enemy downed by another enemy is not ours). */
export function fallOfOurFight(world: Pick<World, 'players'>, m: Mark): boolean {
  const { victim, by } = markPlayers(world, m)
  if (!victim) return false
  return victim.friendly || by?.friendly === true
}

/** Something that sped up a player's cooldowns: a reset (Q/W/E…) or a short cooldown-rate buff. */
export interface CooldownBoost {
  t: number
  spell: string
  /** 'cast' = the player used it; 'received' = an ally's buff showed up on the player (Royal Jacket banner). */
  via: 'cast' | 'received'
  reset: CooldownReset[]
  /**
   * Cooldown rate changes: their rate (negative: an enemy's slow, the Dragon hood's Flare) and when they ran. What
   * is sure ran while the game showed it on the player: a received one comes and goes (an ally's Royal Jacket is an
   * aura of 5 m, 2026-12-19 audit); a cast one while the caster showed it (a channel broken by a CC ends it). What
   * may have run reaches its game-data seconds after it last showed (or the cast), the first snapshot without it,
   * and the end of the area or aura that holds it.
   */
  haste: CooldownHasteRun[]
}

export interface CooldownHasteRun {
  value: number
  /** When it ran, in time order: [start, sure end, possible end] ms (sure end <= possible end). */
  spans: HasteSpan[]
}

export type HasteSpan = [start: number, sure: number, possible: number]

/**
 * An effect that showed up on a player (ActiveSpellEffectsUpdate): the game says it is on them now, not
 * who put it there. Effects of ground areas (Guard Rune, Locus, Judicator's field…) reach allies only this
 * way: no CastHit per ally (2026-12-10: 616 Guard Runes, 47 CastHits, 14k effect updates).
 */
export interface EffectGain {
  t: number
  target: Player
  spell: Spell
}

/**
 * A CC effect the game showed on a player (ActiveSpellEffectsUpdate) with no hit of it seen: the proof it landed, for
 * the CC a hit does not tell (a Dual Nature's root, a Bear's stun: 455 showings for 9 hits in a week). Shown from `t`,
 * surely on to `sure` (the last snapshot showing it), maybe on to `possible` (the first without it, else its seconds).
 * `by`: the enemy whose cast set it off (its spell or one above it in the spell tree, shortly before); null unseen.
 */
export interface CcShown {
  t: number
  sure: number
  possible: number
  target: Player
  spell: Spell
  by: Player | null
}

export interface World {
  battle: Battle
  players: Map<string, Player>
  hits: Hit[]
  casts: Cast[]
  pushes: Push[]
  marks: Mark[]
  /** Recorder positions over time (own Move requests), by player name. */
  positions: Map<string, { t: number; position: Vec2 }[]>
  /**
   * Where a player's own movement skill put them (a blink, dash, leap aimed at the ground: the aim, once it landed), any
   * player: a position seen of someone without the app (2026-12-22 audit: Taaanque's blink 4-7 m from the drop read
   * "posição não vista" and hid a "não usou"), and where a short-range skill of theirs was aimed as they cast it (ownMoves).
   */
  moves?: { name: string; t: number; position: Vec2 }[]
  /** Mounted state changes, by player name. */
  mounts: Map<string, { t: number; mounted: boolean }[]>
  /** Primary casts (CastSpell) by caster name, in time order. */
  spellsByPlayer: Map<string, Cast[]>
  /** Recorders only: cooldown end per slot as recalculated by the server, by player name. */
  cooldownUpdates: Map<string, { t: number; slot: number; end: number }[]>
  /** Cooldown resets and cooldown-rate buffs, by player name, in time order. */
  boosts: Map<string, CooldownBoost[]>
  /** Members of our recorders' parties: the groups that play on the calls the recorders hear. */
  squad: Set<string>
  /** Effects that showed up on players, in time order (who put them there is worked out by the reader). */
  gains?: EffectGain[]
  /** CC effects shown on players with no hit of them seen (CcShown), in time order. */
  ccShown?: CcShown[]
  /** What players took from the ground (bodies, mobs), in time order. Recordings from app 0.9.8 on. */
  loots?: Loot[]
  /** When each player's character came into some recorder's view (NewCharacter), by name, in time order. */
  appearances?: Map<string, number[]>
  /** The work of a battle mount (Tower Chariot, Juggernaut…) each player cast, by name, in time order (battleMountRides). */
  battleMountCasts?: Map<string, BattleMountCast[]>
  /**
   * The drop key each caller declared for themselves (their session's CallerSetup.dropSlot), by name, with the skill it
   * held when the fight started (declaredDrops): their drop skill while that slot holds it, never another weapon's.
   */
  dropSlots?: Map<string, { slot: number; spell: string }>
}

/** A battle mount's spell cast in the fight, with the mount it is the work of (the one worn, else the game data's first). */
export interface BattleMountCast {
  t: number
  spell: string
  /** The mount's unique name (UNIQUE_MOUNT_TOWER_CHARIOT_SILVER). */
  mount: string
  /** The spell's recharge (s): the big ones (a Tower Shield, 30 s) say more than a buff cast every 3 s. */
  recast: number
}

/** Who downed a player when no player did it: the victim named as their own killer (a guard's arrows, a bleed). */
export const NO_PLAYER_KILLER = 'guarda/sangramento'
/** A mob's knockdown or kill (byName '@MOB_…'). */
export const MOB_KILLER = 'mob/guarda'

export interface Loot {
  t: number
  looter: string
  /** A player's name, or a mob's text tag (@MOB_…). */
  from: string
  /** Item index; 0 for silver. */
  item: number
  quantity: number
  silver: boolean
  /** Recorders that saw it (merge.ts): the ones whose app keeps the loot (0.9.8 on, a whole recording). */
  seenBy?: number[]
}

/**
 * The world of one fight inside a map stay that held several (analyzeBattles): the whole stay's world (who
 * is who, gear, health, mounts, bindings by deaths all need what came before) cut to [from, to]. What
 * happened in it stays; the past that later reasoning reads (casts for cooldowns, boosts, cooldown updates)
 * stays up to `to`; mounts start at their state on `from`; only the players seen in the window remain (the
 * same objects: hits compare players by reference).
 */
export function sliceWorld(world: World, from: number, to: number): World {
  const inside = (t: number) => t >= from && t <= to
  const players = new Map<string, Player>()
  // the recorders of this fight: they saw something of it
  const recorders = new Set<number>()
  for (const h of world.hits) if (inside(h.t)) for (const r of h.seenBy) recorders.add(r)
  // seen in the window (hit, hit by, cast, announced), or recording it (a recorder's own moves are not
  // sightings: one who only watched would be lost)
  for (const [name, p] of world.players) if (p.seen.some(inside) || (p.recorder != null && recorders.has(p.recorder))) players.set(name, p)
  const upTo = <T extends { t: number }>(map: Map<string, T[]>) =>
    new Map([...map].map(([k, list]) => [k, list.filter((x) => x.t <= to)] as [string, T[]]))
  const mounts = new Map<string, { t: number; mounted: boolean }[]>()
  for (const [name, list] of world.mounts) {
    const before = list.filter((x) => x.t < from).at(-1)
    const kept = [...(before ? [{ t: from, mounted: before.mounted }] : []), ...list.filter((x) => inside(x.t))]
    if (kept.length) mounts.set(name, kept)
  }
  return {
    ...world,
    battle: {
      ...world.battle,
      start: from,
      end: to,
      // the recorders of this fight (indices unchanged: the same list, the others marked absent by having no segments)
      recorders: world.battle.recorders.map((r, i) => (recorders.has(i) ? r : { ...r, segments: 0 })),
    },
    players,
    hits: world.hits.filter((h) => inside(h.t)),
    casts: world.casts.filter((c) => inside(c.t)),
    pushes: world.pushes.filter((x) => inside(x.t)),
    marks: world.marks.filter((m) => inside(m.t)),
    positions: new Map([...world.positions].map(([k, list]) => [k, list.filter((x) => inside(x.t))])),
    moves: world.moves?.filter((m) => inside(m.t)),
    mounts,
    spellsByPlayer: upTo(world.spellsByPlayer),
    battleMountCasts: world.battleMountCasts && upTo(world.battleMountCasts),
    cooldownUpdates: upTo(world.cooldownUpdates),
    boosts: upTo(world.boosts),
    gains: world.gains?.filter((g) => inside(g.t)),
    ccShown: world.ccShown?.filter((c) => inside(c.t)),
    loots: world.loots?.filter((l) => inside(l.t)),
  }
}

/**
 * What a heal of `change` really gave back: how much the target's health rose since its last known
 * value. Its health unknown so far: all of it, unless it now sits at its known maximum (a player at
 * full health being healed, the usual case of someone first seen that way).
 */
export function healedBy(change: number, now: number | null, before: number | undefined, max: number | undefined): number {
  if (now == null) return change
  if (before == null) return max != null && now >= max ? 0 : change
  return Math.max(0, Math.min(change, now - before))
}

const AUTO_ATTACK: Spell = { index: 0, name: 'AUTO_ATTACK', recast: 0, category: '' }
/** A buff's area or aura (Royal Jacket's) holds it its game-data seconds from the cast, give or take its hit delay. */
const ZONE_SLACK_MS = 1000

/** A player's own buffs of one spell open at once beyond this are one (selfRunning). */
const SELF_OPEN_CAP = 8

export function buildWorld(battle: Battle, gd: GameData, comp: Comp): World {
  useSpellTree(gd)
  const players = new Map<string, Player>()
  const entities = new Map<number, Entity>()
  const parties: { names: string[]; seenBy: number[] }[] = []
  const hits: Hit[] = []
  // Each object's health as last reported (hit points updates and every hit's new health), so a heal
  // counts only what it really gave back: the game reports the heal's full size even at full health.
  const health = new Map<number, number>()
  const maxHealth = new Map<number, number>()
  // hits whose target's max health was not seen yet, by object id (filled by its next hitPoints)
  const noMax = new Map<number, Hit[]>()
  const casts: Cast[] = []
  const gains: EffectGain[] = []
  const ccShown: CcShown[] = []
  // the CC effects on show on each object (by spell index), until a snapshot no longer has them
  const ccOpen = new Map<number, Map<number, CcShown>>()
  /** Skills each player was seen casting (a loadout the game never sent still tells their skill jobs). */
  const castSkills = new Map<string, Set<string>>()
  /** Each player's last Mimic (the arcane staffs' W): the skill it copies is theirs for MIMIC_MS. */
  const mimicked = new Map<string, number>()
  const mimicCopies = new Set(gd.spellParents(MIMIC_COPIES))
  /** Each player's own casts of a skill of theirs (no Mimic copy), in time order: proof of what their bar held then. */
  const ownUses = new Map<string, { t: number; spell: number }[]>()
  /** The loadout slot of each skill, from every loadout the game sent and every key a recorder pressed. */
  const slotOfSpell = new Map<number, number>()
  const pushes: Push[] = []
  const marks: Mark[] = []
  /** When each player's gear came zeroed (a dead player's update): with a lethal hit, a death (diedUntold). */
  const zeroedAt = new Map<Player, number[]>()
  const pendingGear = new Map<number, { t: number; equipment: number[]; loadout: number[] | null }>()
  const boosts = new Map<string, CooldownBoost[]>()
  // each player's latest received boost per spell (a scan of their boosts per showing was quadratic)
  const lastReceived = new Map<string, Map<string, CooldownBoost>>()
  const addBoost = (name: string, boost: CooldownBoost) => {
    const list = boosts.get(name) ?? []
    list.push(boost)
    boosts.set(name, list)
    if (boost.via === 'received') {
      const bySpell = lastReceived.get(name) ?? new Map<string, CooldownBoost>()
      bySpell.set(boost.spell, boost)
      lastReceived.set(name, bySpell)
    }
  }
  // Buff snapshots per object id: a received buff counts when it first appears.
  const lastEffects = new Map<number, Set<number>>()
  // A received cooldown-rate buff on show, per object id and spell: the span it is running in (closed when a
  // snapshot no longer has it). Each snapshot that still shows it is sure to that moment.
  const running = new Map<number, Map<number, { span: HasteSpan; seconds: number; zone: number }>>()
  // A player's own cooldown-rate buffs (from their cast) still open: sure only while their snapshots show it.
  const selfRunning = new Map<string, { name: string; span: HasteSpan; shown: boolean }[]>()
  // Each spell's latest cast seen: the area or aura that holds a received buff ends with it.
  const lastCastOf = new Map<string, number>()
  /** When the area or aura holding a buff seen at t ends at the latest (Infinity: its cast not seen). */
  const zoneEnd = (spell: string, t: number): number => {
    let end = Number.NEGATIVE_INFINITY
    for (const [source, seconds] of gd.spellEffects(spell).zones) {
      const cast = lastCastOf.get(source)
      if (cast != null && cast >= t - seconds * 1000 - ZONE_SLACK_MS) end = Math.max(end, cast + seconds * 1000 + ZONE_SLACK_MS)
    }
    return end === Number.NEGATIVE_INFINITY ? Number.POSITIVE_INFINITY : end
  }

  const player = (name: string): Player => {
    let p = players.get(name)
    if (!p) {
      p = {
        name,
        guid: null,
        guild: '',
        alliance: '',
        equipment: [],
        loadout: [],
        attackRole: null,
        defenseRole: null,
        defenseRoles: [],
        answers: [],
        friendly: false,
        recorder: null,
        seen: [],
        gearLog: [],
      }
      players.set(name, p)
    }
    return p
  }

  // every set of gear each player showed, for the one they fought with (fightingGear)
  const gearSeen = new Map<string, { t: number; equipment: number[]; loadout: number[] | null }[]>()
  // the slot a skill sits in: any loadout or key press that showed it, else a weapon's E by the game data
  const slotOf = (index: number, name: string): number | null =>
    (index > 0 ? slotOfSpell.get(index) : undefined) ?? (gd.weaponOfESpell(name) ? SLOTS.E : null)
  const setGear = (p: Player, equipment: number[], loadout: number[] | null, remember = true, t: number | null = null) => {
    const worn = wornGear(equipment)
    if (t != null && worn) p.gearLog.push({ t, equipment, loadout })
    if (remember && t != null && worn) {
      const list = gearSeen.get(p.name) ?? []
      list.push({ t, equipment, loadout })
      gearSeen.set(p.name, list)
    }
    // A dead player's update comes zeroed (wornGear): keep the gear they fought with.
    if (worn) p.equipment = equipment.map((i) => (i > 0 ? gd.item(i) : null))
    if (loadout?.some((i) => i > 0)) p.loadout = loadout
    setRoles(p)
  }
  const setRoles = (p: Player) => {
    // the skills they bring with the kit they fought with (kitSkills)
    p.castSkills = [...(castSkills.get(p.name) ?? [])].map((name) => ({ name, slot: slotOf(gd.spellIndex(name), name) }))
    const skills = kitSkills(p, p.loadout, gd)
    p.attackRole = matchRole(comp.attack.roles, p, skills)
    p.defenseRoles = comp.defense.roles.filter((r) => matches(r, p, skills))
    p.defenseRole = p.defenseRoles[0] ?? null
    // the enemy's answers only name what they used, never a charge: any skill of theirs seen cast counts
    const used = new Set([...skills, ...p.castSkills.map((c) => c.name)])
    p.answers = ENEMY_ANSWERS.filter((r) => matches(r, p, used))
  }

  // Recorders are known up front: their own character never arrives as NewCharacter.
  battle.recorders.forEach((r, i) => {
    const p = player(r.name)
    p.recorder = i
    p.guid = r.guid
    if (r.objectId != null) entities.set(r.objectId, { kind: 'player', player: p })
  })
  for (const [r, list] of battle.own) {
    for (const e of list) {
      if (e.type !== 'join') continue
      const p = player(battle.recorders[r]?.name ?? e.name)
      p.guild = e.guild || p.guild
      p.alliance = e.alliance || p.alliance
    }
  }

  // Players already on screen when the recording started never get a NewCharacter: their object id
  // is unknown and every hit, cast and pull on them is lost (real session 2026-11-29: most of our
  // dead). Died names the victim's and killer's object ids: bind them from the start, unless a
  // NewCharacter named that id first (then it is someone else's, reused).
  const named = new Set<number>()
  for (const e of battle.events) {
    if (e.type === 'character') named.add(e.objectId)
    if (e.type !== 'death') continue
    for (const [id, name, guild] of [
      [e.victim, e.victimName, e.victimGuild],
      [e.killer, e.killerName, e.killerGuild],
    ] as const) {
      if (id == null || !name || named.has(id) || entities.has(id)) continue
      const p = player(name)
      if (!p.guild && guild) p.guild = guild
      entities.set(id, { kind: 'player', player: p })
    }
  }

  const resolve = (id: number | null): Entity | null => (id == null ? null : (entities.get(id) ?? null))
  const touch = (entity: Entity | null, t: number) => {
    if (entity?.kind === 'player') entity.player.seen.push(t)
  }

  const mounts = new Map<string, { t: number; mounted: boolean }[]>()
  const loots: Loot[] = []
  const appearances = new Map<string, number[]>()
  for (const e of battle.events) {
    switch (e.type) {
      case 'character': {
        const p = player(e.name)
        // a dead player's character comes back into view zeroed (wornGear; 2026-12-18 audit: 4 of them 0-9 s after
        // dying): no sign they are back alive (backAfterDeath)
        if (!e.equipment.length || wornGear(e.equipment)) {
          const seenAt = appearances.get(e.name)
          if (seenAt) seenAt.push(e.t)
          else appearances.set(e.name, [e.t])
        }
        p.guid = e.guid ?? p.guid
        p.guild = e.guild
        p.alliance = e.alliance
        setGear(p, e.equipment, e.loadout, true, e.t)
        entities.set(e.objectId, { kind: 'player', player: p })
        p.seen.push(e.t)
        break
      }
      case 'equipment': {
        const entity = entities.get(e.objectId)
        if (entity?.kind === 'player') {
          setGear(entity.player, e.equipment, e.loadout, true, e.t)
          if (!wornGear(e.equipment)) zeroedAt.set(entity.player, [...(zeroedAt.get(entity.player) ?? []), e.t])
        } else pendingGear.set(e.objectId, { t: e.t, equipment: e.equipment, loadout: e.loadout })
        break
      }
      case 'mob':
        entities.set(e.objectId, { kind: 'mob', mobType: e.mobType })
        break
      case 'mounted': {
        // resolved now: the object id may belong to someone else later in the fight
        const entity = resolve(e.objectId)
        if (entity?.kind !== 'player') break
        const list = mounts.get(entity.player.name) ?? []
        list.push({ t: e.t, mounted: e.mounted })
        mounts.set(entity.player.name, list)
        break
      }
      case 'loot':
        loots.push({ t: e.t, looter: e.looter, from: e.from, item: e.item, quantity: e.quantity, silver: e.silver, seenBy: e.seenBy })
        break
      case 'leave':
        // "Left MY view" for one recorder; another may still see it. A reused id always arrives
        // with a new 'character' event, which replaces the mapping.
        break
      case 'party':
        parties.push({ names: e.names, seenBy: e.seenBy })
        break
      case 'presence':
        touch(resolve(e.objectId), e.t)
        break
      case 'effects': {
        const entity = resolve(e.objectId)
        const before = lastEffects.get(e.objectId)
        const now = new Set(e.spells)
        lastEffects.set(e.objectId, now)
        // received cooldown-rate buffs: still on is sure to now (and may run its seconds more, inside its aura's
        // time); gone from this snapshot ends what may have run
        const on = running.get(e.objectId)
        for (const [index, r] of on ?? []) {
          if (now.has(index)) {
            r.span[1] = Math.max(r.span[1], e.t)
            r.span[2] = Math.max(r.span[1], Math.min(e.t + r.seconds * 1000, r.zone))
          } else {
            r.span[2] = Math.max(r.span[1], Math.min(r.span[2], e.t))
            on?.delete(index)
          }
        }
        if (entity?.kind !== 'player') break
        // CC effects on them: still shown is sure to now; gone ends what may have held (CcShown)
        const openCc = ccOpen.get(e.objectId) ?? new Map<number, CcShown>()
        for (const [index, c] of openCc) {
          if (now.has(index)) {
            c.sure = e.t
            c.possible = Math.max(c.possible, e.t)
          } else {
            c.possible = Math.max(c.sure, Math.min(c.possible, e.t))
            openCc.delete(index)
          }
        }
        for (const index of e.spells) {
          if (openCc.has(index)) continue
          const spell = gd.spell(index)
          const cc = gd.spellEffects(spell.name).cc
          if (!cc.length) continue
          const seconds = maxOf(cc.map(([, x]) => x))
          if (!(seconds > 0)) continue
          const c: CcShown = { t: e.t, sure: e.t, possible: e.t + seconds * 1000, target: entity.player, spell, by: null }
          openCc.set(index, c)
          ccShown.push(c)
        }
        ccOpen.set(e.objectId, openCc)
        // the player's own buffs: shown is sure to now; gone after it showed (a channel broken) ends it
        const own = selfRunning.get(entity.player.name)
        if (own?.length) {
          // each name shown, and each of its parts before a '#' (a channel's NAME#CHANNEL shows the buff NAME)
          const shown = new Set<string>()
          for (const i of e.spells) {
            const n = gd.spell(i).name
            shown.add(n)
            for (let k = n.indexOf('#'); k >= 0; k = n.indexOf('#', k + 1)) shown.add(n.slice(0, k))
          }
          for (const r of own) {
            if (shown.has(r.name)) {
              r.span[1] = Math.min(Math.max(r.span[1], e.t), r.span[2])
              r.shown = true
            } else if (r.shown) r.span[2] = Math.max(r.span[1], Math.min(r.span[2], e.t))
          }
          selfRunning.set(
            entity.player.name,
            own.filter((r) => r.span[2] > e.t),
          )
        }
        for (const index of e.spells) {
          if (before?.has(index)) continue
          const spell = gd.spell(index)
          gains.push({ t: e.t, target: entity.player, spell })
          // an ally's buff, or an enemy's slow (the Dragon hood's Flare), on them
          const haste = gd.spellEffects(spell.name).haste.filter(([, , who]) => who !== 'self')
          if (!haste.length) continue
          // One buff (maxstack 1) that shows up again within its seconds is the same one back on the player (an
          // aura they stepped into again, a second banner on top): another span of it, never one more whole buff
          // (2026-12-19 audit: three showings of a Royal Jacket's aura in 4 s cut 3 × 3.5 s off a cooldown).
          const seconds = maxOf(haste.map(([, s]) => s))
          const zone = zoneEnd(spell.name, e.t)
          const span: HasteSpan = [e.t, e.t, Math.max(e.t, Math.min(e.t + seconds * 1000, zone))]
          const same = lastReceived.get(entity.player.name)?.get(spell.name)
          const lastEnd = same?.haste[0]?.spans.at(-1)?.[2]
          if (same && lastEnd != null && e.t <= lastEnd + seconds * 1000) for (const h of same.haste) h.spans.push(span)
          else
            addBoost(entity.player.name, {
              t: e.t,
              spell: spell.name,
              via: 'received',
              reset: [],
              haste: haste.map(([value]) => ({ value, spans: [span] })),
            })
          const map = running.get(e.objectId) ?? new Map()
          map.set(index, { span, seconds, zone })
          running.set(e.objectId, map)
        }
        break
      }
      case 'hitPoints': {
        health.set(e.objectId, e.current)
        maxHealth.set(e.objectId, e.max)
        // hits on it before its max was first seen take this one (the nearest, not the battle's last)
        const waiting = noMax.get(e.objectId)
        if (waiting) {
          for (const h of waiting) h.max = e.max
          noMax.delete(e.objectId)
        }
        break
      }
      case 'health': {
        const causerEntity = resolve(e.causer)
        const targetEntity = resolve(e.target)
        const spellInfo = e.spell > 0 ? gd.spell(e.spell) : AUTO_ATTACK
        const healed = e.change > 0 ? healedBy(e.change, e.newHealth, health.get(e.target), maxHealth.get(e.target)) : 0
        if (e.newHealth != null) health.set(e.target, e.newHealth)
        const hit: Hit = {
          ...e,
          causerEntity,
          targetEntity,
          spellInfo,
          origin: EFFECT_ORIGIN[e.effectOrigin ?? -1] ?? '?',
          healed,
          max: maxHealth.get(e.target) ?? null,
        }
        hits.push(hit)
        if (hit.max == null) {
          const waiting = noMax.get(e.target)
          if (waiting) waiting.push(hit)
          else noMax.set(e.target, [hit])
        }
        touch(causerEntity, e.t)
        touch(targetEntity, e.t)
        break
      }
      case 'cast': {
        const casterEntity = resolve(e.caster)
        const targetEntity = resolve(e.targetObject)
        const spellInfo = e.spell != null && e.spell > 0 ? gd.spell(e.spell) : null
        casts.push({ ...e, casterEntity, targetEntity, spellInfo })
        touch(casterEntity, e.t)
        if (e.kind === 'spell' && spellInfo && casterEntity?.kind === 'player') {
          const who = casterEntity.player
          if (spellInfo.name.startsWith(MIMIC)) mimicked.set(who.name, e.t)
          // a skill copied by the Mimic (a Guard Rune for one use) is no skill they bring: never a job of theirs
          // (2026-12-13/14 audits: an Arcane's Mimic of a mace read "não usou Runa Guarda · estava pronta"). Shortly after
          // their Mimic, or any time later for a skill the Mimic can give (the ones that set off MIMIC_COOLDOWN in the
          // game's tree): the copy keeps (2026-12-28 audit: a Guard Rune 20.6 s after the Mimic became a job)
          const last = mimicked.get(who.name)
          const copied =
            last != null &&
            !spellInfo.name.startsWith(MIMIC) &&
            !who.loadout.includes(e.spell as number) &&
            (e.t - last <= MIMIC_MS || mimicCopies.has(spellInfo.name.split('#')[0] as string))
          const seen = castSkills.get(who.name) ?? new Set<string>()
          if (!copied) seen.add(spellInfo.name)
          castSkills.set(who.name, seen)
          if (!copied) {
            const uses = ownUses.get(who.name) ?? []
            uses.push({ t: e.t, spell: e.spell as number })
            ownUses.set(who.name, uses)
          }
          const effects = gd.spellEffects(spellInfo.name)
          // a buff on themselves: sure only while their snapshots show it (selfRunning), its seconds at most
          const haste = effects.haste
            .filter(([, , who]) => who === 'self')
            .map(([value, seconds]) => ({ value, spans: [[e.t, e.t, e.t + seconds * 1000]] as HasteSpan[] }))
          if (effects.reset.length || haste.length) {
            addBoost(casterEntity.player.name, { t: e.t, spell: spellInfo.name, via: 'cast', reset: effects.reset, haste })
          }
          if (haste.length) {
            const open = selfRunning.get(who.name) ?? []
            // more of the same buff open at once than a player can cast (a crafted recording): the new cast runs in the
            // latest one's span, so each snapshot reads a bounded list
            const latest = open.findLast((r) => r.name === spellInfo.name)
            const full = latest != null && open.filter((r) => r.name === spellInfo.name).length >= SELF_OPEN_CAP
            for (const h of haste) {
              if (full) h.spans[0] = latest.span
              else open.push({ name: spellInfo.name, span: h.spans[0] as HasteSpan, shown: false })
            }
            selfRunning.set(who.name, open)
          }
        }
        if (spellInfo && (e.kind === 'spell' || e.kind === 'area')) lastCastOf.set(spellInfo.name, e.t)
        break
      }
      case 'forcedMovement': {
        const movedEntity = resolve(e.objectId)
        pushes.push({
          ...e,
          movedEntity,
          casterEntity: resolve(e.caster),
          spellInfo: e.spell != null && e.spell > 0 ? gd.spell(e.spell) : null,
        })
        touch(movedEntity, e.t)
        break
      }
      case 'kill': {
        const victim = resolve(e.victim)
        const killer = killerOf(victim, resolve(e.killer), '', e.victimName)
        marks.push({ t: e.t, type: 'kill', victim, victimName: e.victimName, ...killer })
        break
      }
      case 'death':
        // the only place a recorder without Join gets its guild
        for (const [name, guild] of [
          [e.victimName, e.victimGuild],
          [e.killerName, e.killerGuild],
        ]) {
          const p = name ? players.get(name) : undefined
          if (p && !p.guild && guild) p.guild = guild
        }
        {
          const victim = resolve(e.victim)
          marks.push({
            t: e.t,
            type: 'death',
            victim,
            victimName: e.victimName,
            ...killerOf(victim, resolve(e.killer), e.killerName, e.victimName),
          })
        }
        break
      case 'knockdown': {
        const victim = resolve(e.victim)
        marks.push({ t: e.t, type: 'knockdown', victim, victimName: '', ...killerOf(victim, resolve(e.by), e.byName, '') })
        break
      }
      default:
        break
    }
  }
  marks.push(...diedUntold(hits, zeroedAt, marks))
  marks.sort((a, b) => a.t - b.t)

  // Gear of a recorder arrives before its Join in the stream; apply what was parked for its id.
  battle.recorders.forEach((r) => {
    const p = player(r.name)
    const gear = r.objectId != null ? pendingGear.get(r.objectId) : undefined
    if (gear) setGear(p, gear.equipment, gear.loadout, true, gear.t)
  })

  // Each player's loadout over time. The game never sends a recorder its own loadout, but its key presses say which
  // skill is in which slot; and an own cast of a skill outside the loadout known then (a snapshot the game did not
  // renew) proves its slot holds it from then on: the skill that was there leaves, and its job with it (2026-12-28
  // review: a recorder's W pressed as the cleanse, then as the Mimic, stayed a cleanser for the whole fight).
  for (const p of players.values())
    for (const g of p.gearLog)
      for (const slot of KIT_SLOTS) if ((g.loadout?.[slot] ?? 0) > 0) slotOfSpell.set(g.loadout?.[slot] as number, slot)
  const ownPresses = new Map<string, { t: number; spell: number; slot: number }[]>()
  battle.recorders.forEach((r, i) => {
    const presses: { t: number; spell: number; slot: number }[] = []
    let mimicAt: number | null = null
    for (const e of battle.own.get(i) ?? []) {
      if (e.type !== 'selfCast' || e.spell <= 0) continue
      const name = gd.spell(e.spell).name
      if (name.startsWith(MIMIC)) mimicAt = e.t
      // a key pressed for a Mimic's copy, a form's skill or a battle mount's says nothing of the bar
      const copy =
        !name.startsWith(MIMIC) && mimicAt != null && (e.t - mimicAt <= MIMIC_MS || mimicCopies.has(name.split('#')[0] as string))
      // (the potion and food keys too: their slot is theirs)
      const consumable = e.slot === SLOTS.potion || e.slot === SLOTS.food
      if ((!kitSlot(e.slot) && !consumable) || copy || gd.formOf(name) != null || gd.battleMountsOf(name).length) continue
      presses.push({ t: e.t, spell: e.spell, slot: e.slot })
      if (!consumable) slotOfSpell.set(e.spell, e.slot)
    }
    ownPresses.set(r.name, presses)
  })
  for (const p of players.values()) {
    const uses = [
      ...(ownPresses.get(p.name) ?? []),
      ...(ownUses.get(p.name) ?? []).flatMap((u) => {
        const slot = slotOf(u.spell, gd.spell(u.spell).name)
        return slot == null ? [] : [{ ...u, slot }]
      }),
    ]
    if (!uses.length) continue
    p.gearLog = loadoutOverTime(p, uses, gd)
    const last = p.gearLog.findLast((g) => g.loadout?.some((x) => x > 0))
    if (last?.loadout) p.loadout = last.loadout
    setRoles(p)
  }

  // A player who swapped weapons in the map keeps the gear whose skills they cast, not the last one: one
  // came with a Frost Staff, fought with a sword and took the staff back after the fight (2026-12-04), and
  // read as a staff that never cast its skills.
  for (const [name, list] of gearSeen) {
    if (new Set(list.map((g) => g.equipment[0])).size < 2) continue
    // ...and of two that tie (the same Q and W, no E cast: an Enigmatic Staff and a Great Arcane), the weapon in hand
    // for most of their casts: the one they fought with, not the one they put away 4 min before (2026-12-16 audit)
    list.sort((a, b) => a.t - b.t)
    const used = new Map<number, number>()
    const wornFor = new Map<number, number>()
    for (const c of casts) {
      const spell = c.spell ?? 0
      if (c.kind !== 'spell' || c.casterEntity?.kind !== 'player' || c.casterEntity.player.name !== name || spell <= 0) continue
      used.set(spell, (used.get(spell) ?? 0) + 1)
      const worn = list[firstAt(list, c.t + 1) - 1]?.equipment[0]
      if (worn != null) wornFor.set(worn, (wornFor.get(worn) ?? 0) + 1)
    }
    let best: (typeof list)[number] | null = null
    let bestScore = 0
    let bestWorn = 0
    for (const g of list) {
      const score = (g.loadout ?? []).slice(0, 6).reduce((n, s) => n + (s > 0 ? (used.get(s) ?? 0) : 0), 0)
      const worn = wornFor.get(g.equipment[0] as number) ?? 0
      if (score > bestScore || (score === bestScore && score > 0 && worn > bestWorn)) {
        best = g
        bestScore = score
        bestWorn = worn
      }
    }
    const p = players.get(name)
    if (best && p) setGear(p, best.equipment, best.loadout, false)
  }

  // A player whose gear no recorder saw (sent before they came into view) still shows their weapon by
  // its E: every weapon's E is its own (a Perma read as "weapon not seen" and judged late, 2026-12-04).
  for (const c of casts) {
    if (c.kind !== 'spell' || c.casterEntity?.kind !== 'player' || !c.spellInfo) continue
    const p = c.casterEntity.player
    if (p.equipment[0]) continue
    const base = gd.weaponOfESpell(c.spellInfo.name)
    if (!base) continue
    p.equipment[0] = { index: -1, uniqueName: `T8_${base}`, name: base, base, guessed: true }
    setRoles(p)
  }

  // the skill jobs of skills only seen cast (no loadout sent for them)
  for (const p of players.values()) if (castSkills.has(p.name)) setRoles(p)

  const friendly = friendlyPredicate(comp, battle, players, parties, hits)
  for (const p of players.values()) {
    p.friendly = friendly(p)
    p.seen.sort((a, b) => a - b)
    // the comp's roles are ours: an enemy with the same weapon has no role (their E is their drop skill)
    if (!p.friendly) {
      p.attackRole = null
      p.defenseRole = null
      p.defenseRoles = []
    }
  }

  const ourRecorders = new Set([...players.values()].flatMap((p) => (p.friendly && p.recorder != null ? [p.recorder] : [])))
  const squad = new Set(parties.filter((x) => x.seenBy.some((r) => ourRecorders.has(r))).flatMap((x) => x.names))

  const positions = new Map<string, { t: number; position: Vec2 }[]>()
  for (const [r, list] of battle.own) {
    const name = battle.recorders[r]?.name
    if (!name) continue
    positions.set(
      name,
      list.flatMap((e) => (e.type === 'selfMove' ? [{ t: e.t, position: e.position }] : [])),
    )
  }

  // A recorder's own use whose CastSpell was lost: its key press (selfCast) and its hit right after (CastHit) are the
  // cast (2026-12-15 audit: a recorder's cleanse on an ally, press + hit and no CastSpell, read "não usou"). Into the
  // casts, so everything that counts uses (metrics, series, the Brawl tab) counts it too.
  const pressed: Cast[] = []
  battle.recorders.forEach((r, i) => {
    const own = (c: Cast) => c.casterEntity?.kind === 'player' && c.casterEntity.player.name === r.name
    for (const e of battle.own.get(i) ?? []) {
      if (e.type !== 'selfCast' || e.spell <= 0) continue
      const name = gd.spell(e.spell).name
      const ofIt = (c: Cast) => own(c) && c.spellInfo != null && inFamily(c.spellInfo.name, name)
      // a cast of it seen around the press (or just before: a refused press while mashing) is the use
      if (between(casts, e.t - SELF_PRESS_AFTER_MS, e.t + SELF_HIT_MS).some((c) => c.kind === 'spell' && ofIt(c))) continue
      const hit = between(casts, e.t, e.t + SELF_HIT_MS).find((c) => c.kind === 'hit' && ofIt(c))
      // a hit of a cast already seen (its seq: a projectile or a channel landing late) is that cast's
      const seenSeq = (c: Cast) => c.kind === 'spell' && c.seq === hit?.seq && ofIt(c)
      if (!hit || (hit.seq != null && hit.seq > 0 && between(casts, e.t - SELF_SEQ_MS, hit.t).some(seenSeq))) continue
      if (pressed.some((c) => Math.abs(c.t - e.t) <= SELF_HIT_MS && ofIt(c))) continue
      // the hit's seq links it to its cast (a sub-effect's 0 links nothing)
      const seq = hit.seq != null && hit.seq > 0 ? hit.seq : null
      pressed.push({
        ...hit,
        t: e.t,
        kind: 'spell',
        spell: e.spell,
        spellInfo: gd.spell(e.spell),
        seq,
        target: e.aim,
        targetObject: null,
        targetEntity: null,
      })
    }
  })
  if (pressed.length) {
    for (const c of pressed) casts.push(c)
    casts.sort((a, b) => a.t - b.t)
  }

  const spellsByPlayer = new Map<string, Cast[]>()
  for (const c of casts) {
    if (c.kind !== 'spell' || c.casterEntity?.kind !== 'player') continue
    const list = spellsByPlayer.get(c.casterEntity.player.name) ?? []
    list.push(c)
    spellsByPlayer.set(c.casterEntity.player.name, list)
  }
  // a skill and its child cast at the same instant (ARROWRAIN, ARROWRAIN#CHANNEL): the skill first,
  // so the child is read as its follow-up (parentCasts), not as a use of its own
  const nameLength = (c: Cast) => c.spellInfo?.name.length ?? 0
  for (const list of spellsByPlayer.values()) list.sort((a, b) => a.t - b.t || nameLength(a) - nameLength(b))

  // the work of a battle mount (2026-12-19 audit: a Tower Chariot's 177 casts read as a rider "chegando na luta"): its
  // mount is the one they wore (the silver, gold and crystal ones share their spells), else the game data's first
  const battleMountCasts = new Map<string, BattleMountCast[]>()
  for (const [name, list] of spellsByPlayer) {
    const worn = new Set(
      (players.get(name)?.gearLog ?? []).flatMap((g) => {
        const i = g.equipment[MOUNT_SLOT]
        return i && i > 0 ? [gd.item(i)?.uniqueName ?? ''] : []
      }),
    )
    const work = list.flatMap((c): BattleMountCast[] => {
      const spell = c.spellInfo?.name
      // a channel's second index (X#CHANNEL) is the same cast
      const mounts = spell && !spell.includes('#') ? gd.battleMountsOf(spell) : []
      return spell && mounts.length
        ? [{ t: c.t, spell, mount: mounts.find((m) => worn.has(m)) ?? (mounts[0] as string), recast: c.spellInfo?.recast ?? 0 }]
        : []
    })
    if (work.length) battleMountCasts.set(name, work)
  }

  const cooldownUpdates = new Map<string, { t: number; slot: number; end: number }[]>()
  for (const [r, list] of battle.own) {
    const name = battle.recorders[r]?.name
    if (!name) continue
    cooldownUpdates.set(
      name,
      list.flatMap((e) => (e.type === 'cooldown' ? e.slots.map((slot, i) => ({ t: e.t, slot, end: e.ends[i] as number })) : [])),
    )
  }

  // what each recorder recorded: a recording that stopped (closed app, a crash) sees nothing of its player after
  const recordedAt = battle.recorders.map(() => [] as number[])
  for (const e of battle.events) for (const r of e.seenBy) recordedAt[r]?.push(e.t)
  for (const [r, list] of battle.own) for (const e of list) recordedAt[r]?.push(e.t)
  battle.recorders.forEach((r, i) => {
    const p = players.get(r.name)
    const times = recordedAt[i] as number[]
    if (!p || !times.length) return
    times.sort((a, b) => a - b)
    const spans: [number, number][] = []
    for (const t of times) {
      const last = spans.at(-1)
      if (last && t - last[1] <= RECORDING_GAP_MS) last[1] = t
      else spans.push([t, t])
    }
    p.recording = [...(p.recording ?? []), ...spans].sort((a, b) => a[0] - b[0])
  })

  const shownCc = attributeCcShown(ccShown, casts, gd)
  const moves = ownMoves(casts, gd)

  return {
    battle,
    players,
    hits,
    casts,
    pushes,
    marks,
    positions,
    mounts,
    spellsByPlayer,
    cooldownUpdates,
    boosts,
    squad,
    gains,
    ccShown: shownCc,
    loots,
    appearances,
    battleMountCasts,
    moves,
  }
}

/** A movement skill's landing, after its cast: a blink is there at once, a leap or a dash a moment later. */
const MOVE_LAND_MS = 400

/** A cast aimed on the ground, a direction or themselves this close to its caster places them (the aim, a step off). */
const OWN_AIM_PLACES_M = 3
const AIMED_FROM_CASTER: ReadonlySet<string> = new Set(['ground', 'direction', 'self'])

/**
 * Own movement destinations: a cast of a skill that moves its caster to a point on the ground (game data: its dash, the
 * skill's or its first stage's: DMG_BLINK_MULTI2 is DMG_BLINK's) puts them at the aim once it lands. A sub-effect (seq 0)
 * is no cast. The aim is where the game put them (the client clamps it to the skill's reach). A skill of a short cast
 * range (OWN_AIM_PLACES_M) aimed on the ground, a direction or themselves places them too, as it is cast: its aim is at
 * most that far (recorders' own casts: a Wind Wall's aim 3 m off, its range; a self cast's on them; 2026-12-23 audit
 * A-23-17: a Blessed Maces cast 2 m from its caster read "posição não vista").
 */
export function ownMoves(
  casts: Cast[],
  gd: Pick<GameData, 'spellReach'> & Partial<Pick<GameData, 'spellEffects'>>,
): { name: string; t: number; position: Vec2 }[] {
  const dash = new Map<string, number>()
  const dashOf = (name: string): number => {
    let d = dash.get(name)
    if (d == null) {
      d = gd.spellReach(name)?.dash || gd.spellReach(name.replace(/_MULTI\d+$/, ''))?.dash || 0
      dash.set(name, d)
    }
    return d
  }
  const out: { name: string; t: number; position: Vec2 }[] = []
  for (const c of casts) {
    if (c.kind !== 'spell' || !c.target || !c.spellInfo || c.casterEntity?.kind !== 'player') continue
    if (c.seq != null && c.seq <= 0) continue
    if (dashOf(c.spellInfo.name) > 0) {
      out.push({ name: c.casterEntity.player.name, t: c.t + MOVE_LAND_MS, position: c.target })
      continue
    }
    const range = gd.spellReach(c.spellInfo.name)?.range
    const targeting = gd.spellEffects?.(c.spellInfo.name).targeting
    if (range != null && range <= OWN_AIM_PLACES_M && targeting != null && AIMED_FROM_CASTER.has(targeting))
      out.push({ name: c.casterEntity.player.name, t: c.t, position: c.target })
  }
  return out
}

/** A cast this long before a CC effect showed may have set it off (a cast time, a travel, a snapshot's delay). */
const CC_SHOWN_CAUSE_MS = 4000
/** A hit of the same effect on them this close to its showing: the hit already tells it (one CC, read once). */
const CC_SHOWN_HIT_MS = 1500

/**
 * The CC effects shown (CcShown) that no hit of them tells, each with the enemy whose cast set it off: the latest cast
 * (or hit) of the effect itself or of a spell above it in the spell tree (a few levels) by a player of the other side,
 * shortly before it showed. Unattributed ones stay (by null): readers that need the caster skip them.
 */
function attributeCcShown(shown: CcShown[], casts: Cast[], gd: GameData): CcShown[] {
  if (!shown.length) return shown
  const ancestors = new Map<string, Set<string>>()
  const above = (name: string) => {
    let set = ancestors.get(name)
    if (set) return set
    set = new Set([name])
    let level = [name]
    for (let depth = 0; depth < 4 && level.length; depth++) {
      const next: string[] = []
      for (const n of level) for (const parent of gd.spellParents(n)) if (!set.has(parent)) set.add(parent), next.push(parent)
      level = next
    }
    ancestors.set(name, set)
    return set
  }
  const out: CcShown[] = []
  for (const c of shown) {
    const name = c.spell.name
    const near = between(casts, c.t - CC_SHOWN_CAUSE_MS, Math.max(c.sure, c.t) + 1)
    const family = above(name)
    // a hit on them of the same skill (the effect, a spell above it, or one sharing its root: an Arcane Orb's hit
    // ARCANEORB2_EFFECT shows as ARCANEORB2_SILENCE_PLAYERS) that carries a CC of its own already tells it; a hit
    // whose CC is conditional (none on players: a Dual Nature's aura) does not
    const told = near.some((x) => {
      if (x.kind !== 'hit' || !x.spellInfo || x.targetEntity?.kind !== 'player' || x.targetEntity.player.name !== c.target.name)
        return false
      if (x.t < c.t - CC_SHOWN_CAUSE_MS || x.t > c.t + CC_SHOWN_HIT_MS || !gd.spellEffects(x.spellInfo.name).cc.length) return false
      const hitName = x.spellInfo.name.split('#')[0] as string
      if (hitName === name || family.has(hitName)) return true
      for (const a of above(hitName)) if (family.has(a)) return true
      return false
    })
    if (told) continue
    let by: Player | null = null
    for (const x of near) {
      if (x.t > c.t) break
      if (x.casterEntity?.kind !== 'player' || x.casterEntity.player.friendly === c.target.friendly || !x.spellInfo) continue
      if (family.has(x.spellInfo.name.split('#')[0] as string)) by = x.casterEntity.player
    }
    out.push({ ...c, by })
  }
  return out
}

/** The mount's place in the game's equipment list (report GEAR_SLOTS). */
const MOUNT_SLOT = 7

/** A recording with no event at all for this long had stopped (a busy fight sends several per second). */
const RECORDING_GAP_MS = 30_000

/**
 * Deaths no Died told (@ang/albion untoldDeaths: a lethal hit with the victim's gear zeroed around it, the rule
 * the app's fight list reads too); its causer is the killer. Never where a Died or kill of that player is near,
 * from any recorder.
 */
export function diedUntold(hits: readonly Hit[], zeroedAt: ReadonlyMap<Player, number[]>, told: readonly Mark[]): Mark[] {
  const lethal = hits.flatMap((h) =>
    isLethalHit(h) && h.targetEntity?.kind === 'player' ? [{ t: h.t, victim: h.targetEntity.player, hit: h }] : [],
  )
  const fell = ({ t, victim: p }: { t: number; victim: Player }) =>
    told.some(
      (m) =>
        (m.type === 'death' || m.type === 'kill') &&
        Math.abs(m.t - t) <= FALL_TOLERANCE_MS &&
        (m.victimName === p.name || (m.victim?.kind === 'player' && m.victim.player === p)),
    )
  return untoldDeaths(lethal, zeroedAt, fell).map(({ hit: h, victim: p }) => {
    const byName = h.causerEntity?.kind === 'mob' ? '@' : h.causerEntity?.kind === 'player' ? h.causerEntity.player.name : ''
    return {
      t: h.t,
      type: 'death' as const,
      victim: h.targetEntity,
      victimName: p.name,
      ...killerOf(h.targetEntity, h.causerEntity, byName, p.name),
    }
  })
}

/**
 * Who downed a player, as a mark keeps it. The game names the victim as their own killer when no player did
 * it (a castle guard's arrows, a bleed after a mob's knockdown): never blamed on the victim. A mob's text tag
 * (@MOB_…) is a mob, not a name.
 */
function killerOf(victim: Entity | null, by: Entity | null, byName: string, victimName: string): Pick<Mark, 'by' | 'byName'> {
  const self =
    (by?.kind === 'player' && victim?.kind === 'player' && by.player === victim.player) || (byName !== '' && byName === victimName)
  if (self) return { by: null, byName: NO_PLAYER_KILLER }
  if (byName.startsWith('@')) return { by: by?.kind === 'player' ? null : by, byName: MOB_KILLER }
  return { by, byName }
}

function matchRole<R extends Role>(roles: R[], p: Player, skills: Set<string>): R | null {
  return roles.find((r) => matches(r, p, skills)) ?? null
}

/** The role fits the player's main-hand weapon, any equipped item, or a skill they bring (loadout or cast). */
function matches(r: Role, p: Player, skills: Set<string>): boolean {
  const weapon = p.equipment[0]?.base
  return (
    (weapon != null && r.match.weapons.includes(weapon)) ||
    r.match.items.some((i) => p.equipment.some((e) => e?.base === i)) ||
    r.match.spells.some((root) => [...skills].some((s) => inFamily(s, root)))
  )
}

function friendlyPredicate(
  comp: Comp,
  battle: Battle,
  players: Map<string, Player>,
  parties: { names: string[]; seenBy: number[] }[],
  hits: Hit[],
): (p: Player) => boolean {
  const guilds = new Set(comp.guilds)
  const alliances = new Set(comp.alliances)
  // The side of each recorder: its alliance, else its guild, else the side of whom it healed.
  const sideOf = (p: Player | undefined) => {
    const side = p?.alliance || p?.guild ? p : p && healedSide(p, hits)
    return side?.alliance ? `a:${side.alliance}` : side?.guild ? `g:${side.guild}` : null
  }
  const recorderSides = battle.recorders.map((r) => sideOf(players.get(r.name)))
  if (!guilds.size && !alliances.size) {
    // No side given: ours is the side most recorders are on (the other side may record the same
    // fight too: its recorders must not make everyone "us").
    const votes = new Map<string, number>()
    for (const side of recorderSides) if (side) votes.set(side, (votes.get(side) ?? 0) + 1)
    const main = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0]
    if (main?.startsWith('a:')) alliances.add(main.slice(2))
    else if (main?.startsWith('g:')) guilds.add(main.slice(2))
  }
  // Other sides recording the same fight with us (an allied alliance, guilds without an alliance) are
  // ours too when they heal each other and never hurt each other: nobody heals an enemy in Albion.
  for (const side of alliedSides(recorderSides, guilds, alliances, hits)) {
    if (side.startsWith('a:')) alliances.add(side.slice(2))
    else guilds.add(side.slice(2))
  }
  const ours = (side: string | null) => side != null && (side.startsWith('a:') ? alliances.has(side.slice(2)) : guilds.has(side.slice(2)))
  // a recorder whose side is unknown is taken as ours (it recorded our fight); a known other side is not
  const ourRecorders = new Set(battle.recorders.flatMap((_, i) => (recorderSides[i] == null || ours(recorderSides[i] ?? null) ? [i] : [])))
  // party lists only from our recorders (an enemy recorder's party is the enemy)
  const partyNames = new Set(parties.filter((x) => x.seenBy.some((r) => ourRecorders.has(r))).flatMap((x) => x.names))
  // a guild seen in one of our alliances: its players whose alliance never came (seen only in a kill or
  // death message, which carries the guild alone) are ours too. Five of a TIMBA guild counted as the
  // enemy and their 10 kills left our score (2026-12-04).
  const ourAllianceGuilds = new Set<string>()
  for (const p of players.values()) if (p.guild !== '' && p.alliance !== '' && alliances.has(p.alliance)) ourAllianceGuilds.add(p.guild)
  return (p) =>
    (p.recorder != null && ourRecorders.has(p.recorder)) ||
    partyNames.has(p.name) ||
    (p.guild !== '' && guilds.has(p.guild)) ||
    (p.alliance !== '' && alliances.has(p.alliance)) ||
    (p.alliance === '' && p.guild !== '' && ourAllianceGuilds.has(p.guild))
}

/** Heals between two sides that make them allies (and no damage at all between them). */
const ALLIED_HEALS = 3

/** Recorder sides allied with ours: healed ours (or were healed) at least ALLIED_HEALS times, never hurt. */
function alliedSides(recorderSides: (string | null)[], guilds: Set<string>, alliances: Set<string>, hits: Hit[]): string[] {
  const keyOf = (p: Player) => (p.alliance ? `a:${p.alliance}` : p.guild ? `g:${p.guild}` : null)
  const isOurs = (k: string) => (k.startsWith('a:') ? alliances.has(k.slice(2)) : guilds.has(k.slice(2)))
  const candidates = new Set(recorderSides.filter((k): k is string => k != null && !isOurs(k)))
  if (!candidates.size) return []
  const heals = new Map<string, number>()
  const hurt = new Set<string>()
  for (const h of hits) {
    if (h.causerEntity?.kind !== 'player' || h.targetEntity?.kind !== 'player') continue
    const a = keyOf(h.causerEntity.player)
    const b = keyOf(h.targetEntity.player)
    if (!a || !b || a === b) continue
    // one of them ours, the other a candidate side
    const other = isOurs(a) && candidates.has(b) ? b : isOurs(b) && candidates.has(a) ? a : null
    if (!other) continue
    if (h.change < 0) hurt.add(other)
    else if (h.change > 0) heals.set(other, (heals.get(other) ?? 0) + 1)
  }
  return [...candidates].filter((k) => !hurt.has(k) && (heals.get(k) ?? 0) >= ALLIED_HEALS)
}

/**
 * A recorder with no guild known (no Join, never died or killed): the side of the players it healed or
 * was healed by most, which is its own side.
 */
function healedSide(p: Player, hits: Hit[]): Player | null {
  const votes = new Map<Player, number>()
  for (const h of hits) {
    if (h.change <= 0 || h.causerEntity?.kind !== 'player' || h.targetEntity?.kind !== 'player') continue
    const [causer, target] = [h.causerEntity.player, h.targetEntity.player]
    const other = causer === p && target !== p ? target : target === p && causer !== p ? causer : null
    if (other && (other.guild || other.alliance)) votes.set(other, (votes.get(other) ?? 0) + h.change)
  }
  const bySide = new Map<string, { player: Player; amount: number }>()
  for (const [other, amount] of votes) {
    const key = other.alliance ? `a:${other.alliance}` : `g:${other.guild}`
    const side = bySide.get(key) ?? { player: other, amount: 0 }
    side.amount += amount
    bySide.set(key, side)
  }
  return [...bySide.values()].sort((a, b) => b.amount - a.amount)[0]?.player ?? null
}

/** The spells that count as a player's drop skill for a role (dropSpells). */
export interface DropSpells {
  indices: Set<number>
  /** Names a spell of the skill starts with: the role's (comp) ones, then the player's own skills. */
  prefixes: string[]
  /**
   * The player's own skills only (loadout slots, else the weapon's E), never the comp's generic names: the
   * skill to name when they did not drop (a comp's SHAPESHIFT is no name for an Arcane Staff's Arcane Orb).
   */
  names: string[]
  /**
   * The player's other skills (the loadout's other slots): an effect named after one of them is that skill's, even
   * where the game's tree hangs it under the drop skill's damage (the bow's W proc BURNINGARROWS_EFFECT rides every arrow).
   */
  others?: string[]
  any: boolean
}

/**
 * The transform of a bomber whose drop is its form's big skill (the role names it: the eagle's Judgment, the imp's
 * Hellfire Barrage), outside the role that opens the drop: the transform alone, seconds ahead, is no use of the drop
 * (2026-12-14: 3 of a Lightcaller's 5 "certo" were transforms "sem dano: só o tempo conta"). Null otherwise.
 */
export function bomberTransform(p: Player, drop: DropSpells, gd: GameData, anchorRole: string): string | null {
  if (!p.friendly || p.attackRole?.id === anchorRole) return null
  const e = (p.loadout[SLOTS.E] ?? 0) > 0 ? gd.spell(p.loadout[SLOTS.E] as number).name : null
  return e && gd.formSeconds(e) != null && drop.prefixes.some((x) => formOwner(x) === e) ? e : null
}

/** Spell indices that count as this player's drop skill for a role. */
export function dropSpells(p: Player, role: Pick<Role, 'drop'>, gd: GameData): DropSpells {
  const indices = new Set<number>()
  // the key a caller declared for their own drop, while its slot holds the skill it was declared with: their drop skill
  // first (named when they did not use it, its recast and reach read), the role's slots too (2026-12-20: one truth for
  // ccInDrop, the verdict's text, the cooldown, the reach and the bursts)
  const declared = p.declaredDrop
  const ownRole = (role as Partial<Role>).id != null && (role as Partial<Role>).id === p.attackRole?.id
  const held = declared && ownRole ? (p.loadout[declared.slot] ?? 0) : 0
  if (declared && held > 0 && gd.spell(held).name === declared.spell) indices.add(held)
  for (const slot of role.drop.slots) {
    const spell = p.loadout[SLOTS[slot]]
    if (spell != null && spell > 0) indices.add(spell)
  }
  // a role chosen by its skill (no slot: Guard Rune, the cleansing cowl and staffs, the Ent's tree): the skill in the
  // loadout that the role names is its skill, its recast read like a slot's (2026-12-22 audit: with no index the recast was
  // 0 and the cowl of a recorder watched all fight read "fora de vista antes", never "pronta")
  if (!role.drop.slots.length)
    for (const i of p.loadout) if (i > 0 && role.drop.spells.some((s) => namedAfter(gd.spell(i).name, s))) indices.add(i)
  // Effects are reported under child spells (FROST_ULTIMATE -> FROST_ULTIMATE_EFFECT): match by name too.
  const names = [...indices].map((i) => gd.spell(i).name)
  // No loadout seen (e.g. the recorder itself): fall back to the weapon's E from items.xml.
  if (!indices.size && role.drop.slots.includes('E')) names.push(...gd.weaponESpells(p.equipment[0]?.base))
  const prefixes = [...role.drop.spells, ...names]
  const others = p.loadout
    .filter((i) => i > 0 && !indices.has(i))
    .map((i) => gd.spell(i).name)
    .filter((n) => !names.includes(n))
  return { indices, prefixes, names, others, any: role.drop.any }
}

/**
 * The free return to human form (Terminar Transformação, after a transform or from the werewolf/marmot): it ends
 * a transform, it is no use of the drop skill, though its name starts with the comp's SHAPESHIFT.
 */
const BACK_TO_HUMAN = /^SHAPESHIFT_(?:[A-Z_]+_)?HUMAN(?:_[A-Z_]+)?$/
export const isBackToHuman = (spell: string): boolean => BACK_TO_HUMAN.test(spell)

export function isDropSpell(spell: Spell, drop: DropSpells): boolean {
  if (spell.index <= 0 || BACK_TO_HUMAN.test(spell.name)) return false
  if (drop.any || drop.indices.has(spell.index)) return true
  const name = spell.name
  for (const prefix of drop.prefixes) if (inFamily(name, prefix)) return true
  return false
}

/**
 * An effect named after another of the player's skills, and after none of the drop's: that skill's own (its proc, its
 * damage), riding whatever the player fired. It counts with a use of the drop skill it landed with (the bow's W proc on
 * the E's arrows is the E landing), never as a use on its own: 2026-12-21 audit, the W proc on the Q's arrow 4.3 s after
 * the drop (BURNINGARROWS_EFFECT, which the game's tree also lists under the E's damage) read as a late E.
 */
export function ownedByOther(name: string, drop: Pick<DropSpells, 'others' | 'names' | 'prefixes'>): boolean {
  if (!drop.others?.some((o) => namedAfter(name, o))) return false
  return !drop.names.some((n) => namedAfter(name, n)) && !drop.prefixes.some((x) => namedAfter(name, x))
}

/**
 * A cast that is the player's use of their drop skill: the skill in the slot, a cast named after it (its
 * stages and effects: MACE_CRYSTAL_FRAGMENT_STORM_MULTI2, DIVINE_JUMP_EFFECT), a skill the role names (a
 * transform, never the free return to human form), or a free step that only this skill sets off. Not a
 * skill with a cooldown of its own (the bow's W Burning Arrows sets off its E's damage in the game's tree:
 * another skill) nor a stack or buff many skills set off (Heroic Charge, which every sword's Q leaves):
 * those were judged as the E (isDropSpell follows the tree for the E's damage, which is right for hits).
 */
export function isOwnDropCast(spell: Spell, drop: DropSpells, gd: Pick<GameData, 'spellParents'>): boolean {
  if (spell.index <= 0 || BACK_TO_HUMAN.test(spell.name)) return false
  if (drop.any || drop.indices.has(spell.index)) return true
  const name = spell.name
  if (drop.names.some((n) => namedAfter(name, n))) return true
  for (const prefix of drop.prefixes) if (name === prefix || (spell.recast > 0 && namedAfter(name, prefix))) return true
  if (spell.recast > 0 || gd.spellParents(name).length > 1) return false
  return drop.prefixes.some((prefix) => inFamily(name, prefix))
}

/** A cast within this long after its parent is the parent's follow-up (its effect), not a new use. */
export const CHILD_CAST_MS = 3000

/**
 * The parent of each follow-up cast of one player (in time order): DIVINE_JUMP_EFFECT and
 * DIVINE_JUMP_COOLDOWN_REDUCTION right after DIVINE_JUMP are one Hallowfall, not three.
 */
export function parentCasts(casts: Cast[]): Map<Cast, Cast> {
  const parents = new Map<Cast, Cast>()
  const recent: Cast[] = []
  for (const c of casts) {
    const name = c.spellInfo?.name
    if (!name) continue
    while (recent.length && c.t - (recent[0] as Cast).t > CHILD_CAST_MS) recent.shift()
    const parent = recent.find((r) => r.spellInfo != null && r.spellInfo.name !== name && inFamily(name, r.spellInfo.name))
    if (parent) parents.set(c, parents.get(parent) ?? parent)
    else recent.push(c)
  }
  return parents
}

/** A cast this long after a death is the player back (respawned), not one of theirs still landing. */
export const BACK_AFTER_DEATH_MS = 5000

/**
 * Casts the game makes for a player on death and respawn (SPAWN_BUFFIMMUNITY_ONDEATH, HIDEOUT_EXIT_ON_RESPAWN,
 * the spawn invulnerability): no sign they are back in the fight, nor part of a combo (evaluate/attack.ts).
 */
export const RESPAWN_CAST = /^(HIDEOUT|SPAWN_)/

/**
 * A cast the player made: a skill pressed, not a cast's repeat (seq 0) nor one the game casts for them (RESPAWN_CAST:
 * the spawn buffs also land 1 ms after mounting at a respawn point). The one test for "they used a skill" (acted,
 * got off the mount, came back, was free of a CC): 2026-12-28 audit, SPAWN_SPEED 1 ms after mounting ended a ride
 * 45 s early ("25 s longe da ação, a pé" for a player still riding in).
 */
export function isPlayerCast(c: Cast): boolean {
  return c.kind === 'spell' && c.spellInfo != null && (c.seq == null || c.seq > 0) && !RESPAWN_CAST.test(c.spellInfo.name)
}

/** Mounting, dismounting and a mount's own casts (a battle mount's MOUNTSPELL_ too): no skill of the weapon or gear. */
export const MOUNT_CAST = /MOUNT/

/**
 * A skill the player used: a cast of theirs (isPlayerCast) that is not the mount (MOUNT_CAST). Two questions, two
 * tests: "did they act" (presence, in the fight, back after a death, free of a CC) counts mounting, a press of
 * theirs (isPlayerCast); "did they use a skill" (a ride ends, "usou X" before dying) does not (this).
 */
export function isSkillUse(c: Cast): boolean {
  return isPlayerCast(c) && !MOUNT_CAST.test((c.spellInfo as Spell).name)
}

/**
 * When a player who died at `deathT` was back in the fight: their character seen again (respawned, or into a
 * recorder's view with a new object) or a skill of theirs (not the respawn's own casts, nor a cast's repeat:
 * seq 0). Null: never seen back.
 */
export function backAfterDeath(world: World, p: Player, deathT: number): number | null {
  const appeared = world.appearances?.get(p.name) ?? []
  const again = appeared[lowerBound(appeared, deathT + 1, (x) => x)] ?? null
  const casts = world.spellsByPlayer.get(p.name) ?? []
  let cast: number | null = null
  for (let i = firstAt(casts, deathT + BACK_AFTER_DEATH_MS); i < casts.length; i++) {
    const c = casts[i] as Cast
    if (!isPlayerCast(c)) continue
    cast = c.t
    break
  }
  return again == null ? cast : cast == null ? again : Math.min(again, cast)
}

/** A recorder's key press and the hit of that skill this soon after are one use (a cast lands in ~1 s). */
const SELF_HIT_MS = 1500
/** A key press this soon after a seen cast of the skill is a press the game refused (cooldown, mashing): no use. */
const SELF_PRESS_AFTER_MS = 3000
/** A cast this long before a press whose hit carries its seq still owns that hit (a channel, a slow projectile). */
const SELF_SEQ_MS = 10_000

const MIMIC = 'MIMIC'
/** The arcane staffs' W copies a skill of the enemy it hits (MIMIC_MACE…), usable once within this long. */
const MIMIC_MS = 20_000
/** What every skill the Mimic gives sets off (spell tree): a Guard Rune, an Axe's charge… */
const MIMIC_COPIES = 'MIMIC_COOLDOWN'

/** The loadout slots of the skills a player picks: Q, W, E, armor, helmet, boots. */
const KIT_SLOTS = [SLOTS.Q, SLOTS.W, SLOTS.E, SLOTS.armor, SLOTS.head, SLOTS.shoes]

const kitSlot = (slot: number) => (KIT_SLOTS as readonly number[]).includes(slot)

/**
 * The skills a player brings with `loadout`: its skills, and the ones seen cast (castSkills) only for a slot it leaves
 * open (one of unknown slot: only when the loadout is not whole). A skill whose slot holds another is none of theirs
 * then: a skill swapped out (2026-12-28 audit: a W swapped from the cleanse to the Mimic read "não usou Purificação,
 * pronta" three times after), or a copy. One rule for the fight's kit (buildWorld) and the kit worn at a time (armedAt).
 */
export function kitSkills(p: Pick<Player, 'castSkills'>, loadout: readonly number[], gd: GameData): Set<string> {
  const skills = new Set(loadout.filter((i) => i > 0).map((i) => gd.spell(i).name))
  const whole = KIT_SLOTS.every((slot) => (loadout[slot] ?? 0) > 0)
  for (const c of p.castSkills ?? []) if (c.slot != null ? !((loadout[c.slot] ?? 0) > 0) : !whole) skills.add(c.name)
  return skills
}

// wornGear (an update of gear worn, never a dead player's zeroed one): @ang/albion deaths.ts
export { wornGear }

/** Two names of one skill: its stages (BLOOD_BLADE, BLOOD_BLADE_MULTI2), or a spell it sets off. */
const sameSkill = (a: string, b: string) => stageRoot(a) === stageRoot(b) || inFamily(a, b) || inFamily(b, a)

/**
 * The player's gear log with the loadout their own skills prove (`uses`: key presses and own casts, each with its
 * slot): a use of a skill the loadout known then does not hold in that slot starts a loadout with it there, from that
 * time, on the gear worn then. A weapon changed with no loadout sent leaves its skills unknown until used.
 */
export function loadoutOverTime(
  p: Pick<Player, 'gearLog' | 'equipment'>,
  uses: readonly { t: number; spell: number; slot: number }[],
  gd: GameData,
): Player['gearLog'] {
  type Gear = Player['gearLog'][number]
  const log = [...p.gearLog].sort((a, b) => a.t - b.t)
  const sorted = [...uses].sort((a, b) => a.t - b.t)
  const out: Gear[] = []
  let loadout: number[] | null = null
  let gear: number[] | null = null
  // the slots whose skill a use showed (not a loadout sent)
  const used = new Set<number>()
  let i = 0
  const base = (equipment: readonly number[]) => gd.item(equipment[0] ?? 0)?.base
  const apply = (g: Gear) => {
    const sameWeapon = !gear || !wornGear(g.equipment) || base(g.equipment) === base(gear)
    const before = sameWeapon ? (loadout as number[] | null) : null
    if (g.loadout?.some((x) => x > 0)) {
      // a slot sent empty keeps the skill their own use showed there (the food eaten leaves its slot empty)
      const sent = g.loadout
      loadout = sent.map((x, slot) => (x <= 0 && before && used.has(slot) ? (before[slot] ?? x) : x))
      for (const [slot, x] of sent.entries()) if (x > 0) used.delete(slot)
      out.push(loadout.some((x, slot) => x !== sent[slot]) ? { ...g, loadout } : g)
    } else {
      if (!sameWeapon) {
        loadout = null
        used.clear()
      }
      out.push(g)
    }
    if (wornGear(g.equipment)) gear = g.equipment
  }
  for (const u of sorted) {
    while (i < log.length && (log[i] as Gear).t <= u.t) apply(log[i++] as Gear)
    const known = loadout as number[] | null
    const held = known?.[u.slot] ?? 0
    // a later stage of the same skill (a combo's 2nd hit: RENDINGCOMBO_MULTI2), or what it sets off, is the same skill
    if (held === u.spell || (held > 0 && sameSkill(gd.spell(held).name, gd.spell(u.spell).name))) {
      used.add(u.slot)
      continue
    }
    const next = known ? [...known] : []
    for (let s = next.length; s <= u.slot; s++) next[s] = -1
    next[u.slot] = u.spell
    loadout = next
    used.add(u.slot)
    // on the gear worn then (their first when the use came before any gear was sent)
    const worn = gear ?? log.find((g) => wornGear(g.equipment))?.equipment ?? p.equipment.map((x) => x?.index ?? 0)
    out.push({ t: u.t, equipment: worn, loadout: next })
  }
  while (i < log.length) apply(log[i++] as Gear)
  return out
}

/** Equipment slots that give a job: main hand, off hand, helmet, armor, boots, cape. */
const ROLE_GEAR = [0, 1, 2, 3, 4, 6]

/** The loadout the game sent (or their own skills proved: loadoutOverTime) last up to log[k] with that weapon. */
function loadoutSent(log: Player['gearLog'], k: number, gd: GameData): number[] | null {
  // an update of the clothes alone comes without one
  const base = gd.item(log[k]?.equipment[0] ?? 0)?.base
  for (let i = k; i >= 0; i--) {
    const g = log[i] as Player['gearLog'][number]
    if (gd.item(g.equipment[0] ?? 0)?.base !== base) break
    if (g.loadout?.some((x) => x > 0)) return g.loadout
  }
  return null
}

/**
 * The player's loadout at t: the one in their bar then (armedAt's), theirs when nothing says otherwise, empty when the
 * weapon in hand then had no loadout seen.
 */
export function loadoutAt(p: Pick<Player, 'gearLog' | 'loadout' | 'equipment'>, t: number, gd: GameData): readonly number[] {
  const log = p.gearLog
  if (!log.length) return p.loadout
  const k = Math.max(0, firstAt(log, t + 1) - 1)
  const gear = log[k] as Player['gearLog'][number]
  if (!wornGear(gear.equipment)) return p.loadout
  return loadoutSent(log, k, gd) ?? (gd.item(gear.equipment[0] ?? 0)?.base === p.equipment[0]?.base ? p.loadout : [])
}

/**
 * The stretches of [from, to] in which a loadout slot held another skill than `index` (loadoutAt): that skill was not
 * theirs to use then (a W swapped to the Mimic is no cleanse ready). Unknown stretches are not in it.
 */
export function slotHeldElsewhere(
  p: Pick<Player, 'gearLog' | 'loadout' | 'equipment'>,
  slot: number,
  index: number,
  from: number,
  to: number,
  gd: GameData,
): [number, number][] {
  const cuts = [from, ...p.gearLog.filter((g) => g.t > from && g.t < to).map((g) => g.t), to]
  const out: [number, number][] = []
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i] as number
    const b = cuts[i + 1] as number
    const held = loadoutAt(p, a, gd)[slot] ?? 0
    if (b <= a || held <= 0 || held === index) continue
    const last = out.at(-1)
    if (last && last[1] === a) last[1] = b
    else out.push([a, b])
  }
  return out
}

/**
 * The player as they were armed at t: a weapon or a piece of gear swapped in the middle of the fight (Oathkeepers
 * to an Occult Staff, a Knight Armor to a Demon Armor) changes the job they can be asked for. The same player when
 * what they wore at t is what they fought with (or unknown); else a copy with the gear (and loadout, when the game
 * sent it) worn at t and the comp's roles for it. Compare it by name, never by reference.
 */
export function armedAt(p: Player, t: number, comp: Comp, gd: GameData): Player {
  const log = p.gearLog
  if (!log.length) return p
  const k = Math.max(0, firstAt(log, t + 1) - 1)
  const gear = log[k] as Player['gearLog'][number]
  const weapon = gear.equipment[0] ?? 0
  // a dead player's gear arrives zeroed (wornGear): what they fought with
  if (!wornGear(gear.equipment)) return p
  const sameWeapon = gd.item(weapon)?.base === p.equipment[0]?.base
  // the gear that gives a job: the weapon and the armor, helmet, boots and cape (2026-12-14: a Knight Armor worn until
  // 18:52 read eight "não usou Armadura Demoníaca", the armor put on after it)
  const same = ROLE_GEAR.every((slot) => {
    const at = gear.equipment[slot] ?? 0
    return at <= 0 || gd.item(at)?.base === p.equipment[slot]?.base
  })
  const loadout = loadoutSent(log, k, gd)
  const sameLoadout = !loadout || loadout.every((x, i) => x <= 0 || x === p.loadout[i])
  if (same && sameLoadout) return p
  const view: Player = {
    ...p,
    equipment: gear.equipment.map((x) => (x > 0 ? gd.item(x) : null)),
    // the loadout the game sent with the gear, else theirs when only the clothes changed
    loadout: loadout ?? (sameWeapon ? p.loadout : []),
  }
  const skills = kitSkills(p, view.loadout, gd)
  // only the clothes changed: the weapon's job stays, and so do the jobs from a skill they were seen using (Guard Rune)
  const kept = (r: DefenseRole) => sameWeapon && r.match.spells.length > 0 && p.defenseRoles.includes(r)
  view.attackRole = p.friendly ? (sameWeapon ? p.attackRole : matchRole(comp.attack.roles, view, skills)) : null
  view.defenseRoles = p.friendly ? comp.defense.roles.filter((r) => matches(r, view, skills) || kept(r)) : []
  view.defenseRole = view.defenseRoles[0] ?? null
  return view
}

/**
 * Every defense job the player held between `from` and `to`: the kit worn at `from` and at each change after it
 * (armedAt), in the comp's order. The jobs shown for them: a W swapped out mid-fight was still a job for a while.
 */
export function defenseRolesHeld(p: Player, from: number, to: number, comp: Comp, gd: GameData): DefenseRole[] {
  const times = [from, ...p.gearLog.filter((g) => g.t > from && g.t <= to).map((g) => g.t)]
  const held = new Set(times.flatMap((t) => armedAt(p, t, comp, gd).defenseRoles))
  return comp.defense.roles.filter((r) => held.has(r))
}

/** Recorder position closest in time to t (within 1.5 s), if the player has the app. */
export function positionAt(world: World, name: string, t: number): Vec2 | null {
  const list = world.positions.get(name)
  if (!list?.length) return null
  const lo = firstAt(list, t)
  const candidates = [list[lo - 1], list[lo]].filter((p): p is { t: number; position: Vec2 } => p != null && Math.abs(p.t - t) <= 1500)
  candidates.sort((a, b) => Math.abs(a.t - t) - Math.abs(b.t - t))
  return candidates[0]?.position ?? null
}
