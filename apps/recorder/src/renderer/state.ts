// What the window keeps besides the main process' AppState: the fights list, the open screens, feedback.

import type { SlotName } from '@ang/analysis'
import { type AppState, CALL_SLOTS, type PastFight, type SendCall, type StorageUsage } from '../shared/api'
import type { CheckupProbe } from '../shared/checkup'
import { t } from '../shared/i18n'

/** Sending a recorded fight: how the call went (a clue for the analysis, never shown) and the call's skill. */
export interface SendDraft {
  /** Nothing picked yet (Send stays off), brawl, unknown, or who counted (caller). */
  call: SendCall | null
  /** Who counted the drops, with call 'count'. */
  caller: string
  /** The caller's call skill; none by default (the call by voice): their E is no call on its own. */
  dropSlot: SlotName | null
}

export interface FightsUi {
  loading: boolean
  fights: PastFight[] | null
  /** The fight whose send form is open. */
  open: string | null
  draft: SendDraft
  sending: boolean
  /** When the list was last searched. */
  scannedAt: number | null
  /** The fight (last hit) the list was searched after, so a finished fight shows up by itself once. */
  combatSeen: number | null
}

/** The checkup (Diagnóstico) screen: full screen over the app, re-probed every few seconds while open. */
export interface CheckupUi {
  open: boolean
  /** Opened by itself on the first run (a welcoming title). */
  firstRun: boolean
  probe: CheckupProbe | null
  installing: boolean
  /** What happened after "Instalar o Npcap". */
  note: string | null
  /** Since when the game is open without the app seeing it (no alarm in the first seconds). */
  blindSince: number | null
}

export interface Ui {
  toast: { text: string; id: number } | null
  error: string | null
  fights: FightsUi
  checkup: CheckupUi
  /** The settings screen (folder, how long recordings stay). */
  settings: { open: boolean }
  /** Space used by the recordings, by kind (read when the settings open and after a clean). */
  storage: { usage: StorageUsage | null }
}

export const initialUi = (): Ui => ({
  toast: null,
  error: null,
  fights: {
    loading: false,
    fights: null,
    open: null,
    draft: { call: null, caller: '', dropSlot: null },
    sending: false,
    scannedAt: null,
    combatSeen: null,
  },
  checkup: { open: false, firstRun: false, probe: null, installing: false, note: null, blindSince: null },
  settings: { open: false },
  storage: { usage: null },
})

/** Everything a view needs. */
export interface Ctx {
  s: AppState
  ui: Ui
}

/** The call skill picker: none (voice only), then CALL_SLOTS by their names. */
const SLOT_NAMES: Partial<Record<SlotName, string>> = { armor: 'Armadura', head: 'Capacete', shoes: 'Botas' }
export const SLOT_OPTIONS: [SlotName | '', string][] = [
  ['', 'Só voz'],
  ...CALL_SLOTS.map((s): [SlotName, string] => [s, SLOT_NAMES[s] ?? s]),
]

/** The "Como foi o call?" select's value for a draft ('' nothing picked yet). */
export function callValue(d: SendDraft): string {
  return d.call === 'count' ? `p:${d.caller}` : d.call ? `call:${d.call}` : ''
}

/** A draft from the select's value. */
export function callOf(value: string): Pick<SendDraft, 'call' | 'caller'> {
  if (value.startsWith('p:')) return { call: 'count', caller: value.slice(2) }
  if (value === 'call:brawl' || value === 'call:unknown') return { call: value.slice(5) as SendCall, caller: '' }
  return { call: null, caller: '' }
}

export function slotOptions(selected: SlotName | null): string {
  return SLOT_OPTIONS.map(([v, l]) => `<option value="${v}" ${v === (selected ?? '') ? 'selected' : ''}>${t(l)}</option>`).join('')
}

/** Portuguese (the dictionary's keys): the views show them through t(). */
export const CAPTURE_STATUS: Record<string, { label: string; hint: string; tone: 'good' | 'warn' | 'bad' }> = {
  recording: { label: 'Gravando', hint: '', tone: 'good' },
  noTraffic: {
    label: 'Sem tráfego do jogo',
    hint: 'O jogo está aberto, mas o app não vê os pacotes. Desligue NoPing, WTFast ou VPN (ExitLag e Cloudflare WARP funcionam).',
    tone: 'warn',
  },
  outOfGame: { label: 'Jogo fechado', hint: 'Abra o Albion: o app começa a gravar sozinho.', tone: 'warn' },
  noCapture: { label: 'Captura parada', hint: 'Instale o Npcap (npcap.com) com as opções padrão e reabra o app.', tone: 'bad' },
  outdated: { label: 'Desatualizado', hint: 'O jogo mudou e os dados não batem mais. Atualize o app antes de gravar.', tone: 'bad' },
}
