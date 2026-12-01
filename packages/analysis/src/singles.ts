// Every fall of the fight: a death or knockdown (ours, or an enemy we brought down), each with the story
// the phases tell: who did the damage and with what, in which order, the CC, the help the player got and
// what they used themselves, in the seconds before they went down. Each one says the phase it happened
// in (a drop, an engage of theirs), or none (a pick, a straggler caught, a 1v1 between drops): the
// Eventos tab lists them all, and in a brawl, where there are no drops to explain them, they are the story.

import type { Vec2 } from '@ang/albion'
import type { GameData } from '@ang/game-data'
import type { Phase } from './phases'
import { inFamily } from './util'
import { type Player, positionAt, type World } from './world'

/** The loadout skill a spell belongs to (BLADE_AREA_EFFECT3 -> its E): name and icon of the skill used. */
function rootOf(gd: GameData, p: Player | null, spell: string): string {
  if (!p) return spell
  return (
    p.loadout
      .filter((i) => i > 0)
      .map((i) => gd.spell(i).name)
      .find((n) => inFamily(spell, n)) ?? spell
  )
}

/** The entry of `list` for `key`, added empty when missing. */
function entry<T>(list: T[], match: (x: T) => boolean, empty: () => T): T {
  const found = list.find(match)
  if (found) return found
  const made = empty()
  list.push(made)
  return made
}

/** The story of a fall starts this long before it. */
const BEFORE_MS = 15_000
/** A fall this close to a phase belongs to it (as the fight chart shows it: 3 s before, 8 s after). */
const PHASE_BEFORE_MS = 3000
const PHASE_AFTER_MS = 8000
/** Hits of the same attacker and skill this close together are one line of the sequence. */
const SAME_LINE_MS = 400
/** Lines kept in the sequence (the last ones before the fall). */
const MAX_LINES = 40

export interface SingleFall {
  id: string
  /** ms from the battle start. */
  offsetMs: number
  at: string
  type: 'death' | 'knockdown'
  /** true: one of ours went down; false: we brought an enemy down. */
  ours: boolean
  victim: string
  victimGuild: string
  by: string | null
  byGuild: string
  /** Where the victim was (recorders only), null when unseen. */
  position: Vec2 | null
  /** From the first hit seen in the window to the fall (ms), null when no hit was seen. */
  ttkMs: number | null
  damage: number
  healing: number
  /** Who hurt them, most damage first, with their skills. */
  attackers: { name: string; guild: string; damage: number; hits: number; spells: { spell: string; damage: number; hits: number }[] }[]
  /** What happened to them, in order (ms relative to the fall: negative = before). */
  sequence: { offsetMs: number; name: string; spell: string; kind: 'damage' | 'heal' | 'cc'; amount: number; count: number; cc?: string }[]
  /** Allies' heals and support on them. */
  help: { name: string; healing: number; spells: { spell: string; amount: number; count: number }[] }[]
  /** Their own skills, in order (ms relative to the fall). */
  own: { offsetMs: number; spell: string }[]
  /** The phase it happened in (index in the fight's phases, in order), null outside every phase. Absent in older reports (all outside). */
  phase?: number | null
}

export function singleFalls(world: World, gd: GameData, phases: Phase[], at: (t: number) => string): SingleFall[] {
  // the phase a fall belongs to: the one whose window holds it, the closest start when several do
  const phaseOf = (t: number) => {
    let best = -1
    phases.forEach((p, i) => {
      if (t < p.start - PHASE_BEFORE_MS || t > p.end + PHASE_AFTER_MS) return
      if (best < 0 || Math.abs(t - p.start) < Math.abs(t - (phases[best] as Phase).start)) best = i
    })
    return best < 0 ? null : best
  }
  const out: SingleFall[] = []
  for (const m of world.marks) {
    if (m.type !== 'death' && m.type !== 'knockdown') continue
    const victim = m.victim?.kind === 'player' ? m.victim.player : m.victimName ? world.players.get(m.victimName) : undefined
    const by = m.by?.kind === 'player' ? m.by.player : m.byName ? world.players.get(m.byName) : undefined
    if (!victim) continue
    // enemies falling to a third party are not our fight
    if (!victim.friendly && !by?.friendly) continue
    out.push({ ...story(world, gd, victim, by, m.t, m.type, at, out.length), phase: phaseOf(m.t) })
  }
  return out
}

