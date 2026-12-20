// Battle mounts (items.xml `shopsubcategory1="battle_mount"`: Tower Chariot, Juggernaut, Colossus Beetle, battle
// basilisks…): a ZvZ job of their own. Their rider fights with the mount's spells, not the weapon's.
import { scanTags } from '../src/xml-scan'

/**
 * Battle mount unique name -> the spells that are its work in a fight (its mount spells but the sprint of the
 * shoes slot, which every mount has). Only battle mounts: an ordinary mount's spell (a jump, a sprint) is riding.
 */
export function buildBattleMounts(itemsXml: string): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  let mount: { name: string; spells: string[] } | null = null
  for (const tag of scanTags(itemsXml)) {
    if (tag.type === 'open' && tag.name === 'mount') {
      mount = tag.attrs.shopsubcategory1 === 'battle_mount' && tag.attrs.uniquename ? { name: tag.attrs.uniquename, spells: [] } : null
    } else if (tag.type === 'open' && mount && tag.name === 'mountspell' && tag.attrs.uniquename && tag.attrs.spellslot !== 'shoes') {
      mount.spells.push(tag.attrs.uniquename)
    } else if (tag.type !== 'open' && tag.name === 'mount') {
      if (mount?.spells.length) out[mount.name] = mount.spells
      mount = null
    }
  }
  return out
}
