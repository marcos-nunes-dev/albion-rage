// What each data-act does. Handlers get the element, the current state and the window helpers.

import { inviteText } from '@ang/session'
import type { AppState, RecorderApi } from '../shared/api'
import { t } from '../shared/i18n'
import { armed, armKey } from './lib/components'
import { errorText } from './lib/html'
import { mySignal, type Page, type Ui } from './state'
import { getList, newComp, newRole } from './views/comp-editor'

export interface ActionKit {
  api: RecorderApi
  ui: Ui
  openDraft: () => import('./state').OpenDraft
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

const signalTarget = (t: string): t is 'attack' | 'defense' => t === 'attack' || t === 'defense'

/** While the checkup is open, the PC is probed again every few seconds (Npcap installed, game opened…). */
const CHECKUP_EVERY_MS = 3000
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

/** The fights list is searched again when the tab opens this long after the last search. */
const RESCAN_MS = 30_000

/** A local task (no server): runs even while run() is busy, its error shown like run()'s. */
async function local(k: ActionKit, task: () => Promise<unknown>): Promise<void> {
  try {
    await task()
  } catch (e) {
    showError(k, e)
  }
}

/** A failed call to the main process, shown at the top of the page. */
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

export const ACTIONS: Record<string, Handler> = {
  // local settings: not through run(), which drops a click while a server call (the fight scan) runs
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
      k.ui.past.fights = null
      k.ui.past.open = null
      k.ui.past.scannedAt = null
      loadUsage(k)
    }),
  relaunch: (_el, _s, k) => void local(k, () => k.api.relaunch()),
  'checkup-open': (_el, _s, k) => {
    const c = k.ui.checkup
    c.open = true
    c.note = null
    k.render()
    probeNow(k)
    if (checkupTimer) clearInterval(checkupTimer)
    checkupTimer = setInterval(() => (k.ui.checkup.open ? probeNow(k) : undefined), CHECKUP_EVERY_MS)
  },
  'checkup-refresh': (_el, _s, k) => probeNow(k),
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
          how === 'installer'
            ? 'O instalador do Npcap abriu (aceite o aviso do Windows). Siga as telas com as opções padrão: esta checagem atualiza sozinha quando terminar.'
            : 'Não deu para baixar o instalador aqui: abrimos a página do Npcap no navegador. Baixe "Npcap installer", instale com as opções padrão e volte.'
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
  nav: (el, _s, k) => {
    k.ui.page = el.dataset.page as Page
    k.ui.error = null
    if (k.ui.page === 'comps' && !k.ui.catalog)
      void k.api
        .catalog()
        .then((c) => {
          k.ui.catalog = c
          k.render()
        })
        .catch((e) => showError(k, e))
    if (k.ui.page === 'recordings') loadUsage(k)
    // coming from "Esqueceu de abrir a sessão?": the fights are listed without one more click
    // the list is searched again when the tab opens after a while: a fight that just ended shows up without
    // closing the game (the search saves the recording in progress first); never under an open send form
    const p = k.ui.past
    if (k.ui.page === 'recordings' && !p.loading && !p.open && (!p.fights || Date.now() - (p.scannedAt ?? 0) > RESCAN_MS))
      ACTIONS['past-scan']?.(el, _s, k)
    else k.render()
  },
  'sign-in': (_el, _s, k) => void k.run(() => k.api.signIn()),
  'sign-out': (el, _s, k) => {
    if (confirmTwice(el, k)) void k.run(() => k.api.signOut())
  },
  update: (_el, _s, k) => void k.run(() => k.api.installUpdate()),
  open: (_el, _s, k) =>
    void k.run(async () => {
      await k.api.openSession(k.openDraft())
      k.ui.open = null
      k.toast(t('Sessão aberta: compartilhe o link.'))
    }),
  join: (_el, _s, k) =>
    void k.run(async () => {
      try {
        await k.api.joinSession(k.ui.join.code, k.ui.join.password || undefined)
        k.ui.join = { code: '', password: '', needsPassword: false }
        k.toast(t('Você entrou na sessão.'))
      } catch (error) {
        if (/senha|password/i.test((error as Error).message)) k.ui.join.needsPassword = true
        throw error
      }
    }),
  'dismiss-join': (_el, _s, k) => {
    k.ui.join = { code: '', password: '', needsPassword: false }
    void k.run(() => k.api.dismissJoin())
  },
  leave: (el, _s, k) => {
    if (confirmTwice(el, k)) void k.run(() => k.api.leaveSession())
  },
  role: (el, _s, k) => {
    const d = el.dataset
    void k.run(() => k.api.setRole(d.name as string, d.role as 'caller' | 'subCaller' | 'defense', d.on === '1'))
  },
  remove: (el, _s, k) => {
    if (confirmTwice(el, k)) void k.run(() => k.api.removePlayer(el.dataset.user as string))
  },
  renew: (el, _s, k) => {
    if (confirmTwice(el, k)) void k.run(() => k.api.renewCode().then(() => k.toast(t('Código novo: o anterior não funciona mais.'))))
  },
  close: (el, _s, k) => {
    if (confirmTwice(el, k)) void k.run(() => k.api.closeSession())
  },
  delete: (el, _s, k) => {
    if (confirmTwice(el, k)) void k.run(() => k.api.deleteSession().then(() => k.toast(t('Sessão excluída do site.'))))
  },
  // fights recorded without a session (Gravações)
  // not through run(): a click while a server call runs must not be dropped (the search is local)
  'past-scan': (_el, _s, k) => {
    const p = k.ui.past
    if (p.loading) return
    p.loading = true
    p.sent = null
    k.render()
    void local(k, async () => {
      p.fights = await k.api.pastFights()
      p.scannedAt = Date.now()
    }).finally(() => {
      p.loading = false
      k.render()
    })
  },
  'past-open': (el, s, k) => {
    const p = k.ui.past
    const fight = p.fights?.find((f) => f.id === el.dataset.id)
    if (!fight) return
    const me = fight.recorder ?? ''
    // the session's comp chosen last, and the recorder as the caller when they were on our side
    p.draft = {
      comp: s.settings.comp && s.comps.some((c) => c.name === s.settings.comp) ? s.settings.comp : (s.comps[0]?.name ?? ''),
      caller: fight.players.some((x) => x.name === me && x.ours) ? me : '',
      dropSlot: s.settings.dropSlot ?? 'E',
      sessionPassword: '',
    }
    p.open = fight.id
    p.sent = null
    k.render()
  },
  'past-cancel': (_el, _s, k) => {
    k.ui.past.open = null
    k.render()
  },
  'past-send': (_el, _s, k) => {
    const p = k.ui.past
    const id = p.open
    if (!id || p.sending) return
    p.sending = true
    k.render()
    void k
      .run(async () => {
        const { link } = await k.api.sendPastFight({
          fightId: id,
          comp: p.draft.comp,
          callers: p.draft.caller ? [p.draft.caller] : [],
          dropSlot: p.draft.dropSlot,
          sessionPassword: p.draft.sessionPassword,
          callerPassword: '',
        })
        const fight = p.fights?.find((f) => f.id === id)
        if (fight) fight.sent = true
        p.open = null
        p.sent = { id, link }
        k.toast(t('Luta enviada: o relatório fica pronto em alguns minutos.'))
      })
      .finally(() => {
        p.sending = false
        k.render()
      })
  },
  copy: (el, _s, k) => {
    el.classList.remove('copied')
    void el.offsetWidth // restart the animation
    el.classList.add('copied')
    void k.api
      .copy(el.dataset.text as string)
      .then(() => k.toast(t('Copiado.')))
      .catch((e) => showError(k, e))
  },
  invite: (_el, s, k) => {
    const v = s.session
    if (!v?.code || !v.link) return
    void k.api
      .copy(
        inviteText(
          v.link,
          v.code,
          (v.roster?.withoutApp ?? []).filter((p) => p.inView).map((p) => p.name),
          t,
        ),
      )
      .then(() => k.toast(t('Convite copiado: cole no Discord.')))
  },
  key: (el, s, k) => {
    const target = el.dataset.target as string
    k.ui.capturing = target
    k.render()
    void k.api
      .captureKey()
      .then((key) => {
        k.ui.capturing = null
        if (key && target === 'open') k.openDraft().dropKey = key
        const v = s.session
        if (key && signalTarget(target) && v) void k.run(() => k.api.setMySignal(target, mySignal(v, target).slot, key))
        k.render()
      })
      .catch((e) => {
        k.ui.capturing = null
        showError(k, e)
      })
  },
  'clear-key': (el, s, k) => {
    const target = el.dataset.target as string
    const v = s.session
    if (target === 'open') k.openDraft().dropKey = null
    else if (v && signalTarget(target)) void k.run(() => k.api.setMySignal(target, mySignal(v, target).slot, null))
    k.render()
  },
  save: (_el, _s, k) =>
    void k.run(async () => {
      const files = await k.api.saveNow()
      k.toast(
        files.length === 1
          ? t('1 arquivo salvo.')
          : files.length
            ? t('{n} arquivos salvos.', { n: files.length })
            : t('Nada gravado ainda.'),
      )
    }),
  folder: (_el, _s, k) => void k.api.openFolder(),
  report: (_el, _s, k) => void k.api.openReport(),

  // --- comps ---------------------------------------------------------------------------------------
  'comp-edit': (el, s, k) => {
    const entry = s.comps.find((c) => c.name === el.dataset.name)
    if (!entry) return
    k.ui.compDraft = structuredClone(entry.comp)
    if (entry.source === 'template') k.ui.compDraft.name = t('{name} (minha)', { name: entry.name })
    k.ui.compPrevious = entry.source === 'mine' ? entry.name : null
    k.ui.error = null
    k.render()
  },
  'comp-new': (_el, _s, k) => {
    k.ui.compDraft = newComp()
    k.ui.compPrevious = null
    k.render()
  },
  'comp-save': (_el, _s, k) => {
    const draft = k.ui.compDraft
    if (!draft) return
    void k.run(async () => {
      await k.api.saveComp(draft, k.ui.compPrevious ?? undefined)
      k.ui.compPrevious = draft.name
      k.toast(t('Comp salva neste PC.'))
    })
  },
  'comp-delete': (el, _s, k) => {
    if (!confirmTwice(el, k)) return
    void k.run(async () => {
      await k.api.deleteComp(el.dataset.name as string)
      k.ui.compDraft = null
      k.ui.compPrevious = null
    })
  },
  'comp-import': (_el, _s, k) =>
    void k.run(async () => {
      const name = await k.api.importComp()
      if (name) k.toast(t('Comp "{name}" importada.', { name }))
    }),
  'comp-export': (el, _s, k) =>
    void k.run(async () => {
      if (await k.api.exportComp(el.dataset.name as string)) k.toast(t('Comp exportada: envie o arquivo para quem quiser usar.'))
    }),
  'role-add': (el, _s, k) => {
    if (!k.ui.compDraft) return
    newRole(k.ui.compDraft, el.dataset.kind as 'attack' | 'defense')
    k.render()
  },
  'role-del': (el, _s, k) => {
    const draft = k.ui.compDraft
    if (!draft) return
    const list = el.dataset.kind === 'attack' ? draft.attack.roles : draft.defense.roles
    const [removed] = list.splice(Number(el.dataset.index), 1)
    // the anchor must stay a real role
    if (removed && el.dataset.kind === 'attack' && draft.attack.anchorRole === removed.id)
      draft.attack.anchorRole = draft.attack.roles.at(-1)?.id ?? ''
    k.render()
  },
  'chip-del': (el, _s, k) => {
    if (!k.ui.compDraft) return
    getList(k.ui.compDraft, el.dataset.path as string)?.splice(Number(el.dataset.index), 1)
    k.render()
  },
}
