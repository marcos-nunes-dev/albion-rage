// Builds configs/catalog/weapons.json: the ZvZ role of every weapon (E spell) and armor/helmet/shoes
// skill, classified from the game's own spell definitions. Reads the raw dumps downloaded by
// `pnpm game-data` (generated/raw/spells.xml, items.xml) plus generated/items.json for English names.
//
// Numbers are the XML base values (before item power scaling, mastery, enchantment). Effects are
// followed through referenced spells (applyspell, spelleffectarea, aura, pulse, dash/knockback end
// effects...) up to MAX_DEPTH. Conditional branches (IfSpellActive, IfTargetHealthPercentage...) are
// all included, so a spell may list effects that only happen under a condition: see `notes`.
//
// Run: pnpm --filter @ang/game-data run catalog

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { RawItem } from '../src/index'
import { baseItemName } from '../src/index'
import { GENERATED_DIR } from '../src/node'
import { scanTags } from '../src/xml-scan'

const RAW = join(GENERATED_DIR, 'raw')
const OUT = join(GENERATED_DIR, '..', '..', '..', 'configs', 'catalog', 'weapons.json')
const MAX_DEPTH = 4

export const ROLES = [
  'burst-damage',
  'pierce',
  'hard-cc',
  'pull',
  'knockback',
  'silence',
  'purge',
  'defensive',
  'cleanse',
  'heal',
  'engage',
  'reset',
  'dps',
] as const
export type Role = (typeof ROLES)[number]

type Slot = 'mainhand' | '2h' | 'offhand' | 'armor' | 'head' | 'shoes'
type Side = 'enemy' | 'ally' | 'self'
type Aim = 'ground' | 'target' | 'self' | 'direction'

interface XmlNode {
  name: string
  attrs: Record<string, string>
  children: XmlNode[]
}

// ---------------------------------------------------------------------------------------------
// XML -> trees

const SKIP_TAGS = new Set(['spellvfx', 'AudioInfo', 'beamvfx', 'impactvfx', 'tintfx', 'scalefx', 'spelleffectfx', 'screenshakeinfo'])
const TOP_LEVEL = new Set(['activespell', 'passivespell', 'togglespell'])

function parseSpells(xml: string): Map<string, XmlNode> {
  const spells = new Map<string, XmlNode>()
  const stack: XmlNode[] = []
  let skipDepth = 0
  for (const tag of scanTags(xml)) {
    if (tag.type === 'close') {
      if (skipDepth > 0) {
        skipDepth--
        continue
      }
      stack.pop()
      continue
    }
    if (skipDepth > 0 || SKIP_TAGS.has(tag.name)) {
      skipDepth++
      continue
    }
    const node: XmlNode = { name: tag.name, attrs: tag.attrs, children: [] }
    stack.at(-1)?.children.push(node)
    if (stack.length === 1 && TOP_LEVEL.has(tag.name) && tag.attrs.uniquename && !spells.has(tag.attrs.uniquename)) {
      spells.set(tag.attrs.uniquename, node)
    }
    stack.push(node)
  }
  return spells
}

interface ItemDef {
  uniqueName: string
  tag: string
  attrs: Record<string, string>
  listRef?: string
  removed: string[]
  added: { name: string; slots?: string }[]
}

function parseItems(xml: string): Map<string, ItemDef> {
  const items = new Map<string, ItemDef>()
  let item: ItemDef | null = null
  let depth = 0
  let itemDepth = 0
  let inList = false
  for (const tag of scanTags(xml)) {
    if (tag.type === 'close') {
      if (tag.name === 'craftingspelllist') inList = false
      if (item && depth === itemDepth && tag.name === item.tag) {
        if (!items.has(item.uniqueName)) items.set(item.uniqueName, item)
        item = null
      }
      depth--
      continue
    }
    depth++
    const a = tag.attrs
    if (!item && (tag.name === 'weapon' || tag.name === 'equipmentitem') && a.uniquename) {
      item = { uniqueName: a.uniquename, tag: tag.name, attrs: a, removed: [], added: [] }
      itemDepth = depth
    } else if (item && depth === itemDepth + 1 && tag.name === 'craftingspelllist') {
      inList = true
      if (a.reference) item.listRef = a.reference
    } else if (item && inList && tag.name === 'removespell' && a.uniquename) {
      item.removed.push(a.uniquename)
    } else if (item && inList && tag.name === 'craftspell' && a.uniquename) {
      item.added.push({ name: a.uniquename, slots: a.slots })
    }
  }
  return items
}

