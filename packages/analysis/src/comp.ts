// Composition config (validated with zod): who plays which role, what counts as their drop skill,
// the expected attack order, the defensive reactions, and the detection/spatial knobs.

import { z } from 'zod'

/** Loadout slot indices (verified on a real capture: 2/3/4/5/12/13 against equipped items). */
export const SLOTS = { Q: 0, W: 1, E: 2, armor: 3, head: 4, shoes: 5, potion: 12, food: 13 } as const
export type SlotName = keyof typeof SLOTS

const slotName = z.enum(Object.keys(SLOTS) as [SlotName, ...SlotName[]])

const match = z
  .object({
    /** Main-hand weapon base names (no tier/enchant), e.g. 2H_AXE_AVALON. */
    weapons: z.array(z.string()).default([]),
    /** Any equipped item base names (armor, helmet, shoes, off hand…), e.g. ARMOR_PLATE_HELL. */
    items: z.array(z.string()).default([]),
    /**
     * Skills the player brings (any loadout slot, or seen cast), by unique name: a skill picked in Q/W
     * makes a job of its own whatever the weapon (Guard Rune on a tank's mace: a group defense besides
     * its engage), so one player can hold several jobs.
     */
    spells: z.array(z.string()).default([]),
  })
  .refine((m) => m.weapons.length + m.items.length + m.spells.length > 0, 'role.match precisa de weapons, items ou spells')

const dropSkill = z
  .object({
    /** Loadout slots whose spell is the drop skill (default: E). */
    slots: z.array(slotName).default(['E']),
    /** Spell unique-name prefixes that also count (e.g. transformed Golem skills). */
    spells: z.array(z.string()).default([]),
    /** Any non-auto-attack spell counts. */
    any: z.boolean().default(false),
  })
  .default({ slots: ['E'], spells: [], any: false })

const role = z.object({
  id: z.string(),
  label: z.string(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{3,8}$/, 'cor em hexadecimal (#rrggbb)')
    .default('#888888'),
  match,
  drop: dropSkill,
})

const attackRole = role.extend({
  /** Farther than this from where the drop was aimed, the player was not in it (default: skill range + area + on foot + boots, see reach.ts). */
  reachMeters: z.number().positive().optional(),
  /** Expected damage order; equal order = land together. */
  order: z.number(),
  /**
   * Optional: when this role must land, in ms relative to the anchor's first effect (overrides the
   * anchor mode's default rule), e.g. [-2000, -300] = up to 2 s before and at least 300 ms before.
   */
  windowMs: z.tuple([z.number(), z.number()]).optional(),
})

const defenseRole = role.extend({
  /** When the reaction must be cast, in ms relative to the start of the enemy burst. */
  windowMs: z.tuple([z.number(), z.number()]),
  /** At least this many players of the role must react within `togetherMs` of each other. */
  minTogether: z.number().int().min(1).default(1),
  togetherMs: z.number().min(0).default(1000),
  /** How long the skill protects after its cast (Demon Armor ~6 s, Hallowfall invulnerability 1 s…). */
  activeMs: z.number().min(0).max(60_000).default(4000),
  /** Farther than this from where the engage landed, the player could not have helped (default DEFENSE_REACH_METERS). */
  reachMeters: z.number().positive().optional(),
  /**
   * A cleanse: it answers crowd control already on allies, so it is expected only when the engage held
   * some of them (a stun, a root, a silence…), and after it lands.
   */
  answersCc: z.boolean().default(false),
})

/**
 * E skills that OPEN a ZvZ fight (pulls, stuns, black holes, knock-ups): in a burst each caster of
 * one weighs as two players. Damage bombs (Fire Staff, Permafrost, Realmbreaker…) are part of a
 * drop too, but do not open it: no extra weight. Matched by name prefix. Not the Great Arcane's Time Freeze
 * (it makes its targets invulnerable: a defense against their engage, an error in our drop) nor the
 * Kingmaker's smash (a 0.25 m knockback: a damage skill), nor the Bedrock Mace's Force of Nature (an 18 m
 * knockback away from the caster: a peel that throws the divers out, 2026-12-14).
 */
