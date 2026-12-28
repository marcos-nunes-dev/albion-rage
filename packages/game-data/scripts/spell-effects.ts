// Extracts what each spell does to its targets from spells.xml: crowd control (type + seconds),
// "pierce" (armor / magic resistance reduction), the targeting class and whether it is aimed
// by direction. Effects referenced through <applyspell spell=…> / <spelleffectarea effect=…>
// are followed (bounded depth) so e.g. IMPULSE_PUNCH inherits IMPULSE_PUNCH_CONDITION.
// Whether a spell helps allies (a buff, shield, immunity, heal, cleanse… on friendly targets) is followed the
// same way: Guard Rune helps through GUARDRUNE_EFFECT, Barbed Roots through its aura's spell.
// Cooldown effects (<resetcooldowns>, short magiccooldownreduction buffs) are read from the spell itself
// only: referenced effects are often conditional (on kill, on hit) and would claim resets that never happened.

import type { CcEffect, CooldownHaste, CooldownReset, PierceEffect, RawSpellEffects, SpellTargeting } from '../src/index'
import { scanTags } from '../src/xml-scan'

const TOP_LEVEL = new Set(['passivespell', 'activespell', 'togglespell'])
const TIMED_CC = new Set(['stun', 'root', 'silence', 'fear', 'sleep', 'disarm'])
const MOVEMENT_CC = new Set(['knockback', 'pull', 'forcedmovement'])
const PIERCE_STATS = new Set(['physicalarmor', 'magicresistance'])
const ENEMY_TARGETS = new Set(['enemy', 'enemyplayers', 'enemymobs', 'enemyunmounted', 'all', 'allplayers', 'allunmounted', undefined])
const MAX_DEPTH = 3
/** Friendly player targets (friendall, friendother, friendotherplayers, ally, a knocked-down ally…), not mobs. */
const isAllyTarget = (target: string | undefined) =>
  !!target && !target.endsWith('mobs') && (target.startsWith('friend') || target === 'ally' || target === 'knockeddownfriendplayer')
/** Targets that take allies among others (an area on everyone: Locus's void). */
const isAnyoneTarget = (target: string | undefined) => target === 'all' || target === 'allplayers' || target === 'allunmounted'
/** The targets of a spell put on someone, inside it: whoever got it (self, the target, the channel's target). */
const RECIPIENT_TARGETS = new Set(['self', 'target', 'channeltarget', 'storedtarget'])
/** Effects removed that were bad for whoever had them: a cleanse (removing buffs is a purge). */
const BAD_EFFECTS = new Set(['crowdcontrol', 'debuff', 'damage', 'forcedmovement'])
/** Effects that help whoever gets them (on a friendly target): buffs, shields, immunities, heals, cleanses. */
const HELP_TAGS = new Set([
  'buff',
  'buffovertime',
  'damageshield',
  'absorbdamage',
  'cceffectimmunity',
  'spellimmunity',
  'invincibility',
  'invisibility',
  'directattributechange',
  'attributechangeovertime',
  'removeactiveeffects',
  'reflectdamageactive',
])
/** Game slot names of <resetcooldowns> -> loadout slot names (transformation slots are ignored). */
const RESET_SLOTS: Record<string, string> = {
  mainhand1: 'Q',
  mainhand2: 'W',
  offhandormainhand3: 'E',
  armor: 'armor',
  head: 'head',
  shoes: 'shoes',
  potion: 'potion',
  all: 'all',
}
/** Longer buffs (food, passives) are already inside the generic cooldown-reduction margin. */
const MAX_HASTE_SECONDS = 60

