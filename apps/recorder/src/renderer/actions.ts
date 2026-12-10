// What each data-act does. Handlers get the element, the current state and the window helpers.

import type { AppState, RecorderApi } from '../shared/api'
import { t } from '../shared/i18n'
import { armed, armKey } from './lib/components'
import { errorText } from './lib/html'
import type { Ui } from './state'

export interface ActionKit {
  api: RecorderApi
  ui: Ui
  render(): void
  toast(text: string): void
  run(task: () => Promise<unknown>): Promise<void>
}

type Handler = (el: HTMLElement, s: AppState, k: ActionKit) => void

/**
 * A click arms the button ("Confirmar?"); a second click within 3 s confirms. The armed state lives
 * outside the element (components.ts `armed`): re-renders keep it.
 */
const CONFIRM_MS = 3000
function confirmTwice(el: HTMLElement, k: ActionKit): boolean {
  const { act = '', ...rest } = el.dataset
  const key = armKey(act, Object.values(rest))
  if ((armed.get(key) ?? 0) > Date.now()) {
    armed.delete(key)
    return true
  }
  armed.set(key, Date.now() + CONFIRM_MS)
  k.render()
  setTimeout(() => {
    if ((armed.get(key) ?? 0) <= Date.now()) {
      armed.delete(key)
      k.render()
    }
  }, CONFIRM_MS + 50)
  return false
}

/**
 * While the checkup is open, the PC is probed again now and then (Npcap installed, game opened…): every
 * 10 s, only while the window has the focus (each probe runs a few Windows tools; the player installing
 * Npcap comes back to the window, which probes again right then).
 */
const CHECKUP_EVERY_MS = 10_000
let checkupTimer: ReturnType<typeof setInterval> | null = null
let probing = false
function probeNow(k: ActionKit): void {
  if (probing) return
  probing = true
  void k.api
    .checkup()
    .then((p) => {
      k.ui.checkup.probe = p
      // the "installer opened" note is done once Npcap shows up installed
      if (p.npcap.installed && p.npcap.running && !k.ui.checkup.installing) k.ui.checkup.note = null
    })
    .catch((e: Error) => console.error('checkup', e))
    .finally(() => {
      probing = false
      if (k.ui.checkup.open) k.render()
    })
}

/** A local task (no server): runs even while run() is busy, its error shown like run()'s. */
async function local(k: ActionKit, task: () => Promise<unknown>): Promise<void> {
  try {
    await task()
  } catch (e) {
    showError(k, e)
  }
}

/** A failed call to the main process, shown at the top of the screen. */
function showError(k: ActionKit, e: unknown): void {
  k.ui.error = errorText(e)
  k.render()
}

/** Reads the space the recordings use (walks the folder in the main process). */
export function loadUsage(k: ActionKit): void {
  void k.api
    .storageUsage()
    .then((u) => {
      k.ui.storage.usage = u
      k.render()
    })
    .catch(() => {})
}

/**
 * Searches this PC's recordings for fights (saves the recording in progress first). Local: never
 * dropped while a server call runs. The open send form stays open: its fight is kept by id.
 */
let searchAgain = false
export function scanFights(k: ActionKit): void {
  const f = k.ui.fights
  // asked while a search runs (a fight ended meanwhile): one more search when this one ends
  if (f.loading) {
    searchAgain = true
    return
  }
  f.loading = true
  k.render()
  void local(k, async () => {
    f.fights = await k.api.pastFights()
    f.scannedAt = Date.now()
    if (f.open && !f.fights.some((x) => x.id === f.open && (x.state === 'new' || x.state === 'failed'))) f.open = null
  }).finally(() => {
    f.loading = false
    k.render()
    if (searchAgain) {
      searchAgain = false
      scanFights(k)
    }
  })
}