export const ENGAGE_SPELLS = [
  'SPINNING_SMASH', // 2H_HAMMER_AVALON (Hand of Justice: pull)
  'UNDEADHAND', // 2H_HAMMER_UNDEAD (Tombhammer)
  'GROUNDBREAKER2', // 2H_POLEHAMMER
  'HAMMERTACKLE', // 2H_HAMMER (Great Hammer)
  'RAM_CHARGE', // 2H_RAM_KEEPER (Grovekeeper)
  'GIANTSTEPS', // 2H_DUALHAMMER_HELL (Forge Hammers)
  'CRYSTALWAVE', // 2H_HAMMER_CRYSTAL (Truebolt Hammer)
  'VACUUMSLASH', // 2H_MACE_MORGANA (Camlann Mace)
  'ROOTFIELD', // 2H_FLAIL (Morning Star)
  'MACE_CRYSTAL_FRAGMENT_STORM', // MAIN_MACE_CRYSTAL (Dreadstorm Monarch)
  'SOULSHAKER', // 2H_QUARTERSTAFF_AVALON (Grailseeker)
  'BLACKHOLE', // MAIN_ARCANESTAFF_UNDEAD (Witchwork)
  'LANCE_CHARGE', // MAIN_SPEAR_LANCE_AVALON (Daybreaker)
  'PUNCHCOMBO', // 2H_IRONGAUNTLETS_HELL (Black Hands)
]

/**
 * The automatic comp (configs/comps/zvz-generica.json: every ZvZ weapon and defensive item mapped):
 * what a session uses when nobody picks or makes one.
 */
export const AUTO_COMP = 'ZvZ genérica'

export const compSchema = z.object({
  name: z.string().default('comp'),
  /** Our side. Empty = the recorders' guilds/alliances. */
  guilds: z.array(z.string()).default([]),
  alliances: z.array(z.string()).default([]),
  attack: z.object({
    /** Role whose first effect is the timeline anchor. */
    anchorRole: z.string(),
    /**
     * How the drop is built around the anchor:
     *  - 'end': the anchor closes it (kite: Permafrost last); every other role must land before it;
     *  - 'start': the anchor opens it (clap: the pull first); every other role must land after it,
     *    within followWindowMs.
     */
    anchorMode: z.enum(['end', 'start']).default('end'),
    /**
     * Optional: a drop the anchor role took no part in but this role closed (no pull, the Perma last) is
     * a kite: it is graded against this role in 'end' mode instead (one comp for clap and kite drops).
     */
    kiteAnchor: z.string().optional(),
    deadlineBeforeAnchorMs: z.number().default(500),
    /** 'start' mode: how long after the anchor the rest of the drop may still land. */
    followWindowMs: z.number().min(0).default(2500),
    /** Anchor players landing more than this after the first one are out of sync (late). */
    anchorSyncMs: z.number().min(0).default(700),
    orderToleranceMs: z.number().default(150),
    roles: z.array(attackRole),
  }),
  defense: z
    .object({
      roles: z.array(defenseRole).default([]),
    })
    .prefault({}),
  detection: z
    .object({
      /** Hostile combat pauses longer than this split engagements. */
      engagementGapSeconds: z.number().min(1).default(15),
      /** Major casts within this window form one burst. */
      burstWindowSeconds: z.number().min(0.2).max(30).default(3),
      burstMinPlayers: z.number().int().min(1).default(3),
      /** Max distance between a cast and its first effect on an opponent. */
      effectWindowMs: z.number().min(100).default(2500),
      /** Our and their bursts starting within this window = trade. */
      tradeWindowMs: z.number().min(0).default(1000),
      /** Our burst this soon after an enemy burst = counter-attack. */
      counterWindowSeconds: z.number().min(0).default(5),
      /** A player is "covered" when some recorder saw anything about them within this window. */
      coverageWindowSeconds: z.number().min(0.5).max(60).default(3),
      /** Our burst this soon after our previous one is its next wave (re-drop after resets). */
      waveGapSeconds: z.number().min(0).default(12),
      /** Enemy defensive skills used this long before our drop count as burned (bait worked). */
      baitWindowSeconds: z.number().min(0).max(60).default(8),
      /** Skills that open an engage (see ENGAGE_SPELLS): their casters weigh as two players in a burst. */
      engageSpells: z.array(z.string()).default(ENGAGE_SPELLS),
      /** An enemy burst starting this soon after the previous one ends is the same drop (its stragglers). */
      enemyFollowUpSeconds: z.number().min(0).max(30).default(4),
      /** This many of our players dying/knocked down around an enemy burst confirm it (2 casters suffice). */
      fallClusterPlayers: z.number().int().min(1).default(2),
      /** Potions/food this long after an enemy engage still count as the reaction to it (cut at death). */
      potionWindowSeconds: z.number().min(0).max(120).default(20),
      /**
       * A map stay with no fighting between the sides for this long holds two fights: each is its own battle.
       * Real lulls inside one fight (regrouping) reached 127 s in 20 recorded fights; two fights 12 min apart
       * in one map read as one (2026-12-04).
       */
      fightSplitSeconds: z.number().min(60).default(300),
    })
    // prefault: the empty object goes through the fields' own defaults (one source for each number)
    .prefault({}),
  spatial: z
    .object({
      /** Aim farther than this from the drop reference point = outlier. */
      outlierMeters: z.number().positive().default(6),
      /** Directional skills aimed more than this off the reference = wrong direction. */
      directionToleranceDegrees: z.number().positive().default(35),
    })
    .prefault({}),
})

