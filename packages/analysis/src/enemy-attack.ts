// What the enemy did in one of their engages: the order their skills landed on us, who dealt the
// damage, what killed each of our dead, and where it happened (skill aim points, pulls on our
// players, where each player was). Only what some recorder saw. Move events hide other players'
// positions, but a skill aimed at a player carries that player's position (verified against the
// recorder's own: within ~2 m), and so do pulls/pushes: that is where everyone's positions come from.

import type { Vec2 } from '@ang/albion'
import type { GameData } from '@ang/game-data'
import type { Burst } from './phases'
import { areaCenter, between, firstAt, inFamily, middle } from './util'
import type { Hit, Player, World } from './world'

export interface EnemyAttack {
  /** Each enemy skill in the order it landed on us (its first hit), or was cast when no hit was seen. */
  /** `from`: where the enemy stood when casting (cones and lines start there), when seen. */
  sequence: {
    player: Player
    spell: string
    t: number
    damage: number
    allies: number
    victims: string[]
    aim: Vec2 | null
    from: Vec2 | null
    /** Where its area landed (areaCenter: a leap's area is where the caster landed). */
    at?: Vec2 | null
  }[]
  /** Damage on our players per enemy, most first. */
  byEnemy: { player: Player; damage: number; kills: number; spells: { spell: string; damage: number }[] }[]
  /** Our dead: who killed them and what hit them in the seconds before. */
  deaths: {
    name: string
    t: number
    by: string | null
    position: Vec2 | null
    /** The position is estimated from where the skills that hit them were aimed (none of theirs was seen). */
    approx: boolean
    sources: { name: string; spell: string; damage: number }[]
  }[]
  /** Where everyone was (when seen): our players at the engage (the dead where they died), the enemies when casting. */
  map: {
    /** 'alive' = hit by the engage and survived; 'other' = an ally nearby the engage did not hit. */
    allies: { name: string; t: number; position: Vec2; outcome: 'died' | 'down' | 'alive' | 'other'; approx: boolean }[]
    enemies: { name: string; t: number; position: Vec2 }[]
    pulls: { name: string; victim: string; spell: string; t: number; from: Vec2; to: Vec2 }[]
  }
}

/** The same skill hitting again this long after its previous hit is a new use. */
const RECAST_GAP_MS = 3000
/** Damage taken this long before a death counts as what killed. */
const DEATH_SOURCES_MS = 6000
const MAX_SEQUENCE = 60
/** A position seen this long before a death (or a bit after) is where they died. */
const DEATH_POSITION_MS = 4000
/** A position seen this close to the engage is where the player was at it. */
const ENGAGE_POSITION_MS = 3000

type Track = { t: number; position: Vec2 }[]

const tracks = new WeakMap<World, Map<string, Track>>()

/**
 * Every position seen of each player, in time order: skills aimed at them (the cast carries the
 * target's position), pulls/pushes (where they were and where they landed), recorders' own moves.
 */
export function positions(world: World): Map<string, Track> {
  const cached = tracks.get(world)
  if (cached) return cached
  const out = new Map<string, Track>()
  const add = (name: string, t: number, position: Vec2) => {
    let list = out.get(name)
    if (!list) {
      list = []
      out.set(name, list)
    }
    list.push({ t, position })
  }
  for (const c of world.casts) if (c.target && c.targetEntity?.kind === 'player') add(c.targetEntity.player.name, c.t, c.target)
  for (const p of world.pushes) {
    if (p.movedEntity?.kind !== 'player') continue
    add(p.movedEntity.player.name, p.t, p.from)
    add(p.movedEntity.player.name, p.t + 300, p.to)
  }
  for (const [name, list] of world.positions) for (const x of list) add(name, x.t, x.position)
  for (const list of out.values()) list.sort((a, b) => a.t - b.t)
  tracks.set(world, out)
  return out
}

