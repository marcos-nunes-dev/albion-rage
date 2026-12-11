// The Great Arcane's Time Freeze: the enemies it holds turn invulnerable for its stun. On the divers of their
// engage it is a defense; on the enemies of our drop it is the drop's set-up when our big skills land as they
// thaw (a Meteor timed to its end), and an error only when our drop skills land on them while frozen.
// Who it froze is who got its effect (TIME_FREEZE_EFFECT / _IMMUNITY in the effect updates): its CastHit lands on
// everyone in the area, also on who resisted it (an immunity) and kept taking our damage.

import type { GameData } from '@ang/game-data'
import { between, inFamily } from '../util'
import type { Player, World } from '../world'

/** Skills that make the enemies they hold invulnerable (root spell names). */
export const FREEZES_ENEMIES = ['TIME_FREEZE']

/** The freeze's stun when the game data does not tell it. */
const FREEZE_MS = 2500
/** A hit this close before the thaw is the thaw (tick jitter), not a hit on a frozen enemy. */
export const THAW_SLACK_MS = 150
/** Our skills landing on the frozen up to this long after they thawed were timed to it: the drop's set-up. */
export const FREEZE_SET_UP_MS = 1000
/** The frozen were hitting us this long before the freeze… */
const DEFENSE_LOOKBACK_MS = 3000
/**
 * …for at least this much per frozen enemy, and DEFENSE_DAMAGE_MIN in all: the freeze stopped their engage (a
 * defense, not part of our drop). A ZvZ engage skill does some 300 to 1000 on each of us it hits: 500 a head in
 * 3 s is the frozen landing their engage on us, not a couple of auto attacks at the edge of our drop (the old 500
 * in all made any freeze near a trade a defense).
 */
const DEFENSE_DAMAGE_PER_FROZEN = 500
const DEFENSE_DAMAGE_MIN = 1500
/** A freeze's effect showing up this close to its CastHit is that freeze's. */
const EFFECT_SLACK_MS = 300

export interface FreezeUse {
  spell: string
  /** Its first landing on an enemy. */
  t: number
  /** When the first of them thawed. */
  thaw: number
  /** When the last of them thawed. */
  end: number
  /** The enemies it held and when. */
  frozen: Map<string, number>
  /**
   * Our players whose drop skills landed on the frozen while they were frozen and did nothing (no damage, or only
   * the CastHit): wasted on invulnerable enemies.
   */
  wasted: Set<string>
  /** Our players whose drop skills landed on the frozen as they thawed: the combo it set up (first landing each). */
  setUp: Map<string, number>
  /** Damage the frozen did to us in the seconds before: their engage, frozen. */
  theirDamage: number
}

/** Whether a freeze stopped the enemies that were hitting us (a defense). */
export const defensiveFreeze = (use: FreezeUse): boolean =>
  use.theirDamage >= Math.max(DEFENSE_DAMAGE_MIN, DEFENSE_DAMAGE_PER_FROZEN * use.frozen.size)

/**
 * A freeze `caster` landed on enemy players between from and to (its first one), and what our side did to the
 * frozen around it. `dropSkill(player, spell)`: whether a hit of an ally of ours is one of their drop skills.
 */
export function freezeUse(
  world: World,
  gd: GameData,
  caster: Player,
  from: number,
  to: number,
  dropSkill: (player: Player, spell: string) => boolean,
): FreezeUse | null {
  let spell: string | null = null
  const caught = new Map<string, number>()
  for (const c of between(world.casts, from, to)) {
    if (c.kind !== 'hit' || !c.spellInfo || c.casterEntity?.kind !== 'player' || c.casterEntity.player.name !== caster.name) continue
    if (c.targetEntity?.kind !== 'player' || c.targetEntity.player.friendly === caster.friendly) continue
    const root = FREEZES_ENEMIES.find((f) => inFamily(c.spellInfo?.name ?? '', f))
    if (!root) continue
    // one freeze: the casts of its first landing (a second one is another use)
    const first = caught.size ? Math.min(...caught.values()) : c.t
    if (c.t - first > FREEZE_SET_UP_MS) break
    spell ??= root
    if (!caught.has(c.targetEntity.player.name)) caught.set(c.targetEntity.player.name, c.t)
  }
  if (!spell) return null
  // frozen for real: those of them who got its effect. A recording with no effect updates at all (an older app)
  // tells only who it caught.
  const root = spell
  const first = Math.min(...caught.values())
  const gained = new Set(
    (world.gains?.length ? between(world.gains, first - EFFECT_SLACK_MS, first + FREEZE_SET_UP_MS) : [])
      .filter((g) => inFamily(g.spell.name, root))
      .map((g) => g.target.name),
  )
  const frozen = world.gains?.length ? new Map([...caught].filter(([name]) => gained.has(name))) : caught
  if (!frozen.size) return null
  const ms = Math.max(0, ...gd.spellEffects(spell).cc.map(([, s]) => s * 1000)) || FREEZE_MS
  const t = Math.min(...frozen.values())
  const end = Math.max(...frozen.values()) + ms
  const setUp = new Map<string, number>()
  // on the frozen while frozen, by who and on whom: what did nothing, and what did damage (the target was not
  // invulnerable then: never a waste)
  const nothing = new Set<string>()
  const damaged = new Set<string>()
  const landed = (who: Player | null, target: Player | null, name: string, at: number, hurt: boolean) => {
    if (!who || !target || who.name === caster.name || who.friendly !== caster.friendly) return
    const since = frozen.get(target.name)
    if (since == null || !dropSkill(who, name)) return
    const thaw = since + ms
    if (at > since && at < thaw - THAW_SLACK_MS) (hurt ? damaged : nothing).add(`${who.name}|${target.name}`)
    else if (at >= thaw - THAW_SLACK_MS && at <= thaw + FREEZE_SET_UP_MS) setUp.set(who.name, Math.min(setUp.get(who.name) ?? at, at))
  }
  const player = (e: unknown) => ((e as { kind?: string } | null)?.kind === 'player' ? (e as { player: Player }).player : null)
  for (const h of between(world.hits, t, end + FREEZE_SET_UP_MS))
    if (h.change <= 0 && h.spellInfo) landed(player(h.causerEntity), player(h.targetEntity), h.spellInfo.name, h.t, h.change < 0)
  for (const c of between(world.casts, t, end + FREEZE_SET_UP_MS))
    if (c.kind === 'hit' && c.spellInfo) landed(player(c.casterEntity), player(c.targetEntity), c.spellInfo.name, c.t, false)
  const wasted = new Set([...nothing].filter((k) => !damaged.has(k)).map((k) => k.split('|')[0] as string))
  let theirDamage = 0
  for (const h of between(world.hits, t - DEFENSE_LOOKBACK_MS, t - 1)) {
    const by = player(h.causerEntity)
    const on = player(h.targetEntity)
    if (h.change < 0 && by && on && frozen.has(by.name) && on.friendly === caster.friendly) theirDamage -= h.change
  }
  return { spell, t, thaw: t + ms, end, frozen, wasted, setUp, theirDamage }
}
