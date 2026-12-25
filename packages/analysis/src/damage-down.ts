// An enemy debuff that cuts the damage a player deals (a Tower Chariot's barrel -40% for 6 s, a Venom Basilisk's bolt
// -20% for 10 s, a Shrieking Mace -40%…), seen on them (ActiveSpellEffectsUpdate). Their damage while it was on is not
// comparable with the others' (2026-12-19 review: "abaixo da mediana" for a DPS hitting under a barrel).

import type { GameData } from '@ang/game-data'
import { weaponTime } from './battle-mounts'
import { intersect, merge, type Span, subtract, total } from './presence'
import { firstAt } from './util'
import type { EffectGain, Player, World } from './world'

/** Smaller cuts (a sword's passive 2%) leave the damage comparable. */
const MIN_CUT = 0.1
/** The longest such debuff in the game data (a Bastion beam's 10 s), and some slack: looked back this far. */
const LOOK_BACK_MS = 12_000

/** One player's showings of one damage cut, in time order, with their place among all that player's cuts. */
interface CutShowings {
  spell: string
  cut: number
  ms: number
  at: { t: number; order: number }[]
}

/**
 * Each player's damage cuts among a world's gains, by spell: read once per world (every gain per drop was quadratic in
 * a recording's buff snapshots, 2026-12-19 security review).
 */
const byTarget = new WeakMap<readonly EffectGain[], Map<Player, CutShowings[]>>()

function cutsOf(gains: readonly EffectGain[], gd: GameData): Map<Player, CutShowings[]> {
  let index = byTarget.get(gains)
  if (!index) {
    index = new Map()
    const order = new Map<Player, number>()
    for (const g of gains) {
      const d = gd.damageDown(g.spell.name)
      if (!d || d.cut < MIN_CUT) continue
      const n = order.get(g.target) ?? 0
      order.set(g.target, n + 1)
      const list = index.get(g.target) ?? []
      let mine = list.find((x) => x.spell === g.spell.name)
      if (!mine) {
        mine = { spell: g.spell.name, cut: d.cut, ms: d.seconds * 1000, at: [] }
        list.push(mine)
      }
      mine.at.push({ t: g.t, order: n })
      index.set(g.target, list)
    }
    byTarget.set(gains, index)
  }
  return index
}

/** The damage cut on `p` at `t` (the largest, when several), or null. Runs its game seconds from when it showed up. */
export function damageDownAt(world: World, p: Player, t: number, gd: GameData): { spell: string; cut: number } | null {
  // per spell, its first showing still running at t; the largest cut wins, the earliest showing among equals
  let best: { spell: string; cut: number; order: number } | null = null
  for (const x of cutsOf(world.gains ?? [], gd).get(p) ?? []) {
    const first = x.at[firstAt(x.at, Math.max(t - LOOK_BACK_MS, t - x.ms))]
    if (!first || first.t >= t + 1) continue
    if (!best || x.cut > best.cut || (x.cut === best.cut && first.order < best.order))
      best = { spell: x.spell, cut: x.cut, order: first.order }
  }
  return best && { spell: best.spell, cut: best.cut }
}

/** Damage per minute leaves out at most this share of a player's time: a cut never takes most of the fight away. */
export const MAX_LOST_SHARE = 0.5

/**
 * How much of `spans` a player spent under an enemy's damage cut, and the time it cost them: each stretch counts its
 * cut (6 s under a -40% barrel = 2.4 s lost), the largest cut where several overlap. Damage per minute divides by the
 * time minus what was lost, so a DPS under a barrel is compared as if they had hit unhindered (2026-12-21, Marcos):
 * it only ever raises their rate, by half their time at most.
 */
export function damageCutTime(
  world: World,
  p: Player,
  gd: GameData,
  spans: Span[],
): { s: number; lostS: number; lost: [number, number, number][] } {
  // each spell's showings as stretches of its game seconds (a reappearance inside one only extends it)
  const runs: { from: number; to: number; cut: number }[] = []
  for (const x of cutsOf(world.gains ?? [], gd).get(p) ?? []) {
    let open: { from: number; to: number; cut: number } | null = null
    for (const a of x.at) {
      if (open && a.t <= open.to) open.to = Math.max(open.to, a.t + x.ms)
      else {
        if (open) runs.push(open)
        open = { from: a.t, to: a.t + x.ms, cut: x.cut }
      }
    }
    if (open) runs.push(open)
  }
  if (!runs.length) return { s: 0, lostS: 0, lost: [] }
  // the largest cut first, each level counting only the time no larger cut already took (few levels: one per spell)
  let covered: Span[] = []
  let underMs = 0
  let lostMs = 0
  // the stretches it counted, each with its cut: a stretch of the fight leaves out the ones inside it (damageLostIn)
  const lost: [number, number, number][] = []
  for (const cut of [...new Set(runs.map((r) => r.cut))].sort((a, b) => b - a)) {
    const level = merge(runs.filter((r) => r.cut === cut).map((r): Span => [r.from, r.to]))
    const pieces = intersect(subtract(level, covered), spans)
    const ms = total(pieces)
    underMs += ms
    lostMs += ms * cut
    for (const [a, b] of pieces) lost.push([a, b, cut])
    covered = merge([...covered, ...level])
  }
  const cap = total(spans) * MAX_LOST_SHARE
  return { s: Math.round(underMs / 1000), lostS: Math.round(Math.min(lostMs, cap) / 1000), lost: lost.sort((x, y) => x[0] - y[0]) }
}

/**
 * A player's damage cut over their time in combat (breakdown spans.ts inFightOf `active`), on the weapon's time
 * (battle-mounts.ts weaponTime): one reading for both sides, our breakdown's damageCut and the series' (the role duel
 * divides each side's damage per minute by it, 2026-12-25: only ours had it, the duel leaned our way).
 */
export function fightDamageCut(world: World, p: Player, gd: GameData, active: Span[]): ReturnType<typeof damageCutTime> {
  return damageCutTime(world, p, gd, weaponTime(world, p, active))
}

/**
 * The seconds an enemy's damage cut took inside a stretch of the fight (seconds from its start), out of `fightS` of
 * fighting there: the cut's own stretches clipped to it (series damageCut.lost), each by its cut, at most `maxShare`
 * (MAX_LOST_SHARE) of the time. The report's Função × função recuts a stretch with this very function: its source is
 * put in the page script (report client/overview/duel.ts), so it names nothing outside itself.
 */
export function damageLostIn(
  lost: readonly (readonly [number, number, number])[],
  range: readonly [number, number],
  fightS: number,
  maxShare: number,
): number {
  let s = 0
  for (let i = 0; i < lost.length; i++) {
    const x = lost[i] as readonly [number, number, number]
    s += Math.max(0, Math.min(x[1], range[1]) - Math.max(x[0], range[0])) * x[2]
  }
  return Math.min(s, fightS * maxShare)
}
