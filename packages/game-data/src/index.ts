// Lookups over the pre-processed game metadata (see scripts/generate.ts).
// This module does no I/O: callers pass the JSON (see `@ang/game-data/node` for disk loading).

export type CodeMap = Record<string, number>

/** [uniqueName, recastSeconds, category] */
export type RawSpell = [string, number, string]
/** [uniqueName, englishName] */
export type RawItem = [string, string]

/** [type, seconds]: stun/root/silence/… use the spell time; knockback/pull use distance / speed. */
export type CcEffect = [type: string, seconds: number]
/** [stat, value (negative fraction), seconds] */
export type PierceEffect = [stat: 'physicalarmor' | 'magicresistance', value: number, seconds: number]
/**
 * How a spell is aimed: `ground` (point on the ground), `direction` (cone/line from the caster),
 * `unit` (a target entity), `self` (centered on the caster), `other`.
 */
export type SpellTargeting = 'ground' | 'direction' | 'unit' | 'self' | 'other'

/**
 * [slot, amount, relative]: the spell cuts the caster's cooldown of a loadout slot
 * (Q/W/E/armor/head/shoes/potion/all). relative = fraction of the cooldown (1 = full reset), else seconds.
 */
export type CooldownReset = [slot: string, amount: number, relative: boolean]
/**
 * [value, seconds, who]: a short "magic cooldown reduction" buff that makes cooldowns run faster while
 * it lasts (Assassin Hood, Royal Jacket banner). who = 'self' (the caster) or 'ally' (others it reaches); a
 * negative value on 'enemy' slows the cooldowns of the enemies it reaches (the Dragon hood's Flare).
 */
export type CooldownHaste = [value: number, seconds: number, who: 'self' | 'ally' | 'enemy']

export interface RawSpellEffects {
  t: SpellTargeting
  cc?: CcEffect[]
  pierce?: PierceEffect[]
  reset?: CooldownReset[]
  haste?: CooldownHaste[]
  /** Kept only inside these spells' areas/auras, for their seconds (Royal Jacket's aura): [spell, seconds]. */
  z?: [spell: string, seconds: number][]
  /** It (or what it sets off) helps allies: a buff, shield, immunity, heal, cleanse… on friendly targets. */
  a?: true
  /** Its CC sits only on spells a cleanse does not remove (category neither crowdcontrol nor debuff: a Time Freeze). */
  nc?: true
}

export interface GameDataMeta {
  /** Short hash of the sources; recorded in every segment. */
  version: string
  generatedAt: string
  /** Size of the full spell table (sparse fixtures keep the real bound for range validation). */
  spellCount?: number
}

export interface RawGameData {
  codes: { events: CodeMap; operations: CodeMap }
  /** Dense array (generated) or sparse index -> spell map (test fixtures). */
  spells: RawSpell[] | Record<string, RawSpell>
  items: Record<string, RawItem>
  /** Weapon base name -> E-slot spell unique names. */
  weaponSpells: Record<string, string[]>
  /** Spell unique name -> effects. */
  spellEffects: Record<string, RawSpellEffects>
  /** Item base name -> selectable active spells (armor, helmet, shoes, offhand). */
  itemSpells: Record<string, string[]>
  /** Spell unique name -> the spells that set it off (optional: older data, fixtures). */
  spellTree?: Record<string, string[]>
  /** Transforming skill (a shapeshifter's E) -> its form's length (s) and spells (optional: older data, fixtures). */
  forms?: Record<string, { time: number; spells: string[] }>
  /** Spell -> seconds of the Polymorph's critter CC, merged into spellEffects as 'polymorph' (optional: older data). */
  formCc?: Record<string, number>
  /** Spell -> its CC on players, where spellEffects lists the mobs' too (optional: older data); replaces spellEffects' cc. */
  playerCc?: Record<string, CcEffect[]>
  /** Battle mount unique name -> the spells that are its work, its sprint left out (optional: older data, fixtures). */
  battleMounts?: Record<string, string[]>
  /** Spell -> [the damage cut it puts on an enemy (0.4 = -40%), its seconds] (optional: older data). */
  damageDown?: Record<string, [number, number]>
  /** Spell -> seconds after its cast its effects can still land on an enemy (optional: older data). */
  landingSpans?: Record<string, number>
  /** Spell -> its nominal cast time plus hit delay, seconds (optional: older data). */
  castDelays?: Record<string, number>
  meta: GameDataMeta
  /** Spell unique name -> Brazilian Portuguese display name (optional, display only). */
  spellNames?: Record<string, string>
  /** Item base name (no tier) -> Brazilian Portuguese display name (optional, display only). */
  itemNames?: Record<string, string>
  /** The same names in English (optional, display only: the site in English). */
  spellNamesEn?: Record<string, string>
  itemNamesEn?: Record<string, string>
  /** Cluster id -> map name (optional, display only). */
  clusterNames?: Record<string, string>
  /** Spell unique name -> radius (m) of the area the game draws (optional, display only). */
  spellAreas?: Record<string, number>
  /** Per spell: [cast range m, dash m (a movement skill aimed at the ground), move speed bonus, its seconds]. */
  spellReach?: Record<string, [number, number, number, number]>
  /** Per spell: the area's shape (see SpellShape), names/spell-shapes.json. */
  spellShapes?: Record<string, ['circle', number, number] | ['cone', number, number, number, number] | ['line', number, number, number]>
  /** The zone's top-down image (names/minimaps, Albion Rage's own drawings), read on demand. */
  minimap?: (cluster: string) => Minimap | null
}

