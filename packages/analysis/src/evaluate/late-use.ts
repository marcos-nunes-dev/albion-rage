// A defensive used after its window on their engage: late, on time for something later, or no one's fault. One reading of
// the facts (evaluate/defense.ts gathers them), each gate in order, so every gate is tested on its own
// (albion-expert, 2026-12-21: no unfair blame, but a real late stays late).

import { fmtMs } from './common'
import type { DefenseStatus } from './types'

/** A use this long after the engage is late only when one of ours went down near the defender before it. */
export const LATE_CAP_MS = 10_000
/**
 * From when a group defensive was owed, the time it had to be used in: the one length for the time a "não usou" gives it,
 * how long past the engage its use is looked for, and a late use on time for that harm (gate 'owed'). Not the role's
 * window (0,8-2,5 s, timed from the engage's landing): a use 0,8-3 s after the harm, inside it, read late (uma-verdade
 * review of A-28-5).
 */
export const OWED_WINDOW_MS = 3000

/** What is known about one late use, all times in ms after the engage opened (its anchor). */
export interface LateFacts {
  offsetMs: number
  windowMs: readonly [number, number]
  /** A cleanse on time for a newer CC on one of ours near them: when that CC landed. */
  cleansedNewerMs?: number | null
  /**
   * The same, for a CC that landed after this engage's own CC was over (past its end and a beat), when that own CC owed
   * no cleanse (defense.ts cleanseHold): the next one's, so the use is neither credited nor late here (2026-12-28 audit A-28-6: a Purification freeing 7 from a silence 9 s in read
   * "atrasado 9,95 s" for the engage's first stun, which another cleanse had taken).
   */
  cleansedNextMs?: number | null
  /**
   * A group defensive: when the harm near them made it owed (defense.ts owedAt). Used within
   * OWED_WINDOW_MS of it, it answered that harm (the time a "não usou" gives it), never late (2026-12-28 audit A-28-5).
   */
  owedMs?: number | null
  /** On time for a later push of their dive (2 = the second): the first push's harm anywhere, and near them (null: they were not placed). */
  push?: { n: number; harmAnywhere: boolean; harmNear: boolean | null } | null
  /** Readiness at the window's end (whyAbsent there): anything but notUsed is said as is. */
  ready: { status: DefenseStatus | 'notUsed'; issue: string }
  /** When the skill came back, when only inside the window (null: ready when the window opened). */
  backMs?: number | null
  /** Anyone of ours in danger in the engage (someone fell, or under 70%). */
  danger: boolean
  /** Their position known, or struck by an enemy skill in the window (then in reach). */
  placed: boolean
  inReach: boolean
  /** Free (no CC, death or knockdown) over most of the window. */
  free: boolean
  /** Inside one of our drops opened after the engage; `answeredHarmMs`: their harm near them it was on time for. */
  inOurDrop: boolean
  answeredHarmMs?: number | null
  /**
   * Real harm near them before the use (one of ours down, 3+ under 70%; personal: they; cleanse: their CC took the group,
   * defense.ts cleanseHold: 2+ allies held FREE_MIN_MS or more, or the cleanser held that long with another one).
   */
  harmNear: boolean
  /** One of ours went down near them before it (lifts the 10 s cap). */
  fellNear: boolean
  /** Cast with the call (isCall). Never for a cleanse. */
  synced: boolean
  cleanse: boolean
  /** "distância do engage desconhecida (posição não vista)" with where it landed: the unplaced text. */
  unknownWhere: string
}

export interface LateVerdict {
  status: DefenseStatus
  /** The offset shown: from the engage, or from what it answered. */
  offsetMs: number
  issues: string[]
  /** Which gate decided (tests and audits). */
  gate?: string
}

/**
 * The moment a defensive is timed from, as its texts name it: a cleanse's is their first CC (defense.ts ccAt), every other
 * one's the engage's landing (2026-12-29 audit A-29-4: a cleanse 1,15 s into the engage read "reagiu 4,94 s antes do
 * engage", the 4,94 s counted to their first CC).
 */
export const anchorName = (cleanse: boolean): string => (cleanse ? 'do 1º CC deles' : 'do engage')