function story(
  world: World,
  gd: GameData,
  victim: Player,
  by: Player | undefined,
  t: number,
  type: 'death' | 'knockdown',
  at: (t: number) => string,
  index: number,
): SingleFall {
  const from = t - BEFORE_MS
  const to = t + 200
  const attackers = new Map<string, SingleFall['attackers'][number]>()
  const help = new Map<string, SingleFall['help'][number]>()
  type Line = SingleFall['sequence'][number] & { t: number }
  const lines: Line[] = []
  let damage = 0
  let healing = 0
  let firstHit: number | null = null
  const line = (l: Omit<Line, 'count' | 'offsetMs'>) => {
    const last = lines.findLast((x) => x.name === l.name && x.spell === l.spell && x.kind === l.kind)
    if (last && l.t - last.t <= SAME_LINE_MS) {
      last.amount += l.amount
      last.count++
      last.t = l.t
    } else lines.push({ ...l, count: 1, offsetMs: 0 })
  }

  for (const h of world.hits) {
    if (h.t < from || h.t > to || h.targetEntity?.kind !== 'player' || h.targetEntity.player !== victim || h.change === 0) continue
    const causer = h.causerEntity?.kind === 'player' ? h.causerEntity.player : null
    const name = causer?.name ?? '?'
    const spell = rootOf(gd, causer, h.spellInfo.name)
    if (h.change < 0) {
      const amount = -h.change
      damage += amount
      firstHit ??= h.t
      const a = attackers.get(name) ?? { name, guild: causer?.guild ?? '', damage: 0, hits: 0, spells: [] }
      a.damage += amount
      a.hits++
      const s = entry(
        a.spells,
        (x) => x.spell === spell,
        () => ({ spell, damage: 0, hits: 0 }),
      )
      s.damage += amount
      s.hits++
      attackers.set(name, a)
      line({ t: h.t, name, spell, kind: 'damage', amount })
    } else {
      healing += h.change
      if (causer && causer !== victim) {
        const x = help.get(name) ?? { name, healing: 0, spells: [] }
        x.healing += h.change
        const s = entry(
          x.spells,
          (y) => y.spell === spell,
          () => ({ spell, amount: 0, count: 0 }),
        )
        s.amount += h.change
        s.count++
        help.set(name, x)
      }
      line({ t: h.t, name, spell, kind: 'heal', amount: h.change })
    }
  }

  // crowd control that landed on them, and allies' support casts on them (shields, cleanses…)
  for (const c of world.casts) {
    if (c.t < from || c.t > to || c.kind !== 'hit' || !c.spellInfo || c.targetEntity?.kind !== 'player' || c.targetEntity.player !== victim)
      continue
    const caster = c.casterEntity?.kind === 'player' ? c.casterEntity.player : null
    if (!caster || caster === victim) continue
    const cc = gd.spellEffects(c.spellInfo.name).cc[0]
    const spell = rootOf(gd, caster, c.spellInfo.name)
    if (caster.friendly !== victim.friendly && cc) line({ t: c.t, name: caster.name, spell, kind: 'cc', amount: 0, cc: cc[0] })
    else if (caster.friendly === victim.friendly && !help.get(caster.name)?.spells.some((x) => x.spell === spell)) {
      const x = help.get(caster.name) ?? { name: caster.name, healing: 0, spells: [] }
      x.spells.push({ spell, amount: 0, count: 1 })
      help.set(caster.name, x)
    }
  }

  const own = (world.spellsByPlayer.get(victim.name) ?? [])
    .filter((c) => c.t >= from && c.t <= to && c.spellInfo && (c.kind === 'spell' || c.kind === 'start'))
    .filter((c, i, list) => !list.slice(0, i).some((x) => x.seq != null && x.seq === c.seq))
    .map((c) => ({ offsetMs: Math.round(c.t - t), spell: rootOf(gd, victim, c.spellInfo?.name as string) }))

  // same moment: the CC first (the stun opens the hit it lands with)
  const sorted = lines.sort((a, b) => a.t - b.t || Number(b.kind === 'cc') - Number(a.kind === 'cc')).slice(-MAX_LINES)
  return {
    id: `f${index}`,
    offsetMs: Math.round(t - world.battle.start),
    at: at(t),
    type,
    ours: victim.friendly,
    victim: victim.name,
    victimGuild: victim.guild,
    by: by?.name ?? null,
    byGuild: by?.guild ?? '',
    position: positionAt(world, victim.name, t),
    ttkMs: firstHit == null ? null : Math.round(t - firstHit),
    damage: Math.round(damage),
    healing: Math.round(healing),
    attackers: [...attackers.values()]
      .sort((a, b) => b.damage - a.damage)
      .map((a) => ({
        ...a,
        damage: Math.round(a.damage),
        spells: a.spells.sort((x, y) => y.damage - x.damage).map((x) => ({ ...x, damage: Math.round(x.damage) })),
      })),
    sequence: sorted.map(({ t: lt, ...l }) => ({ ...l, amount: Math.round(l.amount), offsetMs: Math.round(lt - t) })),
    help: [...help.values()]
      .sort((a, b) => b.healing - a.healing)
      .map((x) => ({ ...x, healing: Math.round(x.healing), spells: x.spells.map((y) => ({ ...y, amount: Math.round(y.amount) })) })),
    own,
  }
}
