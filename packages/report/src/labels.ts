// What the report calls each status and phase kind, for the page (html.ts), its script (client.ts)
// and the CLI: one place, so the three never disagree.
import { type AttackStatus, type DefenseStatus, NOT_GRADED, type RetreatFate } from '@ang/analysis'

export type Tone = 'good' | 'warn' | 'bad' | 'neutral' | 'accent'

/**
 * Each status: its label, its tone, and its severity for sorting problems first (>= ERROR_SEVERITY
 * is an execution error; 1 is a note worth knowing that counts against no one).
 */
export const STATUS: Record<AttackStatus | DefenseStatus, { label: string; tone: Tone; severity: number }> = {
  ok: { label: 'No tempo', tone: 'good', severity: 0 },
  late: { label: 'Atrasado', tone: 'bad', severity: 4 },
  early: { label: 'Fora de ordem', tone: 'warn', severity: 3 },
  missed: { label: 'Usou e errou', tone: 'bad', severity: 4 },
  notUsed: { label: 'Não usou', tone: 'bad', severity: 5 },
  unplaced: { label: 'Não usou (posição não vista)', tone: 'neutral', severity: 1 },
  cooldown: { label: 'Em recarga', tone: 'neutral', severity: 1 },
  maybeCooldown: { label: 'Talvez em recarga', tone: 'neutral', severity: 1 },
  down: { label: 'Derrubado', tone: 'neutral', severity: 1 },
  dead: { label: 'Morto', tone: 'neutral', severity: 1 },
  mounted: { label: 'Montado', tone: 'neutral', severity: 1 },
  battleMount: { label: 'Montaria de batalha', tone: 'neutral', severity: 1 },
  support: { label: 'Fez suporte', tone: 'neutral', severity: 1 },
  unseenHit: { label: 'Acerto não visto', tone: 'neutral', severity: 1 },
  uncovered: { label: 'Fora da visão', tone: 'neutral', severity: 1 },
  far: { label: 'Fora do alcance', tone: 'neutral', severity: 1 },
  elsewhere: { label: 'Usou em outro lugar', tone: 'neutral', severity: 1 },
  calm: { label: 'Não precisou', tone: 'neutral', severity: 1 },
  peel: { label: 'Usou no engage deles', tone: 'neutral', severity: 1 },
  pick: { label: 'Pick à parte', tone: 'neutral', severity: 1 },
  otherPack: { label: 'CC em outro grupo', tone: 'neutral', severity: 1 },
  froze: { label: 'Congelou', tone: 'neutral', severity: 1 },
  interrupted: { label: 'Cast cortado', tone: 'neutral', severity: 1 },
  controlled: { label: 'Sob CC', tone: 'neutral', severity: 1 },
  usedLater: { label: 'Usou depois', tone: 'neutral', severity: 1 },
  form: { label: 'Em forma', tone: 'neutral', severity: 1 },
  anchor: { label: 'Âncora', tone: 'accent', severity: 0 },
}

export const ERROR_SEVERITY = 2

/**
 * The situations left out of a drop's accuracy, by their labels: the statuses the analysis does not grade
 * (evaluate NOT_GRADED; the anchor is graded as a use, "não precisou" is a defense's). The page's script has the
 * same list from the payload (client overview excusedLabels).
 */
export const excusedLabels = (L: (key: string) => string): string =>
  [...NOT_GRADED]
    .filter((k) => k !== 'anchor' && k !== 'calm' && k in STATUS)
    .map((k) => L(STATUS[k as AttackStatus].label))
    .join(', ')

/**
 * What the data shows of one of ours who stayed on foot after a mounted retreat and died (analysis retreats.ts), its
 * words for the /ia and the rhythm chart (the payload sends them ready). `unseen` is never listed since 2026-12-25;
 * its words stay for the reports made before.
 */
export const RETREAT_FATE_TEXT: Record<RetreatFate, string> = {
  held: 'sob dano ou CC até cair',
  chased: 'livre {f} s a pé, depois caçado até cair',
  dismounted: 'montou e estava a pé de novo',
  unseen: 'fora da vista de quem gravava',
}

/** A fate in the reader's language; one this code does not know (a newer report, a forged one): nothing said. */
export const retreatFateText = (
  L: (key: string, vars?: Record<string, string | number>) => string,
  x: { fate: string; freeS?: number },
): string => (Object.hasOwn(RETREAT_FATE_TEXT, x.fate) ? L(RETREAT_FATE_TEXT[x.fate as RetreatFate], { f: x.freeS ?? 0 }) : '')

export const statusOf = (status: string) => STATUS[status as AttackStatus] ?? { label: status, tone: 'neutral' as Tone, severity: 0 }

/**
 * In an attack the report shows what happened: a use is 'Usou', and one that landed late or ahead of the drop
 * says so, because it counts against the drop's accuracy (evaluate.ts tally: only an on-time use is right);
 * the other facts stay as they are (missed, did not use, cooldown, far…).
 */
const USED = { label: 'Usou', tone: 'good' as Tone, severity: 0 }
const USED_LATE = { label: 'Usou (atrasado)', tone: 'warn' as Tone, severity: ERROR_SEVERITY }
const USED_EARLY = { label: 'Usou (adiantado)', tone: 'warn' as Tone, severity: ERROR_SEVERITY }
const USED_OFF = { label: 'Usou (fora do ponto)', tone: 'warn' as Tone, severity: ERROR_SEVERITY }
/** `row`: the player's row in the drop, when known: an on-time use far from the point or the other way is not right either. */
export const attackStatusOf = (status: string, row?: { outlier?: boolean; wrongDirection?: boolean }) =>
  status === 'anchor'
    ? USED
    : status === 'ok'
      ? row?.outlier || row?.wrongDirection
        ? USED_OFF
        : USED
      : status === 'late'
        ? USED_LATE
        : status === 'early'
          ? USED_EARLY
          : statusOf(status)

/** Crowd control and purge, as callers say them. */
export const EFFECT_LABELS: Record<string, string> = {
  stun: 'stun',
  root: 'root',
  silence: 'silêncio',
  polymorph: 'polimorfo',
  knockback: 'empurrão',
  pull: 'puxão',
  forcedmovement: 'deslocamento',
  purge: 'purge',
}

/** In a defense there is no order to break: early means before the engage. */
export const DEFENSE_LABELS: Partial<Record<DefenseStatus, string>> = { early: 'Antes do engage' }

export const defenseStatusOf = (status: string) => {
  const s = statusOf(status)
  return { ...s, label: DEFENSE_LABELS[status as DefenseStatus] ?? s.label }
}

export const KIND: Record<string, { label: string; plural: string; icon: string }> = {
  attack: { label: 'Ataque', plural: 'Ataques', icon: 'sword' },
  counter: { label: 'Contra-drop', plural: 'Contra-drops', icon: 'counter' },
  trade: { label: 'Troca', plural: 'Trocas', icon: 'trade' },
  defense: { label: 'Defesa', plural: 'Defesas', icon: 'shield' },
}