interface Parsed {
  target: string
  /** The game's category of the spell (crowdcontrol, debuff, damage, instant…): what a cleanse removes is by it. */
  category: string
  cc: CcEffect[]
  pierce: PierceEffect[]
  refs: Set<string>
  directional: boolean
  reset: CooldownReset[]
  haste: CooldownHaste[]
  /** Effects it keeps on those inside an area or aura of it while that lasts (removeonleave), with its seconds. */
  zones: [effect: string, seconds: number][]
  /** Duration of the channel (effectinterval × effectcount), for buffs linked to it. */
  channel: number
  /** A helping effect on friendly targets in the spell itself (see HELP_TAGS). */
  helps: boolean
  /** A helping effect on whoever gets the spell (self, the target…): helps an ally it is put on. */
  helpsRecipient: boolean
  /**
   * Spells it puts on allies, followed only for helping them (not for CC): applied or areas on friendly
   * targets, its auras, a dash's end effect (Hallowfall's landing). One applied on its user is not followed
   * (a cleanse potion applies CLEANSE on its drinker only).
   */
  allyRefs: Set<string>
  /**
   * Spells its auras and a dash's end effect put on those around: allies or enemies alike, so they help only
   * when their own effects aim at allies (Hallowfall's landing heals allies; a hammer's leap stuns enemies).
   */
  aroundRefs: Set<string>
  /** The game's own assessment of the spell: positive = good for whoever gets it. */
  positive: boolean
}

export function buildSpellEffects(xml: string): Record<string, RawSpellEffects> {
  return effectsOf(parseSpells(xml, false))
}

/**
 * The CC each spell puts on a player, where it differs from spellEffects' (outside the game data version, like
 * form-cc.json): spells.xml gives a spell's CC on players and on mobs side by side (<IfTargetType type="mob"/>: an
 * Arcane Orb's silence is 1,68 s on players and 3,36 s on mobs, a Sacred Ground's 5 s and 3 s), and spellEffects
 * lists both. Read without the mob-only ones, and without the CC a hit puts only under a condition the hit does not
 * tell (forHit): a Bastion beam's stun lands at its 3rd stack (4,240 beam hits, 31 stuns in a week of fights), a
 * Battle Spider's 6 s cocoon only on battle mount riders. The game sends the conditional effect, when it lands, as
 * its own hit (MOUNTSPELL_BASTION_BEAM_MAXSTACK), which keeps its CC.
 */
export function buildPlayerCc(xml: string): Record<string, CcEffect[]> {
  const all = parseSpells(xml, false)
  const players = parseSpells(xml, true)
  const out: Record<string, CcEffect[]> = {}
  for (const name of players.keys()) {
    const cc = resolve(name, players, 0, new Set()).cc
    if (JSON.stringify(cc) !== JSON.stringify(resolve(name, all, 0, new Set()).cc)) out[name] = cc
  }
  return out
}

/**
 * Each top-level spell's own effects; `playersOnly`: the CC and the spells a hit surely puts on an enemy player
 * (forHit), without the ones put only on mobs or only under a condition the hit does not tell.
 */
