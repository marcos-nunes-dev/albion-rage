// What the attack and the defense both say: why a player could not act (down, dead, mounted, out of sight) and
// how a time offset reads.

import type { GameData } from '@ang/game-data'
import type { AttackRole, DefenseRole } from '../comp'
import { type CooldownInfo, cooldownAt, describeCooldown } from '../cooldown'
import { covered } from '../presence'
import { deadAt, dropSpells, mountedAt, type Player, type World } from '../world'

/** A knocked-down player stays down for a while; do not blame them for not dropping. */
const DOWN_WINDOW_MS = 15_000

const ABSENCE_ISSUE = {
  down: 'estava derrubado (knockdown) no momento',
  mounted: 'estava montado (chegando na luta)',
  uncovered: 'nenhum gravador viu este jogador neste momento',
} as const

/** Dead at t and not back yet: out of the fight in every job they hold (checked before anything they did). */
export function deadIssue(world: World, p: Player, t: number): string | null {
  const died = deadAt(world, p, t)
  return died == null ? null : `estava morto (morreu ${Math.round((t - died) / 1000)}s antes)`
}

/**
 * Why a player of the role has no action: knocked down, out of every recorder's view, skill on
 * cooldown, or they simply did not use it (with whether the skill was ready, when we can tell).
 */
export function whyAbsent(
  p: Player,
  role: AttackRole | DefenseRole,
  t: number,
  coverage: number,
  world: World,
  gd: GameData,
): {
  status: 'notUsed' | 'cooldown' | 'maybeCooldown' | 'down' | 'dead' | 'mounted' | 'uncovered'
  cooldown: CooldownInfo | null
  issue: string
} {
  // died and not back (no new character of theirs, nothing cast since): out of the fight
  const dead = deadIssue(world, p, t)
  if (dead) return { status: 'dead', cooldown: null, issue: dead }
  const down = world.marks.some(
    (m) =>
      m.type === 'knockdown' && m.victim?.kind === 'player' && m.victim.player.name === p.name && m.t <= t && t - m.t <= DOWN_WINDOW_MS,
  )
  if (down) return { status: 'down', cooldown: null, issue: ABSENCE_ISSUE.down }
  // still on the mount: riding in, no skill to cast yet. Only while a recorder sees them: out of view, the last
  // mount seen is stale (they may have dismounted long ago), and all we know is that nobody saw them.
  if (mountedAt(world, p.name, t))
    return covered(world, p, t, coverage)
      ? { status: 'mounted', cooldown: null, issue: ABSENCE_ISSUE.mounted }
      : { status: 'uncovered', cooldown: null, issue: ABSENCE_ISSUE.uncovered }
  const cooldown = cooldownAt(p, role, t, world, gd, coverage)
  if (cooldown.state === 'cooldown') return { status: 'cooldown', cooldown, issue: describeCooldown(cooldown, gd.spellLabel) }
  if (!covered(world, p, t, coverage)) return { status: 'uncovered', cooldown, issue: ABSENCE_ISSUE.uncovered }
  // out of view before (cooldown unknown) is no proof they could: not blamed, like a maybe
  if (cooldown.state === 'maybe' || cooldown.state === 'unknown')
    return { status: 'maybeCooldown', cooldown, issue: describeCooldown(cooldown, gd.spellLabel) }
  // name what they did not use: the skill itself when known (Meteoro), else the role (Robe da Pureza)
  // (a drop: the player's own E, never the comp's generic name for a family of weapons)
  const drop = dropSpells(p, role, gd)
  const spell = cooldown.spell ?? ('order' in role ? drop.names[0] : undefined) ?? drop.prefixes[0]
  const skill = spell ? gd.spellLabel(spell) : null
  const what =
    'order' in role
      ? `a skill de drop${skill ? ` (${skill})` : ''}`
      : skill && skill !== role.label
        ? `${skill} (${role.label})`
        : role.label
  return { status: 'notUsed', cooldown, issue: `não usou ${what} · ${describeCooldown(cooldown, gd.spellLabel)}` }
}

export function fmtMs(ms: number): string {
  return Math.abs(ms) >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${Math.round(ms)}ms`
}