function spellList(items: Map<string, ItemDef>, uniqueName: string, seen = new Set<string>()): { name: string; slots?: string }[] {
  const item = items.get(uniqueName)
  if (!item || seen.has(uniqueName)) return []
  seen.add(uniqueName)
  const base = item.listRef ? spellList(items, item.listRef, seen) : []
  return [...base.filter((s) => !item.removed.includes(s.name)), ...item.added]
}

// ---------------------------------------------------------------------------------------------
// Effects

interface Effects {
  damage: { value: number; dot: boolean; type?: string; spell: string }[]
  heal: { value: number; hot: boolean; spell: string }[]
  /** Heals relative to max/missing/current health (fractions). */
  healPct: number[]
  /** Enemy damage reduction ("enfeeble"): negative *damagebonus on enemies. */
  enfeeble: { stat: string; value: number; seconds: number }[]
  cc: { type: string; seconds?: number; distance?: number; spell: string }[]
  pierce: { stat: string; value: number; seconds: number; spell: string }[]
  selfPierce: { stat: string; value: number }[]
  resist: { stat: string; value: number; seconds: number; who: Side; spell: string }[]
  shield: { absorb: number; seconds: number; who: Side; spell: string }[]
  invuln: { seconds: number; who: Side; spell: string }[]
  reflect: { percent: number; who: Side; spell: string }[]
  ccImmunity: { types: Set<string>; who: Side }[]
  purge: Set<string>
  cleanse: { categories: Set<string>; who: Side }[]
  haste: { value: number; seconds: number; who: Side; spell: string }[]
  slow: { value: number; seconds: number }[]
  reset: { slot: string; amount: number; relative: boolean }[]
  cdHaste: { value: number; seconds: number; who: Side }[]
  mobility: Set<string>
  conditional: boolean
}

function emptyEffects(): Effects {
  return {
    damage: [],
    heal: [],
    healPct: [],
    enfeeble: [],
    cc: [],
    pierce: [],
    selfPierce: [],
    resist: [],
    shield: [],
    invuln: [],
    reflect: [],
    ccImmunity: [],
    purge: new Set(),
    cleanse: [],
    haste: [],
    slow: [],
    reset: [],
    cdHaste: [],
    mobility: new Set(),
    conditional: false,
  }
}

const TIMED_CC = new Set(['stun', 'root', 'silence', 'fear', 'sleep', 'disarm', 'levitate'])
const RESET_SLOTS: Record<string, string> = {
  mainhand1: 'Q',
  mainhand2: 'W',
  offhandormainhand3: 'E',
  armor: 'armor',
  head: 'head',
  shoes: 'shoes',
  all: 'all',
}
const PURGE_CATEGORIES = new Set(['buff', 'buff_damageshield', 'heal', 'movementbuff'])
const CLEANSE_CATEGORIES = new Set(['debuff', 'crowdcontrol', 'damage', 'forcedmovement'])
/** Reference attributes followed to the effect spell they apply. [tag, attribute] */
const REFS: [string, string][] = [
  ['applyspell', 'spell'],
  ['spelleffectarea', 'effect'],
  ['spelleffect', 'effect'],
  ['aura', 'spell'],
  ['pulsingspell', 'spell'],
  ['dash', 'endeffect'],
  ['dash', 'collisioneffect'],
  ['knockback', 'endeffect'],
  ['knockback', 'collisioneffect'],
  ['pull', 'endeffect'],
  ['teleport', 'endeffect'],
  ['forcedmovement', 'endeffect'],
  ['channelingspell', 'endeffect'],
  ['chainspell', 'spell'],
  ['castspellaftermoving', 'spell'],
  ['multispell', 'spell'],
  ['targetsinarea', 'applyspellwhentargetsinarea'],
]
const CONDITION_TAGS = /^If|^not$|^or$|^and$/

function sideOf(target: string | undefined, ctx: Side): Side {
  if (!target) return ctx
  if (target.startsWith('enemy') || target === 'knockeddownplayer') return 'enemy'
  if (target === 'self') return 'self'
  if (target.startsWith('friend') || target === 'factionself') return 'ally'
  return ctx
}