/** A zone's top-down image, north up, 1 px = 1 m. Display only. */
export interface Minimap {
  /** PNG as a data URI (the report is self-contained). */
  src: string
  /** World area the image covers: [x, y] of its south-west corner, then its width and height (m). */
  bounds: [number, number, number, number]
}

export interface SpellEffects {
  targeting: SpellTargeting
  cc: CcEffect[]
  pierce: PierceEffect[]
  reset: CooldownReset[]
  haste: CooldownHaste[]
  /** Kept only inside these spells' areas/auras, for their seconds: [spell, seconds]. */
  zones: [spell: string, seconds: number][]
  /** It (or what it sets off) helps allies (spells.xml friendly-target effects): support, not only its user. */
  helpsAllies: boolean
  /** A cleanse (CLEANSE: crowdcontrol, debuff) can remove its CC; false for a Time Freeze (category instant). */
  cleansable: boolean
}

/**
 * A spell's area: a circle at the target (atCaster false) or around the caster; a cone from the caster
 * (angle in degrees, inner/outer radius); a line from the caster (width × length). `offset`: meters
 * along the cast direction where the cone/line starts (negative = behind the caster).
 */
export type SpellShape =
  | { kind: 'circle'; radius: number; atCaster: boolean }
  | { kind: 'cone'; angle: number; radius: number; inner: number; offset: number }
  | { kind: 'line'; width: number; length: number; offset: number }

export interface SpellReach {
  /** Cast range (m): how far from the caster the skill can be aimed. */
  range: number
  /** A movement skill aimed at the ground (blink, jump, dash): meters it moves the caster. */
  dash: number
  /** A move speed buff: bonus (0.55 = +55%) and how long it lasts (s). */
  speedBonus: number
  speedSeconds: number
}

export interface Spell {
  index: number
  name: string
  recast: number
  category: string
}

export interface Item {
  index: number
  uniqueName: string
  name: string
  /** Unique name without tier and enchantment, e.g. 2H_AXE_AVALON. */
  base: string
  /** Not seen: the weapon told by the E its holder cast (tier and enchantment unknown). */
  guessed?: true
}

