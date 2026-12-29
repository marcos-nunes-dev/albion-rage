// When the enemy's crowd control kept a player from casting: stunned, silenced or turned into a critter (the drop and
// defense verdicts, the player's "Sob CC"). Roots and
// slows do not stop a skill, and knock-backs are short (and judged by the cast they cut: cutCast). A cleanse on the
// player (CLEANSE_EFFECT: the game puts it only when there was something to take off) ends it early, and so does a
// skill the player cast meanwhile: nobody casts while stunned or silenced, so their own cast proves the CC was over
// (cleansed, resisted, shortened by tenacity) even when nothing else showed it.

import type { GameData, Spell } from '@ang/game-data'
import { cleansedSomething } from './cleanse'
import { deadSpans } from './presence'
import { between, firstAt, inFamily } from './util'
import { type Cast, type CcShown, isPlayerCast, type Player, type World } from './world'

/** Skills that make the enemies they hold invulnerable (root spell names): the Great Arcane's Time Freeze. */
export const FREEZES_ENEMIES = ['TIME_FREEZE']
/** A skill that freezes its targets (FREEZES_ENEMIES): its "stun" leaves them invulnerable, no danger to answer. */
export const freezesEnemies = (spell: string): boolean => FREEZES_ENEMIES.some((f) => inFamily(spell, f))

/**
 * The word for a player held by a CC, one for every surface (the verdicts, a death's sequence, the Brawl): by its kind,
 * and 'freeze' for a skill that freezes (FREEZES_ENEMIES: a stun in the game data, but a stasis: no acting, immune, no
 * cleanse; albion-expert, 2026-12-24 audit A-24-6).
 */
export const CC_WORDS: Readonly<Record<string, string>> = {
  freeze: 'congelado',
  stun: 'atordoado',
  root: 'enraizado',
  silence: 'silenciado',
  polymorph: 'transformado em bicho',
  knockback: 'empurrado',
  pull: 'puxado',
  forcedmovement: 'deslocado',
  slow: 'lento',
  fear: 'com medo',
  knockdown: 'derrubado',
}

/** A CC's kind as the surfaces tell it apart: a freezing skill is 'freeze', whatever kind the game data gives it. */
export function ccKindOf(spell: string, kind: string): string {
  return freezesEnemies(spell) ? 'freeze' : kind
}

/** "congelado", "atordoado", "enraizado"…: the word for a player held by this skill's CC (CC_WORDS); 'sob CC' when unknown. */
export function ccWord(spell: string, kind: string): string {
  return CC_WORDS[ccKindOf(spell, kind)] ?? 'sob CC'
}

/** The game's CC that stops casting (spells.xml; fear and sleep do not show up in its data). */
const NO_CAST_CC = new Set(['stun', 'silence', 'polymorph'])
/**
 * The CC that stops a skill that moves its caster (a dash, a jump, a blink: spellReach().dash): a root too, the
 * engine's rule, no spells.xml flag (albion-expert, 2026-12-24 audit A-24-8: a rooted healer read "não usou" Holy Fall).
 */
const NO_MOVE_CC = new Set([...NO_CAST_CC, 'root'])
/**
 * The CC that keeps a player from getting on their mount: a stun, a polymorph. A silence or a root does not (mounting is
 * no spell: CASTABLE_UNDER_CC); damage breaks the 3 s of getting on, read apart (retreats.ts).
 */
export const NO_MOUNT_CC: ReadonlySet<string> = new Set(['stun', 'polymorph'])
/**
 * The game's CC that holds its targets in place (they cannot walk off): what a chain of CC is made of. A pull or a
 * knockback holds them for its airtime. Silence, fear and disarm leave them walking (a polymorph's critter is slow:
 * counted, provisionally). A different question from NO_CAST_CC (who could not cast).
 */
