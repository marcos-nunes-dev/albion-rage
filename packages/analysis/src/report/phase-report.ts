// A phase in the report: the grades of our drop and of our reaction to their engage, with times relative to the
// phase and the enemy's engage laid out for the map.

import type { Vec2 } from '@ang/albion'
import type { GameData } from '@ang/game-data'
import { callConfirmsDrop } from '../calls'
import type { EnemyAttack } from '../enemy-attack'
import type { PhaseEvaluation } from '../evaluate'
import { type PlayerRole, UNSEEN_WEAPON, weaponRole } from '../weapon-roles'
import type { Player } from '../world'

import type { DefenseReport, PhaseReport } from './types'

function enemyAttackReport(a: EnemyAttack, start: number, gd: GameData): NonNullable<DefenseReport['enemyAttack']> {
  const rel = (t: number) => Math.round(t - start)
  const round = (v: Vec2): Vec2 => [Math.round(v[0] * 10) / 10, Math.round(v[1] * 10) / 10]
  return {
    sequence: a.sequence.map((e) => ({
      name: e.player.name,
      guild: e.player.guild,
      spell: e.spell,
      offsetMs: rel(e.t),
      damage: Math.round(e.damage),
      allies: e.allies,
      victims: e.victims,
      aim: e.aim ? round(e.aim) : null,
      radius: gd.spellArea(e.spell),
      shape: gd.spellShape(e.spell),
      from: e.from ? round(e.from) : null,
      at: e.at ? round(e.at) : null,
    })),
    byEnemy: a.byEnemy.map((e) => ({
      name: e.player.name,
      guild: e.player.guild,
      damage: Math.round(e.damage),
      kills: e.kills,
      spells: e.spells.map((s) => ({ spell: s.spell, damage: Math.round(s.damage) })),
    })),
    deaths: a.deaths.map((d) => ({
      name: d.name,
      offsetMs: rel(d.t),
      by: d.by,
      position: d.position ? round(d.position) : null,
      approx: d.approx,
      sources: d.sources.map((s) => ({ ...s, damage: Math.round(s.damage) })),
    })),
    map: {
      allies: a.map.allies.map((x) => ({
        name: x.name,
        offsetMs: rel(x.t),
        position: round(x.position),
        outcome: x.outcome,
        approx: x.approx,
      })),
      enemies: a.map.enemies.map((x) => ({ name: x.name, offsetMs: rel(x.t), position: round(x.position) })),
      pulls: a.map.pulls.map(({ t, from, to, ...p }) => ({ ...p, offsetMs: rel(t), from: round(from), to: round(to) })),
    },
  }
}