export interface GameData {
  version: string
  spellCount: number
  events: CodeMap
  operations: CodeMap
  eventName(code: number): string
  operationName(code: number): string
  spell(index: number): Spell
  item(index: number): Item | null
  weaponESpells(base: string | undefined): string[]
  /** The weapon whose E this spell is (every weapon's E is its own), null for any other spell. */
  weaponOfESpell(name: string): string | null
  spellIndex(name: string): number
  itemIndex(uniqueName: string): number
  spellEffects(name: string): SpellEffects
  /** The spells that set this one off (a skill's damage under another name: CURSEDOT_EFFECT ← CURSED_SPLAT_EFFECT). */
  spellParents(name: string): string[]
  /**
   * The spells this one sets off: its children in the spell tree and the spells named under it (MACELEAP ->
   * MACELEAP_EFFECT), nearest first. What a cast does (its CC, its area) is often on them, not on the cast itself.
   */
  spellChildren(name: string): string[]
  /** The transforming skill whose form this spell is (AVALON_EAGLE_AIR_STRIKE -> SHAPESHIFT_AVALONIAN_EAGLE), else null. */
  formOf(name: string): string | null
  /** Seconds a transforming skill's form lasts (SHAPESHIFT_AVALONIAN_EAGLE -> 20), null for any other spell. */
  formSeconds(name: string): number | null
  /** A transforming skill's form spells (SHAPESHIFT_AVALONIAN_EAGLE -> AVALON_EAGLE_LASER, …), empty for any other. */
  formSpells(name: string): string[]
  itemSpells(base: string | undefined): string[]
  /**
   * The battle mounts (Tower Chariot, Juggernaut…) this spell is the work of (several: the silver, gold and crystal
   * ones share theirs), empty for any other spell: an ordinary mount's jump or sprint is riding, not fighting.
   */
  battleMountsOf(spell: string): string[]
  /** The cut this spell puts on the damage of the enemy it is on (a Tower Chariot's barrel: 0.4 for 6 s), else null. */
  damageDown(spell: string): { cut: number; seconds: number } | null
  /**
   * How long after it is cast this spell's effects can still land on an enemy, in seconds: its cast and hit delay, its
   * areas' time (a Spirit Hunter's 4 s trail), its channel, and what those set off. 0 when short or unknown.
   */
  landingSeconds(spell: string): number
  /** A spell's nominal cast time plus its hit delay (spells.xml castingtime + hitdelay, no cast speed), seconds; 0 unknown. */
  castDelaySeconds(spell: string): number
  /**
   * The longest CC, in seconds, a player's skill (a weapon's, an item's or a battle mount's, and the spells they set
   * off) puts on another player, of these kinds (every kind when not given): how far back a CC can still hold
   * someone (a Behemoth's barrel silences 6.7 s). 0 without the data.
   */
  longestPlayerCc(kinds?: ReadonlySet<string>): number
  /** Display name of a spell (PT-BR, or English); child spells (X_EFFECT…) take their parent's; else the unique name. */
  spellLabel(name: string, lang?: 'pt' | 'en'): string
  /** Display name of an item: base name + tier.enchant ("Queda Santa 8.3", "Hallowfall 8.3"), else its English name. */
  itemLabel(item: Item, lang?: 'pt' | 'en'): string
  /** Map name of a cluster id ("2340" -> "Skysand Ridge"), null when unknown. */
  clusterName(id: string | null): string | null
  /** Top-down image of a cluster, null when none was generated. */
  minimap(id: string | null): Minimap | null
  /**
   * Radius (m) of a spell's area, null when it has none. The same footprint as spellShape (one spell for both): its
   * own, else its nearest child's (a cast's area is often on its _EFFECT: PBAOE_PULL's 7 m), else its parent's.
   */
  spellArea(name: string): number | null
  /** How far a spell reaches and moves its caster (null when unknown). */
  spellReach(name: string): SpellReach | null
  /**
   * The area a spell hits, as the game draws it (shape, else area radius as a circle), from the same footprint as
   * spellArea: its own, else its nearest child's (largest), else its nearest parent's by name.
   */
  spellShape(name: string): SpellShape | null
}

/**
 * How big a spell's area is (m): a circle's radius, a cone's radius past its offset, a rectangle's farthest corner (a
 * line starts `offset` m ahead of the caster: createGameData). Compares footprints (the largest child wins).
 */
export function shapeExtent(shape: SpellShape | null): number {
  if (!shape) return 0
  if (shape.kind === 'circle') return shape.radius
  if (shape.kind === 'cone') return shape.radius + shape.offset
  return Math.hypot(Math.max(Math.abs(shape.offset), shape.offset + shape.length), shape.width / 2)
}

/** A spell's footprint: the shape the game draws and its area radius (null when only a shape is drawn), from one spell. */
interface Footprint {
  shape: SpellShape
  radius: number | null
}

const NO_EFFECTS: SpellEffects = {
  targeting: 'other',
  cc: [],
  pierce: [],
  reset: [],
  haste: [],
  zones: [],
  helpsAllies: false,
  cleansable: true,
}

