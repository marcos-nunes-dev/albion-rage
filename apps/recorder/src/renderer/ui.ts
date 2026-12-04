// The recorder window. Renders AppState to HTML and patches the DOM with morphdom, so presence
// updates every few seconds never steal focus from a field the user is typing in nor close what the
// user opened. Views live in ./views, click handlers in ./actions.

import type { SlotName } from '@ang/analysis'
import morphdom from 'morphdom'
import type { AppState, RecorderApi } from '../shared/api'
import { setLang, t } from '../shared/i18n'
import { ACTIONS, type ActionKit, loadUsage } from './actions'
import { alarm } from './lib/alarm'
import { type Ctx, initialUi, mySignal, type OpenDraft } from './state'
import { getList, setPath } from './views/comp-editor'
import { compsPage } from './views/comps'
import { recordingsPage } from './views/recordings'
import { sessionPage } from './views/session'
import { shell } from './views/shell'

export function mount(root: HTMLElement, api: RecorderApi): void {
  let state: AppState | null = null
  const ui = initialUi()
  let toastId = 0

  const openDraft = (): OpenDraft => {
    const s = state as AppState
    ui.open ??= {
      comp: s.settings.comp && s.comps.some((c) => c.name === s.settings.comp) ? s.settings.comp : (s.comps[0]?.name ?? ''),
      iAmCaller: true,
      dropSlot: s.settings.dropSlot,
      dropKey: s.settings.dropKey,
      sessionPassword: '',
      callerPassword: '',
    }
    return ui.open
  }

  const page = (c: Ctx) => (ui.page === 'comps' ? compsPage(c) : ui.page === 'recordings' ? recordingsPage(c) : sessionPage(c))

  const render = () => {
    if (!state) return
    const c: Ctx = { s: state, ui, openDraft }
    morphdom(root, `<div id="app">${shell(c, page(c))}</div>`, {
      onBeforeElUpdated: (from, to) => {
        // A collapsible the user opened stays open (the HTML does not know about it).
        if (from instanceof HTMLDetailsElement && to instanceof HTMLDetailsElement) to.open = from.open
        // Never overwrite what the user is typing.
        return !(from === document.activeElement && (from.tagName === 'INPUT' || from.tagName === 'SELECT' || from.tagName === 'TEXTAREA'))
      },
    })
  }
  const toast = (text: string) => {
    const id = ++toastId
    ui.toast = { text, id }
    render()
    setTimeout(() => {
      if (ui.toast?.id === id) {
        ui.toast = null
        render()
      }
    }, 2600)
  }
  let busy = false
  /** One server request at a time: a double click on "Abrir sessão"/"Entrar" must not run it twice. */
  const run = async (task: () => Promise<unknown>) => {
    if (busy) return
    busy = true
    root.classList.add('busy')
    ui.error = null
    try {
      await task()
    } catch (error) {
      ui.error = (error as Error).message.replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '')
    } finally {
      busy = false
      root.classList.remove('busy')
    }
    render()
  }
  const kit: ActionKit = { api, ui, openDraft, render, toast, run }

  let checkupOffered = false
  /** First run: the checkup opens by itself once (until it is closed: state.checkupSeen). */
  const offerCheckup = (s: AppState) => {
    if (checkupOffered || s.checkupSeen) return
    checkupOffered = true
    ui.checkup.firstRun = true
    ACTIONS['checkup-open']?.(root, s, kit)
  }

  // Recording without knowing the map (the app opened inside one): a sound every 20 s until the
  // player changes map; the text on screen is the same warning, for whoever reads
  const mapAlarm = alarm(20_000)
  const mapUnknown = (s: AppState) => s.capture.status === 'recording' && !!s.capture.character && !s.capture.cluster

  /** The app's language for the window too: texts, and the page's lang (screen readers, spellcheck). */
  const useLang = (s: AppState) => {
    setLang(s.lang)
    document.documentElement.lang = s.lang === 'en' ? 'en' : 'pt-BR'
  }
  api.onState((s) => {
    state = s
    useLang(s)
    mapAlarm(mapUnknown(s))
    offerCheckup(s)
    if (s.pendingJoin && !ui.join.code) {
      ui.join.code = s.pendingJoin
      ui.page = 'session'
    }
    render()
  })
  void api.getState().then((s) => {
    state = s
    useLang(s)
    offerCheckup(s)
    render()
  })
  // The "signal registered" flash fades with time, not with state changes.
  setInterval(() => {
    if (state?.lastSignal && Date.now() - state.lastSignal.at < 5000) render()
    if (state) mapAlarm(mapUnknown(state))
  }, 1000)

  root.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement
    if (el.name === 'search') {
      ui.search = el.value
      render()
    }
    if (el.name === 'join-code') ui.join.code = el.value
    if (el.name === 'join-password') ui.join.password = el.value
    if (el.name === 'session-password') openDraft().sessionPassword = el.value
    if (el.name === 'caller-password') openDraft().callerPassword = el.value
    if (el.name === 'past-password') ui.past.draft.sessionPassword = el.value
    if (el.dataset.field && ui.compDraft && el.tagName !== 'SELECT') setPath(ui.compDraft, el.dataset.field, fieldValue(el))
  })
  root.addEventListener('change', (e) => {
    const el = e.target as HTMLInputElement
    if (el.name === 'open-comp') openDraft().comp = el.value
    if (el.name === 'past-comp') ui.past.draft.comp = el.value
    if (el.name === 'past-caller') ui.past.draft.caller = el.value
    if (el.name === 'past-slot') ui.past.draft.dropSlot = (el.value || null) as SlotName | null
    // not through run(): a local setting must not be dropped while a server call (the fight scan) runs
    if (el.name === 'keep-days')
      void api
        .setKeepDays(Number(el.value))
        .then((r) => {
          if (r.files)
            toast(t('Limpeza: {files} arquivos apagados ({mb} MB liberados).', { files: r.files, mb: Math.round(r.bytes / 1e6) }))
          loadUsage(kit)
        })
        .catch((e: Error) => {
          ui.error = e.message.replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '')
          render()
        })
    if (el.name === 'open-caller') {
      openDraft().iAmCaller = el.checked
      render()
    }
    if (el.name === 'open-slot') openDraft().dropSlot = (el.value || null) as SlotName | null
    if (el.name === 'my-slot' && state?.session) {
      const role = el.dataset.role as 'attack' | 'defense'
      const current = mySignal(state.session, role)
      void run(() => api.setMySignal(role, (el.value || null) as SlotName | null, current.key))
    }
    if (el.dataset.field && ui.compDraft) {
      setPath(ui.compDraft, el.dataset.field, fieldValue(el))
      render()
    }
    if (el.dataset.chips && el.value.trim()) addChip(el)
  })
  root.addEventListener('keydown', (e) => {
    const el = e.target as HTMLInputElement
    if (e.key === 'Enter' && el.dataset.chips && el.value.trim()) {
      e.preventDefault()
      addChip(el)
    }
  })
  root.addEventListener('submit', (e) => e.preventDefault())
  root.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')
    if (!el || !state || (el as HTMLButtonElement).disabled) return
    ACTIONS[el.dataset.act as string]?.(el, state, kit)
  })

  /** A weapon/item typed or picked by name becomes its base id in the comp. */
  function addChip(el: HTMLInputElement) {
    if (!ui.compDraft) return
    const list = getList(ui.compDraft, el.dataset.chips as string)
    if (!list) return
    const all = [...(ui.catalog?.weapons ?? []), ...(ui.catalog?.items ?? [])]
    const text = el.value.trim()
    const lower = text.toLowerCase()
    // by the Brazilian name, the English one or the id
    const base =
      all.find((o) => o.base === text.toUpperCase() || o.name.toLowerCase() === lower || o.en.toLowerCase() === lower)?.base ??
      text.toUpperCase()
    if (!list.includes(base)) list.push(base)
    el.value = ''
    render()
  }
}

function fieldValue(el: HTMLInputElement): unknown {
  if (el.type === 'number') return Number(el.value)
  if (el.dataset.kind === 'slots') return el.value ? [el.value] : []
  return el.value
}