export const ACTIONS: Record<string, Handler> = {
  // local settings: not through run(), which drops a click while a server call runs
  'dir-choose': (_el, _s, k) => void local(k, () => k.api.chooseRecordingsDir()),
  'dir-reset': (_el, _s, k) => void local(k, () => k.api.resetRecordingsDir()),
  'clear-all': (_el, _s, k) =>
    void local(k, async () => {
      const r = await k.api.clearRecordings()
      if (!r) return
      k.toast(
        r.files
          ? t('Gravações apagadas: {files} arquivos, {mb} MB liberados.', { files: r.files, mb: Math.round(r.bytes / 1e6) })
          : t('Nada para apagar.'),
      )
      // the fights found before are gone with their files
      k.ui.fights.fights = null
      k.ui.fights.open = null
      loadUsage(k)
      scanFights(k)
    }),
  'raw-clear': (_el, _s, k) =>
    void local(k, async () => {
      const r = await k.api.clearRaw()
      k.toast(r.files ? t('Capturas brutas apagadas: {mb} MB liberados.', { mb: Math.round(r.bytes / 1e6) }) : t('Nada para apagar.'))
      loadUsage(k)
    }),
  'updater-clear': (_el, _s, k) =>
    void local(k, async () => {
      const r = await k.api.clearUpdaterCache()
      k.toast(
        r.bytes ? t('Download de atualização apagado: {mb} MB liberados.', { mb: Math.round(r.bytes / 1e6) }) : t('Nada para apagar.'),
      )
      loadUsage(k)
    }),
  relaunch: (_el, _s, k) => void local(k, () => k.api.relaunch()),
  'settings-open': (_el, _s, k) => {
    k.ui.settings.open = true
    k.ui.error = null
    k.render()
    loadUsage(k)
  },
  'settings-close': (_el, _s, k) => {
    k.ui.settings.open = false
    k.render()
  },
  'checkup-open': (_el, _s, k) => {
    const c = k.ui.checkup
    c.open = true
    c.note = null
    k.render()
    probeNow(k)
    if (checkupTimer) clearInterval(checkupTimer)
    checkupTimer = setInterval(() => (k.ui.checkup.open && document.hasFocus() ? probeNow(k) : undefined), CHECKUP_EVERY_MS)
  },
  'checkup-refresh': (_el, _s, k) => probeNow(k),
  'login-notice-ok': (_el, _s, k) => void local(k, () => k.api.setLoginNoticeSeen()),
  lang: (el, _s, k) => void local(k, () => k.api.setLanguage(el.dataset.lang === 'en' ? 'en' : 'pt')),
  'checkup-close': (_el, s, k) => {
    const c = k.ui.checkup
    c.open = false
    c.firstRun = false
    if (checkupTimer) clearInterval(checkupTimer)
    checkupTimer = null
    if (!s.checkupSeen) void k.api.setCheckupSeen().catch(() => {})
    k.render()
  },
  'npcap-install': (_el, _s, k) => {
    const c = k.ui.checkup
    if (c.installing) return
    c.installing = true
    c.note = null
    k.render()
    void k
      .run(async () => {
        const how = await k.api.installNpcap()
        c.note =
          how === 'link'
            ? 'O download do instalador oficial do Npcap abriu no navegador. Abra o arquivo baixado (aceite o aviso do Windows) e siga com as opções padrão: esta checagem atualiza sozinha quando terminar.'
            : 'Abrimos a página do Npcap no navegador. Baixe "Npcap installer", instale com as opções padrão e volte.'
      })
      .finally(() => {
        c.installing = false
        if (k.ui.error) {
          c.note = k.ui.error
          k.ui.error = null
        }
        probeNow(k)
      })
  },
  'sign-in': (_el, _s, k) => void k.run(() => k.api.signIn()),
  'sign-out': (el, _s, k) => {
    if (confirmTwice(el, k)) void k.run(() => k.api.signOut())
  },
  update: (_el, _s, k) => void k.run(() => k.api.installUpdate()),
  // the recorded fights
  'fights-scan': (_el, _s, k) => scanFights(k),
  'fight-open': (el, _s, k) => {
    const f = k.ui.fights
    const fight = f.fights?.find((x) => x.id === el.dataset.id)
    if (!fight) return
    const me = fight.recorder ?? ''
    // the recorder as the caller when they were on our side
    f.draft = { caller: fight.players.some((x) => x.name === me && x.ours) ? me : '', dropSlot: 'E' }
    f.open = fight.id
    k.render()
  },
  'fight-cancel': (_el, _s, k) => {
    k.ui.fights.open = null
    k.render()
  },
  'fight-send': (_el, _s, k) => {
    const f = k.ui.fights
    const id = f.open
    if (!id || f.sending) return
    f.sending = true
    k.render()
    void k
      .run(async () => {
        const { session } = await k.api.sendPastFight({
          fightId: id,
          callers: f.draft.caller ? [f.draft.caller] : [],
          dropSlot: f.draft.dropSlot,
        })
        const fight = f.fights?.find((x) => x.id === id)
        if (fight) Object.assign(fight, { state: 'queued', session })
        f.open = null
        k.toast(t('Luta enviada: o relatório fica pronto em alguns minutos.'))
      })
      .finally(() => {
        f.sending = false
        k.render()
      })
  },
  folder: (_el, _s, k) => void k.api.openFolder(),
  report: (el, _s, k) => void k.api.openReport(el.dataset.session as string),
}