export function phaseReport({ phase, attack, defense }: PhaseEvaluation, at: (t: number) => string, gd: GameData): PhaseReport {
  const rel = (t: number | null) => (t == null ? null : Math.round(t - phase.start))
  return {
    kind: phase.kind,
    confidence: callConfirmsDrop(phase.call) ? 'confirmed' : 'auto',
    t: phase.start,
    at: at(phase.start),
    durationMs: Math.round(phase.end - phase.start),
    wave: phase.wave,
    // an alliance fight's front: the guild whose drop it is (phases.ts frontsOf)
    ...(phase.ours?.front ? { front: phase.ours.front } : {}),
    // a few of a front's own damage (a solo bomb): no drop of theirs (no one judged, not counted as a drop)
    ...(phase.ours?.few ? { few: true as const } : {}),
    attack: attack && {
      reference: attack.reference,
      spread80: attack.spread80,
      ...(attack.coreSpread80 != null ? { coreSpread80: attack.coreSpread80 } : {}),
      score: attack.score,
      good: attack.good,
      graded: attack.graded,
      excused: attack.excused,
      ...(attack.otherGroup ? { otherGroup: true } : {}),
      ...(attack.burst ? { burst: true } : {}),
      ...(attack.empty ? { empty: true as const } : {}),
      ...(attack.synced ? { synced: attack.synced } : {}),
      enemyDefenses: attack.enemyDefenses.map((d) => ({ ...d, offsetMs: Math.round(d.offsetMs) })),
      followUp: {
        knockdowns: attack.followUp.knockdowns,
        kills: attack.followUp.kills,
        falls: attack.followUp.falls.map((f) => ({ name: f.name, type: f.type, by: f.by, offsetMs: Math.round(f.t - phase.start) })),
      },
      enemiesHit: attack.enemiesHit,
      damage: Math.round(attack.damage),
      ...(attack.earlyOpen
        ? { earlyOpen: { name: attack.earlyOpen.player.name, spell: attack.earlyOpen.spell, leadMs: Math.round(attack.earlyOpen.leadMs) } }
        : {}),
      players: attack.results.map((r) => ({
        name: r.player.name,
        role: r.role.id,
        roleLabel: r.role.label,
        color: r.role.color,
        status: r.status,
        castMs: rel(r.castT),
        effectMs: rel(r.effectT),
        spell: r.spell,
        targets: r.targets,
        damage: Math.round(r.damage),
        reflected: Math.round(r.reflected),
        aim: r.aim,
        distanceToReference: r.distanceToReference,
        outlier: r.outlier,
        directionErrorDeg: r.directionErrorDeg,
        wrongDirection: r.wrongDirection,
        targetOverlap: r.targetOverlap,
        cooldown: r.cooldown,
        boosts: r.boosts,
        issues: r.issues,
        // to 0.1 m: rounded apart, 16.6 m away and 17.4 m of reach would both read "17 m"
        distance: r.distance == null ? null : Math.round(r.distance * 10) / 10,
        ...(r.near ? { near: r.near } : {}),
        reach: r.reach && {
          ...r.reach,
          total: Math.round(r.reach.total * 10) / 10,
          walk: Math.round(r.reach.walk),
          boots: Math.round(r.reach.boots),
        },
      })),
      enemies: attack.enemies,
      setup: attack.setup.map((x) => ({
        name: x.player.name,
        spell: x.spell,
        castMs: Math.round(x.t - phase.start),
        effect: x.effect,
        enemies: x.enemies,
        role: x.player.attackRole?.label ?? null,
        job: jobOf(x.player),
      })),
      combos: Object.fromEntries(
        [...attack.combos].map(([name, list]) => [name, list.map((c) => ({ spell: c.spell, castMs: Math.round(c.t - phase.start) }))]),
      ),
      sequence: attack.sequence.map((x) => ({
        name: x.player.name,
        role: x.player.attackRole?.id ?? null,
        roleLabel: x.player.attackRole?.label ?? null,
        job: jobOf(x.player),
        color: x.player.attackRole?.color ?? null,
        spell: x.spell,
        castMs: Math.round(x.castT - phase.start),
        effectMs: x.effectT == null ? null : Math.round(x.effectT - phase.start),
        damage: Math.round(x.damage),
        enemies: x.enemies,
        victims: x.victims,
        aim: x.aim,
        radius: gd.spellArea(x.spell),
        shape: gd.spellShape(x.spell),
        from: x.from,
        at: x.at,
      })),
    },
    defense: defense && {
      enemies: defense.enemies.map((e) => ({
        name: e.name,
        guild: e.guild,
        spell: e.spell,
        offsetMs: Math.round(e.t - defense.enemyStart),
      })),
      ourPlayersHit: defense.ourPlayersHit,
      damageTaken: Math.round(defense.damageTaken),
      groups: defense.groups,
      players: defense.results.map((r) => ({
        name: r.player.name,
        role: r.role.id,
        roleLabel: r.role.label,
        color: r.role.color,
        status: r.status,
        offsetMs: r.offsetMs,
        // where the use sits on the engage's timeline (from its first skill; offsetMs counts from its landing)
        atMs: r.castT == null ? undefined : Math.round(r.castT - defense.enemyStart),
        spell: r.spell,
        cooldown: r.cooldown,
        issues: r.issues,
      })),
      survival: defense.survival.map((s) => ({
        name: s.player.name,
        hit: s.hit,
        damageTaken: Math.round(s.damageTaken),
        actions: s.actions.map((a) => ({ kind: a.kind, spell: a.spell, offsetMs: Math.round(a.t - defense.enemyStart) })),
        knockedDown: s.knockedDown,
        died: s.died,
        fall: s.fall ? { offsetMs: Math.round(s.fall.t - defense.enemyStart), type: s.fall.type, by: s.fall.by } : null,
        helpedBy: (defense.help.received.get(s.player.name) ?? []).map((r) => ({ ...r, healing: Math.round(r.healing) })),
        helpTimeline: (defense.help.timeline.get(s.player.name) ?? []).map((e) => ({
          name: e.name,
          spell: e.spell,
          offsetMs: Math.round(e.t - defense.enemyStart),
          healing: Math.round(e.healing),
          readyMs: e.readyAt == null ? null : Math.round(e.readyAt - defense.enemyStart),
          earliest: e.earliest && {
            offsetMs: Math.round(e.earliest.t - defense.enemyStart),
            distance: e.earliest.distance == null ? null : Math.round(e.earliest.distance * 10) / 10,
            reach: Math.round(e.earliest.reach * 10) / 10,
          },
        })),
      })),
      stoppers: {
        did: defense.stoppers.did.map((x) => ({
          name: x.player.name,
          spell: x.spell,
          offsetMs: Math.round(x.t - defense.enemyStart),
          enemies: x.enemies,
        })),
        could: defense.stoppers.could.map((x) => ({
          name: x.player.name,
          spell: x.spell,
          distance: Math.round(x.distance * 10) / 10,
          reach: Math.round(x.reach * 10) / 10,
        })),
      },
      help: defense.help.helpers.map((h) => ({
        name: h.player.name,
        healing: Math.round(h.healing),
        overheal: Math.round(h.overheal),
        support: h.support.map((x) => ({ spell: x.spell, allies: x.allies, offsetMs: Math.round(x.t - defense.enemyStart) })),
      })),
      startOffsetMs: Math.round(defense.enemyStart - phase.start),
      landedOffsetMs: Math.round(defense.enemyLanded - defense.enemyStart),
      enemyAttack: enemyAttackReport(defense.attack, defense.enemyStart, gd),
    },
  }
}

/** The usual job of an ally with no drop role (a healer's or a support's skill in the drop), else null. */
const jobOf = (p: Player): PlayerRole | null => {
  if (p.attackRole) return null
  const base = p.equipment[0]?.base
  if (!base) return UNSEEN_WEAPON
  // a damage dealer outside an old custom comp stays "fora da comp" (the report's fallback)
  const job = weaponRole(base)
  return job === 'Cura' || job === 'Suporte' ? job : null
}
