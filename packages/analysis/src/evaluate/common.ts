// What the attack and the defense both say: why a player could not act (down, dead, mounted, out of sight) and
// how a time offset reads.

import type { GameData } from '@ang/game-data'
import type { AttackRole, DefenseRole } from '../comp'
import { type Control, controlOn, freeMs } from '../control'
import { type CooldownInfo, cooldownAt, describeCooldown } from '../cooldown'
import { covered } from '../presence'
import { between } from '../util'
import { type Cast, deadAt, dropSpells, isOwnDropCast, mountedThrough, type Player, type World } from '../world'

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
 * `mount`: getting on the mount when it opened counts as mounted (mountedThrough).
 */
export function whyAbsent(
  p: Player,
  role: AttackRole | DefenseRole,
  t: number,
  coverage: number,
  world: World,
  gd: GameData,
  mount: { graceMs: number; until: number } = { graceMs: 0, until: t },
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
  if (mountedThrough(world, p.name, t, mount.graceMs, mount.until))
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

/** A cast started this long before its end (the longest cast of a drop skill, ~2 s, and some slack) is over by then. */
const CAST_DONE_MS = 3000

/**
 * The drop skill (or a defense's: `drop` is the role's) started between `from` and `to` (CastStart) with no cast of it
 * after: cut by the enemy's CC or a knock-back, or cancelled (2026-12-13/14 audits: a Cataclysm cut by a Black Hole
 * read "não usou · estava pronta", 13 verdicts in 6 fights; 2026-12-15: a Guard Rune started on the engage and silenced
 * read "não reagiu"). Named by what cut it when an enemy's CC landed on them or moved them meanwhile. Of several such
 * starts, the first one cut (or whose end was not seen) wins over a cancel: a cancel then a cut try is a cut one.
 */
export function cutCast(
  p: Player,
  drop: ReturnType<typeof dropSpells>,
  from: number,
  to: number,
  world: World,
  gd: GameData,
): { spell: string; t: number; by: string | null; unseen: boolean } | null {
  const mine = (c: Cast) => c.casterEntity?.kind === 'player' && c.casterEntity.player.name === p.name
  let cancelled: { spell: string; t: number; by: string | null; unseen: boolean } | null = null
  for (const c of between(world.casts, from, to)) {
    if (c.kind !== 'start' || !c.spellInfo || !mine(c) || !isOwnDropCast(c.spellInfo, drop, gd)) continue
    const name = c.spellInfo.name
    const done = between(world.casts, c.t, c.t + CAST_DONE_MS).some(
      (x) => mine(x) && (x.kind === 'spell' || x.kind === 'finished') && x.spellInfo?.name === name,
    )
    if (done) continue
    // nothing of theirs seen after it (they left the recorder's view): whether it went off is unknown
    const seenAfter = between(world.casts, c.t + 1, c.t + CAST_DONE_MS).some((x) => mine(x))
    if (!seenAfter) return { spell: name, t: c.t, by: null, unseen: true }
    const cc = between(world.casts, c.t, c.t + CAST_DONE_MS).find(
      (x) =>
        x.kind === 'hit' &&
        x.targetEntity?.kind === 'player' &&
        x.targetEntity.player.name === p.name &&
        x.casterEntity?.kind === 'player' &&
        !x.casterEntity.player.friendly &&
        x.spellInfo != null &&
        gd.spellEffects(x.spellInfo.name).cc.length > 0,
    )
    // or moved by them (a pull, a knock-back: ForcedMovement, often with no CastHit on them)
    const moved = cc
      ? null
      : between(world.pushes, c.t, c.t + CAST_DONE_MS).find(
          (x) =>
            x.movedEntity?.kind === 'player' &&
            x.movedEntity.player.name === p.name &&
            x.casterEntity?.kind === 'player' &&
            !x.casterEntity.player.friendly,
        )
    const by = cc?.spellInfo
      ? gd.spellLabel(cc.spellInfo.name)
      : moved
        ? moved.spell != null && moved.spell > 0
          ? gd.spellLabel(gd.spell(moved.spell).name)
          : 'um puxão'
        : null
    if (by) return { spell: name, t: c.t, by, unseen: false }
    cancelled ??= { spell: name, t: c.t, by: null, unseen: false }
  }
  return cancelled
}

/**
 * What a started-and-not-finished cast (cutCast) counts as, one rule for the drop and the defense:
 * - cancelled with no CC of theirs seen on them: not used ('cancelled'; Marcos 2026-12-15). Starting it proves the
 *   skill was ready and they were in the fight: never "on cooldown" nor out of sight;
 * - cut by their CC (or its end not seen) by `onTimeUntil`: they went for it ('interrupted', out of the grade);
 * - cut after that: a late use ('late').
 */
export function cutKind(broken: NonNullable<ReturnType<typeof cutCast>>, onTimeUntil: number): 'interrupted' | 'late' | 'cancelled' {
  if (!broken.by && !broken.unseen) return 'cancelled'
  return broken.t > onTimeUntil ? 'late' : 'interrupted'
}

/** What a cut cast (cutCast) says: started, and cut by what, or its end not seen. */
export function cutIssue(broken: NonNullable<ReturnType<typeof cutCast>>, gd: GameData): string {
  // cancelled with no CC of theirs seen on them: said as it is, never "cut"
  return broken.unseen
    ? `começou ${gd.spellLabel(broken.spell)}; o fim do cast não foi visto`
    : broken.by
      ? `começou ${gd.spellLabel(broken.spell)} e o cast foi cortado por ${broken.by}`
      : `começou ${gd.spellLabel(broken.spell)} e cancelou (nenhum CC visto nele)`
}

/** Free of the enemy's CC this long in the window is time enough to use the skill (a reaction and a cast). */
const FREE_MIN_MS = 1500

const CC_WORD: Record<string, string> = { stun: 'atordoado', silence: 'silenciado', polymorph: 'transformado em bicho' }

/** "silenciado por Orbe Arcano de Player1" */
const heldText = (c: Control, gd: GameData) => `${CC_WORD[c.kind] ?? 'sob CC'} por ${gd.spellLabel(c.spell)} de ${c.by}`

/**
 * The enemy's CC on a player who did not use the skill in [from, to] (the drop, the engage's window), one rule for the
 * drop and the defense (2026-12-16 audit: silenced on the drop read "não usou · skill estava pronta"):
 * - 'refused': a recorder pressed the skill while held, and the game refused it: they went for it;
 * - 'held': held nearly the whole window (free under FREE_MIN_MS): they could not, out of the grade;
 * - 'partial': held for part of it: still theirs to judge, the CC said with it.
 */
export function heldBy(
  p: Player,
  drop: ReturnType<typeof dropSpells>,
  from: number,
  to: number,
  where: 'drop' | 'engage',
  world: World,
  gd: GameData,
  pressFrom = from,
): { kind: 'refused' | 'held' | 'partial'; issue: string; t: number } | null {
  const controls = controlOn(world, p, Math.min(from, pressFrom), to, gd).filter((c) => c.t <= to)
  if (!controls.length) return null
  const holding = (t: number) => controls.find((c) => c.t <= t && c.end >= t)
  // a press from `pressFrom` (a drop skill pressed just before the drop's first one is still its own)
  const own = p.recorder == null ? [] : between(world.battle.own.get(p.recorder) ?? [], pressFrom, to)
  for (const e of own) {
    if (e.type !== 'selfCast' || e.spell <= 0) continue
    const c = holding(e.t)
    if (c && isOwnDropCast(gd.spell(e.spell), drop, gd))
      return { kind: 'refused', t: e.t, issue: `apertou ${gd.spellLabel(gd.spell(e.spell).name)} ${heldText(c, gd)}: o jogo recusou` }
  }
  const inWindow = controls.filter((c) => c.end > from)
  if (!inWindow.length) return null
  const at = (t: number) => `${t >= from ? '+' : ''}${((t - from) / 1000).toFixed(1)}s`
  // the CC that held them longest in the window names it
  const span = (c: Control) => Math.min(to, c.end) - Math.max(from, c.t)
  const main = inWindow.reduce((a, b) => (span(b) > span(a) ? b : a))
  if (freeMs(inWindow, from, to) < FREE_MIN_MS) return { kind: 'held', t: main.t, issue: `estava ${heldText(main, gd)} no ${where}` }
  return { kind: 'partial', t: main.t, issue: `${heldText(main, gd)} de ${at(main.t)} a ${at(main.end)} do ${where}` }
}
