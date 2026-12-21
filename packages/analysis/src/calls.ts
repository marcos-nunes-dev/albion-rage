// The caller's drop calls: a strong hint of WHEN a drop was meant to happen, never proof.
// Sources:
//  - slot: a caller recording with the app cast the skill in the slot they configured (any weapon);
//  - key:  a caller recording with the app pressed the key they configured (works even when silenced);
//  - seen: a caller WITHOUT the app was seen by some recorder casting the skill in that slot (their
//    loadout comes with NewCharacter). Roles are hints someone set and may be wrong: they only help
//    detection, the report never says who called.
// A call matches our burst when it falls in [burst start - before, burst start + after]. A burst
// with a call needs fewer players to count; a call without a burst is only a "check this" note
// (the caller may fake calls, cancel, or the guild may be out of every recorder's view).

import type { GameData } from '@ang/game-data'
import { z } from 'zod'
import { SLOTS, type SlotName } from './comp'
import type { Battle } from './merge'
import { dropSpells, isDropSpell, type World } from './world'

export const callerSchema = z.object({
  /** Character name of the caller. */
  name: z.string().min(1).max(40),
  /** Slot whose cast counts as a drop call (null = key/voice only). */
  dropSlot: z
    .enum(Object.keys(SLOTS) as [SlotName, ...SlotName[]])
    .nullable()
    .default(null),
  /** Key the app listens to as a drop call (null = none). Informational: the app records it as `signal`. */
  dropKey: z.string().max(32).nullable().default(null),
})

export type CallerSetup = z.input<typeof callerSchema> & {
  /**
   * Set by the server, never by the sender: the setup comes from a session the caller recorded themselves (one of its
   * files is theirs: ownCallers). Only then is their declared drop key their drop skill (evaluate/attack.ts ccInDrop).
   */
  own?: boolean
}

/**
 * A session's callers, each marked `own` when one of the session's files was recorded by that caller (their own
 * app): the setup they declared for themselves. Whatever the stored setup said, `own` is worked out here.
 */
export function ownCallers(callers: readonly CallerSetup[], recorders: Iterable<string | null | undefined>): CallerSetup[] {
  const names = new Set([...recorders].filter((n): n is string => !!n))
  return callers.map((c) => ({ ...c, own: names.has(c.name) }))
}

/**
 * Several sessions' callers as one list, one setup per name: the one the caller declared for themselves (own) wins
 * over what another session said of them; else the last session's (2026-12-20 audit: a caller's own "W" lost to
 * another sender's "E" for him).
 */
export function mergeCallers(lists: readonly (readonly CallerSetup[])[]): CallerSetup[] {
  const byName = new Map<string, CallerSetup>()
  for (const c of lists.flat()) if (c.own || !byName.get(c.name)?.own) byName.set(c.name, c)
  return [...byName.values()]
}

/** A defense caller: an experienced player whose skill (e.g. Demon Armor) and/or key marks a defense. */
export interface DefenseCallerSetup {
  name: string
  slot?: SlotName | null
  key?: string | null
}

export type CallSource = 'slot' | 'key' | 'seen'
export type CallKind = 'attack' | 'defense'

export interface Call {
  t: number
  by: string
  source: CallSource
  kind: CallKind
  /**
   * The call alone confirms a drop (callConfirmsDrop): the dedicated key, or a slot that is not the E. The
   * caller's E is their own damage or engage skill, cast whenever it is back in a brawl: it marks when they
   * went in, not a count (2026-12-12: the app preset the sender as caller on E, and every E of theirs with
   * 3 of ours around read as a synced drop).
   */
  confirms: boolean
}

/** A call that confirms a drop on its own, without the drop's own timing test (styles.ts readDrops). */
export const callConfirmsDrop = (call: Call | null | undefined): boolean => call?.confirms === true

/** A call this close to the previous one (same caller) is the same call (double press, slot + key). */
const SAME_CALL_MS = 1500
/** Window around our burst start in which a call is considered "the" call of that drop. */
export const CALL_BEFORE_MS = 5000
export const CALL_AFTER_MS = 2000

/**
 * Drop calls (callers and sub-callers) and defense marks (defense callers), from the recordings of the
 * players who hold those roles: the configured skill slot seen in their own casts, or the key the app
 * recorded for them.
 */
