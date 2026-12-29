// What the attack and the defense both say: why a player could not act (down, dead, mounted, out of sight) and
// how a time offset reads.

import type { GameData, Spell } from '@ang/game-data'
import { battleMountAt, battleMountUnsure, mountedThrough, mountSpans } from '../battle-mounts'
import type { AttackRole, DefenseRole } from '../comp'
import { type Control, ccWord, couldAct, couldActAcross, unableOn } from '../control'
import { type CooldownInfo, cooldownAt, describeCooldown, EDGE_SLACK_MS } from '../cooldown'
import { protectsTeam } from '../defense-scope'
import { positions, trackPositionAt } from '../enemy-attack'
import { actedBetween, covered, deadAt, deadSpans } from '../presence'
import { between } from '../util'
import { type Cast, dropSpells, isDropSpell, isOwnDropCast, isSkillUse, type Player, type World } from '../world'

export { EDGE_SLACK_MS }

/** A knocked-down player stays down for a while; do not blame them for not dropping. */
const DOWN_WINDOW_MS = 15_000

const ABSENCE_ISSUE = {
  down: 'estava derrubado (knockdown) no momento',
  mounted: 'estava montado (chegando na luta)',
  battleMount: 'estava na montaria de batalha (as skills são as dela, não as da arma)',
  battleMountUnsure: 'não foi visto quando subiu ou desceu da montaria de batalha: não dá para saber se ainda estava nela',
  uncovered: 'nenhum gravador viu este jogador neste momento',
} as const

/**
 * Why on the mount, said so the caller tells riding in from staying mounted in the fight (2026-12-18 audit: a CC 78 s
 * on the horse through 3 drops read "chegando na luta" each time): back from a death, already fought before getting
 * on it (and how long ago), else riding in.
 */
