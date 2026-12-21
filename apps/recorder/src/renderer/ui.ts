// The recorder window. Renders AppState to HTML and patches the DOM with morphdom, so the state sent
// every few seconds never steals focus from a field the user is in nor closes what the user opened.
// Views live in ./views, click handlers in ./actions.

import type { SlotName } from '@ang/analysis'
import morphdom from 'morphdom'
import { type AppState, FIGHT_OVER_MS, type RecorderApi } from '../shared/api'
import { setLang, t } from '../shared/i18n'
import { ACTIONS, type ActionKit, loadUsage, scanFights } from './actions'
import { alarm } from './lib/alarm'
import { errorText } from './lib/html'
import { type Ctx, callOf, initialUi } from './state'
import { homePage } from './views/home'
import { shell } from './views/shell'

export function mount(root: HTMLElement, api: RecorderApi): void {
  let state: AppState | null = null
  const ui = initialUi()
  let toastId = 0

  const render = () => {
    if (!state) return
    const c: Ctx = { s: state, ui }
    morphdom(root, `<div id="app">${shell(c, homePage(c))}</div>`, {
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
  /** One server request at a time: a double click on "Enviar luta" must not send it twice. */
  const run = async (task: () => Promise<unknown>) => {
    if (busy) return
    busy = true
    root.classList.add('busy')
    ui.error = null
    try {
      await task()
    } catch (error) {
      ui.error = errorText(error)
    } finally {
      busy = false
      root.classList.remove('busy')
    }
    render()
  }
  const kit: ActionKit = { api, ui, render, toast, run }

  let checkupOffered = false
  /** First run: the checkup opens by itself once (until it is closed: state.checkupSeen). */
  const offerCheckup = (s: AppState) => {
    if (checkupOffered || s.checkupSeen) return
    checkupOffered = true
    ui.checkup.firstRun = true
    ACTIONS['checkup-open']?.(root, s, kit)
  }

  /**
   * The fights list keeps itself current: searched once when the window opens (a failed search is not
   * retried on every state: "Procurar de novo" does it), again once a fight is over (its last hit a
   * minute old), and when something really went up (the fights it sent show as sent; a retry that failed
   * offline every minute changes nothing). Never during a fight: the window opened mid-fight searches
   * once it is over. The window closed (the tray) searches nothing: it is gone.
   */
  let searched = false
  let uploadedAt: number | null = null
  const keepFightsCurrent = (s: AppState) => {
    const f = ui.fights
    const combat = s.capture.lastCombatAt
    const inFight = combat != null && Date.now() - combat <= FIGHT_OVER_MS
    const fightOver = combat != null && combat !== f.combatSeen && !inFight
    const uploaded = s.uploads.lastUploadAt != null && s.uploads.lastUploadAt !== uploadedAt
    uploadedAt = s.uploads.lastUploadAt
    if (!searched) {
      if (inFight) return
      searched = true
      if (combat != null) f.combatSeen = combat
      scanFights(kit)
    } else if (fightOver || uploaded) {
      if (fightOver) f.combatSeen = combat
      scanFights(kit)
    }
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
  const onState = (s: AppState) => {
    state = s
    useLang(s)
    mapAlarm(mapUnknown(s))
    offerCheckup(s)
    keepFightsCurrent(s)
    render()
  }
  api.onState(onState)
  void api
    .getState()
    .then((s) => {
      if (!state) onState(s)
    })
    .catch((e) => console.error('estado', e))
  setInterval(() => {
    if (state) mapAlarm(mapUnknown(state))
  }, 1000)

  root.addEventListener('change', (e) => {
    const el = e.target as HTMLInputElement
    if (el.name === 'fight-call') {
      const d = ui.fights.draft
      d.call = callOf(el.value)
      // the call skill only with a count: dropped when the style changes away from it
      if (d.call !== 'count') d.dropSlot = null
      render()
    }
    if (el.name === 'fight-caller') {
      const d = ui.fights.draft
      d.caller = el.value
      if (!d.caller) d.dropSlot = null
      render()
    }
    if (el.name === 'fight-slot') ui.fights.draft.dropSlot = (el.value || null) as SlotName | null
    // not through run(): a local setting must not be dropped while a server call runs
    if (el.name === 'open-at-login')
      void api.setOpenAtLogin(el.checked).catch((e: Error) => {
        ui.error = errorText(e)
        render()
      })
    if (el.name === 'discord-presence')
      void api.setDiscordPresence(el.checked).catch((e: Error) => {
        ui.error = errorText(e)
        render()
      })
    const cleaned =
      el.name === 'keep-days'
        ? api.setKeepDays(Number(el.value))
        : el.name === 'raw-days'
          ? api.setRawDays(Number(el.value))
          : el.name === 'max-bytes'
            ? api.setMaxBytes(el.value ? Number(el.value) : null)
            : null
    if (cleaned)
      void cleaned
        .then((r) => {
          if (r.files)
            toast(t('Limpeza: {files} arquivos apagados ({mb} MB liberados).', { files: r.files, mb: Math.round(r.bytes / 1e6) }))
          loadUsage(kit)
        })
        .catch((e: Error) => {
          ui.error = errorText(e)
          render()
        })
  })
  root.addEventListener('submit', (e) => e.preventDefault())
  // back to the window (Npcap installed meanwhile): the open checkup probes again at once
  window.addEventListener('focus', () => {
    if (ui.checkup.open && state) ACTIONS['checkup-refresh']?.(root, state, kit)
  })
  root.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')
    if (!el || !state || (el as HTMLButtonElement).disabled) return
    ACTIONS[el.dataset.act as string]?.(el, state, kit)
  })
}
