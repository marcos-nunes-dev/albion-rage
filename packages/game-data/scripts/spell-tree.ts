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