function parseSpells(xml: string, playersOnly: boolean): Map<string, Parsed> {
  const parsed = new Map<string, Parsed>()
  let depth = 0
  let current: Parsed | null = null
  // playersOnly: each open effect tag, what it added (a CC, a spell applied or put in an area) and the conditions
  // under it; undone when it closes unless they always hold on an enemy player
  const frames: Frame[] = []

  for (const tag of scanTags(xml)) {
    if (tag.type === 'close') {
      const frame = frames[frames.length - 1]
      if (frame && frame.depth === depth) {
        frames.pop()
        if (frame.conds.at(-1) !== frame.root) frame.conds.pop()
        else if (current && forHit(frame.root) !== 'always') {
          for (const cc of frame.cc) current.cc.splice(current.cc.indexOf(cc), 1)
          for (const ref of frame.refs) current.refs.delete(ref)
        } else {
          // kept: what it added goes with the effect tag it is in (undone if that one's condition fails)
          frames.at(-1)?.cc.push(...frame.cc)
          frames.at(-1)?.refs.push(...frame.refs)
        }
      }
      if (depth === 2 && current && TOP_LEVEL.has(tag.name)) current = null
      depth--
      continue
    }
    depth++
    const a = tag.attrs
    if (playersOnly && current && depth >= 3) {
      const frame = frames[frames.length - 1]
      const node = frame?.conds.at(-1)
      if (frame && node && (CONDITION_GROUPS.has(tag.name) || tag.name.startsWith('If'))) {
        if (CONDITION_GROUPS.has(tag.name)) {
          const group: Condition = { kind: tag.name as 'and' | 'or' | 'not', items: [] }
          node.items.push(group)
          // closed with its tag (a frame of its own depth that only pops the group)
          frames.push({ depth, cc: [], refs: [], root: frame.root, conds: [...frame.conds, group] })
        } else node.items.push(leafForHit(tag.name, a))
        continue
      }
      const root: Condition = { kind: 'and', items: [] }
      frames.push({ depth, cc: [], refs: [], root, conds: [root] })
    }
    if (depth === 2) {
      current = null
      if (TOP_LEVEL.has(tag.name) && a.uniquename) {
        current = {
          target: a.target ?? '',
          category: a.category ?? '',
          cc: [],
          pierce: [],
          refs: new Set(),
          directional: false,
          reset: [],
          haste: [],
          zones: [],
          channel: 0,
          helps: false,
          helpsRecipient: false,
          allyRefs: new Set(),
          aroundRefs: new Set(),
          positive: a.assessment === 'positive',
        }
        if (!parsed.has(a.uniquename)) parsed.set(a.uniquename, current)
      }
      continue
    }
    if (!current) continue

    const frame = frames[frames.length - 1]
    if (TIMED_CC.has(tag.name) && ENEMY_TARGETS.has(a.target)) {
      const cc: CcEffect = [tag.name, Number(a.time ?? 0)]
      current.cc.push(cc)
      frame?.cc.push(cc)
    } else if (MOVEMENT_CC.has(tag.name) && ENEMY_TARGETS.has(a.target)) {
      const distance = Number(a.distance ?? 0)
      const speed = Number(a.movespeed ?? 0)
      const cc: CcEffect = [tag.name, speed > 0 ? round(distance / speed) : Number(a.time ?? 0)]
      current.cc.push(cc)
      frame?.cc.push(cc)
    } else if ((tag.name === 'buff' || tag.name === 'buffovertime') && PIERCE_STATS.has(a.type ?? '') && Number(a.value) < 0) {
      if (ENEMY_TARGETS.has(a.target)) current.pierce.push([a.type as PierceEffect[0], Number(a.value), Number(a.time ?? 0)])
    }

    if (tag.name === 'channelingspell') current.channel = round(Number(a.effectinterval ?? 0) * Number(a.effectcount ?? 0))
    if (tag.name === 'resetcooldowns' && !a.target?.startsWith('enemy')) {
      const slot = RESET_SLOTS[a.slot ?? 'all']
      if (slot) current.reset.push([slot, Number(a.amount ?? 1), a.relative === 'true'])
    }
    if (tag.name === 'buffovertime' && a.type === 'magiccooldownreduction' && Number(a.value) > 0) {
      const seconds = a.linktochanneling === 'true' && current.channel > 0 ? current.channel : Number(a.time ?? 0)
      const who = a.target === 'self' ? 'self' : a.target?.startsWith('friend') ? 'ally' : null
      if (who && seconds > 0 && seconds <= MAX_HASTE_SECONDS) current.haste.push([Number(a.value), seconds, who])
    }
    // a debuff that slows the cooldowns of the enemies it reaches (the Dragon hood's Flare: -66% for 5 s)
    if (tag.name === 'buffovertime' && a.type === 'magiccooldownratemodifier' && Number(a.value) < 0 && a.target?.startsWith('enemy')) {
      const seconds = Number(a.time ?? 0)
      if (seconds > 0 && seconds <= MAX_HASTE_SECONDS) current.haste.push([Number(a.value), seconds, 'enemy'])
    }
    // an effect that lasts only while its holder stands in this spell's area or aura, and only as long as that lasts
    const zoned = tag.name === 'aura' ? a.spell : tag.name === 'spelleffectarea' ? a.effect : undefined
    if (zoned && a.removeonleave === 'true' && Number(a.time ?? 0) > 0) current.zones.push([zoned, Number(a.time)])

    // a heal or buff on allies (health changes up, buffs and shields of any sign but the enemy's pierce)
    if (HELP_TAGS.has(tag.name)) {
      const change = Number(a.change ?? a.value ?? 1)
      const healthOrStat = tag.name === 'directattributechange' || tag.name === 'attributechangeovertime' || tag.name.startsWith('buff')
      const good = (!healthOrStat || change > 0) && (tag.name !== 'removeactiveeffects' || BAD_EFFECTS.has(a.category ?? ''))
      // 'all' alone is not an ally: an area on everyone helps only through what it puts on friends
      if (good && isAllyTarget(a.target)) current.helps = true
      if (good && RECIPIENT_TARGETS.has(a.target ?? '')) current.helpsRecipient = true
    }
    // (a ref already there from another tag stays when this one is undone)
    const addRef = (ref: string) => {
      if (!current?.refs.has(ref)) frame?.refs.push(ref)
      current?.refs.add(ref)
    }
    if (a.spell && tag.name === 'applyspell') addRef(a.spell)
    const onAllies = isAllyTarget(a.target) || isAnyoneTarget(a.target)
    if (a.spell && (tag.name === 'applyspell' || tag.name === 'pulsingspell') && onAllies) current.allyRefs.add(a.spell)
    if (a.effect && tag.name === 'spelleffectarea' && onAllies) current.allyRefs.add(a.effect)
    if (a.spell && tag.name === 'aura') current.aroundRefs.add(a.spell)
    if (a.endeffect) current.aroundRefs.add(a.endeffect)
    if (a.effect && (tag.name === 'spelleffectarea' || tag.name === 'spelleffect')) addRef(a.effect)
    if (tag.name === 'spelleffectarea' && (a.rotation === 'castdirection' || a.position === 'atcaster')) current.directional = true
  }
  return parsed
}