function topSide(spell: XmlNode): Side {
  const a = spell.attrs
  if (a.assessment === 'negative') return 'enemy'
  if (a.assessment === 'positive') return a.target === 'self' ? 'self' : 'ally'
  if (a.target === 'enemy' || a.target === 'ground') return 'enemy'
  return a.target === 'self' ? 'self' : 'ally'
}

function num(v: string | undefined): number {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

/** "4", "0-13", "A 0:6;0.4:13", "AS 0:0; 1:7" -> max value (radius/length). */
function maxShapeValue(v: string | undefined): number {
  if (!v) return 0
  const body = v.replace(/^[A-Za-z]+\s*/, '')
  const parts = body.includes(':') ? body.split(';').map((p) => p.split(':')[1] ?? '') : [body]
  let max = 0
  for (const p of parts) for (const n of p.split('-')) max = Math.max(max, num(n.trim()))
  return max
}

function collect(spells: Map<string, XmlNode>, name: string, ctx: Side, mult: number, depth: number, seen: Set<string>, fx: Effects): void {
  const spell = spells.get(name)
  if (!spell || seen.has(name) || depth > MAX_DEPTH) return
  seen.add(name)
  walk(spells, spell, name, ctx, mult, depth, seen, fx, 0)
  seen.delete(name)
}

function walk(
  spells: Map<string, XmlNode>,
  node: XmlNode,
  spell: string,
  ctx: Side,
  mult: number,
  depth: number,
  seen: Set<string>,
  fx: Effects,
  channel: number,
): void {
  for (const child of node.children) {
    const a = child.attrs
    const t = child.name
    if (CONDITION_TAGS.test(t)) {
      fx.conditional = true
      continue
    }
    if (t === 'Event') continue
    const side = sideOf(a.target, ctx)
    const seconds = a.linktochanneling === 'true' && channel > 0 ? channel : num(a.time)

    if (t === 'directattributechange' && a.attribute === 'health' && a.changetype?.startsWith('relative')) {
      if (num(a.change) > 0 && side !== 'enemy') fx.healPct.push(num(a.change))
    } else if (t === 'directattributechange' && a.attribute === 'health') {
      const change = num(a.change) * mult
      if (change < 0 && side === 'enemy') fx.damage.push({ value: -change, dot: false, type: a.effecttype, spell })
      if (change > 0 && side !== 'enemy') fx.heal.push({ value: change, hot: false, spell })
    } else if (t === 'attributechangeovertime' && a.attribute === 'health' && !a.changetype?.startsWith('relative')) {
      const total = num(a.change) * Math.max(1, num(a.count)) * mult
      if (total < 0 && side === 'enemy') fx.damage.push({ value: -total, dot: true, type: a.effecttype, spell })
      if (total > 0 && side !== 'enemy') fx.heal.push({ value: total, hot: true, spell })
    } else if (TIMED_CC.has(t) && side === 'enemy') {
      fx.cc.push({ type: t, seconds: t === 'levitate' ? num(a.induration) + num(a.outduration) : seconds, spell })
    } else if (t === 'knockback' && side === 'enemy') {
      fx.cc.push({ type: 'knockback', distance: num(a.distance), spell })
    } else if (t === 'pull' && side === 'enemy') {
      fx.cc.push({ type: 'pull', spell })
    } else if ((t === 'forcedmovement' || t === 'drag') && side === 'enemy') {
      fx.cc.push({ type: t === 'drag' ? 'pull' : 'forcedmovement', seconds, spell })
    } else if ((t === 'buff' || t === 'buffovertime') && (a.type === 'physicalarmor' || a.type === 'magicresistance')) {
      const value = num(a.value)
      if (value < 0 && side === 'enemy') fx.pierce.push({ stat: a.type, value, seconds, spell })
      else if (value < 0 && side === 'self') fx.selfPierce.push({ stat: a.type, value })
      else if (value > 0 && side !== 'enemy') fx.resist.push({ stat: a.type, value, seconds, who: side, spell })
    } else if ((t === 'buff' || t === 'buffovertime') && a.type === 'bonusdefensevsplayers' && num(a.value) > 0 && side !== 'enemy') {
      fx.resist.push({ stat: 'bonusdefensevsplayers', value: num(a.value), seconds, who: side, spell })
    } else if ((t === 'buff' || t === 'buffovertime') && /damagebonus$/.test(a.type ?? '') && num(a.value) < 0 && side === 'enemy') {
      fx.enfeeble.push({ stat: a.type as string, value: num(a.value), seconds })
    } else if ((t === 'buff' || t === 'buffovertime') && a.type === 'movespeedbonus') {
      const value = num(a.value)
      if (value > 0 && side !== 'enemy' && seconds > 0) fx.haste.push({ value, seconds, who: side, spell })
      if (value < 0 && side === 'enemy') fx.slow.push({ value, seconds })
    } else if (t === 'buffovertime' && a.type === 'magiccooldownreduction' && num(a.value) > 0 && side !== 'enemy' && seconds <= 60) {
      fx.cdHaste.push({ value: num(a.value), seconds, who: side })
    } else if (t === 'damageshield' && side !== 'enemy') {
      fx.shield.push({ absorb: num(a.damageabsorbed), seconds, who: side, spell })
    } else if (t === 'invincibility' && side !== 'enemy') {
      fx.invuln.push({ seconds, who: side, spell })
    } else if (t === 'reflectdamageactive') {
      fx.reflect.push({ percent: num(a.amountpercent), who: side, spell })
    } else if (t === 'cceffectimmunity' && side !== 'enemy' && a.type) {
      const entry = fx.ccImmunity.find((c) => c.who === side) ?? fx.ccImmunity[fx.ccImmunity.push({ types: new Set(), who: side }) - 1]
      entry?.types.add(a.type)
    } else if (t === 'removeactiveeffects' && a.category) {
      if (side === 'enemy' && PURGE_CATEGORIES.has(a.category)) fx.purge.add(a.category)
      else if (side !== 'enemy' && CLEANSE_CATEGORIES.has(a.category)) {
        const entry = fx.cleanse.find((c) => c.who === side) ?? fx.cleanse[fx.cleanse.push({ categories: new Set(), who: side }) - 1]
        entry?.categories.add(a.category)
      }
    } else if (t === 'removespelleffectareasinarea' && a.ownedby === 'enemy') {
      fx.purge.add('enemy-ground-areas')
    } else if (t === 'resetcooldowns' && !a.target?.startsWith('enemy')) {
      const slot = RESET_SLOTS[a.slot ?? 'all']
      if (slot) fx.reset.push({ slot, amount: a.amount ? num(a.amount) : 1, relative: a.relative === 'true' })
    } else if (t === 'dash' || t === 'teleport' || t === 'castspellaftermoving') {
      fx.mobility.add(t === 'castspellaftermoving' ? 'dash' : t)
    }

    // Follow referenced spells.
    for (const [tag, attr] of REFS) {
      const ref = tag === t ? a[attr] : undefined
      if (!ref) continue
      const refSide = attr === 'endeffect' || attr === 'collisioneffect' ? sideOf(a.endeffecttarget ?? a.collisioneffecttarget, ctx) : side
      const refMult = t === 'pulsingspell' ? mult * Math.max(1, num(a.count)) : mult
      collect(spells, ref, refSide, refMult, depth + 1, seen, fx)
    }

    if (t === 'channelingspell') {
      const channelSeconds = num(a.effectinterval) * num(a.effectcount)
      walk(spells, child, spell, ctx, mult * Math.max(1, num(a.effectcount)), depth, seen, fx, channelSeconds)
    } else if (child.children.length && !REFS.some(([tag]) => tag === t)) {
      walk(spells, child, spell, ctx, mult, depth, seen, fx, channel)
    } else if (child.children.length && (t === 'applyspell' || t === 'aura')) {
      for (const c of child.children) if (CONDITION_TAGS.test(c.name)) fx.conditional = true
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Geometry / aim

/** Non-circular area: a rectangle (width × length) or a cone (angle in degrees × length), in meters. */
type Area = { shape: 'rect'; width: number; length: number } | { shape: 'cone'; angle: number; length: number }

interface Geometry {
  radius?: number
  area?: Area
}

function geometry(spells: Map<string, XmlNode>, spell: XmlNode): Geometry {
  let radius = 0
  let area: Area | undefined
  const visit = (node: XmlNode, depth: number, seen: Set<string>) => {
    for (const c of node.children) {
      const a = c.attrs
      if (c.name === 'circle') radius = Math.max(radius, maxShapeValue(a.radius))
      if (c.name === 'rectangle' && !area && maxShapeValue(a.width) > 0 && maxShapeValue(a.height) > 0) {
        area = { shape: 'rect', width: maxShapeValue(a.width), length: maxShapeValue(a.height) }
      }
      if (c.name === 'arc' && !area && num(a.angle) > 0 && num(a.angle) < 359 && maxShapeValue(a.outerradius) > 0) {
        area = { shape: 'cone', angle: num(a.angle), length: maxShapeValue(a.outerradius) }
      }
      if (a.effectarearadius) radius = Math.max(radius, num(a.effectarearadius))
      if (a.auraradius) radius = Math.max(radius, num(a.auraradius))
      if (c.name === 'node' && a.overridespell) continue
      visit(c, depth, seen)
      // Only look one reference deep for geometry, and only if the spell itself declares none.
      const ref =
        c.name === 'spelleffectarea' ? a.effect : c.name === 'dash' ? a.endeffect : c.name === 'pulsingspell' ? a.spell : undefined
      if (ref && depth < 2 && !seen.has(ref)) {
        const refSpell = spells.get(ref)
        if (refSpell) {
          seen.add(ref)
          visit(refSpell, depth + 1, seen)
        }
      }
    }
  }
  visit(spell, 0, new Set([spell.attrs.uniquename ?? '']))
  const out: Geometry = {}
  if (radius > 0) out.radius = radius
  if (area) out.area = area
  return out
}

/**
 * Skillshots fired from the caster (an area at the caster rotated to the cast direction, or a skillshot indicator)
 * count as `direction`; areas placed at the cursor stay `ground`.
 */
function aim(spell: XmlNode): Aim {
  const target = spell.attrs.target
  let directional = false
  const visit = (node: XmlNode) => {
    for (const c of node.children) {
      const rotated = c.attrs.rotation === 'castdirection' || c.attrs.rotation === 'casterrotation'
      if ((rotated && c.attrs.position === 'atcaster') || c.attrs.skillshotindicatormax) directional = true
      if (c.name === 'channelingspell') visit(c)
    }
  }
  visit(spell)
  if (target === 'ground' || target === 'self') return directional ? 'direction' : target === 'ground' ? 'ground' : 'self'
  if (target?.startsWith('enemy') || target?.startsWith('friend') || target === 'all' || target === 'other') return 'target'
  return 'self'
}

/** True when the spell's own area stops at the first target hit (single-target skillshot). */
function singleTarget(spell: XmlNode): boolean {
  return spell.children.some((c) => c.name === 'spelleffectarea' && c.attrs.maxeffectareatargets === '1')
}

// ---------------------------------------------------------------------------------------------
// Classification

interface SpellSummary {
  spell: string
  aim: Aim
  radius?: number
  area?: Area
  range?: number
  cooldownMs?: number
  castTimeMs?: number
  energy?: number
  roles: Role[]
  effects: Record<string, unknown>
  notes: string[]
}

const BURST_MIN = 150

function round(n: number, d = 2): number {
  const f = 10 ** d
  return Math.round(n * f) / f
}

function summarize(spells: Map<string, XmlNode>, name: string): SpellSummary | null {
  const spell = spells.get(name)
  if (!spell) return null
  const a = spell.attrs
  const fx = emptyEffects()
  collect(spells, name, topSide(spell), 1, 0, new Set(), fx)
  const geo = geometry(spells, spell)
  const roles = new Set<Role>()
  const notes: string[] = []
  const effects: Record<string, unknown> = {}

  const hit = fx.damage.filter((d) => !d.dot).reduce((s, d) => s + d.value, 0)
  const dot = fx.damage.filter((d) => d.dot).reduce((s, d) => s + d.value, 0)
  if (hit || dot) {
    effects.damage = { hit: round(hit), dot: round(dot), type: [...new Set(fx.damage.map((d) => d.type ?? '?'))].join('/') }
    const aoe = ((geo.radius ?? 0) >= 2.5 || !!geo.area) && !singleTarget(spell)
    if (hit >= BURST_MIN && aoe) roles.add('burst-damage')
    else roles.add('dps')
  }
  if (fx.pierce.length) {
    roles.add('pierce')
    effects.pierce = dedupe(fx.pierce.map((p) => ({ stat: p.stat, value: p.value, seconds: p.seconds })))
  }
  const cc = dedupe(fx.cc.map(({ spell: _s, ...c }) => c))
  if (cc.length) {
    effects.cc = cc
    for (const c of cc) {
      if (c.type === 'pull') roles.add('pull').add('hard-cc')
      else if (c.type === 'knockback') roles.add('knockback').add('hard-cc')
      else if (c.type === 'silence') roles.add('silence')
      else if (c.type !== 'disarm') roles.add('hard-cc')
    }
  }
  if (fx.purge.size) {
    roles.add('purge')
    effects.purge = [...fx.purge]
  }
  if (fx.cleanse.length) {
    roles.add('cleanse')
    effects.cleanse = fx.cleanse.map((c) => ({ who: c.who, categories: [...c.categories] }))
  }
  if (fx.invuln.length) effects.invulnerability = dedupe(fx.invuln.map((i) => ({ who: i.who, seconds: i.seconds })))
  if (fx.shield.length) effects.shield = dedupe(fx.shield.map((s) => ({ who: s.who, absorb: s.absorb, seconds: s.seconds })))
  if (fx.resist.length) effects.resist = dedupe(fx.resist.map((r) => ({ who: r.who, stat: r.stat, value: r.value, seconds: r.seconds })))
  if (fx.reflect.length) effects.reflect = dedupe(fx.reflect.map((r) => ({ who: r.who, percent: r.percent })))
  if (fx.ccImmunity.length) effects.ccImmunity = fx.ccImmunity.map((c) => ({ who: c.who, types: [...c.types] }))
  if (fx.enfeeble.length) effects.enfeeble = dedupe(fx.enfeeble)
  const allyImmunity = fx.ccImmunity.some((c) => c.who === 'ally')
  if (fx.invuln.length || fx.shield.length || fx.resist.length || fx.reflect.length || fx.enfeeble.length || allyImmunity)
    roles.add('defensive')
  if (fx.selfPierce.length) {
    effects.selfDebuff = dedupe(fx.selfPierce)
    notes.push('reduz a própria armadura/resistência mágica enquanto ativa')
  }
  const heal = fx.heal.reduce((s, h) => s + h.value, 0)
  if (heal > 0) effects.heal = round(heal)
  if (fx.healPct.length) effects.healPercent = dedupe(fx.healPct)
  if (heal > 0 || fx.healPct.length) roles.add('heal')
  const allyHaste = fx.haste.filter((h) => h.who === 'ally')
  if (fx.haste.length) effects.haste = dedupe(fx.haste.map((h) => ({ who: h.who, value: h.value, seconds: h.seconds })))
  if (fx.slow.length) effects.slow = dedupe(fx.slow)
  if (fx.mobility.size) effects.mobility = [...fx.mobility]
  const offensive = hit > 0 || cc.length > 0
  if ((fx.mobility.size && offensive) || allyHaste.length) roles.add('engage')
  // Multi-cast spells reset their own E so the follow-up can be cast: that is mechanics, not a reset.
  if (spell.children.some((c) => c.name === 'multispell')) {
    fx.reset = fx.reset.filter((r) => !(r.slot === 'E' && r.relative && r.amount === 1))
  }
  if (fx.reset.length || fx.cdHaste.length) {
    roles.add('reset')
    if (fx.reset.length) effects.reset = dedupe(fx.reset)
    if (fx.cdHaste.length) effects.cooldownHaste = dedupe(fx.cdHaste)
  }
  if (fx.conditional) notes.push('tem efeitos condicionais (IfSpellActive/IfTarget...): alguns números só valem sob a condição')

  const out: SpellSummary = { spell: name, aim: aim(spell), roles: ROLES.filter((r) => roles.has(r)), effects, notes }
  if (geo.radius) out.radius = geo.radius
  if (geo.area) out.area = geo.area
  if (num(a.castrange) > 0) out.range = num(a.castrange)
  const cooldown = cooldownSeconds(spells, spell)
  if (cooldown.seconds > 0) out.cooldownMs = Math.round(cooldown.seconds * 1000)
  if (cooldown.multispell) notes.push('recarga tirada da sequência de recasts (multispell): a 1ª ativação não tem recastdelay próprio')
  if (num(a.castingtime) > 0) out.castTimeMs = Math.round(num(a.castingtime) * 1000)
  if (num(a.energyusage) > 0) out.energy = num(a.energyusage)
  return out
}

/**
 * Recast of the spell. Multi-cast spells (multispell chains) have recastdelay 0 on the first cast: the
 * cooldown is on a follow-up cast, or the chain's timeoutcooldown when the window expires.
 */
function cooldownSeconds(spells: Map<string, XmlNode>, spell: XmlNode): { seconds: number; multispell: boolean } {
  const own = num(spell.attrs.recastdelay)
  if (own > 0) return { seconds: own, multispell: false }
  let recast = 0
  let timeout = 0
  const seen = new Set<string>()
  let current: XmlNode | undefined = spell
  for (let i = 0; current && i < 5; i++) {
    const multi: XmlNode | undefined = current.children.find((c) => c.name === 'multispell')
    if (!multi?.attrs.spell || seen.has(multi.attrs.spell)) break
    seen.add(multi.attrs.spell)
    timeout = Math.max(timeout, num(multi.attrs.timeoutcooldown))
    current = spells.get(multi.attrs.spell)
    recast = Math.max(recast, num(current?.attrs.recastdelay))
  }
  return { seconds: recast || timeout, multispell: recast + timeout > 0 }
}

function dedupe<T>(list: T[]): T[] {
  const seen = new Set<string>()
  return list.filter((x) => {
    const k = JSON.stringify(x)
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
}

// ---------------------------------------------------------------------------------------------
// Catalog

const SHOP_SLOTS: Record<string, Slot> = { armors: 'armor', head: 'head', shoes: 'shoes', offhands: 'offhand' }
const TIER_PREFIX = /^(Beginner's|Novice's|Journeyman's|Adept's|Expert's|Master's|Grandmaster's|Elder's) /
/** Offhand item stats worth reporting (they have no active spell). */
const OFFHAND_STATS = [
  'bonusdefensevsplayers',
  'physicalspelldamagebonus',
  'magicspelldamagebonus',
  'healbonus',
  'magiccooldownreduction',
  'magiccasttimereduction',
  'crowdcontrolresistance',
  'bonusccdurationvsplayers',
  'energyregenerationbonus',
  'hitpointsmax',
  'movespeedbonus',
  'threatbonus',
]

interface CatalogEntry {
  base: string
  name: string
  slot: Slot
  ultimate: Omit<SpellSummary, 'roles' | 'notes'> | null
  roles: Role[]
  notes: string
  options?: SpellSummary[]
  notableQW?: (SpellSummary & { key: 'Q' | 'W' })[]
  stats?: Record<string, number>
}

function slotOf(item: ItemDef): Slot | null {
  const a = item.attrs
  if (item.tag === 'weapon' && a.slottype === 'mainhand' && a.shopcategory === 'weapons') return a.twohanded === 'true' ? '2h' : 'mainhand'
  return SHOP_SLOTS[a.shopcategory ?? ''] ?? null
}

function englishName(names: Map<string, string>, uniqueName: string): string {
  return (names.get(uniqueName) ?? '').replace(TIER_PREFIX, '')
}

function toEntryUltimate(s: SpellSummary): Omit<SpellSummary, 'roles' | 'notes'> {
  const { roles: _r, notes: _n, ...rest } = s
  return rest
}

export function buildCatalog(spellsXml: string, itemsXml: string, itemNames: Record<string, RawItem>): CatalogEntry[] {
  const spells = parseSpells(spellsXml)
  const items = parseItems(itemsXml)
  const names = new Map(Object.values(itemNames).map(([u, n]) => [u, n]))

  // One representative item per base: the lowest tier >= 4 (artifact lines start at T4).
  const bases = new Map<string, ItemDef>()
  for (const item of items.values()) {
    const tier = Number(/^T(\d)_/.exec(item.uniqueName)?.[1] ?? 0)
    if (tier < 4 || item.uniqueName.includes('@')) continue
    const base = baseItemName(item.uniqueName)
    if (/^UNIQUE_|GATHERER|_TOOL|FISHINGROD|_DEBUG|PROTOTYPE/.test(base)) continue
    const slot = slotOf(item)
    if (!slot) continue
    const prev = bases.get(base)
    if (!prev || prev.uniqueName > item.uniqueName) bases.set(base, item)
  }

  const out: CatalogEntry[] = []
  for (const [base, item] of [...bases].sort(([a], [b]) => a.localeCompare(b))) {
    const slot = slotOf(item) as Slot
    const name = englishName(names, item.uniqueName) || base
    const list = spellList(items, item.uniqueName).filter(
      (s) => !s.name.startsWith('PASSIVE_') && spells.get(s.name)?.name !== 'passivespell',
    )

    if (slot === 'offhand') {
      const t8 = items.get(item.uniqueName.replace(/^T\d_/, 'T8_')) ?? item
      const stats: Record<string, number> = {}
      for (const key of OFFHAND_STATS) if (num(t8.attrs[key]) !== 0) stats[key] = num(t8.attrs[key])
      out.push({
        base,
        name,
        slot,
        ultimate: null,
        roles: [],
        notes: 'Sem skill ativa nos dados (offhand só dá atributos; valores do T8.0).',
        stats,
      })
      continue
    }

    if (slot === 'mainhand' || slot === '2h') {
      const e = list.filter((s) => /(^|,)3(,|$)/.test(s.slots ?? ''))
      const ultimate = e.at(-1)
      const summary = ultimate ? summarize(spells, ultimate.name) : null
      if (!summary) continue
      const notableQW: CatalogEntry['notableQW'] = []
      for (const s of list) {
        const key = /(^|,)1(,|$)/.test(s.slots ?? '') ? 'Q' : /(^|,)2(,|$)/.test(s.slots ?? '') ? 'W' : null
        if (!key) continue
        const q = summarize(spells, s.name)
        if (q?.roles.some((r) => ['pierce', 'hard-cc', 'pull', 'knockback', 'silence', 'purge'].includes(r))) notableQW.push({ ...q, key })
      }
      const notes = [...summary.notes]
      if (e.length > 1) notes.push(`mais de uma E na lista: ${e.map((s) => s.name).join(', ')}`)
      out.push({
        base,
        name,
        slot,
        ultimate: toEntryUltimate(summary),
        roles: summary.roles,
        notes: notes.join('; '),
        ...(notableQW.length ? { notableQW } : {}),
      })
      continue
    }

    // Armor / head / shoes: every active spell is a choice; the last one is the item's signature skill.
    const options = list.map((s) => summarize(spells, s.name)).filter((s): s is SpellSummary => s !== null)
    const signature = options.at(-1)
    if (!signature) continue
    out.push({
      base,
      name,
      slot,
      ultimate: toEntryUltimate(signature),
      roles: signature.roles,
      notes: ['skill característica do item (última da lista); as outras opções estão em `options`', ...signature.notes].join('; '),
      options: options.slice(0, -1).map((o) => ({ ...o, notes: o.notes })),
    })
  }
  return out
}

/** JSON laid out like Biome formats it (2 spaces, arrays of scalars on one line when they fit in 140 columns). */
function toJson(value: unknown, indent: string, prefix: number): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  const inner = `${indent}  `
  if (Array.isArray(value)) {
    if (!value.length) return '[]'
    if (value.every((v) => v === null || typeof v !== 'object')) {
      const flat = `[${value.map((v) => JSON.stringify(v)).join(', ')}]`
      if (indent.length + prefix + flat.length + 1 <= 140) return flat
    }
    return `[\n${value.map((v) => inner + toJson(v, inner, 0)).join(',\n')}\n${indent}]`
  }
  const entries = Object.entries(value).filter(([, v]) => v !== undefined)
  if (!entries.length) return '{}'
  const lines = entries.map(([k, v]) => `${inner}${JSON.stringify(k)}: ${toJson(v, inner, JSON.stringify(k).length + 2)}`)
  return `{\n${lines.join(',\n')}\n${indent}}`
}

function main(): void {
  const spellsXml = readFileSync(join(RAW, 'spells.xml'), 'utf8')
  const itemsXml = readFileSync(join(RAW, 'items.xml'), 'utf8')
  const itemNames = JSON.parse(readFileSync(join(GENERATED_DIR, 'items.json'), 'utf8')) as Record<string, RawItem>
  const meta = JSON.parse(readFileSync(join(GENERATED_DIR, 'meta.json'), 'utf8')) as { version: string }
  const catalog = buildCatalog(spellsXml, itemsXml, itemNames)
  mkdirSync(dirname(OUT), { recursive: true })
  writeFileSync(OUT, `${toJson(catalog, '', 0)}\n`)
  const bySlot = new Map<string, number>()
  for (const e of catalog) bySlot.set(e.slot, (bySlot.get(e.slot) ?? 0) + 1)
  console.log(`OK: ${catalog.length} itens (${[...bySlot].map(([s, n]) => `${s} ${n}`).join(', ')}) -> ${OUT} (dados ${meta.version})`)
}

main()
