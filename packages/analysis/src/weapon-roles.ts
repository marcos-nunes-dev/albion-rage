// The role a weapon usually plays in a ZvZ, for reading comps (a hint about the player's job, not
// what they did in the fight). Curated for the ZvZ weapons (some read like support and are damage,
// e.g. Evensong, Rotcaller); healers by family; anything else is damage.
//
// By weapon, not by build: a weapon's Q and W come from its whole family (the Icicle Staff takes the
// Frost Staff's), only its E is its own, and the game data cannot tell a support Q from a damage one.
// The weapon (with its E) is what sets the job in a comp; the guilds' own use decides the doubtful ones
// (Rootbound, Icicle, Occult and Shadowcaller as support: a ZvZ caller's call, 2026-12-04).

export type WeaponRole = 'Tanque / engage' | 'Suporte' | 'Cura' | 'Dano'

/** Display order: front line first, damage last. */
export const WEAPON_ROLES: WeaponRole[] = ['Tanque / engage', 'Suporte', 'Cura', 'Dano']

/**
 * A player whose weapon no recorder saw (no gear, no skill of it): its job is not guessed (the user's
 * decision, 2026-12-10), and the player stays out of every average, ranking and role comparison.
 */
export const UNSEEN_WEAPON = 'Arma não vista'
/**
 * A player who fought on a battle mount (Tower Chariot, Juggernaut…; world.ts battleMountOf): a job of its own, with
 * the mount's spells. Like UNSEEN_WEAPON, out of the weapon roles' averages, rankings and comparisons.
 */
export const BATTLE_MOUNT = 'Montaria de batalha'
export type PlayerRole = WeaponRole | typeof UNSEEN_WEAPON | typeof BATTLE_MOUNT

/** A role compared with the others of the same weapon role (averages, rankings, peers): not unseen, not a battle mount. */
export const comparableRole = (role: PlayerRole): role is WeaponRole => role !== UNSEEN_WEAPON && role !== BATTLE_MOUNT

/** Each role's players, as every surface names them (the role duel, the notes, the comps picture). */
export const ROLE_PLURAL: Record<WeaponRole, string> = { 'Tanque / engage': 'Tanques', Suporte: 'Suportes', Cura: 'Curadores', Dano: 'DPS' }

/** The role of a player's weapon, or UNSEEN_WEAPON when no recorder saw it. */
export const playerRole = (base: string | null | undefined): PlayerRole => (base ? weaponRole(base) : UNSEEN_WEAPON)

/** Weapon base name (no tier/enchant) -> role, for the weapons whose ZvZ job is clear. */
const CURATED: Record<string, WeaponRole> = {
  // front line: pulls, stuns, knock-ups that open or hold a fight
  '2H_HAMMER_AVALON': 'Tanque / engage', // Hand of Justice
  '2H_HAMMER_UNDEAD': 'Tanque / engage', // Tombhammer
  '2H_POLEHAMMER': 'Tanque / engage',
  '2H_HAMMER': 'Tanque / engage', // Great Hammer
  MAIN_HAMMER: 'Tanque / engage',
  '2H_RAM_KEEPER': 'Tanque / engage', // Grovekeeper
  '2H_DUALHAMMER_HELL': 'Tanque / engage', // Forge Hammers
  '2H_HAMMER_CRYSTAL': 'Tanque / engage', // Truebolt Hammer
  MAIN_ROCKMACE_KEEPER: 'Tanque / engage', // Bedrock Mace
  '2H_MACE_MORGANA': 'Tanque / engage', // Camlann Mace
  MAIN_MACE: 'Tanque / engage',
  '2H_MACE': 'Tanque / engage', // Heavy Mace
  '2H_FLAIL': 'Tanque / engage', // Morning Star
  MAIN_MACE_CRYSTAL: 'Tanque / engage', // Dreadstorm Monarch
  '2H_QUARTERSTAFF_AVALON': 'Tanque / engage', // Grailseeker
  MAIN_ARCANESTAFF_UNDEAD: 'Tanque / engage', // Witchwork (black hole)
  MAIN_SPEAR_LANCE_AVALON: 'Tanque / engage', // Daybreaker
  '2H_IRONGAUNTLETS_HELL': 'Tanque / engage', // Black Hands
  '2H_SHAPESHIFTER_KEEPER': 'Tanque / engage', // Earthrune (the Golem opens the drop)
  '2H_SHAPESHIFTER_CRYSTAL': 'Tanque / engage', // Stillgaze: the cobra's gaze stuns 3 s in a cone (Marcos, 2026-12-14)
  // support: shields, cleanses, resets, debuffs on the enemy
  MAIN_ARCANESTAFF: 'Suporte',
  '2H_ARCANESTAFF': 'Suporte', // Great Arcane
  '2H_ENIGMATICSTAFF': 'Suporte',
  '2H_ENIGMATICORB_MORGANA': 'Suporte', // Malevolent Locus
  '2H_DUALMACE_AVALON': 'Suporte', // Oathkeepers
  MAIN_MACE_HELL: 'Suporte', // Incubus
  '2H_COMBATSTAFF_MORGANA': 'Suporte', // Black Monk
  '2H_ROCKSTAFF_KEEPER': 'Suporte', // Staff of Balance
  '2H_SHAPESHIFTER_SET2': 'Suporte', // Rootbound
  '2H_ICEGAUNTLETS_HELL': 'Suporte', // Icicle Staff
  '2H_ARCANESTAFF_HELL': 'Suporte', // Occult
  MAIN_CURSEDSTAFF_AVALON: 'Suporte', // Shadowcaller
  MAIN_CURSEDSTAFF_UNDEAD: 'Suporte', // Lifecurse
  // damage that reads like support but is not
  '2H_SHAPESHIFTER_AVALON': 'Dano', // Lightcaller: the eagle's dive is an AoE burst (Marcos, 2026-12-14)
  '2H_ARCANE_RINGPAIR_AVALON': 'Dano', // Evensong
  MAIN_CURSEDSTAFF_CRYSTAL: 'Dano', // Rotcaller
}

/** Role of a weapon base name: curated, else healers by family, else damage. */
export function weaponRole(base: string | null | undefined): WeaponRole {
  if (!base) return 'Dano'
  return CURATED[base] ?? (/HOLYSTAFF|DIVINESTAFF|NATURESTAFF|WILDSTAFF/.test(base) ? 'Cura' : 'Dano')
}