/** The conditions under an effect tag: `and` of its own items, `or`, `not` and the game's If… tests. */
interface Condition {
  kind: 'and' | 'or' | 'not'
  items: (Condition | Truth)[]
}
type Truth = 'always' | 'never' | 'maybe'
interface Frame {
  depth: number
  cc: CcEffect[]
  refs: string[]
  root: Condition
  /** The open condition groups, the innermost last (a group's own frame only pops it). */
  conds: Condition[]
}
const CONDITION_GROUPS = new Set(['and', 'or', 'not'])

/**
 * A game test (If…) on a hit of an enemy player: true for any of them, for none, or depending on what the hit does
 * not tell (stacks, charges, health, what the target wears or has on, range, chance). Tests on the target's class:
 * a player (always), a mob or a group/guild/alliance member or the caster (never: the enemy is none of those).
 */
function leafForHit(name: string, a: Record<string, string>): Truth {
  if (name === 'IfTargetType') return a.type === 'player' || a.type === 'enemy' ? 'always' : 'never'
  if (name.startsWith('IfTargetMob') || name === 'IfTotalNumberOfTargetsOnThreatList') return 'never'
  return 'maybe'
}

function forHit(c: Condition | Truth): Truth {
  if (typeof c === 'string') return c
  const items = c.items.map(forHit)
  if (c.kind === 'not') {
    const inner = forHit({ kind: 'and', items })
    return inner === 'always' ? 'never' : inner === 'never' ? 'always' : 'maybe'
  }
  if (c.kind === 'or')
    return items.includes('always')
      ? 'always'
      : items.length && items.every((i) => i === 'never')
        ? 'never'
        : items.length
          ? 'maybe'
          : 'always'
  return items.includes('never') ? 'never' : items.every((i) => i === 'always') ? 'always' : 'maybe'
}

/** The game's stats of the damage a player deals (auto-attacks and spells, physical and magic). */
const DAMAGE_DEALT = new Set(['physicalattackdamagebonus', 'magicattackdamagebonus', 'physicalspelldamagebonus', 'magicspelldamagebonus'])

/**
 * Spells that cut the damage the enemy they are on deals (a Tower Chariot's barrel -40% for 6 s, a Venom Basilisk's
 * bolt -20% for 10 s, a Shrieking Mace -40%…): spell -> [the largest cut (0.4), its seconds]. Read from the spell's own
 * buffs on enemies (outside the game data version, like player-cc.json): a player's damage in a drop under one is not
 * comparable with the others'.
 */