export function createGameData(raw: RawGameData): GameData {
  const eventNames = invert(raw.codes.events)
  const operationNames = invert(raw.codes.operations)
  const spells = raw.spells as Record<string, RawSpell | undefined>
  const items = raw.items as Record<string, RawItem | undefined>

  let spellIndexByName: Map<string, number> | null = null
  let formOfSpell: Map<string, string> | null = null
  let itemIndexByName: Map<string, number> | null = null
  let weaponByE: Map<string, string> | null = null
  let mountsBySpell: Map<string, string[]> | null = null
  let playerSpells: string[] | null = null
  const longestBy = new Map<ReadonlySet<string> | undefined, number>()

  const spellCount =
    raw.meta.spellCount ?? (Array.isArray(raw.spells) ? raw.spells.length : Math.max(0, ...Object.keys(raw.spells).map(Number)) + 1)

  // One way to read a spell's footprint (its area radius, its shape), whatever asks: the spell's own, else its nearest
  // child's (the game often puts a cast's area on its _EFFECT or a sub-spell: PBAOE_PULL's 7 m pull is on
  // PBAOE_PULL_EFFECT; 2026-12-20 audit, a Mace's W pull on 5 read no area and "não usou"), else its parent's
  // (FROST_ULTIMATE_EFFECT -> FROST_ULTIMATE). Children: the spell tree's, and the names under it (X_…).
  let footprintKids: Map<string, string[]> | null = null
  let spellKids: Map<string, string[]> | null = null
  const kidsOf = (key: string): string[] => {
    if (!footprintKids) {
      footprintKids = new Map()
      const add = (parent: string, child: string) => {
        const list = footprintKids?.get(parent) ?? []
        if (!list.includes(child)) footprintKids?.set(parent, [...list, child])
      }
      for (const [child, parents] of Object.entries(raw.spellTree ?? {})) for (const p of parents) add(p, child)
      const named = new Set([...Object.keys(raw.spellAreas ?? {}), ...Object.keys(raw.spellShapes ?? {})])
      for (const n of named)
        for (let i = n.lastIndexOf('_'); i > 0; i = n.lastIndexOf('_', i - 1)) {
          add(n.slice(0, i), n)
          // up to its nearest named parent (a name of its own data, or its parent in the tree)
          if (named.has(n.slice(0, i)) || raw.spellTree?.[n]?.includes(n.slice(0, i))) break
        }
    }
    return footprintKids.get(key) ?? []
  }
  // the nearest children that have it (the largest of them: a sub-spell's small splash never hides the main area)
  const nearestKid = <T>(key: string, own: (key: string) => T | null, size: (x: T) => number): T | null => {
    const seen = new Set([key])
    let frontier = [key]
    for (let depth = 0; depth < 4 && frontier.length; depth++) {
      const next = frontier.flatMap(kidsOf).filter((k) => !seen.has(k) && (seen.add(k), true))
      const found = next.map(own).filter((x): x is T => x != null)
      if (found.length) return found.reduce((a, b) => (size(b) > size(a) ? b : a))
      frontier = next
    }
    return null
  }
  const ownArea = (key: string): number | null => raw.spellAreas?.[key] || null
  const drawn = (key: string): SpellShape | null => {
    const own = raw.spellShapes?.[key]
    if (own?.[0] === 'circle') return { kind: 'circle', radius: own[1], atCaster: own[2] === 1 }
    if (own?.[0] === 'cone') return { kind: 'cone', angle: own[1], radius: own[2], inner: own[3], offset: own[4] }
    // the data gives a rectangle's center ahead of the caster (73 of its 194 lines have offset = length / 2: they start
    // on the caster); 0 is a missile's path from the caster. Kept as where it starts, the one reading of every user
    // (the reach, the area's center, the drawing on the map; 2026-12-20 review: two readings disagreed)
    if (own?.[0] === 'line') return { kind: 'line', width: own[1], length: own[2], offset: own[3] > 0 ? own[3] - own[2] / 2 : 0 }
    return null
  }
  const circle = (radius: number | null): SpellShape | null => (radius ? { kind: 'circle', radius, atCaster: false } : null)
  /** A spell's own footprint: what the game draws for it (else its area as a circle), and its area radius. */
  const ownFootprint = (key: string): Footprint | null => {
    const radius = ownArea(key)
    const shape = drawn(key) ?? circle(radius)
    return shape ? { shape, radius } : null
  }
  const footprints = new Map<string, Footprint | null>()
  /**
   * The one footprint of a spell, shape and radius from the same spell: its own, else its nearest children's (the
   * largest: the cast's area is often on its _EFFECT, PBAOE_PULL's 7 m), else its nearest parent's by name (an effect
   * takes its cast's: FROST_ULTIMATE_EFFECT -> FROST_ULTIMATE). spellArea and spellShape both read it (2026-12-20 review:
   * the area went own -> parent -> child and the shape own -> child -> parent, and could disagree on one drawing).
   */
  const footprintOf = (name: string): Footprint | null => {
    const key = name.split('#')[0] as string
    if (!footprints.has(key)) {
      let found = ownFootprint(key) ?? nearestKid(key, ownFootprint, (f) => shapeExtent(f.shape))
      for (let k = key.slice(0, Math.max(0, key.lastIndexOf('_'))); !found && k; k = k.slice(0, Math.max(0, k.lastIndexOf('_'))))
        found = ownFootprint(k)
      footprints.set(key, found)
    }
    return footprints.get(key) ?? null
  }
  const areaOf = (name: string): number | null => footprintOf(name)?.radius ?? null
  const shapeOf = (name: string): SpellShape | null => footprintOf(name)?.shape ?? null
  const api: GameData = {
    version: raw.meta.version,
    spellCount,
    events: raw.codes.events,
    operations: raw.codes.operations,
    eventName: (code) => eventNames[code] ?? `Event${code}`,
    operationName: (code) => operationNames[code] ?? `Op${code}`,
    spell: (index) => {
      const s = spells[index]
      return s ? { index, name: s[0], recast: s[1], category: s[2] } : { index, name: `SPELL_${index}`, recast: 0, category: '' }
    },
    item: (index) => {
      const it = items[index]
      return it ? { index, uniqueName: it[0], name: it[1], base: baseItemName(it[0]) } : null
    },
    weaponESpells: (base) => (base ? (raw.weaponSpells[base] ?? []) : []),
    weaponOfESpell: (name) => {
      weaponByE ??= new Map(Object.entries(raw.weaponSpells).flatMap(([base, es]) => es.map((e) => [e, base] as const)))
      return weaponByE.get(name) ?? null
    },
    spellIndex: (name) => {
      spellIndexByName ??= indexByName(spells)
      return spellIndexByName.get(name) ?? -1
    },
    itemIndex: (uniqueName) => {
      itemIndexByName ??= indexByName(items)
      return itemIndexByName.get(uniqueName) ?? -1
    },
    spellEffects: (name) => {
      const e = raw.spellEffects[name]
      const critter = raw.formCc?.[name]
      // the CC on players (we judge players), never the mobs' longer one listed beside it
      const cc = raw.playerCc?.[name] ?? e?.cc ?? []
      const out = e
        ? {
            targeting: e.t,
            cc,
            pierce: e.pierce ?? [],
            reset: e.reset ?? [],
            haste: e.haste ?? [],
            zones: e.z ?? [],
            helpsAllies: e.a === true,
            cleansable: e.nc !== true,
          }
        : NO_EFFECTS
      return critter ? { ...out, cc: [...out.cc, ['polymorph', critter] as CcEffect] } : out
    },
    spellParents: (name) => raw.spellTree?.[name.split('#')[0] as string] ?? [],
    spellChildren: (name) => {
      const key = name.split('#')[0] as string
      if (!spellKids) {
        spellKids = new Map()
        const add = (parent: string, child: string) => {
          const list = spellKids?.get(parent) ?? []
          if (!list.includes(child)) spellKids?.set(parent, [...list, child])
        }
        for (const [child, parents] of Object.entries(raw.spellTree ?? {})) for (const p of parents) add(p, child)
        const names = new Set(Object.values(spells).flatMap((s) => (s ? [s[0]] : [])))
        // under its nearest named parent only (X_A_EFFECT is X_A's, not X's, when X_A is a spell)
        for (const n of names)
          for (let i = n.lastIndexOf('_'); i > 0; i = n.lastIndexOf('_', i - 1))
            if (names.has(n.slice(0, i))) {
              add(n.slice(0, i), n)
              break
            }
      }
      return spellKids.get(key) ?? []
    },
    formOf: (name) => {
      formOfSpell ??= new Map(Object.entries(raw.forms ?? {}).flatMap(([e, f]) => f.spells.map((s): [string, string] => [s, e])))
      return formOfSpell.get(name.split('#')[0] as string) ?? null
    },
    formSeconds: (name) => raw.forms?.[name.split('#')[0] as string]?.time ?? null,
    formSpells: (name) => raw.forms?.[name.split('#')[0] as string]?.spells ?? [],
    itemSpells: (base) => (base ? (raw.itemSpells[base] ?? []) : []),
    battleMountsOf: (spell) => {
      if (!mountsBySpell) {
        mountsBySpell = new Map()
        for (const [mount, spells] of Object.entries(raw.battleMounts ?? {}))
          for (const s of spells) mountsBySpell.set(s, [...(mountsBySpell.get(s) ?? []), mount])
      }
      return mountsBySpell.get(spell.split('#')[0] as string) ?? []
    },
    damageDown: (spell) => {
      const d = raw.damageDown?.[spell.split('#')[0] as string]
      return d ? { cut: d[0], seconds: d[1] } : null
    },
    landingSeconds: (spell) => raw.landingSpans?.[spell.split('#')[0] as string] ?? 0,
    castDelaySeconds: (spell) => raw.castDelays?.[spell.split('#')[0] as string] ?? 0,
    longestPlayerCc: (kinds) => {
      const known = longestBy.get(kinds)
      if (known != null) return known
      if (!playerSpells) {
        // the skills players bring, then what they set off (a few levels: an effect's area's effect)
        const children = new Map<string, string[]>()
        for (const [child, parents] of Object.entries(raw.spellTree ?? {}))
          for (const p of parents) children.set(p, [...(children.get(p) ?? []), child])
        const reach = new Set([
          ...Object.values(raw.itemSpells).flat(),
          ...Object.values(raw.weaponSpells).flat(),
          ...Object.values(raw.battleMounts ?? {}).flat(),
        ])
        let frontier = [...reach]
        for (let depth = 0; depth < 5 && frontier.length; depth++) {
          const next: string[] = []
          for (const s of frontier) for (const c of children.get(s) ?? []) if (!reach.has(c)) next.push((reach.add(c), c))
          frontier = next
        }
        playerSpells = [...reach]
      }
      let longest = 0
      for (const s of playerSpells)
        for (const [kind, seconds] of api.spellEffects(s).cc) if ((!kinds || kinds.has(kind)) && seconds > longest) longest = seconds
      longestBy.set(kinds, longest)
      return longest
    },
    clusterName: (id) => (id ? (raw.clusterNames?.[id] ?? null) : null),
    minimap: (id) => (id && raw.minimap ? raw.minimap(id) : null),
    spellArea: (name) => areaOf(name),
    spellShape: (name) => shapeOf(name),
    spellReach: (name) => {
      const r = raw.spellReach?.[name.split('#')[0] as string]
      return r ? { range: r[0], dash: r[1], speedBonus: r[2], speedSeconds: r[3] } : null
    },
    itemLabel: (item, lang = 'pt') => {
      const pt = (lang === 'en' ? raw.itemNamesEn : raw.itemNames)?.[item.base]
      if (!pt) return item.name || item.uniqueName
      const tier = item.guessed ? null : /^T(\d)_/.exec(item.uniqueName)?.[1]
      const enchant = /@(\d)$/.exec(item.uniqueName)?.[1] ?? '0'
      return tier ? `${pt} ${tier}.${enchant}` : pt
    },
    spellLabel: (name, lang = 'pt') => {
      const names = (lang === 'en' ? raw.spellNamesEn : raw.spellNames) ?? {}
      if (name === 'AUTO_ATTACK') return lang === 'en' ? 'Basic attack' : 'Ataque básico'
      // FROST_ULTIMATE_EFFECT -> FROST_ULTIMATE, DIVINE_JUMP_COOLDOWN_REDUCTION -> DIVINE_JUMP, REFLECTAREA#CHANNEL -> REFLECTAREA
      for (let key = name.split('#')[0] as string; key; key = key.slice(0, Math.max(0, key.lastIndexOf('_')))) {
        const label = names[key]
        if (label) return label
      }
      return name
    },
  }
  return api
}

export function baseItemName(uniqueName: string): string {
  return uniqueName.replace(/^T\d+_/, '').replace(/@\d+$/, '')
}

function invert(map: CodeMap): Record<number, string> {
  const out: Record<number, string> = {}
  for (const [name, code] of Object.entries(map)) out[code] = name
  return out
}

function indexByName(map: Record<string, [string, ...unknown[]] | undefined>): Map<string, number> {
  const out = new Map<string, number>()
  for (const [index, entry] of Object.entries(map)) {
    if (entry && !out.has(entry[0])) out.set(entry[0], Number(index))
  }
  return out
}
