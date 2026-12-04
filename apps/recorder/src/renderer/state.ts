// What the window keeps besides the main process' AppState: navigation, drafts, transient feedback.

import type { Comp, SlotName } from '@ang/analysis'
import type { AppState, PastFight, SessionView, WeaponOption } from '../shared/api'
import type { CheckupProbe } from '../shared/checkup'
import { t } from '../shared/i18n'

export interface OpenDraft {
  comp: string
  iAmCaller: boolean
  dropSlot: SlotName | null
  dropKey: string | null
  sessionPassword: string
  callerPassword: string
}

/** Sending a fight recorded without a session (Gravações page). */
export interface PastDraft {
  comp: string
  /** Who called the drops; '' = nobody marked. */
  caller: string
  dropSlot: SlotName | null
  sessionPassword: string
}

export interface PastUi {
  loading: boolean
  fights: PastFight[] | null
  /** The fight whose send form is open. */
  open: string | null
  draft: PastDraft
  sending: boolean
  /** The link of the session just sent, to share. */
  sent: { id: string; link: string | null } | null
  /** When the list was last searched (the tab searches again when opened after a while). */
  scannedAt: number | null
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

export type Page = 'session' | 'comps' | 'recordings'

export interface Ui {
  page: Page
  search: string
  open: OpenDraft | null
  join: { code: string; password: string; needsPassword: boolean }
  /** Which key field waits for a key press ('open' | 'attack' | 'defense'). */
  capturing: string | null
  toast: { text: string; id: number } | null
  error: string | null
  /** Comp editor: the comp being edited and its saved name (to rename). */
  compDraft: Comp | null
  compPrevious: string | null
  catalog: { weapons: WeaponOption[]; items: WeaponOption[] } | null
  past: PastUi
  checkup: CheckupUi
  /** Space used by the recordings (read when the Gravações page opens and after a clean). */
  storage: { usage: { bytes: number; days: number } | null }
}

export const initialUi = (): Ui => ({
  page: 'session',
  search: '',
  open: null,
  join: { code: '', password: '', needsPassword: false },
  capturing: null,
  toast: null,
  error: null,
  compDraft: null,
  compPrevious: null,
  catalog: null,
  past: {
    loading: false,
    fights: null,
    open: null,
    draft: { comp: '', caller: '', dropSlot: 'E', sessionPassword: '' },
    sending: false,
    sent: null,
    scannedAt: null,
  },
  checkup: { open: false, firstRun: false, probe: null, installing: false, note: null, blindSince: null },
  storage: { usage: null },
})

/** Everything a view needs. */
export interface Ctx {
  s: AppState
  ui: Ui
  openDraft(): OpenDraft
}

export const SLOT_OPTIONS: [SlotName | '', string][] = [
  ['', 'Nenhuma'],
  ['Q', 'Q'],
  ['W', 'W'],
  ['E', 'E'],
  ['armor', 'Armadura'],
  ['head', 'Capacete'],
  ['shoes', 'Botas'],
]

export function slotOptions(selected: SlotName | null): string {
  return SLOT_OPTIONS.map(([v, l]) => `<option value="${v}" ${v === (selected ?? '') ? 'selected' : ''}>${t(l)}</option>`).join('')
}

/** My own drop/defense signal in the session. */
export function mySignal(v: SessionView, role: 'attack' | 'defense'): { slot: SlotName | null; key: string | null } {
  if (role === 'attack') {
    const mine = v.info.callers.find((c) => c.name === v.me)
    return { slot: mine?.dropSlot ?? null, key: mine?.dropKey ?? null }
  }
  const mine = v.info.defenseCallers.find((c) => c.name === v.me)
  return { slot: mine?.slot ?? null, key: mine?.key ?? null }
}

/** Portuguese (the dictionary's keys): the views show them through t(). */
export const CAPTURE_STATUS: Record<string, { label: string; hint: string; tone: 'good' | 'warn' | 'bad' }> = {
  recording: { label: 'Gravando', hint: '', tone: 'good' },
  noTraffic: {
    label: 'Sem tráfego do jogo',
    hint: 'O jogo está aberto, mas o app não vê os pacotes. Desligue NoPing, WTFast ou VPN (o ExitLag funciona).',
    tone: 'warn',
  },
  outOfGame: { label: 'Jogo fechado', hint: 'Abra o Albion: o app começa a gravar sozinho.', tone: 'warn' },
  noCapture: { label: 'Captura parada', hint: 'Instale o Npcap (npcap.com) com as opções padrão e reabra o app.', tone: 'bad' },
  outdated: { label: 'Desatualizado', hint: 'O jogo mudou e os dados não batem mais. Atualize o app antes de gravar.', tone: 'bad' },
}