export const HOLDS_POSITION_CC: ReadonlySet<string> = new Set([
  'stun',
  'root',
  'pull',
  'forcedmovement',
  'knockback',
  'knockup',
  'polymorph',
  'sleep',
])
/**
 * The CC a hit of `spell` puts on a player: its longest variant (spellEffects lists the players' only, game-data
 * player-cc.json; a skill's CC again under its effect counts once), of the kinds `of` (every kind when not given).
 * Each reader asks its own question through `of` (NO_CAST_CC, HOLDS_POSITION_CC…); the duration is this one.
 */
export function ccOfHit(gd: GameData, spell: string, of?: ReadonlySet<string>): { kind: string; ms: number } | null {
  let out: { kind: string; ms: number } | null = null
  for (const [kind, seconds] of gd.spellEffects(spell).cc) {
    const ms = seconds ? seconds * 1000 : CHANNEL_HOLD[spell]?.kind === kind ? CHANNEL_HOLD[spell].ms : 0
    if ((!of || of.has(kind)) && (!out || ms > out.ms)) out = { kind, ms }
  }
  return out
}

/**
 * Where a skill's CC is in the game data: the skill's own, else the first it sets off that has one (a Mace's leap has its
 * stun on MACELEAP_EFFECT only). One reading for "this skill holds/stops" (the drop's CC hold, who could stop an engage).
 */
export function ccSource(gd: GameData, spell: string): string | null {
  if (gd.spellEffects(spell).cc.length) return spell
  return gd.spellChildren(spell).find((child) => gd.spellEffects(child).cc.length > 0) ?? null
}

/**
 * How long a CC of `ms` that hit `hit.targetEntity` at `hit.t` really held them, one rule for excusing ours and crediting
 * our CC holder (albion-expert, 2026-12-21):
 * - a CC put by standing in an area (removeonleave: a Sacred Ground's silence) ends with the area: its seconds since the
 *   holder's cast (unseen: its full seconds); leaving it earlier is not seen, so this is the most it can be;
 * - a cleanse on them ends it;
 * - a CC that stops casting (NO_CAST_CC, a channel dragging them) ends at the player's own skill (consumables and
 *   mounting excepted), a press landing with the hit (OWN_CAST_SLACK_MS) proving nothing; a rooted player casts, but
 *   moves only when the root is over: a root ends at the game's forced movement of them by their own skill.
 * `own` / `cleanses`: the target's casts and the cleanses on them when the caller has them (else read from the world).
 * Excusing one of ours reads it (controlOf); crediting our CC on them (metrics ccHolds) too. The drop's chain of CC
 * (attack.ts ccHoldOf) keeps the game's seconds: it excuses the next CC of ours, so it takes the generous reading.
 * `sameTick`: a cleanse in the hit's own tick ends it too, the reading of a cleanse owed (evaluate/defense.ts): which of
 * the two the game applied first is unknown, so a CC owed to the cleanser is never one it may have already removed
 * (2026-12-28 audit A-28-2: a stun landing with another's cleanse read as held 1 s more). Excusing keeps it off.
 */
