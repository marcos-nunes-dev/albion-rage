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
  })
  .refine((m) => m.weapons.length + m.items.length > 0, 'role.match precisa de weapons ou items')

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
  color: z.string().default('#888888'),
  match,
  drop: dropSkill,
})

const attackRole = role.extend({
  /** Expected damage order; equal order = land together. */
  order: z.number(),
})

const defenseRole = role.extend({
  /** When the reaction must be cast, in ms relative to the start of the enemy burst. */
  windowMs: z.tuple([z.number(), z.number()]),
  /** At least this many players of the role must react within `togetherMs` of each other. */
  minTogether: z.number().int().min(1).default(1),
  togetherMs: z.number().default(1000),
})

export const compSchema = z.object({
  name: z.string().default('comp'),
  /** Our side. Empty = the recorders' guilds/alliances. */
  guilds: z.array(z.string()).default([]),
  alliances: z.array(z.string()).default([]),
  attack: z.object({
    /** Role whose first effect is the timeline anchor: every other role must land before it. */
    anchorRole: z.string(),
    deadlineBeforeAnchorMs: z.number().default(500),
    orderToleranceMs: z.number().default(150),
    roles: z.array(attackRole),
  }),
  defense: z
    .object({
      roles: z.array(defenseRole).default([]),
    })
    .default({ roles: [] }),
  detection: z
    .object({
      /** Hostile combat pauses longer than this split engagements. */
      engagementGapSeconds: z.number().default(15),
      /** Major casts within this window form one burst. */
      burstWindowSeconds: z.number().default(3),
      burstMinPlayers: z.number().int().default(3),
      /** Max distance between a cast and its first effect on an opponent. */
      effectWindowMs: z.number().default(2500),
      /** Our and their bursts starting within this window = trade. */
      tradeWindowMs: z.number().default(1000),
      /** Our burst this soon after an enemy burst = counter-attack. */
      counterWindowSeconds: z.number().default(5),
      /** A player is "covered" when some recorder saw anything about them within this window. */
      coverageWindowSeconds: z.number().default(3),
    })
    .default({
      engagementGapSeconds: 15,
      burstWindowSeconds: 3,
      burstMinPlayers: 3,
      effectWindowMs: 2500,
      tradeWindowMs: 1000,
      counterWindowSeconds: 5,
      coverageWindowSeconds: 3,
    }),
  spatial: z
    .object({
      /** Aim farther than this from the drop reference point = outlier. */
      outlierMeters: z.number().default(6),
      /** Directional skills aimed more than this off the reference = wrong direction. */
      directionToleranceDegrees: z.number().default(35),
    })
    .default({ outlierMeters: 6, directionToleranceDegrees: 35 }),
})

export type Comp = z.infer<typeof compSchema>
export type AttackRole = Comp['attack']['roles'][number]
export type DefenseRole = Comp['defense']['roles'][number]
export type Role = AttackRole | DefenseRole

export function parseComp(json: unknown): Comp {
  return compSchema.parse(json)
}

/** Validates a comp and explains what is wrong in plain Portuguese (for the comp editor). */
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
  return problems.length ? { comp: null, problems } : { comp, problems: [] }
}
