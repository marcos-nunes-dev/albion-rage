// Extracts what each spell does to its targets from spells.xml: crowd control (type + seconds),
// "pierce" (armor / magic resistance reduction), the targeting class and whether it is aimed
// by direction. Effects referenced through <applyspell spell=…> / <spelleffectarea effect=…>
// are followed (bounded depth) so e.g. IMPULSE_PUNCH inherits IMPULSE_PUNCH_CONDITION.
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
  /** Duration of the channel (effectinterval × effectcount), for buffs linked to it. */
  channel: number
}

export function buildSpellEffects(xml: string): Record<string, RawSpellEffects> {
  const parsed = new Map<string, Parsed>()
  let depth = 0
  let current: Parsed | null = null

  for (const tag of scanTags(xml)) {
    if (tag.type === 'close') {
      if (depth === 2 && current && TOP_LEVEL.has(tag.name)) current = null
      depth--
      continue
    }
    depth++
    const a = tag.attrs
    if (depth === 2) {
      current = null
      if (TOP_LEVEL.has(tag.name) && a.uniquename) {
        current = { target: a.target ?? '', cc: [], pierce: [], refs: new Set(), directional: false, reset: [], haste: [], channel: 0 }
        if (!parsed.has(a.uniquename)) parsed.set(a.uniquename, current)
      }
      continue
    }
    if (!current) continue

    if (TIMED_CC.has(tag.name) && ENEMY_TARGETS.has(a.target)) {
      current.cc.push([tag.name, Number(a.time ?? 0)])
    } else if (MOVEMENT_CC.has(tag.name) && ENEMY_TARGETS.has(a.target)) {
      const distance = Number(a.distance ?? 0)
      const speed = Number(a.movespeed ?? 0)
      current.cc.push([tag.name, speed > 0 ? round(distance / speed) : Number(a.time ?? 0)])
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

    if (a.spell && tag.name === 'applyspell') current.refs.add(a.spell)
    if (a.effect && (tag.name === 'spelleffectarea' || tag.name === 'spelleffect')) current.refs.add(a.effect)
    if (tag.name === 'spelleffectarea' && (a.rotation === 'castdirection' || a.position === 'atcaster')) current.directional = true
  }

  const out: Record<string, RawSpellEffects> = {}
  for (const [name, spell] of parsed) {
    const resolved = resolve(name, parsed, 0, new Set())
    const entry: RawSpellEffects = { t: targeting(spell) }
    if (resolved.cc.length) entry.cc = resolved.cc
    if (resolved.pierce.length) entry.pierce = resolved.pierce
    if (spell.reset.length) entry.reset = spell.reset
    if (spell.haste.length) entry.haste = spell.haste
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

function targeting(spell: Parsed): SpellTargeting {
  if (spell.target === 'ground') return spell.directional ? 'direction' : 'ground'
  if (spell.target === 'self') return spell.directional ? 'direction' : 'self'
  if (spell.target === '') return 'other'
  return 'unit'
}

function round(n: number): number {
  return Math.round(n * 100) / 100
}