export function ccEnd(
  world: World | null,
  gd: GameData,
  hit: Cast,
  ms: number,
  kind: string,
  own?: readonly Cast[],
  cleanses?: readonly Cast[],
  sameTick = false,
): number {
  let end = hit.t + ms
  const after = hit.t + (sameTick ? 0 : 1)
  const name = hit.targetEntity?.kind === 'player' ? hit.targetEntity.player.name : null
  const spell = hit.spellInfo?.name
  if (spell) {
    const zones = gd.spellEffects(spell).zones
    if (zones.length) {
      const longest = Math.max(...zones.map(([, s]) => s)) * 1000
      // the area opens where its effect first landed from that caster (a hit delay after the cast)
      const first = world
        ? between(world.casts, hit.t - longest, hit.t).find(
            (c) =>
              c.kind === 'hit' &&
              c.spellInfo?.name === spell &&
              c.casterEntity?.kind === 'player' &&
              hit.casterEntity?.kind === 'player' &&
              c.casterEntity.player.name === hit.casterEntity.player.name,
          )
        : undefined
      const cast = world
        ? between(world.casts, hit.t - longest, hit.t)
            .filter(
              (c) =>
                c.kind === 'spell' &&
                c.casterEntity?.kind === 'player' &&
                hit.casterEntity?.kind === 'player' &&
                c.casterEntity.player.name === hit.casterEntity.player.name &&
                zones.some(([holder]) => c.spellInfo?.name === holder),
            )
            .at(-1)
        : undefined
      const seconds = cast ? (zones.find(([holder]) => holder === cast.spellInfo?.name)?.[1] ?? 0) * 1000 : longest
      end = Math.min(end, (first?.t ?? hit.t) + seconds)
    }
  }
  if (!name) return end
  const clean =
    cleanses ??
    (world
      ? between(world.casts, after, end).filter(
          (c) =>
            c.kind === 'hit' &&
            c.targetEntity?.kind === 'player' &&
            c.targetEntity.player.name === name &&
            c.spellInfo != null &&
            cleansedSomething(c.spellInfo.name),
        )
      : [])
  const next = clean[firstAt(clean, after)]
  if (next && next.t < end) end = next.t
  // a root ends when the player moved themselves (the engine refuses a dash or a leap rooted): the game's forced movement
  // of them by their own skill (a dash, a charge, a cleansing dash), the same proof as a cast under a stun. Never
  // spellReach's dash (a Geyser's 11 m is its cast range, no move) nor the movement's planned end; a blink sends no
  // movement, so it proves nothing (2026-12-28 review of A-28-6: a root read 2,56 s on a player who dashed 0,9 s in)
  if (kind === 'root') {
    const moved = world
      ? between(world.pushes ?? [], hit.t + OWN_CAST_SLACK_MS, end).find(
          (x) =>
            x.movedEntity?.kind === 'player' &&
            x.movedEntity.player.name === name &&
            x.casterEntity?.kind === 'player' &&
            x.casterEntity.player.name === name,
        )
      : undefined
    if (moved && moved.t < end) end = moved.t
    return end
  }
  if (!NO_CAST_CC.has(kind) && !(spell && CHANNEL_HOLD[spell])) return end
  const acts = (own ?? world?.spellsByPlayer?.get(name) ?? []).filter(acting)
  const acted = acts[firstAt(acts, hit.t + OWN_CAST_SLACK_MS)]
  if (acted && acted.t < end) end = acted.t
  return end
}

/** A cast that proves its caster free of a stun or silence: a skill of theirs (consumables and mounting excepted). */
const acting = (c: Cast) => isPlayerCast(c) && !CASTABLE_UNDER_CC.test(c.spellInfo?.name ?? '')

/**
 * A channel that keeps dragging its targets, whose CC the game data lists as 0 s (its pull is pulse by pulse): held
 * for the channel. The Juggernaut's Earth Tornado pulls every 0.3 s for 2.4 s (albion-expert, 2026-12-19: our players
 * caught in it read "não usou · dava para chegar", and a clap landing in it was no chain).
 */
const CHANNEL_HOLD: Record<string, { kind: string; ms: number }> = {
  MOUNTSPELL_JUGGERNAUT_EARTH_TORNADO: { kind: 'pull', ms: 2400 },
  MOUNTSPELL_JUGGERNAUT_EARTH_TORNADO_EFFECT: { kind: 'pull', ms: 2400 },
}

/**
 * How far back a CC that stops casting can still hold someone: the longest the game data has (a Behemoth's barrel
 * silences 6.7 s; a fixed 6 s read a player silenced 6.0-6.7 s before the window as free, 2026-12-19 review), and some
 * slack. 6 s when the data lacks it.
 */
const lookBackMs = (gd: GameData) => (gd.longestPlayerCc(NO_CAST_CC) || 6) * 1000 + 500

export interface Control {
  t: number
  end: number
  /** The CC's spell (ARCANEORB2_EFFECT) and its kind (silence). */
  spell: string
  kind: string
  by: string
}

/**
 * The enemy's CCs that kept `p` from casting at some time in [from, to], each cut short by a cleanse on them.
 * `movement`: the skill asked moves its caster, so a root holds them too (NO_MOVE_CC).
 */