/** Their engage's "reagiu N depois" (evaluate/defense.ts reactionIssue): passed in to keep one text. */
export function judgeLateUse(f: LateFacts, reaction: (offsetMs: number) => string): LateVerdict {
  const of = anchorName(f.cleanse)
  const used = (ms: number) => `usou ${fmtMs(ms)} depois ${of}`
  const neutral = (issue = used(f.offsetMs)): LateVerdict => ({ status: 'usedLater', offsetMs: f.offsetMs, issues: [issue] })
  if (f.cleanse && f.cleansedNewerMs != null)
    return {
      status: 'ok',
      offsetMs: f.offsetMs - f.cleansedNewerMs,
      issues: [`limpou o CC de ${fmtMs(f.cleansedNewerMs)} depois ${of}`],
      gate: 'cleanse',
    }
  if (f.cleanse && f.cleansedNextMs != null)
    return { ...neutral(`limpou o CC seguinte deles, de ${fmtMs(f.cleansedNextMs)} depois ${of}`), gate: 'cleanse-next' }
  if (f.push) {
    const text = `na ${f.push.n}ª investida deles`
    // their first push did no harm anywhere: this one was the one to answer
    if (!f.push.harmAnywhere) return { status: 'ok', offsetMs: f.offsetMs, issues: [text], gate: 'push' }
    // it did harm somewhere, and nothing places them: no credit, no blame
    if (f.push.harmNear == null) return { ...neutral(text), gate: 'push-unplaced' }
  }
  if (f.ready.status !== 'notUsed')
    return { status: f.ready.status, offsetMs: f.offsetMs, issues: [f.ready.issue, used(f.offsetMs)], gate: 'ready' }
  if (!f.danger) return { ...neutral(), gate: 'danger' }
  if (!f.placed) return { status: 'unplaced', offsetMs: f.offsetMs, issues: [`${f.unknownWhere} · ${used(f.offsetMs)}`], gate: 'placed' }
  if (!f.inReach) return { ...neutral(), gate: 'reach' }
  if (f.inOurDrop)
    return f.answeredHarmMs != null
      ? {
          status: 'ok',
          offsetMs: f.offsetMs - f.answeredHarmMs,
          issues: [`respondeu ao ataque deles de ${fmtMs(f.answeredHarmMs)} depois ${of}`],
          gate: 'answered',
        }
      : { ...neutral(`${used(f.offsetMs)}, no nosso drop`), gate: 'drop' }
  if (!f.harmNear) return { ...neutral(), gate: 'harm' }
  // came back only inside the window: on time when used within the window's length of coming back
  const [from, to] = f.windowMs
  const back = f.backMs != null && f.backMs > from ? f.backMs : null
  if (back != null && f.offsetMs - back <= to - from)
    return {
      status: 'ok',
      offsetMs: f.offsetMs,
      issues: [`usou assim que voltou da recarga, ${fmtMs(back)} depois ${of}`],
      gate: 'back',
    }
  // on time within OWED_WINDOW_MS of the harm near them that made it owed (the time a "não usou" gives it, defense.ts
  // heldOwed), when that harm came after the engage landed
  if (f.owedMs != null && f.owedMs > Math.max(0, from) && f.offsetMs - f.owedMs <= OWED_WINDOW_MS)
    return {
      status: 'ok',
      offsetMs: f.offsetMs - f.owedMs,
      issues: [`usou ${fmtMs(f.offsetMs - f.owedMs)} depois do estrago perto dele (+${fmtMs(f.owedMs)} do engage)`],
      gate: 'owed',
    }
  if (f.offsetMs > LATE_CAP_MS && !f.fellNear) return { ...neutral(), gate: 'cap' }
  if (f.synced && !f.cleanse)
    return { status: 'ok', offsetMs: f.offsetMs, issues: [`usou na call, ${fmtMs(f.offsetMs)} depois do engage`], gate: 'call' }
  // held by their CC from when it was owed: no lateness. Asked last, never before a gate that credits them (an answer,
  // the skill back, the call: 2026-12-26)
  if (!f.free) return { ...neutral(), gate: 'free' }
  const backText = back != null ? ` · a skill voltou ${fmtMs(back)} depois ${of}` : ''
  // late from when it was owed (the harm near them, a later push of their dive), never from the engage seconds before it:
  // the same moment the 'owed' gate credits from (2026-12-29 audit A-29-2: "reagiu 8,49 s depois do engage" for the
  // dive that hurt 4 s in)
  if (f.owedMs != null && f.owedMs > Math.max(0, from)) {
    const late = f.offsetMs - f.owedMs
    return {
      status: 'late',
      offsetMs: late,
      issues: [`reagiu ${fmtMs(late)} depois do estrago perto dele (+${fmtMs(f.owedMs)} do engage)${backText}`],
      gate: 'late',
    }
  }
  return { status: 'late', offsetMs: f.offsetMs, issues: [`${reaction(f.offsetMs)}${backText}`], gate: 'late' }
}

/**
 * A late use with the call (A-18-8): with at least max(minTogether − 1, 2) other players' team defensives pressed within
 * the role's togetherMs of it, one of them near the defender (albion-expert, 2026-12-21). `partners`: each other player
 * who pressed one in that time, and whether they were in reach of the defender (null: unknown).
 */
export function isCall(partners: readonly { name: string; near: boolean | null }[], minTogether: number): boolean {
  const names = new Set(partners.map((x) => x.name))
  return names.size >= Math.max(minTogether - 1, 2) && partners.some((x) => x.near === true)
}