export function buildDamageDown(xml: string): Record<string, [number, number]> {
  const out: Record<string, [number, number]> = {}
  let depth = 0
  let spell: string | null = null
  for (const tag of scanTags(xml)) {
    if (tag.type === 'close') {
      depth--
      continue
    }
    depth++
    const a = tag.attrs
    if (depth === 2) spell = TOP_LEVEL.has(tag.name) && a.uniquename ? a.uniquename : null
    if (depth !== 3 || !spell || (tag.name !== 'buff' && tag.name !== 'buffovertime')) continue
    const value = Number(a.value)
    if (!DAMAGE_DEALT.has(a.type ?? '') || !(value < 0) || !ENEMY_TARGETS.has(a.target)) continue
    const [cut, seconds] = out[spell] ?? [0, 0]
    out[spell] = [Math.max(cut, round(-value)), Math.max(seconds, Number(a.time ?? 0))]
  }
  return out
}

/**
 * A spell's nominal cast time plus its hit delay (castingtime + hitdelay, seconds; no cast speed): from a press, when its
 * first effect lands at the earliest the game allows. Spell -> seconds, only the ones over 0 (outside the version).
 */
export function buildCastDelays(xml: string): Record<string, number> {
  const out: Record<string, number> = {}
  let depth = 0
  for (const tag of scanTags(xml)) {
    if (tag.type === 'close') {
      depth--
      continue
    }
    depth++
    const a = tag.attrs
    if (depth !== 2 || !TOP_LEVEL.has(tag.name) || !a.uniquename || a.uniquename in out) continue
    const delay = (Number(a.castingtime) || 0) + (Number(a.hitdelay) || 0)
    if (delay > 0) out[a.uniquename] = round(delay)
  }
  return out
}

/** Longer than this is a totem or a field left on the map, no use's landing (and never shorter than what we keep). */
const MAX_LANDING_SECONDS = 8
/** A landing span this short is inside any effect window: left out of the file. */
const MIN_LANDING_SECONDS = 1

/**
 * How long after a spell is cast its effects can still land on an enemy (outside the game data version, like
 * damage-down.json): its cast and hit delay, then the longest of its areas on enemies (an enemy walking into a Spirit
 * Hunter's 4 s trail: 2026-12-23 audit, hit 3,06 s after the cast), its channel, and what those set off, each from when
 * it can start (an area's effect's own area counts from the area's end). Spell -> seconds, capped at
 * MAX_LANDING_SECONDS; only the ones over MIN_LANDING_SECONDS.
 */
export function buildLandingSpans(xml: string): Record<string, number> {
  interface Own {
    delay: number
    channel: number
    /** [seconds after the spell started, the spell it puts there (null: none)] */
    parts: [number, string | null][]
  }
  const spells = new Map<string, Own>()
  let depth = 0
  let current: Own | null = null
  for (const tag of scanTags(xml)) {
    if (tag.type === 'close') {
      if (depth === 2) current = null
      depth--
      continue
    }
    depth++
    const a = tag.attrs
    if (depth === 2) {
      current = null
      if (TOP_LEVEL.has(tag.name) && a.uniquename && !spells.has(a.uniquename)) {
        current = { delay: (Number(a.castingtime) || 0) + (Number(a.hitdelay) || 0), channel: 0, parts: [] }
        spells.set(a.uniquename, current)
      }
      continue
    }
    if (!current) continue
    if (tag.name === 'channelingspell') current.channel = Number(a.effectinterval ?? 0) * Number(a.effectcount ?? 0)
    else if (tag.name === 'spelleffectarea' && ENEMY_TARGETS.has(a.target)) current.parts.push([Number(a.time) || 0, a.effect ?? null])
    else if (tag.name === 'applyspell' && a.spell && ENEMY_TARGETS.has(a.target)) current.parts.push([0, a.spell])
    else if (a.endeffect) current.parts.push([0, a.endeffect])
  }
  const spanOf = (name: string, level: number, seen: Set<string>): number => {
    const own = spells.get(name)
    if (!own || seen.has(name)) return 0
    const next = new Set(seen).add(name)
    let span = own.channel
    for (const [seconds, child] of own.parts)
      span = Math.max(span, seconds + (child && level < MAX_DEPTH ? spanOf(child, level + 1, next) : 0))
    return own.delay + span
  }
  const out: Record<string, number> = {}
  for (const name of spells.keys()) {
    const span = Math.min(MAX_LANDING_SECONDS, spanOf(name, 0, new Set()))
    if (span > MIN_LANDING_SECONDS) out[name] = round(span)
  }
  return out
}

