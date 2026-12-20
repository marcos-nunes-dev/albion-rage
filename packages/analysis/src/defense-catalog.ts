// The ZvZ defensive answers we look for on the ENEMY side, independent of our comp (their comp is
// unknown). A player may carry several (armor + helmet + a skill like Guard Rune on a tank). Same items, slots and protection times as the generic comp's defense roles
// (configs/comps/zvz-generica.json; a test keeps both in sync). Labels use the names callers say.

import type { DefenseRole } from './comp'

const role = (
  id: string,
  label: string,
  match: { weapons?: string[]; items?: string[]; spells?: string[] },
  // a skill picked in Q/W counts by its own name, whatever slot it sits in
  slot: DefenseRole['drop']['slots'][number] | 'skill',
  activeMs: number,
  answersCc = false,
): DefenseRole => ({
  id,
  label,
  color: '#888888',
  match: { weapons: match.weapons ?? [], items: match.items ?? [], spells: match.spells ?? [] },
  drop: slot === 'skill' ? { slots: [], spells: match.spells ?? [], any: false } : { slots: [slot], spells: [], any: false },
  windowMs: [0, 0],
  minTogether: 1,
  togetherMs: 1000,
  activeMs,
  answersCc,
})

export const ENEMY_DEFENSES: DefenseRole[] = [
  role('demon', 'Demon', { items: ['ARMOR_PLATE_HELL'] }, 'armor', 6000),
  role('judicator', 'Judicator', { items: ['ARMOR_PLATE_KEEPER'] }, 'armor', 8000),
  role('knightarmor', 'Knight Armor', { items: ['ARMOR_PLATE_SET2'] }, 'armor', 5000),
  role('dragon', 'Dragonslayer', { items: ['ARMOR_LEATHER_DRAGON'] }, 'armor', 5000),
  role('mistwalker', 'Mistwalker', { items: ['ARMOR_LEATHER_FEY'] }, 'armor', 5000),
  role('cleric', 'Cleric', { items: ['ARMOR_CLOTH_SET2'] }, 'armor', 4500),
  role('purity', 'Purity', { items: ['ARMOR_CLOTH_AVALON'] }, 'armor', 1500),
  role('knight', 'Knight Helmet', { items: ['HEAD_PLATE_SET2'] }, 'head', 5000),
  role('guardian', 'Guardian', { items: ['HEAD_PLATE_SET3'] }, 'head', 4000),
  role('avalonhelm', 'Avalon Helmet', { items: ['HEAD_PLATE_AVALON'] }, 'head', 1000),
  role('locus', 'Locus', { weapons: ['2H_ENIGMATICORB_MORGANA'] }, 'E', 6000),
  role('enigmatic', 'Enigmatic', { weapons: ['2H_ENIGMATICSTAFF'] }, 'E', 4000),
  role('oathkeepers', 'Oathkeepers', { weapons: ['2H_DUALMACE_AVALON'] }, 'E', 4000),
  role('hallowfall', 'Hallowfall', { weapons: ['MAIN_HOLYSTAFF_AVALON'] }, 'E', 1000),
  role('fallen', 'Fallen', { weapons: ['2H_HOLYSTAFF_HELL'] }, 'E', 2000),
  role('holyexplosion', 'Great Holy Staff', { weapons: ['2H_HOLYSTAFF'] }, 'E', 2500),
  // the Great Arcane freezes the divers of an engage (they turn invulnerable, and so does nobody else). Named as the
  // skill itself (gd.spellLabel), as our own freeze's row in a drop is: one name for it
  role('timefreeze', 'Congelar Tempo', { weapons: ['2H_ARCANESTAFF'] }, 'E', 2500),
  // the Bedrock Mace's Force of Nature throws the divers 18 m away: a peel, never a drop opener (2026-12-14)
  role('forceofnature', 'Force of Nature', { weapons: ['MAIN_ROCKMACE_KEEPER'] }, 'E', 2000),
  role('guardrune', 'Guard Rune', { spells: ['GUARDRUNE'] }, 'skill', 5000),
  // a 3 s channel, then a 3 s shield with immunity to forced movement: it still answers a pull 2.6 s after it
  role('barbedroots', 'Barbed Roots', { spells: ['ENT_CHANNEL_TREE'] }, 'skill', 6000),
  // cleanses picked as a skill: the arcane staffs' W, the nature staffs' W, the cowls' Purification
  role('cleanse_arcane', 'Motivating Cleanse', { spells: ['CLEANSESPEED2'] }, 'skill', 500, true),
  role('cleanse_nature', 'Cleansing Heal', { spells: ['CLEANSEHEAL'] }, 'skill', 500, true),
  role('cleanse_cowl', 'Purification (cowl)', { spells: ['SELF_CLEANSE'] }, 'skill', 500, true),
]

/**
 * Their battle mounts' defenses, shown on our drops ("Escudo Torre deles ativo"; 2026-12-19). Never a job of ours to
 * judge (our riders fight with the mount: world.ts battleMountOf), so not in the generic comp. Named as the skills
 * (gd.spellLabel), protection as the game's buff: the Tower Shield's 20 s, the Bastion's 5 pulses, the Mammoth's 2 × 14.5 s.
 */
export const ENEMY_MOUNT_DEFENSES: DefenseRole[] = [
  role('towershield', 'Escudo Torre', { spells: ['MOUNTSPELL_CHARIOT_DEFENSESTATION'] }, 'skill', 20_000),
  role('bastionshield', 'Baluarte', { spells: ['MOUNTSPELL_BASTION_SHIELD_CHANNEL'] }, 'skill', 5000),
  role('protectionaura', 'Cobertura!', { spells: ['MOUNTSPELL_PROTECTIONAURA'] }, 'skill', 29_000),
]

/** Every answer we look for on the enemy side: their gear's and skills' (ENEMY_DEFENSES) and their battle mounts'. */
export const ENEMY_ANSWERS: DefenseRole[] = [...ENEMY_DEFENSES, ...ENEMY_MOUNT_DEFENSES]