export function controlOn(
  world: World,
  p: Player,
  from: number,
  to: number,
  gd: GameData,
  movement: boolean | ReadonlySet<string> = false,
): Control[] {
  const onP = (c: Cast) => c.kind === 'hit' && c.targetEntity?.kind === 'player' && c.targetEntity.player.name === p.name
  return controlOf(
    between(world.casts, from - lookBackMs(gd), to).filter(onP),
    p,
    gd,
    world.spellsByPlayer?.get(p.name),
    world,
    movement,
  ).filter((c) => c.end >= from && c.t <= to)
}

/**
 * The same from the casts that hit `p` (in time order): the player's page reads its "Sob CC", idle skills and "Morreu
 * sob CC" from it (breakdown.ts), the verdicts from controlOn.
 */
export function controlOf(
  onP: readonly Cast[],
  p: Player,
  gd: GameData,
  own: readonly Cast[] = [],
  world: World | null = null,
  movement: boolean | ReadonlySet<string> = false,
): Control[] {
  const stops = typeof movement === 'object' ? movement : movement ? NO_MOVE_CC : NO_CAST_CC
  const cleanses = onP.filter((c) => c.kind === 'hit' && c.spellInfo != null && cleansedSomething(c.spellInfo.name))
  // the player's own skills end it (2026-12-20 audit: a player read frozen for 2,5 s cast a skill 0,8 s into it): ccEnd
  const out: Control[] = []
  for (const c of onP) {
    if (c.kind !== 'hit' || !c.spellInfo || c.casterEntity?.kind !== 'player' || c.casterEntity.player.friendly === p.friendly) continue
    // (being dragged by a channel stops a cast too: CHANNEL_HOLD)
    const cc = ccOfHit(gd, c.spellInfo.name, CHANNEL_HOLD[c.spellInfo.name] ? HOLDS_POSITION_CC : stops)
    if (!cc) continue
    const { kind } = cc
    const end = ccEnd(world, gd, c, cc.ms, kind, own, cleanses)
    out.push({ t: c.t, end, spell: c.spellInfo.name, kind, by: c.casterEntity.player.name })
  }
  // the CC the game only showed on them (a conditional one no hit tells: ccShownOn), held to its possible end: it
  // excuses them (the generous reading), cut by a cleanse or their own skill like a hit's
  if (world)
    for (const s of ccShownOn(world).get(p.name) ?? []) {
      if (!s.by || s.by.friendly === p.friendly) continue
      const cc = ccOfHit(gd, s.spell.name, stops)
      if (!cc) continue
      const end = ccEnd(world, gd, shownAsHit(s), s.possible - s.t, cc.kind, own, cleanses)
      out.push({ t: s.t, end, spell: s.spell.name, kind: cc.kind, by: s.by.name })
    }
  return out.sort((a, b) => a.t - b.t)
}

/**
 * How long in [from, to] the enemy's CC held `p` in place (HOLDS_POSITION_CC: a root, a stun, a freeze, a pull…): time
 * they could not walk nor dash toward a drop (albion-expert, 2026-12-24: "dava para chegar" counted the walk of a
 * player frozen through it).
 */
export function heldInPlaceMs(world: World, p: Player, from: number, to: number, gd: GameData): number {
  if (!(to > from)) return 0
  return to - from - freeMs(controlOn(world, p, from, to, gd, HOLDS_POSITION_CC), from, to)
}

/** A CC effect shown on a player, as the hit it stands for (ccEnd reads its time, target, spell and caster). */
export function shownAsHit(s: CcShown): Cast {
  return {
    kind: 'hit',
    t: s.t,
    spellInfo: s.spell,
    targetEntity: { kind: 'player', player: s.target },
    casterEntity: s.by ? { kind: 'player', player: s.by } : null,
  } as unknown as Cast
}

/** The CC effects shown (world.ccShown), by target name: built once per world. */
const shownByTarget = new WeakMap<World, Map<string, CcShown[]>>()
export function ccShownOn(world: World): Map<string, CcShown[]> {
  let map = shownByTarget.get(world)
  if (!map) {
    map = new Map()
    for (const s of world.ccShown ?? []) {
      const list = map.get(s.target.name) ?? []
      list.push(s)
      map.set(s.target.name, list)
    }
    shownByTarget.set(world, map)
  }
  return map
}

