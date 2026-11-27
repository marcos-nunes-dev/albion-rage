// Composition config: who plays which role, the expected damage order, and detection knobs.

export interface Role {
  id: string
  label: string
  /** Expected damage order; equal order = land together. */
  order: number
  color: string
  /** Weapon base names (no tier/enchant), e.g. 2H_AXE_AVALON. */
  weapons: string[]
  /** Omitted = weapon E from items.xml; 'any' = any spell; or spell name prefixes. */
  dropSpells?: 'any' | string[]
}

export interface CompConfig {
  guilds?: string[]
  alliances?: string[]
  /** Role whose first hit is the timeline anchor (Permafrost Prism explosion). */
  anchorRole: string
  deadlineBeforeAnchorMs?: number
  orderToleranceMs?: number
  dropGapSeconds?: number
  minDropPlayers?: number
  presenceWindowSeconds?: number
  roles: Role[]
}

export function roleForWeapon(config: CompConfig, base: string): Role | null {
  return config.roles.find((role) => role.weapons.includes(base)) ?? null
}
