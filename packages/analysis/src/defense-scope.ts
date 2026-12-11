// Which defensive skills protect the GROUP (hold an engage for the others) and which protect only
// whoever uses them. Checked against spells.xml (2026-11-30): a group skill puts its effect on allies
// (friendall / friendother targets: resistances, shields, cleanses, anti-pull, invisibility, heals);
// a personal one only on the caster (Purity's knockback around you + forced-movement immunity,
// Dragonslayer's CC immunity, Cleric's life saver…).
//
// A personal defense is only expected from someone the engage hit; it never "helps defend".

import { inFamily } from './util'

/** Defensive skills that protect allies (root spell names; their children count too). */
export const TEAM_DEFENSES = [
  'REFLECTAREA', // Armadura Demoníaca: +43% resistances and reflect for allies in 7 m
  'FORCESHIELD', // Armadura de Judicante: +25% resistances in an area
  'WINDWALL', // Armadura de Cavaleiro: a wall that pushes enemies back and purges them
  'MIST_WALKER', // Jaqueta de Andarilho da Névoa: group invisibility (escape)
  'DISRUPTIONIMMUNITY', // Elmo de Cavaleiro: allies in 5 m immune to pulls and slows
  'EMERGENCY_SHIELD', // Elmo de Guardião: cleanses damage effects and shields allies in 5 m
  'PURIFYING_SMOKE', // Elmo Avaloniano: cleanses allies, purges enemies
  'HOLY_DISPEL', // Santificar: heals and buffs allies, removes the enemy's ground effects
  'VOID', // Locus Malévolo
  'INVULNERABILITY', // Cajado Enigmático: protective beam
  'BLESSED_MACES', // Guardiões do Juramento
  'DIVINE_JUMP', // Queda Santa
  'SACRIFICE_HEAL', // Elmo de morto-vivo (sacrifício)
  'HOLY_ULTIMATE', // Cajado Corrompido: cleanse, heal and 2 s invulnerability for up to 20 allies in 5.5 m
  'HOLYEXPLOSION', // Cajado Sagrado Elevado: knocks enemies back, resistances for up to 10 allies in 7 m
  'ENT_CHANNEL_TREE', // Raízes Farpadas: a shield for up to 20 allies in 11 m while it channels
  'TIME_FREEZE', // Congelar Tempo (Great Arcane's E): freezes the divers of an engage, whoever they were diving
  'GUARDRUNE', // Runa Guarda (a W skill): resistances, stun and push/pull immunity for up to 10 allies in 5 m
  'CLEANSESPEED2', // Purificação Motivadora (arcane staffs' W): cleanses and speeds up allies
  'CLEANSEHEAL', // Cura Purificadora (nature staffs' W): heals and cleanses allies
  'SELF_CLEANSE', // Purificação (cowls): cleanses allies in 4 m, its user included
]

/** True when a defensive skill protects the group; false = only whoever uses it. */
export function protectsTeam(spell: string): boolean {
  return TEAM_DEFENSES.some((root) => inFamily(spell, root))
}
