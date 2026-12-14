// Which spells each spell sets off, from spells.xml: <applyspell spell=…>, <pulsingspell spell=…>,
// <spelleffectarea effect=…> and every other reference by name to another spell. The game names a skill's
// damage after it most of the time (FROST_ULTIMATE → FROST_ULTIMATE_EFFECT), but not always: the Cursed
// staff's skeleton (CURSE_SKELETON_BARF_FDHR) hurts through CURSE_SKELETON_BARF_DAMAGE_FDHR, its Q
// (CURSED_SPLAT) through a pulsing CURSEDOT_EFFECT. Without the tree those hits belonged to no skill.

import { scanTags } from '../src/xml-scan'

const TOP_LEVEL = new Set(['passivespell', 'activespell', 'togglespell'])
/** Attributes that name another spell. */
const REFERENCES = ['spell', 'effect', 'spelltocast', 'onhitspell', 'triggerspell']

/** Spell unique name → the spells that set it off (direct parents only). */
export function buildSpellTree(xml: string): Record<string, string[]> {
  const known = new Set<string>()
  const refs: [string, string][] = []
  let depth = 0
  let current: string | null = null
  for (const tag of scanTags(xml)) {
    if (tag.type === 'close') {
      if (depth === 2 && TOP_LEVEL.has(tag.name)) current = null
      depth--
      continue
    }
    depth++
    const a = tag.attrs
    if (depth === 2) {
      current = TOP_LEVEL.has(tag.name) && a.uniquename ? a.uniquename : null
      if (current) known.add(current)
      continue
    }
    if (!current) continue
    for (const key of REFERENCES) {
      const name = a[key]
      if (name && name !== current) refs.push([current, name])
    }
  }
  const parents: Record<string, string[]> = {}
  for (const [parent, child] of refs) {
    if (!known.has(child)) continue
    const list = parents[child] ?? []
    if (!list.includes(parent)) list.push(parent)
    parents[child] = list
  }
  return parents
}

/** A transforming skill (SHAPESHIFT_AVALONIAN_EAGLE): how long its form lasts and the form's own spells. */
export interface RawForm {
  /** Seconds the form lasts, unless the player turns back or dies first. */
  time: number
  /** The form's spells and passives (transformations.xml), not the way back (SHAPESHIFT_HUMAN ends every form). */
  spells: string[]
}

/**
 * A shapeshifter's E (<transformation type="AVALONIAN_EAGLE" time="20">) turns the player into a form whose own
 * spells, listed in transformations.xml, do the damage: the Lightcaller's eagle hurts through AVALON_EAGLE_AIR_STRIKE
 * and AVALON_EAGLE_LASER. Kept apart from the tree: a form spell is no effect of the E (it has its own recast and
 * casts), only the E's slot is its.
 */
export function buildForms(spellsXml: string, transformationsXml: string): Record<string, RawForm> {
  const byType: Record<string, string[]> = {}
  let form: string[] | null = null
  for (const tag of scanTags(transformationsXml)) {
    if (tag.type === 'close') {
      if (tag.name === 'transformation') form = null
      continue
    }
    if (tag.name === 'transformation' && tag.attrs.uniquename) form = byType[tag.attrs.uniquename] = []
    else if (form && (tag.name === 'spell' || tag.name === 'passivespell') && tag.attrs.uniquename) form.push(tag.attrs.uniquename)
  }
  const known = new Set<string>()
  const endsForm = new Set<string>()
  const transforms: [string, string, number][] = []
  let depth = 0
  let current: string | null = null
  for (const tag of scanTags(spellsXml)) {
    if (tag.type === 'close') {
      if (depth === 2 && TOP_LEVEL.has(tag.name)) current = null
      depth--
      continue
    }
    depth++
    if (depth === 2) {
      current = TOP_LEVEL.has(tag.name) && tag.attrs.uniquename ? tag.attrs.uniquename : null
      if (current) known.add(current)
    } else if (current && tag.name === 'endtransformation') endsForm.add(current)
    else if (current && tag.name === 'transformation' && tag.attrs.type)
      transforms.push([current, tag.attrs.type, Number(tag.attrs.time ?? 0)])
  }
  const forms: Record<string, RawForm> = {}
  for (const [spell, type, time] of transforms) {
    const spells = (byType[type] ?? []).filter((s) => known.has(s) && !endsForm.has(s) && s !== spell)
    if (spells.length) forms[spell] = { time, spells }
  }
  return forms
}

/**
 * Crowd control by turning the enemy into a critter (the shapeshifter staffs' W Polymorph: a rabbit, a toad for
 * 2.5 s, no skill, no attack): <transformation cceffect="true" target="enemy…" time=…>, which spell-effects does not
 * read. On that spell only: it arrives once per target turned, the area's pulses that set it off hit the immune too.
 * Outside the data version, like the forms: the app does not read it. Spell → seconds.
 */
export function buildFormCc(spellsXml: string): Record<string, number> {
  const out: Record<string, number> = {}
  let depth = 0
  let current: string | null = null
  for (const tag of scanTags(spellsXml)) {
    if (tag.type === 'close') {
      if (depth === 2 && TOP_LEVEL.has(tag.name)) current = null
      depth--
      continue
    }
    depth++
    if (depth === 2) current = TOP_LEVEL.has(tag.name) && tag.attrs.uniquename ? tag.attrs.uniquename : null
    else if (current && tag.name === 'transformation' && tag.attrs.cceffect === 'true' && tag.attrs.target?.startsWith('enemy'))
      out[current] = Math.max(out[current] ?? 0, Number(tag.attrs.time ?? 0))
  }
  return out
}