/** Consumables and mounting: not skills a CC stops (a potion is drunk under a stun's end, food anytime). */
const CASTABLE_UNDER_CC = /^(POTION|MEAL|FOOD|MOUNT|UNIQUE_MOUNT)/
/** A player's cast this soon after a CC's hit may have been pressed before it landed (events of one tick): not proof. */
const OWN_CAST_SLACK_MS = 250

/** A knocked-down player stays down at most this long (picked up or dead by then). */
const DOWN_MAX_MS = 15_000

/** A channel ending this long after its cast is none: that end is another channel's (or one never seen started). */
const CHANNEL_MAX_MS = 12_000
/** Their channel's effect on an ally this soon after the channel ended still is the channel's last tick. */
const CHANNEL_TICK_MS = 300

/** A player's channel of a skill that protects allies (Raio Protetor): from its cast to the game's ChannelingEnded. */
export interface OwnChannel {
  t: number
  end: number
  spell: Spell
  /** The allies (not the channeler) its effect reached while it lasted. */
  reached: ReadonlySet<string>
}

const channelsByWorld = new WeakMap<World, Map<string, OwnChannel[]>>()

/**
 * Each player's channels of a skill that protects allies: a cast followed by the game's ChannelingEnded (or a cancel) of
 * that player before any other skill of theirs (another skill breaks a channel), its effect landing on an ally meanwhile.
 * A channel only on themselves or on enemies (a Meditação, a damage channel) is none: that was a choice not to react
 * (albion-expert, 2026-12-29 audit A-29-1). While one lasts, cutting it for another defensive wastes the one they chose:
 * their other defensives could not act (unableOn `channels`).
 */
export function ownChannels(world: World, p: Player): readonly OwnChannel[] {
  let map = channelsByWorld.get(world)
  if (!map) {
    map = new Map()
    const open = new Map<string, Cast>()
    const spans: { name: string; cast: Cast; end: number }[] = []
    for (const c of world.casts) {
      if (c.casterEntity?.kind !== 'player') continue
      const name = c.casterEntity.player.name
      if (c.kind === 'channelEnd' || c.kind === 'cancel') {
        const cast = open.get(name)
        if (cast && c.t - cast.t <= CHANNEL_MAX_MS) spans.push({ name, cast, end: c.t })
        open.delete(name)
      } else if (isPlayerCast(c) && !(c.spellInfo as Spell).name.includes('#') && !CASTABLE_UNDER_CC.test((c.spellInfo as Spell).name))
        open.set(name, c)
    }
    for (const { name, cast, end } of spans) {
      const spell = cast.spellInfo as Spell
      const caster = cast.casterEntity as { player: Player }
      const reached = new Set<string>()
      for (const h of between(world.casts, cast.t, end + CHANNEL_TICK_MS)) {
        if (h.kind !== 'hit' || h.casterEntity?.kind !== 'player' || h.casterEntity.player.name !== name) continue
        if (h.targetEntity?.kind !== 'player' || h.targetEntity.player.name === name) continue
        if (h.targetEntity.player.friendly !== caster.player.friendly || !h.spellInfo || !inFamily(h.spellInfo.name, spell.name)) continue
        reached.add(h.targetEntity.player.name)
      }
      if (!reached.size) continue
      const list = map.get(name) ?? []
      list.push({ t: cast.t, end, spell, reached })
      map.set(name, list)
    }
    channelsByWorld.set(world, map)
  }
  return map.get(p.name) ?? []
}

/**
 * What kept `p` from acting at some time in [from, to], one source for "could they act in the window" (heldBy): the
 * enemy's CC that stops casting (controlOn), a death until they were back (presence.ts deadSpans, the same dead as
 * "Visto") and a knockdown until they acted again, died or DOWN_MAX_MS passed. 2026-12-18 audit: a CC focused and
 * killed 1,3 s into the drop read "não usou · dava para chegar".
 * `channels`: for one of their defensives, their own channel of another one that protects allies (ownChannels; the
 * skill asked is none of them): kind 'channel' (2026-12-29 audit A-29-1, a cleanse "atrasada 7,88 s" through her shield's
 * channel). Never for the drop: a channel there was a choice.
 */