/** A caster position seen this close to the cast counts as where they cast from. */
const CASTER_POSITION_MS = 2000
/** Slack over a skill's cast range before a caster position is too far from its aim to be right. */
const CAST_RANGE_SLACK = 6

/**
 * Where a player stood when casting (cones and lines start there): the position seen closest to the
 * cast. A position farther from the aim than the skill can reach is stale (they moved): unknown.
 */
export function castOrigin(world: World, gd: GameData, name: string, spell: string, t: number, aim: Vec2 | null): Vec2 | null {
  const at = trackPositionAt(positions(world).get(name), t, CASTER_POSITION_MS, CASTER_POSITION_MS)
  const range = gd.spellReach(spell)?.range
  if (at && aim && range && Math.hypot(aim[0] - at[0], aim[1] - at[1]) > range + CAST_RANGE_SLACK) return null
  return at
}

/** The position seen closest to t: up to `beforeMs` before (preferred) or `afterMs` after. */
export function trackPositionAt(track: Track | undefined, t: number, beforeMs: number, afterMs: number): Vec2 | null {
  if (!track?.length) return null
  const i = firstAt(track, t + 1)
  const before = track[i - 1]
  if (before && t - before.t <= beforeMs) return before.position
  const after = track[i]
  return after && after.t - t <= afterMs ? after.position : null
}

