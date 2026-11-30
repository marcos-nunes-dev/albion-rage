// What the enemy did in one of their engages: the order their skills landed on us, who dealt the
// damage, what killed each of our dead, and where it happened (skill aim points, pulls on our
// players, our recorders' positions). Only what some recorder saw: positions of other players are
// obfuscated by the game, the aim of a skill and the start/end of a pull are not.

import type { Vec2 } from '@ang/albion'
import type { GameData } from '@ang/game-data'
import type { Burst } from './phases'
import type { Hit, Player, World } from './world'

export interface EnemyAttack {
  /** Each enemy skill in the order it landed on us (its first hit), or was cast when no hit was seen. */
  sequence: { player: Player; spell: string; t: number; damage: number; allies: number; aim: Vec2 | null }[]
  /** Damage on our players per enemy, most first. */
  byEnemy: { player: Player; damage: number; kills: number; spells: { spell: string; damage: number }[] }[]
  /** Our dead: who killed them and what hit them in the seconds before. */
  deaths: { name: string; t: number; by: string | null; sources: { name: string; spell: string; damage: number }[] }[]
  /** Our recorders' positions and the pulls/pushes enemies did on our players. */
  map: {
    recorders: { name: string; t: number; position: Vec2 }[]
    pulls: { name: string; victim: string; spell: string; t: number; from: Vec2; to: Vec2 }[]
  }
}

/** The same skill hitting again this long after its previous hit is a new use. */
const RECAST_GAP_MS = 3000
/** Damage taken this long before a death counts as what killed. */
const DEATH_SOURCES_MS = 6000
const MAX_SEQUENCE = 60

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
    return names.find((n) => spell === n || spell.startsWith(`${n}_`)) ?? names.find((n) => infix(spell, n)) ?? spell
  }
  const onUs = (h: Hit, start: number, end: number) =>
    h.t >= start &&
    h.t <= end &&
    h.change < 0 &&
    h.targetEntity?.kind === 'player' &&
    h.targetEntity.player.friendly &&
    h.causerEntity?.kind === 'player' &&
    !h.causerEntity.player.friendly
  const hits = world.hits.filter((h) => onUs(h, from, to))

  // sequence: one entry per enemy skill use, at its first hit on us
  type Entry = EnemyAttack['sequence'][number] & { last: number; targets: Set<string> }
  const sequence: Entry[] = []
  const open = new Map<string, Entry>()
  for (const h of hits) {
    const p = (h.causerEntity as { player: Player }).player
    const spell = rootOf(p, h.spellInfo.name)
    const key = `${p.name}|${spell}`
    let entry = open.get(key)
    if (!entry || h.t - entry.last > RECAST_GAP_MS) {
      entry = { player: p, spell, t: h.t, damage: 0, allies: 0, aim: null, last: h.t, targets: new Set() }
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
    if (!seen) sequence.push({ player: a.player, spell, t: a.castT, damage: 0, allies: 0, aim: null, last: a.castT, targets: new Set() })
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
    e.allies = e.targets.size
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

  // what killed each of our dead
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
    return {
      name: victim,
      t: m.t,
      by: killerName(m),
      sources: [...sources.values()].sort((a, b) => b.damage - a.damage).slice(0, 5),
    }
  })

  const recorders: EnemyAttack['map']['recorders'] = []
  for (const [name, list] of world.positions) {
    if (!world.players.get(name)?.friendly) continue
    for (const x of list) if (x.t >= from && x.t <= to) recorders.push({ name, t: x.t, position: x.position })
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
      .map(({ player, spell, t, damage, allies, aim }) => ({ player, spell, t, damage, allies, aim })),
    byEnemy,
    deaths,
    map: { recorders, pulls },
  }
}

/** Index of the first event at or after t (events in time order). */
function firstAt(events: { t: number }[], t: number): number {
  let lo = 0
  let hi = events.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if ((events[mid] as { t: number }).t < t) lo = mid + 1
    else hi = mid
  }
  return lo
}

/** A child named with a part inside its parent's name: CURSE_SKELETON_BARF_DAMAGE_FDHR of CURSE_SKELETON_BARF_FDHR. */
function infix(spell: string, parent: string): boolean {
  const cut = parent.lastIndexOf('_')
  if (cut <= 0 || parent.indexOf('_') === cut) return false
  return spell.startsWith(`${parent.slice(0, cut)}_`) && spell.endsWith(parent.slice(cut))
}