export function unableOn(
  world: World,
  p: Player,
  from: number,
  to: number,
  gd: GameData,
  movement = false,
  channels?: (spell: Spell) => boolean,
): Control[] {
  const real = world.players.get(p.name) ?? p
  const out = controlOn(world, p, from, to, gd, movement)
  if (channels)
    for (const ch of ownChannels(world, real))
      if (ch.t <= to && ch.end >= from && channels(ch.spell))
        out.push({ t: ch.t, end: ch.end, spell: ch.spell.name, kind: 'channel', by: p.name })
  for (const [t, end] of deadSpans(world, real))
    if (t <= to && end >= from) out.push({ t, end, spell: '', kind: 'death', by: killerOf(world, real, t) })
  // up again at their first skill (not a cast's repeat nor the game's respawn casts: isPlayerCast)
  const casts = (world.spellsByPlayer.get(p.name) ?? []).filter(isPlayerCast)
  const deaths = deadSpans(world, real)
  for (const m of world.marks) {
    if (m.t > to) break
    if (m.type !== 'knockdown' || m.t < from - DOWN_MAX_MS) continue
    if (!((m.victim?.kind === 'player' && m.victim.player.name === p.name) || m.victimName === p.name)) continue
    const acted = casts[firstAt(casts, m.t + 1)]?.t
    const died = deaths.find(([d]) => d >= m.t)?.[0]
    const end = Math.min(m.t + DOWN_MAX_MS, acted ?? Number.POSITIVE_INFINITY, died ?? Number.POSITIVE_INFINITY)
    if (end >= from) out.push({ t: m.t, end, spell: '', kind: 'knockdown', by: m.byName })
  }
  return out.sort((a, b) => a.t - b.t)
}

const killerOf = (world: World, p: Player, t: number) =>
  world.marks.find(
    (m) => m.t === t && m.type === 'death' && (m.victimName === p.name || (m.victim?.kind === 'player' && m.victim.player.name === p.name)),
  )?.byName ?? ''

/** How long, in [from, to], none of `controls` held the player. */
export function freeMs(controls: readonly Control[], from: number, to: number): number {
  const spans = controls.map((c) => [Math.max(from, c.t), Math.min(to, c.end)] as const).filter(([a, b]) => b > a)
  spans.sort((a, b) => a[0] - b[0])
  let held = 0
  let until = from
  for (const [a, b] of spans) {
    if (b <= until) continue
    held += b - Math.max(a, until)
    until = b
  }
  return Math.max(0, to - from - held)
}

/**
 * Could the player act: free this long (FREE_MIN_MS) of what stops acting (unableOn / controlOn), from when it was owed to
 * the window's end, is time enough for a reaction and a cast. One rule for every "could not act for CC" (review
 * 2026-12-25, albion-expert + uma-verdade): a drop's or a defense's window (evaluate/common.ts heldBy, heldWithAllies),
 * a defensive owed late in an engage (evaluate/defense.ts), the death note (the fall from the last high health to the
 * death) and the engage in danger (its start to the fall, or the reactions' window end) in breakdown.ts.
 */
export const FREE_MIN_MS = 1500
/** A gap this short between two CCs is a chain (the next landed as the last let go): no time to act in it, held. */
export const CC_CHAIN_GAP_MS = 500

/**
 * Spans of CC (any order) as the chains they make: one starting under CC_CHAIN_GAP_MS after the last let go joins it (no
 * time to act in the gap). The one reading of a chain: the time to act (freeToActMs), how long an ally stayed held
 * (evaluate/defense.ts cleanseHold), when a player held by a chain could act (defense.ts, a personal defensive).
 */
