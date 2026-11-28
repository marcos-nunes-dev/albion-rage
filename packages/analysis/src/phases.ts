// Engagements (continuous fighting against other players), bursts (several players of one side
// landing their big skill within a few seconds) and the automatic attack/defense label of each.
//
//   attack  - our burst with no enemy burst on us just before
//   defense - an enemy burst that hit our players
//   counter - our burst within `counterWindowSeconds` after a defense ("absorb and counter")
//   trade   - our burst and an enemy burst starting within `tradeWindowMs` of each other
//
// The caller's drop call (calls.ts) is strong evidence: one of our bursts with a call nearby needs
// only 2 players instead of `burstMinPlayers`; likewise an enemy burst with a defense mark nearby.
//
// Labels are `auto`; the site lets an analyst override them (labelSource 'manual').

import type { Vec2 } from '@ang/albion'
import type { GameData, Spell } from '@ang/game-data'
import { type Call, callNear } from './calls'
import type { Comp, Role } from './comp'
import { type Cast, dropSpells, type Hit, isDropSpell, type Player, type World } from './world'

export type Side = 'ours' | 'theirs'
export type PhaseKind = 'attack' | 'defense' | 'counter' | 'trade'

/** One player's big-skill use inside a burst. */
export interface MajorAction {
  player: Player
  side: Side
  /** When the skill was cast (CastSpell), or the first effect when the cast was not seen. */
  castT: number
  /** First effect on an opponent (damage or CastHit). Null = missed / no visible effect. */
  effectT: number | null
  spell: string
  cast: Cast | null
  /** Opponent entities hit (object ids). */
  targets: Set<number>
}

export interface Burst {
  side: Side
  start: number
  end: number
  actions: MajorAction[]
}

export interface Phase {
  kind: PhaseKind
  labelSource: 'auto' | 'manual'
  start: number
  end: number
  /** The burst that defines the phase (ours for attack/counter, theirs for defense; both for trade). */
  ours: Burst | null
  theirs: Burst | null
  /** The caller's call matched to our burst, if any. */
  call: Call | null
  /** Drop point(s) set manually (corrections); several = split drop. */
  references: Vec2[] | null
  /**
   * 1 = a fresh drop; 2, 3… = our next wave shortly after the previous one (re-drop after
   * Assassin Hood / Royal Jacket resets). Null for enemy-only phases.
   */
  wave: number | null
}

export interface Engagement {
  index: number
  start: number
  end: number
  /** Opponent guilds involved. */
  opponents: string[]
  phases: Phase[]
}

export function findEngagements(world: World, gd: GameData, comp: Comp, calls: Call[] = []): Engagement[] {
  const d = comp.detection
  const hostile = world.hits.filter((h) => isPlayerVsPlayer(h) && h.change < 0)
  const windows: { start: number; end: number; hits: Hit[] }[] = []
  for (const h of hostile) {
    const last = windows.at(-1)
    if (last && h.t - last.end <= d.engagementGapSeconds * 1000) {
      last.end = h.t
      last.hits.push(h)
    } else windows.push({ start: h.t, end: h.t, hits: [h] })
  }

  const actions = majorActions(world, gd, comp)
  return windows.map((w, index) => {
    const inside = actions.filter((a) => a.castT >= w.start - 5000 && a.castT <= w.end + 1000)
    const ours = bursts(
      inside.filter((a) => a.side === 'ours'),
      comp,
      calls,
    )
    const theirs = bursts(
      inside.filter((a) => a.side === 'theirs'),
      comp,
      calls,
    )
    const opponents = new Set<string>()
    for (const h of w.hits) {
      for (const e of [h.causerEntity, h.targetEntity]) {
        if (e?.kind === 'player' && !e.player.friendly) opponents.add(e.player.guild || '(sem guilda)')
      }
    }
    return { index: index + 1, start: w.start, end: w.end, opponents: [...opponents], phases: classify(ours, theirs, comp) }
  })
}

function isPlayerVsPlayer(h: Hit): boolean {
  return (
    h.causerEntity?.kind === 'player' &&
    h.targetEntity?.kind === 'player' &&
    h.causerEntity.player.friendly !== h.targetEntity.player.friendly
  )
}

/**
 * Big-skill uses of every player: the drop skill of their role, or (no role / enemies) the E and
 * chest skills of their loadout. Each use is linked to its first effect on an opponent.
 */
