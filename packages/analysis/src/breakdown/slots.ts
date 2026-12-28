// The breakdown's loadout slots: the keys shown, the defensives checked at a death, and each slot's cooldown
// stretches (the server's recalculation, resets and haste).

import type { GameData } from '@ang/game-data'
import { SLOTS, type SlotName } from '../comp'
import { FREE_MIN_MS } from '../control'
import { EDGE_SLACK_MS, READY_SLACK_MS, readyBounds, stageRecast, stageRoot } from '../cooldown'
import { merge, type Span } from '../presence'
import { anyBetween, formOwner, inFamily } from '../util'
import { type Cast, isPlayerCast, type Player, slotHeldElsewhere, type World } from '../world'
import { inside } from './spans'
import type { SlotBreakdown } from './types'

/** Loadout slots in the breakdown, with the key shown (R chest, D head, F shoes, 1 potion, 2 food). */
const KEYS: [SlotName, string][] = [
  ['Q', 'Q'],
  ['W', 'W'],
  ['E', 'E'],
  ['armor', 'R'],
  ['head', 'D'],
  ['shoes', 'F'],
  ['potion', '1'],
  ['food', '2'],
]
/** Defensive / escape slots checked at a death. */
export const DEFENSIVE_KEYS = ['R', 'D', 'F', '1']

/** How a cooldown stretch of a slot ended (keyed by its end): fixed by the server, and the soonest it may have ended. */
export interface CooldownEnd {
  pinned: boolean
  earliest: number
}

/** A defensive back from cooldown under a reaction time before a death (PlayerBreakdown deaths justBack). */
export interface JustBack {
  key: string
  /** Surely back this long before the death (s, to the tenth). */
  agoS: number
  /** The server fixed when (the app's exact time): "sem tempo de usar" is a fact. */
  pinned: boolean
  /** Else: it may have been back since this long before (s, to the tenth; null: unknown, out of sight). */
  mayAgoS?: number | null
}

const tenths = (ms: number) => Math.round(ms / 100) / 10

/**
 * The defensives at a death at `t`: ready, back from their cooldown (busy) the reaction time of the one "could act"
 * rule before it (control.ts FREE_MIN_MS: time enough to see it and press it), and just back, later than that (with
 * how long before the death, and whether the server fixed it: an estimate may have been back well before). One used
 * in that time is busy at the death: neither. Not the drop's or the defense's question (evaluate/common.ts whyAbsent):
 * there the skill must be back when the window opens and the window is the reaction time (the late gate); a death has
 * no window, so the reaction time is asked from when it came back. Same cooldown reading (busy is readyBounds' latest
 * and slack), same reaction rule (uma-verdade, 2026-12-28).
 */
export function defensivesAtDeath(
  keys: readonly string[],
  busyBySlot: ReadonlyMap<string, Span[]>,
  t: number,
  endsBySlot: ReadonlyMap<string, ReadonlyMap<number, CooldownEnd>> = new Map(),
): { ready: string[]; justBack: JustBack[] } {
  const ready: string[] = []
  const justBack: JustBack[] = []
  for (const key of keys) {
    const busy = busyBySlot.get(key)
    if (!busy || inside(busy, t)) continue
    const back = busy.find((s) => t - FREE_MIN_MS >= s[0] && t - FREE_MIN_MS < s[1])?.[1]
    if (back == null) {
      ready.push(key)
      continue
    }
    // a stretch ended by a cooldown read (else out of sight: when it came back is not known)
    const end = endsBySlot.get(key)?.get(back)
    justBack.push(
      end?.pinned
        ? { key, agoS: tenths(t - back), pinned: true }
        : { key, agoS: tenths(t - back), pinned: false, mayAgoS: end ? tenths(t - end.earliest) : null },
    )
  }
  return { ready, justBack }
}
const CAPE_SLOT = 6
/** A Q or W cast this long before the held E (s, the breakdown's clock), this share of its uses, opens the drop's combo. */
const COMBO_S = 4
const COMBO_SHARE = 0.75
const COMBO_MIN_USES = 5

/**
 * Cooldown stretches of one slot: from each use until the skill was surely ready again (readyBounds' latest and the
 * ready slack, as the drop verdicts read it: "parada e pronta" here never contradicts "em recarga" there). A transform's slot
 * also waits for its form's big skill (the drop needs both, cooldownAt).
 */
function cooldowns(
  p: Player,
  world: World,
  gd: GameData,
  slot: number,
  uses: Cast[],
  recastMs: number,
  ends: Map<number, CooldownEnd>,
): Span[] {
  // before the first use we don't know: assume the skill was on cooldown for one recast from the start
  const out: Span[] = [[world.battle.start - 1, world.battle.start + recastMs]]
  // each use's next use of the same spell, in one backward pass (a scan per use was quadratic in casts)
  const next = new Array<number>(uses.length)
  const after = new Map<number | null, number>()
  for (let i = uses.length - 1; i >= 0; i--) {
    const c = uses[i] as Cast
    next[i] = after.get(c.spell) ?? Number.POSITIVE_INFINITY
    after.set(c.spell, c.t)
  }
  uses.forEach((c, i) => {
    const ready = readyBounds(p, c, slot, next[i] as number, world, gd)
    const end = ready.latest + (ready.pinned ? EDGE_SLACK_MS : READY_SLACK_MS)
    out.push([c.t, end])
    const known = ends.get(end)
    if (!known || known.earliest > ready.earliest)
      ends.set(end, { pinned: ready.pinned && (known?.pinned ?? true), earliest: ready.earliest })
  })
  return merge(out)
}