export function findCalls(
  battle: Battle,
  callers: CallerSetup[],
  defenseCallers: DefenseCallerSetup[] = [],
  enemyCallers: CallerSetup[] = [],
  seen?: { world: World; gd: GameData },
): Call[] {
  const attack = new Map(callers.map((c) => [c.name, c.dropSlot ? SLOTS[c.dropSlot] : null]))
  const defense = new Map(defenseCallers.map((c) => [c.name, c.slot ? SLOTS[c.slot] : null]))
  // The other side's callers (they recorded the same fight): their drop call is the engage we defend.
  const enemy = new Map(enemyCallers.map((c) => [c.name, c.dropSlot ? SLOTS[c.dropSlot] : null]))
  const calls: Call[] = []
  battle.recorders.forEach((r, i) => {
    if (!attack.has(r.name) && !defense.has(r.name) && !enemy.has(r.name)) return
    const last: Record<CallKind, number> = { attack: Number.NEGATIVE_INFINITY, defense: Number.NEGATIVE_INFINITY }
    const own = [...(battle.own.get(i) ?? [])].sort((a, b) => a.t - b.t)
    for (const e of own) {
      const found: { kind: CallKind; source: CallSource; confirms: boolean }[] = []
      if (e.type === 'signal') {
        const kind = e.kind ?? 'attack'
        if ((kind === 'attack' ? attack : defense).has(r.name)) found.push({ kind, source: 'key', confirms: true })
        else if (kind === 'attack' && enemy.has(r.name)) found.push({ kind: 'defense', source: 'key', confirms: true })
      } else if (e.type === 'selfCast') {
        const confirms = e.slot !== SLOTS.E
        if (enemy.get(r.name) != null && enemy.get(r.name) === e.slot) found.push({ kind: 'defense', source: 'slot', confirms })
        if (attack.get(r.name) != null && attack.get(r.name) === e.slot) found.push({ kind: 'attack', source: 'slot', confirms })
        if (defense.get(r.name) != null && defense.get(r.name) === e.slot) found.push({ kind: 'defense', source: 'slot', confirms })
      }
      for (const f of found) {
        if (e.t - last[f.kind] > SAME_CALL_MS) calls.push({ t: e.t, by: r.name, ...f })
        last[f.kind] = e.t
      }
    }
  })
  if (seen) calls.push(...seenCalls(battle, seen.world, seen.gd, attack, defense, enemy))
  return calls.sort((a, b) => a.t - b.t)
}

/** Calls of role holders who are not recording: their skill in the role's slot, as recorders saw it. */
function seenCalls(
  battle: Battle,
  world: World,
  gd: GameData,
  attack: Map<string, number | null>,
  defense: Map<string, number | null>,
  enemy: Map<string, number | null>,
): Call[] {
  const recording = new Set(battle.recorders.map((r) => r.name))
  const roles: [Map<string, number | null>, CallKind][] = [
    [attack, 'attack'],
    [defense, 'defense'],
    [enemy, 'defense'],
  ]
  const calls: Call[] = []
  for (const [holders, kind] of roles) {
    for (const [name, slot] of holders) {
      const p = world.players.get(name)
      const slotName = slot == null ? null : SLOT_NAMES[slot]
      if (!p || !slotName || recording.has(name)) continue
      const drop = dropSpells(p, { drop: { slots: [slotName], spells: [], any: false } }, gd)
      let last = Number.NEGATIVE_INFINITY
      for (const c of world.spellsByPlayer.get(name) ?? []) {
        if (!c.spellInfo || !isDropSpell(c.spellInfo, drop)) continue
        if (c.t - last > SAME_CALL_MS) calls.push({ t: c.t, by: name, source: 'seen', kind, confirms: slot !== SLOTS.E })
        last = c.t
      }
    }
  }
  return calls
}

const SLOT_NAMES = Object.fromEntries(Object.entries(SLOTS).map(([name, index]) => [index, name as SlotName])) as Record<number, SlotName>

export function callNear(calls: Call[], start: number): Call | null {
  return calls.find((c) => c.t >= start - CALL_BEFORE_MS && c.t <= start + CALL_AFTER_MS) ?? null
}

/**
 * Pairs each of our bursts (by start time, in order) with at most one call: the one closest to
 * ~1 s before the burst, inside the window. Returns the call per burst start and the unmatched calls.
 */
export function matchCalls(
  calls: Call[],
  burstStarts: number[],
  /** Whether this call may be this burst's (an alliance's front takes its own guild's calls only). */
  accepts: (start: number, call: Call) => boolean = () => true,
): { byStart: Map<number, Call>; unmatched: Call[] } {
  const used = new Set<Call>()
  const byStart = new Map<number, Call>()
  for (const start of [...burstStarts].sort((a, b) => a - b)) {
    let best: Call | null = null
    for (const c of calls) {
      if (used.has(c) || c.t < start - CALL_BEFORE_MS || c.t > start + CALL_AFTER_MS || !accepts(start, c)) continue
      if (!best || Math.abs(c.t - (start - 1000)) < Math.abs(best.t - (start - 1000))) best = c
    }
    if (best) {
      used.add(best)
      byStart.set(start, best)
    }
  }
  return { byStart, unmatched: calls.filter((c) => !used.has(c)) }
}