export function chainSpans(spans: readonly (readonly [number, number])[]): [number, number][] {
  const merged: [number, number][] = []
  for (const [a, b] of [...spans].sort((x, y) => x[0] - y[0])) {
    const last = merged.at(-1)
    if (last && a < last[1] + CC_CHAIN_GAP_MS) last[1] = Math.max(last[1], b)
    else merged.push([a, b])
  }
  return merged
}

/** freeMs with the chained gaps (chainSpans) counted as held: the time they had to act. */
export function freeToActMs(controls: readonly Control[], from: number, to: number): number {
  if (!(to > from)) return 0
  const spans = controls.map((c) => [Math.max(from, c.t), Math.min(to, c.end)] as [number, number]).filter(([a, b]) => b > a)
  return Math.max(
    0,
    chainSpans(spans).reduce((free, [a, b]) => free - (b - a), to - from),
  )
}

/** The one rule: FREE_MIN_MS free to act (freeToActMs) in [from, to]. */
export const couldAct = (controls: readonly Control[], from: number, to: number): boolean => freeToActMs(controls, from, to) >= FREE_MIN_MS

/**
 * The same rule for a stretch shorter than FREE_MIN_MS (a defense's window after the engage: 0.2-0.8 s for a Knight, a
 * Dragon, a Cleric): free all of it is the whole chance, so it asks min(FREE_MIN_MS, its length) (albion-expert,
 * 2026-12-26: the late gate of a defense).
 */
export const couldActIn = (controls: readonly Control[], from: number, to: number): boolean =>
  to > from && couldActAcross(controls, [[from, to]])

/**
 * couldActIn over several stretches together (a cleanser's time while any ally was held: evaluate/common.ts
 * heldWithAllies): free FREE_MIN_MS of them all, or all of them when they add up to less.
 */
export function couldActAcross(controls: readonly Control[], stretches: readonly (readonly [number, number])[]): boolean {
  let free = 0
  let total = 0
  for (const [a, b] of stretches) {
    if (!(b > a)) continue
    free += freeToActMs(controls, a, b)
    total += b - a
  }
  return total > 0 && free >= Math.min(FREE_MIN_MS, total)
}

/** One silence skill's hits on one enemy this close together are one use (the skill and its effect: ARCANEORB2_EFFECT, then its _SILENCE_PLAYERS). */
const SILENCE_SAME_USE_MS = 1500
/** The silence shows on its target (ActiveSpellEffectsUpdate) this soon after the hit. */
const SILENCE_SHOWS_MS = 1000

const silences = (gd: GameData, spell: string) => gd.spellEffects(spell).cc.some(([kind]) => kind === 'silence')

/**
 * The silences that landed on an enemy player, each enemy counted once per use ("Silêncio aplicado"). It took when the
 * game showed a silence on them right after (an immune target, a Soldier Helmet, shows none); a recording from an app
 * that does not send the effects counts the hit. Feed the hits in time order: true for a new silenced enemy.
 */
export function silenceLands(world: World, gd: GameData): (c: Cast, caster: Player, target: Player) => boolean {
  // each target's silences shown, in time order: looked up by binary search (a forged recording with hundreds of
  // thousands of them on one target held the worker on a linear scan per hit: 2026-12-16 review)
  const shown = new Map<string, { t: number }[]>()
  for (const g of world.gains ?? []) {
    if (!silences(gd, g.spell.name)) continue
    const list = shown.get(g.target.name) ?? []
    list.push({ t: g.t })
    shown.set(g.target.name, list)
  }
  for (const list of shown.values()) list.sort((a, b) => a.t - b.t)
  const effects = (world.gains?.length ?? 0) > 0
  const last = new Map<string, number>()
  return (c, caster, target) => {
    if (c.kind !== 'hit' || !c.spellInfo || caster.friendly === target.friendly || !silences(gd, c.spellInfo.name)) return false
    const key = `${caster.name}|${target.name}`
    const before = last.get(key)
    if (before != null && c.t - before <= SILENCE_SAME_USE_MS) return false
    if (effects && !between(shown.get(target.name) ?? [], c.t - 200, c.t + SILENCE_SHOWS_MS).length) return false
    last.set(key, c.t)
    return true
  }
}