/**
 * The casts that put a slot's skill on cooldown: real casts (seq > 0) of it and of its later stages (BLOOD_BLADE_MULTI2:
 * the cooldown runs from the last one), and of its form's skills for a transform.
 */
function cooldownUses(gd: GameData, spell: string, index: number, casts: Cast[]): Cast[] {
  const transform = gd.formSeconds(spell) != null
  const root = stageRoot(spell)
  return casts.filter(
    (c) =>
      c.spellInfo != null &&
      isPlayerCast(c) &&
      (c.spell === index ||
        (c.spellInfo.name !== root && stageRoot(c.spellInfo.name) === root) ||
        (transform && c.spellInfo.recast > 0 && formOwner(c.spellInfo.name) === spell)),
  )
}

/** What a player's slots are read with (breakdown.ts breakdownOf). */
interface SlotsInput {
  /** The player's casts in the battle, and every one up to its end (cooldowns look back). */
  casts: Cast[]
  allCasts: Cast[]
  /** Out of sight: a skill may have been used there. */
  blind: Span[]
  /** "Em combate" (spans.ts inFightOf), and its length in minutes. */
  active: Span[]
  minutes: number
  /** Battle-clock seconds of a timestamp. */
  sec: (t: number) => number
}

/**
 * Each slot of the loadout (and the cape's passive): its uses, its cooldown stretches (busy, out of sight
 * included), and the drop skill held for the call. What it did is added by the breakdown.
 */
export function slotsOf(p: Player, world: World, gd: GameData, { casts, allCasts, blind, active, minutes, sec }: SlotsInput) {
  const { start, end } = world.battle
  // the drop skill (comp role): held for the call
  const dropSpell = p.attackRole ? p.loadout[SLOTS.E] : -1

  // per slot: uses, cooldown, what it did, stretches ready and unused
  const busyBySlot = new Map<string, Span[]>()
  const endsBySlot = new Map<string, Map<number, CooldownEnd>>()
  const loadout = KEYS.map(([slot, key]) => ({ key, slot: SLOTS[slot], index: p.loadout[SLOTS[slot]] ?? -1 })).filter((s) => s.index > 0)
  const slots: SlotBreakdown[] = loadout.map(({ key, slot, index }) => {
    const spell = gd.spell(index)
    const uses = casts.filter((c) => c.spell === index)
    // a multi-stage skill's cooldown is its stages' (the first stage's own recast is often 0: cooldown.ts stageRecast)
    const recastMs = stageRecast(gd, spell).recast * 1000
    const ends = new Map<number, CooldownEnd>()
    endsBySlot.set(key, ends)
    // the stretches the slot held another skill (a W swapped to the Mimic): not theirs to use then, never "ready"
    const elsewhere = slotHeldElsewhere(p, slot, index, start, end, gd)
    const busy =
      recastMs > 0
        ? merge([
            ...cooldowns(p, world, gd, slot, cooldownUses(gd, spell.name, index, allCasts), recastMs, ends),
            ...blind.map((b): Span => [b[0], b[1] + recastMs]),
            ...elsewhere,
          ])
        : merge(elsewhere)
    busyBySlot.set(key, busy)
    return {
      key,
      spell: spell.name,
      recastS: recastMs > 0 ? Math.round(recastMs / 100) / 10 : null,
      uses: uses.map((c) => sec(c.t)),
      perMin: Math.round((uses.filter((c) => inside(active, c.t)).length / minutes) * 10) / 10,
      idle: [],
      idleS: 0,
      held: key === 'E' && index === dropSpell,
      situational: !['Q', 'W', 'E'].includes(key),
      peers: null,
      damage: 0,
      healing: 0,
      overheal: 0,
      ccS: 0,
      hits: 0,
      targets: 0,
      maxHit: 0,
    }
  })
  // a Q or W that opens the drop's combo (cast right before the held E nearly every time: the Lightcaller's W, the
  // Earthrune's pull) is held for the call with it (2026-12-14: a bomber's W "parada 56 s" in a count fight)
  const e = slots.find((s) => s.held)
  if (e)
    for (const s of slots) {
      if (s.key !== 'Q' && s.key !== 'W') continue
      const opens = s.uses.filter((u) => anyBetween(e.uses, u, u + COMBO_S)).length
      if (s.uses.length >= COMBO_MIN_USES && opens >= s.uses.length * COMBO_SHARE) s.held = true
    }
  const cape = p.equipment[CAPE_SLOT]
  const capeSpells = cape ? gd.itemSpells(cape.base) : []
  if (capeSpells.length) {
    const procs = allCasts.filter((c) => c.t >= start && c.t <= end && capeSpells.some((s) => inFamily(c.spellInfo?.name ?? '', s)))
    slots.push({
      key: 'C',
      spell: capeSpells[0] ?? null,
      recastS: null,
      uses: procs.map((c) => sec(c.t)),
      perMin: 0,
      idle: [],
      idleS: 0,
      held: false,
      situational: true,
      peers: null,
      damage: 0,
      healing: 0,
      overheal: 0,
      ccS: 0,
      hits: 0,
      targets: 0,
      maxHit: 0,
    })
  }
  const slotOf = (spellName: string): SlotBreakdown | null => {
    for (const s of slots)
      if (s.key === 'C' ? capeSpells.some((c) => inFamily(spellName, c)) : s.spell && inFamily(spellName, s.spell)) return s
    // a form's spells are the slot of the transform that opened it (the Lightcaller's dive: its E)
    const form = formOwner(spellName)
    return (form && slots.find((s) => s.key !== 'C' && s.spell === form)) || null
  }
  return { loadout, slots, busyBySlot, endsBySlot, slotOf }
}
