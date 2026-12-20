// The breakdown's loadout slots: the keys shown, the defensives checked at a death, and each slot's cooldown
// stretches (the server's recalculation, resets and haste).

import type { GameData } from '@ang/game-data'
import { SLOTS, type SlotName } from '../comp'
import { hasteRunMs } from '../cooldown'
import { merge, type Span } from '../presence'
import { formOwner, inFamily } from '../util'
import type { Cast, Player, World } from '../world'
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
const CAPE_SLOT = 6
/** A Q or W cast this long before the held E (s, the breakdown's clock), this share of its uses, opens the drop's combo. */
const COMBO_S = 4
const COMBO_SHARE = 0.75
const COMBO_MIN_USES = 5

/** Cooldown stretches of one slot: from each use until the skill was ready again. */
function cooldowns(p: Player, world: World, slot: number, uses: Cast[], recastMs: number): Span[] {
  const updates = (world.cooldownUpdates.get(p.name) ?? []).filter((u) => u.slot === slot)
  const boosts = world.boosts.get(p.name) ?? []
  // before the first use we don't know: assume the skill was on cooldown for one recast from the start
  const out: Span[] = [[world.battle.start - 1, world.battle.start + recastMs]]
  uses.forEach((c, i) => {
    const next = uses[i + 1]?.t ?? Number.POSITIVE_INFINITY
    let ready = c.t + recastMs
    // the server's recalculation (recorders): the latest one before the next use wins
    for (const u of updates) if (u.t >= c.t && u.t < next) ready = u.end
    for (const b of boosts) {
      if (b.t > c.t && b.t < ready)
        for (const [resetSlot, amount, relative] of b.reset) {
          if (resetSlot !== 'all' && SLOTS[resetSlot as SlotName] !== slot) continue
          ready = Math.max(b.t, ready - (relative ? amount * (ready - b.t) : amount * 1000))
        }
      // a cooldown-rate buff: only the time it ran while this use was on cooldown (cooldown.ts, the same reading)
      for (const h of b.haste) ready = Math.max(c.t, ready - hasteRunMs(h.spans, c.t, ready) * h.value)
    }
    out.push([c.t, ready])
  })
  return merge(out)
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
  const loadout = KEYS.map(([slot, key]) => ({ key, slot: SLOTS[slot], index: p.loadout[SLOTS[slot]] ?? -1 })).filter((s) => s.index > 0)
  const slots: SlotBreakdown[] = loadout.map(({ key, slot, index }) => {
    const spell = gd.spell(index)
    const uses = casts.filter((c) => c.spell === index)
    const recastMs = spell.recast * 1000
    const busy =
      recastMs > 0
        ? merge([
            ...cooldowns(
              p,
              world,
              slot,
              allCasts.filter((c) => c.spell === index),
              recastMs,
            ),
            ...blind.map((b): Span => [b[0], b[1] + recastMs]),
          ])
        : []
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
      const opens = s.uses.filter((u) => e.uses.some((t) => t >= u && t - u <= COMBO_S)).length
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
  return { loadout, slots, busyBySlot, slotOf }
}