function mountedIssue(world: World, p: Player, t: number): string {
  const since = mountSpans(world, p.name).find(([from, to]) => from <= t + 2000 && t < to)?.[0]
  if (since == null) return ABSENCE_ISSUE.mounted
  const died = deadSpans(world, world.players.get(p.name) ?? p).findLast(([d]) => d < since)
  // fought since coming back (or since the start): mounted in the middle of the fight
  if (actedBetween(world, p, died?.[1] ?? world.battle.start, since))
    return t - since < 1000
      ? 'estava montado (acabou de montar, já tinha lutado)'
      : `estava montado (montou ${Math.round((t - since) / 1000)}s antes, já tinha lutado)`
  return died ? 'estava montado (voltando depois de morrer)' : ABSENCE_ISSUE.mounted
}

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
  /** When the window to act opened (a cast from then on counts), when before `t`: the skill had to be ready then. */
  opened = t,
): {
  status: 'notUsed' | 'cooldown' | 'maybeCooldown' | 'down' | 'dead' | 'mounted' | 'battleMount' | 'uncovered'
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
  // fighting on a battle mount (a Tower Chariot, a Juggernaut): the mount's spells, the weapon's and the gear's out of
  // reach (2026-12-19 audit: a chariot read "estava montado, chegando na luta" in 11 drops). Seen there, or nothing known.
  if (battleMountAt(world, p.name, t))
    return covered(world, p, t, coverage)
      ? { status: 'battleMount', cooldown: null, issue: ABSENCE_ISSUE.battleMount }
      : { status: 'uncovered', cooldown: null, issue: ABSENCE_ISSUE.uncovered }
  // still on the mount: riding in, no skill to cast yet. Only while a recorder sees them: out of view, the last
  // mount seen is stale (they may have dismounted long ago), and all we know is that nobody saw them.
  if (mountedThrough(world, p.name, t, mount.graceMs, mount.until))
    return covered(world, p, t, coverage)
      ? { status: 'mounted', cooldown: null, issue: mountedIssue(world, p, t) }
      : { status: 'uncovered', cooldown: null, issue: ABSENCE_ISSUE.uncovered }
  // by a stretch on a battle mount whose getting on and off nobody saw: on it or not is unknown, not their fault
  if (battleMountUnsure(world, p.name, t)) return { status: 'uncovered', cooldown: null, issue: ABSENCE_ISSUE.battleMountUnsure }
  // Ready when it was owed: back (readyBounds latest + READY_SLACK_MS / EDGE_SLACK_MS) by the window's opening; the
  // reaction time is the window itself, asked by the late gate (control.ts couldActIn from when it was owed). Not the
  // death note's question (breakdown/slots.ts defensivesAtDeath): a death has no window, so there the reaction time
  // (FREE_MIN_MS) is asked after the skill came back. Same cooldown reading, same reaction rule; two questions
  // (uma-verdade, 2026-12-28).
  const cooldown = cooldownAt(p, role, t, world, gd, coverage)
  if (cooldown.state === 'cooldown') return { status: 'cooldown', cooldown, issue: describeCooldown(cooldown, gd.spellLabel) }
  if (!covered(world, p, t, coverage)) return { status: 'uncovered', cooldown, issue: ABSENCE_ISSUE.uncovered }
  // out of view before (cooldown unknown) is no proof they could: not blamed, like a maybe
  if (cooldown.state === 'maybe' || cooldown.state === 'unknown')
    return { status: 'maybeCooldown', cooldown, issue: describeCooldown(cooldown, gd.spellLabel) }
  // ready by the engage but not when the window opened: it came back inside the window, never a "não usou" (2026-12-19
  // review); one ready the whole window still is
  if (opened < t) {
    const before = cooldownAt(p, role, opened, world, gd, coverage)
    // surely back only inside the window: said so; a maybe for another reason then (back a beat before it, a cast
    // nobody saw): said as at the opening
    if ((before.state === 'cooldown' || before.state === 'maybe') && before.readyInMs != null)
      return {
        status: 'maybeCooldown',
        cooldown,
        issue: `talvez em recarga: voltou durante a janela, ${(before.readyInMs / 1000).toFixed(1)}s depois do início (usou há ${Math.round((cooldown.lastUseAgoMs ?? 0) / 1000)}s)`,
      }
    if (before.state === 'cooldown' || before.state === 'maybe')
      return { status: 'maybeCooldown', cooldown: before, issue: describeCooldown(before, gd.spellLabel) }
  }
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

/** A time in a timing window around `anchor` ([from, to] ms from it), EDGE_SLACK_MS on each edge: one test everywhere. */
export function inTiming(t: number | null, anchor: number, [from, to]: readonly [number, number]): boolean {
  return t != null && t >= anchor + from - EDGE_SLACK_MS && t <= anchor + to + EDGE_SLACK_MS
}

/** What a player kept from acting (heldBy) reads as, in the drop and the defense. */
export const HELD_STATUS = { refused: 'interrupted', dead: 'dead', down: 'down', held: 'controlled' } as const

export function fmtMs(ms: number): string {
  return Math.abs(ms) >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${Math.round(ms)}ms`
}

/** A cast started this long before its end (the longest cast of a drop skill, ~2 s, and some slack) is over by then. */
const CAST_DONE_MS = 3000

/**
 * When the player pressed a cast (`c`, its CastSpell): its CastStart (same caster, same cast seq) up to CAST_DONE_MS
 * before, else the cast itself. A reaction is the press, not the end of a cast time (2026-12-18 audit: a Time Freeze
 * started 1,42 s into the engage and finished at 1,52 s read "reagiu 1.52s depois", window up to 1,5 s).
 */
export function pressedAt(world: World, c: Cast): number {
  if (c.seq == null || c.seq <= 0 || c.casterEntity?.kind !== 'player') return c.t
  const name = c.casterEntity.player.name
  const start = between(world.casts, c.t - CAST_DONE_MS, c.t).findLast(
    (x) => x.kind === 'start' && x.seq === c.seq && x.casterEntity?.kind === 'player' && x.casterEntity.player.name === name,
  )
  return start?.t ?? c.t
}

/**
 * When a drop use was used, the one time its lateness is measured by (the drop's timing against its anchor, a CC that
 * held the pack, the core around either): its press (pressedAt) plus the skill's nominal cast time and hit delay
 * (gd.castDelaySeconds, no cast speed), or its landing when that came sooner. Never its landing alone: a 0,5 s cast
 * pressed on time lands late by nature (albion-expert, 2026-12-28: a Pummeling Strikes pressed 2,4 s after a root
 * landed 3,1 s after it, "atrasado"); a projectile's flight past its hit delay is not counted, its distance is judged
 * apart. A use that landed nothing (an interrupted cast) has no time: null. "Antes da âncora" reads the landing.
 */
export function dropUseTime(
  world: World,
  gd: GameData,
  x: { castT: number; effectT: number | null; spell: string; cast?: Cast | null },
): number | null {
  if (x.effectT == null) return null
  const press = x.cast?.t != null ? pressedAt(world, x.cast) : x.castT
  return Math.min(x.effectT, press + gd.castDelaySeconds(x.spell) * 1000)
}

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
): CutCast | null {
  const mine = (c: Cast) => c.casterEntity?.kind === 'player' && c.casterEntity.player.name === p.name
  let cancelled: CutCast | null = null
  let times = 0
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
    times++
    cancelled ??= { spell: name, t: c.t, by: null, unseen: false, ...targetFell(p, c, world, gd) }
  }
  return cancelled ? { ...cancelled, times } : null
}

/** A cut or cancelled start of the drop skill (cutCast). */
export interface CutCast {
  spell: string
  t: number
  by: string | null
  unseen: boolean
  /**
   * Cancelled as its target fell: who died; a skill aimed at the ground or a direction (`ground`) is still a miss, and
   * names an enemy seen alive inside the aim.
   */
  fell?: { victim: string; alive: string | null; ground?: boolean }
  /** How many starts of it were cancelled with no CC seen. */
  times?: number
}

/** An enemy death this close around a cancelled start: its target fell (the cast was let go). */
const TARGET_FELL_MS = 1000
/** A living enemy this close to a ground/cone skill's aim was still in it (no footprint known: this much). */
const AIM_ALIVE_M = 5

/**
 * A start cancelled as its target died (albion-expert, 2026-12-22): a skill aimed at a player whose target died around
 * it was let go for a reason; one aimed at the ground where an enemy just fell stays a miss of the drop while another
 * enemy was alive inside its aim (Player1 started a gauntlet's pull on a corpse, an enemy alive 1-2 m from the aim).
 */
function targetFell(p: Player, c: Cast, world: World, gd: GameData): Pick<CutCast, 'fell'> {
  const enemyOf = (name: string) => {
    const x = world.players.get(name)
    return x != null && x.friendly !== p.friendly
  }
  const deaths = world.marks.filter((m) => m.type === 'death' && Math.abs(m.t - c.t) <= TARGET_FELL_MS && enemyOf(m.victimName))
  if (!deaths.length) return {}
  const name = c.spellInfo?.name ?? ''
  if (gd.spellEffects(name).targeting === 'unit') {
    const target = c.targetEntity?.kind === 'player' ? c.targetEntity.player.name : null
    const victim = deaths.find((d) => d.victimName === target)
    return victim ? { fell: { victim: victim.victimName, alive: null } } : {}
  }
  if (!c.target) return {}
  const aim = c.target
  const radius = gd.spellArea(name) ?? AIM_ALIVE_M
  const track = positions(world)
  const near = (who: string, t: number) => {
    const at = trackPositionAt(track.get(who), t, 1500, 500)
    return at != null && Math.hypot(at[0] - aim[0], at[1] - aim[1]) <= radius
  }
  const victim = deaths.find((d) => near(d.victimName, d.t))
  if (!victim) return {}
  const dead = new Set(world.marks.filter((m) => m.type === 'death' && m.t <= c.t + TARGET_FELL_MS).map((m) => m.victimName))
  let alive: string | null = null
  for (const x of world.players.values())
    if (x.friendly !== p.friendly && !dead.has(x.name) && near(x.name, c.t)) {
      alive = x.name
      break
    }
  return { fell: { victim: victim.victimName, alive, ground: true } }
}

/**
 * What a started-and-not-finished cast (cutCast) counts as, one rule for the drop and the defense:
 * - cancelled with no CC of theirs seen on them: not used ('cancelled'; Marcos 2026-12-15). Starting it proves the
 *   skill was ready and they were in the fight: never "on cooldown" nor out of sight;
 * - cut by their CC (or its end not seen) by `onTimeUntil`: they went for it ('interrupted', out of the grade);
 * - cut after that: a late use ('late').
 */
export function cutKind(broken: NonNullable<ReturnType<typeof cutCast>>, onTimeUntil: number): 'interrupted' | 'late' | 'cancelled' {
  // a skill aimed at a player, let go as that player died: no miss (out of the grade). Aimed at the ground where an
  // enemy fell, it stays a miss: nobody alive left in its aim cannot be proven (albion-expert, 2026-12-22)
  if (!broken.by && !broken.unseen && broken.fell && !broken.fell.ground) return 'interrupted'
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
      : broken.fell
        ? broken.fell.ground
          ? `começou ${gd.spellLabel(broken.spell)} onde ${broken.fell.victim} caiu e cancelou${(broken.times ?? 1) > 1 ? ` ${broken.times}×` : ''}${broken.fell.alive ? `; ${broken.fell.alive} vivo na mira` : ''}`
          : `começou ${gd.spellLabel(broken.spell)} e cancelou: o alvo (${broken.fell.victim}) morreu`
        : `começou ${gd.spellLabel(broken.spell)} e cancelou (nenhum CC visto nele)`
}

/**
 * "silenciado por Orbe Arcano de Player1", "congelado por Congelar Tempo de Player1": the CC's word is control.ts ccWord.
 * Their own channel (unableOn `channels`): "canalizando Raio Protetor".
 */
const heldText = (c: Control, gd: GameData) =>
  c.kind === 'channel' ? `canalizando ${gd.spellLabel(c.spell)}` : `${ccWord(c.spell, c.kind)} por ${gd.spellLabel(c.spell)} de ${c.by}`

/**
 * For one of their defensives (`drop`): their channel of another of their defensive jobs that protects the group (a Raio
 * Protetor; never a heal's beam, a Meditação, a damage channel: albion-expert, 2026-12-29 audit A-29-1) counts as busy
 * (control.ts unableOn `channels`).
 */
export const otherChannel =
  (p: Player, drop: ReturnType<typeof dropSpells>, gd: GameData) =>
  (spell: Spell): boolean =>
    !isDropSpell(spell, drop) &&
    p.defenseRoles.some((role) => {
      const other = dropSpells(p, role, gd)
      return other.prefixes[0] != null && protectsTeam(other.prefixes[0]) && isDropSpell(spell, other)
    })

/** A skill that moves its caster (a dash, a jump, a blink): a root stops it too (control.ts NO_MOVE_CC). */
export function movesCaster(drop: ReturnType<typeof dropSpells>, gd: GameData): boolean {
  return drop.names.some((n) => (gd.spellReach(n)?.dash ?? 0) > 0)
}

/**
 * What kept a player who did not use the skill in [from, to] (the drop, the engage's window) from acting, one rule for
 * the drop, the defense and the engage's stoppers (unableOn: the enemy's CC, a death, a knockdown):
 * - 'refused': a recorder pressed the skill while held by a CC, and the game refused it: they went for it;
 * - 'dead' / 'down': died (or knocked down) with under FREE_MIN_MS (control.ts couldAct) alive and free of CC from `clock` (when they could
 *   start acting: the drop's first skill, the engage's landing): no time to use it, out of the grade (2026-12-18
 *   audit: a CC focused and killed 1,3 s into the drop read "não usou · dava para chegar");
 * - 'held': held by CC nearly the whole window (free under FREE_MIN_MS): they could not, out of the grade (2026-12-16
 *   audit: silenced on the drop read "não usou · skill estava pronta");
 * - 'partial': held for part of it, or died later in it: still theirs to judge, said with the verdict.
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
  clock = from,
  /** A defensive's: their own channel of another defensive keeps them from it too (control.ts unableOn `channels`). */
  channels = false,
): { kind: 'refused' | 'dead' | 'down' | 'held' | 'partial'; issue: string; t: number } | null {
  // a root holds them only from a skill that moves them (a Holy Fall, a leap: albion-expert, 2026-12-24)
  const all = unableOn(
    world,
    p,
    Math.min(from, pressFrom, clock),
    to,
    gd,
    movesCaster(drop, gd),
    channels ? otherChannel(p, drop, gd) : undefined,
  ).filter((c) => c.t <= to)
  if (!all.length) return null
  const controls = all.filter((c) => !OUT_KINDS.has(c.kind))
  // a press the game refused: under the enemy's CC (a channel refuses nothing: pressing breaks it)
  const holding = (t: number) => controls.find((c) => c.kind !== 'channel' && c.t <= t && c.end >= t)
  // a press from `pressFrom` (a drop skill pressed just before the drop's first one is still its own)
  const own = p.recorder == null ? [] : between(world.battle.own.get(p.recorder) ?? [], pressFrom, to)
  for (const e of own) {
    if (e.type !== 'selfCast' || e.spell <= 0) continue
    const c = holding(e.t)
    if (c && isOwnDropCast(gd.spell(e.spell), drop, gd))
      return { kind: 'refused', t: e.t, issue: `apertou ${gd.spellLabel(gd.spell(e.spell).name)} ${heldText(c, gd)}: o jogo recusou` }
  }
  const at = (t: number) => `${t >= clock ? '+' : ''}${((t - clock) / 1000).toFixed(1)}s`
  // died (or went down) in the window: the time they had is what they lived of it free of CC
  const out = all.find((c) => OUT_KINDS.has(c.kind) && c.end > clock)
  const outText = out
    ? `${out.kind === 'death' ? 'morreu' : 'foi derrubado'} ${at(out.t)} do ${where}${usedBefore(p, drop, clock, out.t, world, gd)}`
    : null
  if (out && !couldAct(controls, clock, Math.max(clock, out.t))) {
    // the CC that held them before it, when one did (silenced, then killed)
    const before = controls.filter((c) => c.end > clock && c.t < out.t)
    const cc = before.length ? before.reduce((a, b) => (b.end - b.t > a.end - a.t ? b : a)) : null
    return { kind: out.kind === 'death' ? 'dead' : 'down', t: out.t, issue: cc ? `${heldText(cc, gd)}, ${outText}` : (outText as string) }
  }
  const inWindow = controls.filter((c) => c.end > from)
  if (!inWindow.length) return outText ? { kind: 'partial', t: (out as Control).t, issue: outText } : null
  const since = (t: number) => `${t >= from ? '+' : ''}${((t - from) / 1000).toFixed(1)}s`
  // the CC that held them longest in the window names it
  const span = (c: Control) => Math.min(to, c.end) - Math.max(from, c.t)
  const main = inWindow.reduce((a, b) => (span(b) > span(a) ? b : a))
  if (!couldAct(inWindow, from, to)) return { kind: 'held', t: main.t, issue: `estava ${heldText(main, gd)} no ${where}` }
  const cc = `${heldText(main, gd)} de ${since(main.t)} a ${since(main.end)} do ${where}`
  return { kind: 'partial', t: main.t, issue: outText ? `${cc} · ${outText}` : cc }
}

/**
 * A cleanser held while the allies it would free were (2026-12-24 audit A-24-2/3: the same Orb silenced them all and
 * the cleanser was freed last; stunned, then polymorphed while the group was held): its free time counts only while an
 * ally was still held (`allies`: each one's real hold, ccEnd). Under FREE_MIN_MS of it, it could not cleanse them; the
 * CC that held it longest then names it.
 */
export function heldWithAllies(
  p: Player,
  allies: readonly (readonly [number, number])[],
  from: number,
  to: number,
  world: World,
  gd: GameData,
  /** The cleanse's skills: their channel of another defensive counts as held (control.ts unableOn `channels`). */
  drop?: ReturnType<typeof dropSpells>,
): { t: number; issue: string } | null {
  const controls = unableOn(world, p, from, to, gd, false, drop ? otherChannel(p, drop, gd) : undefined).filter(
    (c) => !OUT_KINDS.has(c.kind) && c.end > from && c.t <= to,
  )
  if (!controls.length) return null
  const spans = allies
    .map(([a, b]) => [Math.max(from, a), Math.min(to, b)] as [number, number])
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0])
  const merged: [number, number][] = []
  for (const s of spans) {
    const last = merged.at(-1)
    if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1])
    else merged.push([s[0], s[1]])
  }
  if (!merged.length) return null
  // only a CC of theirs on it while an ally was held is one "while the allies were held" (2026-12-28 audit A-28-10: a
  // silence that ended 1,6 s before the allies' stun read as one): none, its own CC kept it from nothing
  const overlap = (c: Control) => merged.reduce((n, [a, b]) => n + Math.max(0, Math.min(b, c.end) - Math.max(a, c.t)), 0)
  const during = controls.filter((c) => overlap(c) > 0)
  if (!during.length) return null
  // the time the allies were held is the whole chance when shorter (control.ts couldActAcross)
  if (couldActAcross(during, merged)) return null
  const main = during.reduce((a, b) => (overlap(b) > overlap(a) ? b : a))
  return { t: main.t, issue: `estava ${heldText(main, gd)} enquanto os aliados estavam presos` }
}

/** unableOn's kinds that take the player out (not a CC: nothing to press under). */
const OUT_KINDS = new Set(['death', 'knockdown'])

/** " (usou Miragem)": the skills they cast between `from` and dying (their escape, not the drop skill), else "". */
function usedBefore(p: Player, drop: ReturnType<typeof dropSpells>, from: number, to: number, world: World, gd: GameData): string {
  const names = new Set<string>()
  for (const c of world.spellsByPlayer.get(p.name) ?? []) {
    if (c.t < from || c.t > to || !isSkillUse(c) || !c.spellInfo || isOwnDropCast(c.spellInfo, drop, gd)) continue
    names.add(gd.spellLabel(c.spellInfo.name))
  }
  return names.size ? ` (usou ${[...names].slice(0, 2).join(', ')})` : ''
}