export function enemyAttack(burst: Burst, world: World, gd: GameData, to: number): EnemyAttack {
  const from = burst.start - 1000
  // a skill's damage arrives under child spells (FLAMEPILLAR_EFFECT…): name it by the loadout spell
  const roots = new Map<Player, string[]>()
  const rootOf = (p: Player, spell: string) => {
    let names = roots.get(p)
    if (!names) {
      names = p.loadout.filter((i) => i > 0).map((i) => gd.spell(i).name)
      roots.set(p, names)
    }
    return names.find((n) => inFamily(spell, n)) ?? names.find((n) => infix(spell, n)) ?? spell
  }
  const onUs = (h: Hit, start: number, end: number) =>
    h.t >= start &&
    h.t <= end &&
    h.change < 0 &&
    h.targetEntity?.kind === 'player' &&
    h.targetEntity.player.friendly &&
    h.causerEntity?.kind === 'player' &&
    !h.causerEntity.player.friendly
  const hits = between(world.hits, from, to).filter((h) => onUs(h, from, to))

  // sequence: one entry per enemy skill use, at its first hit on us
  type Entry = EnemyAttack['sequence'][number] & { last: number; targets: Set<string> }
  const sequence: Entry[] = []
  const open = new Map<string, Entry>()
  for (const h of hits) {
    // the order of their skills: auto attacks and damage reflected by their armor are not skills used
    if (h.origin === 'reflect' || h.spellInfo.name === 'AUTO_ATTACK') continue
    const p = (h.causerEntity as { player: Player }).player
    const spell = rootOf(p, h.spellInfo.name)
    const key = `${p.name}|${spell}`
    let entry = open.get(key)
    if (!entry || h.t - entry.last > RECAST_GAP_MS) {
      entry = { player: p, spell, t: h.t, damage: 0, allies: 0, victims: [], aim: null, from: null, last: h.t, targets: new Set() }
      open.set(key, entry)
      sequence.push(entry)
    }
    entry.damage += -h.change
    entry.last = h.t
    entry.targets.add((h.targetEntity as { player: Player }).player.name)
  }
  // big skills cast with no hit seen (missed, or the allies they hit were out of view)
  for (const a of burst.actions) {
    const spell = rootOf(a.player, a.spell)
    const seen = sequence.some((e) => e.player === a.player && e.spell === spell && Math.abs(e.t - a.castT) <= RECAST_GAP_MS)
    if (!seen)
      sequence.push({
        player: a.player,
        spell,
        t: a.castT,
        damage: 0,
        allies: 0,
        victims: [],
        aim: null,
        from: null,
        last: a.castT,
        targets: new Set(),
      })
  }
  // aim: the ground point of the cast just before the first hit
  for (const e of sequence) {
    let aim: Vec2 | null = null
    for (let i = firstAt(world.casts, e.t - 2500); i < world.casts.length; i++) {
      const c = world.casts[i] as World['casts'][number]
      if (c.t > e.t + 200) break
      if (c.t < e.t - 2500 || !c.target || c.casterEntity?.kind !== 'player' || c.casterEntity.player !== e.player) continue
      if (c.spellInfo && rootOf(e.player, c.spellInfo.name) === e.spell) aim = c.target
    }
    e.aim = aim
    e.from = castOrigin(world, gd, e.player.name, e.spell, e.t, aim)
    e.at = areaCenter(gd.spellShape(e.spell), aim, e.from, gd.spellReach(e.spell)?.dash ?? 0)
    e.allies = e.targets.size
    e.victims = [...e.targets]
  }
  sequence.sort((a, b) => a.t - b.t)

  const deathsOfOurs = world.marks.filter(
    (m) =>
      m.type === 'death' &&
      m.t >= from &&
      m.t <= to &&
      (m.victim?.kind === 'player' ? m.victim.player.friendly : world.players.get(m.victimName)?.friendly),
  )
  const killerName = (m: (typeof deathsOfOurs)[number]) => (m.by?.kind === 'player' ? m.by.player.name : m.byName || null)

  // damage per enemy, their best skills and their kills
  const enemies = new Map<Player, { damage: number; kills: number; spells: Map<string, number> }>()
  const enemy = (p: Player) => {
    let e = enemies.get(p)
    if (!e) {
      e = { damage: 0, kills: 0, spells: new Map() }
      enemies.set(p, e)
    }
    return e
  }
  for (const h of hits) {
    const p = (h.causerEntity as { player: Player }).player
    const e = enemy(p)
    const spell = rootOf(p, h.spellInfo.name)
    e.damage += -h.change
    e.spells.set(spell, (e.spells.get(spell) ?? 0) - h.change)
  }
  for (const m of deathsOfOurs) {
    const name = killerName(m)
    const p = name ? world.players.get(name) : undefined
    if (p && !p.friendly) enemy(p).kills++
  }
  const byEnemy = [...enemies]
    .map(([player, e]) => ({
      player,
      damage: e.damage,
      kills: e.kills,
      spells: [...e.spells]
        .map(([spell, damage]) => ({ spell, damage }))
        .sort((a, b) => b.damage - a.damage)
        .slice(0, 3),
    }))
    .sort((a, b) => b.damage - a.damage || b.kills - a.kills)

  const track = positions(world)
  // what killed each of our dead, and where they fell
  const deaths = deathsOfOurs.map((m) => {
    const victim = m.victim?.kind === 'player' ? m.victim.player.name : m.victimName
    const sources = new Map<string, { name: string; spell: string; damage: number }>()
    for (let i = firstAt(world.hits, m.t - DEATH_SOURCES_MS); i < world.hits.length; i++) {
      const h = world.hits[i] as Hit
      if (h.t > m.t) break
      if (!onUs(h, m.t - DEATH_SOURCES_MS, m.t) || (h.targetEntity as { player: Player }).player.name !== victim) continue
      const p = (h.causerEntity as { player: Player }).player
      const spell = rootOf(p, h.spellInfo.name)
      const key = `${p.name}|${spell}`
      const s = sources.get(key) ?? { name: p.name, spell, damage: 0 }
      s.damage += -h.change
      sources.set(key, s)
    }
    const seen = trackPositionAt(track.get(victim), m.t, DEATH_POSITION_MS, 1500)
    // not seen: the middle of where the area skills that hit them in the seconds before were aimed
    const aims = sequence
      .filter((e) => e.aim && e.t >= m.t - DEATH_SOURCES_MS && e.t <= m.t && e.targets.has(victim))
      .map((e) => e.aim as Vec2)
    const estimated = aims.length ? middle(aims) : null
    return {
      name: victim,
      t: m.t,
      by: killerName(m),
      position: seen ?? estimated,
      approx: !seen && estimated != null,
      sources: [...sources.values()].sort((a, b) => b.damage - a.damage).slice(0, 5),
    }
  })

  // our players: the dead where they died, the others where they were at the engage
  const allies: EnemyAttack['map']['allies'] = []
  const fallen = new Map(
    world.marks
      .filter((m) => m.t >= from && m.t <= to && (m.type === 'death' || m.type === 'knockdown'))
      .map((m) => [m.victim?.kind === 'player' ? m.victim.player.name : m.victimName, m]),
  )
  for (const d of deaths) if (d.position) allies.push({ name: d.name, t: d.t, position: d.position, outcome: 'died', approx: d.approx })
  // the first time the engage hit each of ours
  const firstHit = new Map<string, number>()
  for (const h of hits) {
    const name = (h.targetEntity as { player: Player }).player.name
    if (!firstHit.has(name)) firstHit.set(name, h.t)
  }
  for (const p of world.players.values()) {
    if (!p.friendly || allies.some((a) => a.name === p.name)) continue
    const fall = fallen.get(p.name)
    const hitAt = firstHit.get(p.name)
    const t = fall?.type === 'knockdown' ? fall.t : (hitAt ?? burst.start)
    const seenAt = trackPositionAt(track.get(p.name), t, ENGAGE_POSITION_MS, ENGAGE_POSITION_MS)
    if (fall?.type === 'knockdown' || hitAt != null) {
      // hit by the engage: where they were seen, else where the skills that hit them were aimed
      const aims = sequence.filter((e) => e.aim && e.targets.has(p.name)).map((e) => e.aim as Vec2)
      const position = seenAt ?? (aims.length ? middle(aims) : null)
      if (position) allies.push({ name: p.name, t, position, outcome: fall?.type === 'knockdown' ? 'down' : 'alive', approx: !seenAt })
    } else if (seenAt) allies.push({ name: p.name, t, position: seenAt, outcome: 'other', approx: false })
  }
  // the enemies where they were when they cast in the engage
  const enemyAt = new Map<string, EnemyAttack['map']['enemies'][number]>()
  for (const e of sequence) {
    if (enemyAt.has(e.player.name)) continue
    const position = trackPositionAt(track.get(e.player.name), e.t, ENGAGE_POSITION_MS, ENGAGE_POSITION_MS)
    if (position) enemyAt.set(e.player.name, { name: e.player.name, t: e.t, position })
  }
  const pulls: EnemyAttack['map']['pulls'] = []
  for (const push of world.pushes) {
    if (push.t < from || push.t > to) continue
    if (push.movedEntity?.kind !== 'player' || !push.movedEntity.player.friendly) continue
    if (push.casterEntity?.kind !== 'player' || push.casterEntity.player.friendly) continue
    const caster = push.casterEntity.player
    pulls.push({
      name: caster.name,
      victim: push.movedEntity.player.name,
      spell: push.spell != null ? rootOf(caster, gd.spell(push.spell).name) : '',
      t: push.t,
      from: push.from,
      to: push.to,
    })
  }

  return {
    sequence: sequence
      .slice(0, MAX_SEQUENCE)
      .map(({ player, spell, t, damage, allies, victims, aim, from }) => ({ player, spell, t, damage, allies, victims, aim, from })),
    byEnemy,
    deaths,
    map: { allies, enemies: [...enemyAt.values()], pulls },
  }
}

/** A child named with a part inside its parent's name: CURSE_SKELETON_BARF_DAMAGE_FDHR of CURSE_SKELETON_BARF_FDHR. */
function infix(spell: string, parent: string): boolean {
  const cut = parent.lastIndexOf('_')
  if (cut <= 0 || parent.indexOf('_') === cut) return false
  return spell.startsWith(`${parent.slice(0, cut)}_`) && spell.endsWith(parent.slice(cut))
}
