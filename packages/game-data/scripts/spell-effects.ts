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
 * lists both. Read without the mob-only ones.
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

/** Each top-level spell's own effects; `playersOnly`: without the CC and the spells put only on mobs. */
function parseSpells(xml: string, playersOnly: boolean): Map<string, Parsed> {
  const parsed = new Map<string, Parsed>()
  let depth = 0
  let current: Parsed | null = null
  // what the last effect tag added (a CC, a spell applied): undone when its condition says mobs only
  let added: { cc: CcEffect | null; ref: string | null } = { cc: null, ref: null }

  for (const tag of scanTags(xml)) {
    if (tag.type === 'close') {
      if (depth === 2 && current && TOP_LEVEL.has(tag.name)) current = null
      depth--
      continue
    }
    depth++
    const a = tag.attrs
    if (depth === 3) added = { cc: null, ref: null }
    if (depth === 4 && playersOnly && current && tag.name === 'IfTargetType' && a.type === 'mob') {
      if (added.cc) current.cc.splice(current.cc.indexOf(added.cc), 1)
      if (added.ref) current.refs.delete(added.ref)
      added = { cc: null, ref: null }
      continue
    }
    if (depth === 2) {
      current = null
      if (TOP_LEVEL.has(tag.name) && a.uniquename) {
        current = {
          target: a.target ?? '',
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

    if (TIMED_CC.has(tag.name) && ENEMY_TARGETS.has(a.target)) {
      added.cc = [tag.name, Number(a.time ?? 0)]
      current.cc.push(added.cc)
    } else if (MOVEMENT_CC.has(tag.name) && ENEMY_TARGETS.has(a.target)) {
      const distance = Number(a.distance ?? 0)
      const speed = Number(a.movespeed ?? 0)
      added.cc = [tag.name, speed > 0 ? round(distance / speed) : Number(a.time ?? 0)]
      current.cc.push(added.cc)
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
    if (a.spell && tag.name === 'applyspell') {
      // (a ref already there from another tag stays when this one is undone)
      if (!current.refs.has(a.spell)) added.ref = a.spell
      current.refs.add(a.spell)
    }
    const onAllies = isAllyTarget(a.target) || isAnyoneTarget(a.target)
    if (a.spell && (tag.name === 'applyspell' || tag.name === 'pulsingspell') && onAllies) current.allyRefs.add(a.spell)
    if (a.effect && tag.name === 'spelleffectarea' && onAllies) current.allyRefs.add(a.effect)
    if (a.spell && tag.name === 'aura') current.aroundRefs.add(a.spell)
    if (a.endeffect) current.aroundRefs.add(a.endeffect)
    if (a.effect && (tag.name === 'spelleffectarea' || tag.name === 'spelleffect')) current.refs.add(a.effect)
    if (tag.name === 'spelleffectarea' && (a.rotation === 'castdirection' || a.position === 'atcaster')) current.directional = true
  }
  return parsed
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
    if (resolved.pierce.length) entry.pierce = resolved.pierce
    if (spell.reset.length) entry.reset = spell.reset
    if (spell.haste.length) entry.haste = spell.haste
    const zone = zones.get(name)
    if (zone && spell.haste.length) entry.z = zone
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