export function majorActions(world: World, gd: GameData, comp: Comp): MajorAction[] {
  const effectWindow = comp.detection.effectWindowMs
  const out: MajorAction[] = []
  const effectsByCaster = new Map<string, Effect[]>()

  const addEffect = (caster: Player, effect: Effect) => {
    const list = effectsByCaster.get(caster.name) ?? []
    list.push(effect)
    effectsByCaster.set(caster.name, list)
  }
  for (const h of world.hits) {
    if (h.change >= 0 || h.causerEntity?.kind !== 'player' || !isOpponent(h.causerEntity.player, h.targetEntity)) continue
    addEffect(h.causerEntity.player, { t: h.t, spell: h.spellInfo, seq: null, target: h.target })
  }
  for (const c of world.casts) {
    if (c.kind !== 'hit' || c.casterEntity?.kind !== 'player' || !c.spellInfo || !isOpponent(c.casterEntity.player, c.targetEntity))
      continue
    addEffect(c.casterEntity.player, { t: c.t, spell: c.spellInfo, seq: c.seq, target: c.targetObject ?? -1 })
  }

  for (const p of world.players.values()) {
    // Bursts are built from offensive big skills: the attack role's drop skill, otherwise the E.
    const drop = dropSpells(p, p.attackRole ?? DEFAULT_MAJOR, gd)
    const side: Side = p.friendly ? 'ours' : 'theirs'
    const effects = (effectsByCaster.get(p.name) ?? []).filter((e) => isDropSpell(e.spell, drop))
    const used = new Set<Effect>()

    for (const c of world.spellsByPlayer.get(p.name) ?? []) {
      if (!c.spellInfo || !isDropSpell(c.spellInfo, drop)) continue
      const linked = effects.filter((e) => !used.has(e) && e.t >= c.t - 50 && e.t <= c.t + effectWindow && sameCast(e, c))
      for (const e of linked) used.add(e)
      out.push({
        player: p,
        side,
        castT: c.t,
        effectT: linked.length ? Math.min(...linked.map((e) => e.t)) : null,
        spell: c.spellInfo.name,
        cast: c,
        targets: new Set(linked.map((e) => e.target)),
      })
    }
    // Effects whose cast nobody saw (caster off screen when casting): group them into one action each.
    const orphans = effects.filter((e) => !used.has(e)).sort((a, b) => a.t - b.t)
    let group: typeof orphans = []
    const flush = () => {
      if (!group.length) return
      const first = group[0] as Effect
      out.push({
        player: p,
        side,
        castT: first.t,
        effectT: first.t,
        spell: first.spell.name,
        cast: null,
        targets: new Set(group.map((e) => e.target)),
      })
      group = []
    }
    for (const e of orphans) {
      if (group.length && e.t - (group[0] as Effect).t > effectWindow) flush()
      group.push(e)
    }
    flush()
  }
  return out.sort((a, b) => a.castT - b.castT)
}

function isOpponent(p: Player, target: Hit['targetEntity']): boolean {
  return target?.kind === 'player' && target.player.friendly !== p.friendly
}

interface Effect {
  t: number
  spell: Spell
  seq: number | null
  target: number
}

const DEFAULT_MAJOR: Pick<Role, 'drop'> = { drop: { slots: ['E'], spells: [], any: false } }

/** An effect belongs to a cast when the seq matches, or (no seq) the spell family matches. */
function sameCast(effect: Effect, cast: Cast): boolean {
  if (effect.seq != null && effect.seq > 0 && cast.seq != null && cast.seq > 0) return effect.seq === cast.seq
  const name = cast.spellInfo?.name ?? ''
  return effect.spell.name === name || effect.spell.name.startsWith(`${name}_`)
}

/** With a caller's call nearby, this many players are enough for our burst. */
const MIN_PLAYERS_WITH_CALL = 2

function bursts(actions: MajorAction[], comp: Comp, calls: Call[] = []): Burst[] {
  const window = comp.detection.burstWindowSeconds * 1000
  const landed = actions.filter((a) => a.effectT != null)
  const groups: MajorAction[][] = []
  for (const a of landed) {
    const last = groups.at(-1)
    // Chained by gaps, but a burst never spans more than twice the window from its first cast:
    // a steady stream of skills over a long brawl must not become one endless "drop".
    if (last && a.castT - (last.at(-1) as MajorAction).castT <= window && a.castT - (last[0] as MajorAction).castT <= 2 * window)
      last.push(a)
    else groups.push([a])
  }
  return groups
    .filter((g) => {
      const players = new Set(g.map((a) => a.player.name)).size
      if (players >= comp.detection.burstMinPlayers) return true
      // our drops are confirmed by attack calls, enemy engages by defense marks
      const kind = g[0]?.side === 'theirs' ? 'defense' : 'attack'
      const relevant = calls.filter((c) => c.kind === kind)
      return players >= MIN_PLAYERS_WITH_CALL && callNear(relevant, Math.min(...g.map((a) => a.castT))) !== null
    })
    .map((g) => {
      const start = Math.min(...g.map((a) => a.castT))
      const end = Math.max(...g.map((a) => a.effectT ?? a.castT))
      // Misses inside the burst window belong to it too ("used and missed").
      const misses = actions.filter((a) => a.effectT == null && a.castT >= start - window && a.castT <= end)
      return { side: g[0]?.side ?? 'ours', start, end, actions: [...g, ...misses].sort((a, b) => a.castT - b.castT) }
    })
}

function classify(ours: Burst[], theirs: Burst[], comp: Comp): Phase[] {
  const d = comp.detection
  const phases: Phase[] = []
  const tradedTheirs = new Set<Burst>()
  for (const o of ours) {
    const trade = theirs.find((e) => Math.abs(e.start - o.start) <= d.tradeWindowMs)
    if (trade) {
      tradedTheirs.add(trade)
      phases.push(phase('trade', o, trade))
      continue
    }
    const before = theirs.find((e) => e.start < o.start && o.start - e.start <= d.counterWindowSeconds * 1000)
    phases.push(phase(before ? 'counter' : 'attack', o, null))
  }
  for (const e of theirs) if (!tradedTheirs.has(e)) phases.push(phase('defense', null, e))
  phases.sort((a, b) => a.start - b.start)
  assignWaves(phases, d.waveGapSeconds * 1000)
  return phases
}

/** Waves: our burst within `gapMs` of the end of our previous one continues that drop (re-drop). */
export function assignWaves(phases: Phase[], gapMs: number): void {
  let previous: Burst | null = null
  let wave = 0
  for (const p of phases) {
    if (!p.ours) continue
    wave = previous && p.ours.start - previous.end <= gapMs ? wave + 1 : 1
    p.wave = wave
    previous = p.ours
  }
}

function phase(kind: PhaseKind, ours: Burst | null, theirs: Burst | null): Phase {
  const bursts = [ours, theirs].filter((b): b is Burst => b !== null)
  return {
    kind,
    labelSource: 'auto',
    start: Math.min(...bursts.map((b) => b.start)),
    end: Math.max(...bursts.map((b) => b.end)),
    ours,
    theirs,
    call: null,
    references: null,
    wave: null,
  }
}