export type Comp = z.infer<typeof compSchema>
export type AttackRole = Comp['attack']['roles'][number]
export type DefenseRole = Comp['defense']['roles'][number]
export type Role = AttackRole | DefenseRole

export function parseComp(json: unknown): Comp {
  return compSchema.parse(json)
}

/** Validates a comp and explains what is wrong in plain Portuguese (the bundled comps' test keeps them valid). */
export function checkComp(value: unknown): { comp: Comp; problems: [] } | { comp: null; problems: string[] } {
  const parsed = compSchema.safeParse(value)
  if (!parsed.success) {
    const raw = value as { attack?: { roles?: { label?: string }[] }; defense?: { roles?: { label?: string }[] } }
    const problems = parsed.error.issues.map((issue) => {
      const [section, roles, index, field] = issue.path
      if ((section === 'attack' || section === 'defense') && roles === 'roles' && typeof index === 'number') {
        const label = (section === 'attack' ? raw.attack?.roles : raw.defense?.roles)?.[index]?.label ?? `#${index + 1}`
        const who = section === 'attack' ? `Função "${label}"` : `Reação "${label}"`
        if (field === 'match') return `${who}: escolha ${section === 'attack' ? 'ao menos uma arma' : 'ao menos um item'}.`
        return `${who}: ${String(field ?? '')} inválido.`
      }
      return `${issue.path.join('.') || 'comp'}: ${issue.message}`
    })
    return { comp: null, problems: [...new Set(problems)] }
  }
  const comp = parsed.data
  const problems: string[] = []
  if (!comp.name.trim()) problems.push('Dê um nome à comp.')
  if (!comp.attack.roles.length) problems.push('Crie ao menos uma função de ataque.')
  if (!comp.attack.roles.some((r) => r.id === comp.attack.anchorRole)) problems.push('Escolha a âncora entre as funções de ataque.')
  if (comp.attack.kiteAnchor && !comp.attack.roles.some((r) => r.id === comp.attack.kiteAnchor))
    problems.push('kiteAnchor: não é uma função de ataque.')
  const ids = [...comp.attack.roles, ...comp.defense.roles].map((r) => r.id)
  if (new Set(ids).size !== ids.length) problems.push('Duas funções têm o mesmo id.')
  for (const r of [...comp.attack.roles, ...comp.defense.roles]) {
    if (r.windowMs && r.windowMs[0] > r.windowMs[1]) problems.push(`"${r.label}": a janela começa depois de terminar.`)
  }
  return problems.length ? { comp: null, problems } : { comp, problems: [] }
}