function effectsOf(parsed: Map<string, Parsed>): Record<string, RawSpellEffects> {
  const out: Record<string, RawSpellEffects> = {}
  // each effect's areas and auras: the spell that holds it and for how long
  const zones = new Map<string, [string, number][]>()
  for (const [name, spell] of parsed)
    for (const [effect, seconds] of spell.zones) zones.set(effect, [...(zones.get(effect) ?? []), [name, seconds]])
  for (const [name, spell] of parsed) {
    const resolved = resolve(name, parsed, 0, new Set())
    const entry: RawSpellEffects = { t: targeting(spell) }
    if (resolved.cc.length) entry.cc = resolved.cc
    // a cleanse (CLEANSE_EFFECT: removeactiveeffects crowdcontrol, debuff) removes a CC only when the spell carrying it
    // is of those categories: a Time Freeze (category instant) is never cleansed (2026-12-22 review)
    if (resolved.cc.length && !cleansableCc(name, parsed, 0, new Set())) entry.nc = true
    if (resolved.pierce.length) entry.pierce = resolved.pierce
    if (spell.reset.length) entry.reset = spell.reset
    if (spell.haste.length) entry.haste = spell.haste
    const zone = zones.get(name)
    // a cooldown buff or a CC held while standing in it: both end with the area (cooldown.ts, control.ts ccEnd). Only a
    // CC on the zoned spell itself: leaving strips that spell's own effects, a CC it hands on (applyspell) keeps its timer
    // (albion-expert, 2026-12-21: a Freezing Wind's root runs 2 s past its 0,6 s area)
    if (zone && (spell.haste.length || spell.cc.length)) entry.z = zone
    if (helpsAllies(name, parsed, 0, new Set())) entry.a = true
    out[name] = entry
  }
  return out
}

function resolve(name: string, parsed: Map<string, Parsed>, depth: number, seen: Set<string>): { cc: CcEffect[]; pierce: PierceEffect[] } {
  const spell = parsed.get(name)
  if (!spell || seen.has(name)) return { cc: [], pierce: [] }
  seen.add(name)
  const cc = [...spell.cc]
  const pierce = [...spell.pierce]
  if (depth < MAX_DEPTH) {
    for (const ref of spell.refs) {
      const child = resolve(ref, parsed, depth + 1, seen)
      cc.push(...child.cc)
      pierce.push(...child.pierce)
    }
  }
  return { cc, pierce }
}

/** A CC of the spell or what it sets off sits on a spell a cleanse removes (category crowdcontrol or debuff). */
const CLEANSED_CATEGORIES = new Set(['crowdcontrol', 'debuff'])
function cleansableCc(name: string, parsed: Map<string, Parsed>, depth: number, seen: Set<string>): boolean {
  const spell = parsed.get(name)
  if (!spell || seen.has(name)) return false
  seen.add(name)
  if (spell.cc.length && CLEANSED_CATEGORIES.has(spell.category)) return true
  if (depth < MAX_DEPTH) for (const ref of spell.refs) if (cleansableCc(ref, parsed, depth + 1, seen)) return true
  return false
}

/**
 * Whether a spell helps allies: a good effect on friendly targets in it, or in a spell it puts on allies (one the
 * game calls positive or that is good for whoever gets it, Enigmatic's beam shield), or in what its auras and a
 * dash's landing put on friends.
 */
function helpsAllies(name: string, parsed: Map<string, Parsed>, depth: number, seen: Set<string>): boolean {
  const spell = parsed.get(name)
  if (!spell || seen.has(name)) return false
  if (spell.helps) return true
  seen.add(name)
  if (depth >= MAX_DEPTH) return false
  for (const ref of spell.allyRefs) {
    const child = parsed.get(ref)
    if (child?.positive || child?.helpsRecipient || helpsAllies(ref, parsed, depth + 1, seen)) return true
  }
  for (const ref of spell.aroundRefs) if (helpsAllies(ref, parsed, depth + 1, seen)) return true
  return false
}

function targeting(spell: Parsed): SpellTargeting {
  if (spell.target === 'ground') return spell.directional ? 'direction' : 'ground'
  if (spell.target === 'self') return spell.directional ? 'direction' : 'self'
  if (spell.target === '') return 'other'
  return 'unit'
}

function round(n: number): number {
  return Math.round(n * 100) / 100
}
