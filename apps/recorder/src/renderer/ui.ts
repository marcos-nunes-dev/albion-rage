// The recorder window. Renders AppState to HTML and patches the DOM with morphdom, so presence
// updates every few seconds never steal focus from a field the user is typing in.

import type { Comp, SlotName } from '@ang/analysis'
import { inviteText, ROLE_LABEL, ROW_LABEL, type Roster, type RosterRow } from '@ang/session'
import morphdom from 'morphdom'
import type { AppState, CompEntry, RecorderApi, SessionView, WeaponOption } from '../shared/api'
import { compEditor, getList, newComp, newRole, setPath } from './comp-editor'

interface OpenDraft {
  comp: string
  dropSlot: SlotName | null
  dropKey: string | null
  sessionPassword: string
  callerPassword: string
}

interface Ui {
  view: 'main' | 'comps'
  search: string
  open: OpenDraft | null
  join: { code: string; password: string; needsPassword: boolean }
  capturing: string | null
  toast: string | null
  error: string | null
  /** Comp editor: the comp being edited and its name before editing (to rename). */
  compDraft: Comp | null
  compPrevious: string | null
  catalog: { weapons: WeaponOption[]; items: WeaponOption[] } | null
}

const STATUS: Record<string, { label: string; hint: string }> = {
  recording: { label: 'Gravando', hint: '' },
  noTraffic: {
    label: 'Sem tráfego do jogo',
    hint: 'O jogo está aberto, mas o app não vê os pacotes. Desligue ExitLag, NoPing, WTFast ou VPN.',
  },
  outOfGame: { label: 'Jogo fechado', hint: 'Abra o Albion: o app começa a gravar sozinho.' },
  noCapture: { label: 'Captura parada', hint: 'Instale o Npcap (npcap.com) com as opções padrão e reabra o app.' },
  outdated: { label: 'Desatualizado', hint: 'O jogo mudou e os dados não batem mais. Atualize o app antes de gravar.' },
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

export function mount(root: HTMLElement, api: RecorderApi): void {
  let state: AppState | null = null
  const ui: Ui = {
    view: 'main',
    search: '',
    open: null,
    join: { code: '', password: '', needsPassword: false },
    capturing: null,
    toast: null,
    error: null,
    compDraft: null,
    compPrevious: null,
    catalog: null,
  }

  const render = () => {
    if (!state) return
    morphdom(root, `<div id="app">${view(state)}</div>`, {
      // Never overwrite what the user is typing.
      onBeforeElUpdated: (from, to) => {
        // A collapsible the user opened stays open: the rendered HTML does not know about it, so each
        // presence update (every few seconds) would close it under the user's cursor.
        if (from instanceof HTMLDetailsElement && to instanceof HTMLDetailsElement) to.open = from.open
        return !(from === document.activeElement && (from.tagName === 'INPUT' || from.tagName === 'SELECT' || from.tagName === 'TEXTAREA'))
      },
    })
  }
  const toast = (text: string) => {
    ui.toast = text
    render()
    setTimeout(() => {
      if (ui.toast === text) {
        ui.toast = null
        render()
      }
    }, 2600)
  }
  const run = async (task: () => Promise<unknown>) => {
    ui.error = null
    try {
      await task()
    } catch (error) {
      ui.error = (error as Error).message.replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '')
    }
    render()
  }

  api.onState((s) => {
    state = s
    if (s.pendingJoin && !ui.join.code) ui.join.code = s.pendingJoin
    render()
  })
  void api.getState().then((s) => {
    state = s
    render()
  })
  // The "signal registered" flash fades with time, not with state changes.
  setInterval(() => {
    if (state?.lastSignal && Date.now() - state.lastSignal.at < 4000) render()
  }, 1000)

  const openDraft = (): OpenDraft => {
    const s = state as AppState
    ui.open ??= {
      comp: s.settings.comp && s.comps.some((c) => c.name === s.settings.comp) ? s.settings.comp : (s.comps[0]?.name ?? ''),
      dropSlot: s.settings.dropSlot,
      dropKey: s.settings.dropKey,
      sessionPassword: '',
      callerPassword: '',
    }
    return ui.open
  }

  root.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement
    if (t.name === 'search') {
      ui.search = t.value
      render()
    }
    if (t.name === 'join-code') ui.join.code = t.value
    if (t.name === 'join-password') ui.join.password = t.value
    if (t.name === 'session-password') openDraft().sessionPassword = t.value
    if (t.name === 'caller-password') openDraft().callerPassword = t.value
    if (t.dataset.field && ui.compDraft && t.tagName !== 'SELECT') setPath(ui.compDraft, t.dataset.field, fieldValue(t))
  })
  root.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement
    if (t.name === 'open-comp') openDraft().comp = t.value
    if (t.name === 'open-slot') openDraft().dropSlot = (t.value || null) as SlotName | null
    if (t.name === 'my-slot' && state?.session) {
      const role = t.dataset.role as 'attack' | 'defense'
      const current = mySignal(state.session, role)
      void run(() => api.setMySignal(role, (t.value || null) as SlotName | null, current.key))
    }
    if (t.dataset.field && ui.compDraft) {
      setPath(ui.compDraft, t.dataset.field, fieldValue(t))
      render()
    }
    if (t.dataset.chips && ui.compDraft && t.value.trim()) {
      addChip(t.dataset.chips, t.value)
      t.value = ''
      render()
    }
  })
  root.addEventListener('keydown', (e) => {
    const t = e.target as HTMLInputElement
    if (e.key === 'Enter' && t.dataset.chips && ui.compDraft && t.value.trim()) {
      e.preventDefault()
      addChip(t.dataset.chips, t.value)
      t.value = ''
      render()
    }
  })
  root.addEventListener('submit', (e) => e.preventDefault())
  root.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')
    if (!el || !state) return
    const s = state
    const d = el.dataset
    switch (d.act) {
      case 'sign-in':
        void run(() => api.signIn())
        break
      case 'sign-out':
        void run(() => api.signOut())
        break
      case 'update':
        void run(() => api.installUpdate())
        break
      case 'open':
        void run(async () => {
          await api.openSession(openDraft())
          ui.open = null
          toast('Sessão aberta: compartilhe o link.')
        })
        break
      case 'join':
        void run(async () => {
          try {
            await api.joinSession(ui.join.code, ui.join.password || undefined)
            ui.join = { code: '', password: '', needsPassword: false }
            toast('Você entrou na sessão.')
          } catch (error) {
            if (/senha/i.test((error as Error).message)) ui.join.needsPassword = true
            throw error
          }
        })
        break
      case 'dismiss-join':
        ui.join = { code: '', password: '', needsPassword: false }
        void run(() => api.dismissJoin())
        break
      case 'leave':
        void run(() => api.leaveSession())
        break
      case 'role':
        void run(() => api.setRole(d.name as string, d.role as 'caller' | 'subCaller' | 'defense', d.on === '1'))
        break
      case 'remove':
        if (confirmTwice(el)) void run(() => api.removePlayer(d.user as string))
        break
      case 'renew':
        if (confirmTwice(el)) void run(() => api.renewCode().then(() => toast('Código novo: o anterior não funciona mais.')))
        break
      case 'close':
        if (confirmTwice(el)) void run(() => api.closeSession())
        break
      case 'delete':
        if (confirmTwice(el)) void run(() => api.deleteSession().then(() => toast('Sessão excluída do site.')))
        break
      case 'copy':
        void api.copy(d.text as string).then(() => toast('Copiado.'))
        break
      case 'invite': {
        const v = s.session
        if (!v?.code || !v.link) return
        void api.copy(inviteText(v.link, v.code, v.roster?.withoutApp ?? [])).then(() => toast('Convite copiado: cole no Discord.'))
        break
      }
      case 'key': {
        const target = d.target as string
        ui.capturing = target
        render()
        void api.captureKey().then((key) => {
          ui.capturing = null
          if (key && target === 'open') openDraft().dropKey = key
          const v = s.session
          if (key && (target === 'attack' || target === 'defense') && v) {
            void run(() => api.setMySignal(target, mySignal(v, target).slot, key))
          }
          render()
        })
        break
      }
      case 'clear-key': {
        const target = d.target as string
        const v = s.session
        if (target === 'open') openDraft().dropKey = null
        else if (v && (target === 'attack' || target === 'defense')) void run(() => api.setMySignal(target, mySignal(v, target).slot, null))
        render()
        break
      }
      case 'save':
        void run(async () => {
          const files = await api.saveNow()
          toast(files.length ? `${files.length} arquivo(s) salvos.` : 'Nada gravado ainda.')
        })
        break
      case 'folder':
        void api.openFolder()
        break
      // --- comps -------------------------------------------------------------------------------
      case 'comps':
        ui.view = 'comps'
        ui.error = null
        if (!ui.catalog)
          void api.catalog().then((c) => {
            ui.catalog = c
            render()
          })
        render()
        break
      case 'back':
        ui.view = 'main'
        ui.compDraft = null
        ui.error = null
        render()
        break
      case 'comp-edit': {
        const entry = s.comps.find((c) => c.name === d.name)
        if (!entry) return
        ui.compDraft = structuredClone(entry.comp)
        if (entry.source === 'template') ui.compDraft.name = `${entry.name} (minha)`
        ui.compPrevious = entry.source === 'mine' ? entry.name : null
        render()
        break
      }
      case 'comp-new':
        ui.compDraft = newComp()
        ui.compPrevious = null
        render()
        break
      case 'comp-save': {
        const draft = ui.compDraft
        if (!draft) return
        void run(async () => {
          await api.saveComp(draft, ui.compPrevious ?? undefined)
          ui.compPrevious = draft.name
          toast('Comp salva neste PC.')
        })
        break
      }
      case 'comp-delete':
        if (confirmTwice(el)) {
          void run(async () => {
            await api.deleteComp(d.name as string)
            ui.compDraft = null
            ui.compPrevious = null
          })
        }
        break
      case 'comp-import':
        void run(async () => {
          const name = await api.importComp()
          if (name) toast(`Comp "${name}" importada.`)
        })
        break
      case 'comp-export':
        void run(async () => {
          if (await api.exportComp(d.name as string)) toast('Comp exportada: envie o arquivo para quem quiser usar.')
        })
        break
      case 'role-add':
        if (!ui.compDraft) return
        newRole(ui.compDraft, d.kind as 'attack' | 'defense')
        render()
        break
      case 'role-del':
        if (!ui.compDraft) return
        if (d.kind === 'attack') ui.compDraft.attack.roles.splice(Number(d.index), 1)
        else ui.compDraft.defense.roles.splice(Number(d.index), 1)
        render()
        break
      case 'chip-del':
        if (!ui.compDraft) return
        getList(ui.compDraft, d.path as string)?.splice(Number(d.index), 1)
        render()
        break
    }
  })

  function addChip(path: string, value: string) {
    if (!ui.compDraft) return
    const list = getList(ui.compDraft, path)
    if (!list) return
    const all = [...(ui.catalog?.weapons ?? []), ...(ui.catalog?.items ?? [])]
    const text = value.trim()
    const base = all.find((o) => o.base === text.toUpperCase() || o.name.toLowerCase() === text.toLowerCase())?.base ?? text.toUpperCase()
    if (!list.includes(base)) list.push(base)
  }

  /** A click arms the button ("Confirmar?"); the second click within 3 s confirms. */
  function confirmTwice(el: HTMLElement): boolean {
    if (el.dataset.armed === '1') return true
    el.dataset.armed = '1'
    const original = el.textContent
    el.textContent = 'Confirmar?'
    setTimeout(() => {
      el.dataset.armed = ''
      el.textContent = original
    }, 3000)
    return false
  }

  // --- views -------------------------------------------------------------------------------------

  function view(s: AppState): string {
    if (s.update.state.kind === 'required') return requiredUpdateView(s)
    const st = STATUS[s.capture.status] ?? { label: s.capture.status, hint: '' }
    const error = ui.error ? `<div class="alert bad">${esc(ui.error)}</div>` : ''
    return `<header class="top">
      <div class="brand"><span class="mark"></span>Albion <span class="sep">/</span> <b>Gravador</b></div>
      <div class="top-right">${accountChip(s)}<div class="status st-${s.capture.status}" role="status"><span class="dot"></span>${esc(st.label)}</div></div>
    </header>
    ${updateBanner(s)}
    <main class="layout ${ui.view === 'comps' ? 'wide' : ''}">
      <section class="main">${error}${ui.view === 'comps' ? compsView(s) : sessionView(s)}</section>
      ${ui.view === 'comps' ? '' : `<aside class="side">${youCard(s)}${recordingsCard(s)}</aside>`}
    </main>
    ${ui.toast ? `<div class="toast" role="status">${esc(ui.toast)}</div>` : ''}`
  }

  function accountChip(s: AppState): string {
    if (!s.account) return ''
    return `<div class="account">${s.account.avatarUrl ? `<img src="${esc(s.account.avatarUrl)}" alt="" referrerpolicy="no-referrer">` : '<span class="avatar"></span>'}
      <span>${esc(s.account.name)}</span>
      <button class="link" data-act="sign-out">Sair</button></div>`
  }

  function updateBanner(s: AppState): string {
    const st = s.update.state
    if (st.kind !== 'available') return ''
    const progress = s.update.progress
    return `<div class="update-banner" role="status">
      <span><b>Versão ${esc(st.version.latest)} disponível</b> · você usa a ${esc(s.update.current)}${st.version.notes ? ` · ${esc(st.version.notes)}` : ''}</span>
      ${
        progress != null
          ? `<span class="progress"><span style="width:${progress}%"></span></span><span class="small">${progress}%</span>`
          : '<button class="primary small" data-act="update">Atualizar agora</button>'
      }
      ${s.update.error ? `<span class="small bad-text">${esc(s.update.error)}</span>` : ''}
    </div>`
  }

  function requiredUpdateView(s: AppState): string {
    const st = s.update.state
    if (st.kind !== 'required') return ''
    const progress = s.update.progress
    return `<main class="blocking">
      <div class="card hero-card">
        <p class="eyebrow">Atualização obrigatória</p>
        <h1>Atualize o app para continuar</h1>
        <p class="lead">O jogo mudou e a sua versão (${esc(s.update.current)}) não entende mais os dados. A versão ${esc(st.version.latest)} corrige isso.
        Até atualizar, as sessões e o envio ficam parados; a captura bruta continua salva no seu PC.</p>
        ${st.version.notes ? `<p class="small">${esc(st.version.notes)}</p>` : ''}
        <div class="row-actions">${
          progress != null
            ? `<span class="progress wide"><span style="width:${progress}%"></span></span><span>${progress}%</span>`
            : '<button class="primary" data-act="update">Atualizar agora</button>'
        }</div>
        ${s.update.error ? `<div class="alert bad">${esc(s.update.error)}</div>` : ''}
      </div>
    </main>`
  }

  function youCard(s: AppState): string {
    const c = s.capture
    const st = STATUS[c.status] ?? { label: c.status, hint: '' }
    const who = c.character
    const hint =
      st.hint ||
      (!who && c.status === 'recording' ? 'Troque de mapa (ou relogue) para o app detectar seu personagem.' : '') ||
      (c.helper === 'searching' ? 'Procurando o tráfego do jogo nas placas de rede…' : '')
    return `<div class="card you">
      <p class="eyebrow">Você</p>
      <h2 class="who">${who ? esc(who.name) : '<span class="dim">personagem não detectado</span>'}</h2>
      <dl class="facts">
        <div><dt>Guilda</dt><dd>${who?.guild ? esc(who.guild) : '—'}</dd></div>
        <div><dt>Aliança</dt><dd>${who?.alliance ? esc(who.alliance) : '—'}</dd></div>
        <div><dt>Mapa</dt><dd>${c.cluster ? esc(c.cluster) : '—'}</dd></div>
        <div><dt>Pacotes</dt><dd>${c.packets.toLocaleString('pt-BR')}</dd></div>
      </dl>
      ${hint ? `<p class="hint ${c.status === 'recording' ? '' : 'warn'}">${esc(hint)}</p>` : ''}
      ${c.error && c.status !== 'recording' ? `<p class="hint warn">${esc(c.error)}</p>` : ''}
    </div>`
  }

  function recordingsCard(s: AppState): string {
    const up = s.uploads
    const upload = !s.session
      ? 'Fora de uma sessão a gravação fica só neste PC.'
      : up.uploading
        ? 'Enviando para o servidor…'
        : up.error
          ? `Envio pendente (${up.pending}): ${up.error}`
          : up.pending
            ? `${up.pending} arquivo(s) esperando envio.`
            : up.lastUploadAt
              ? `Tudo enviado · ${clock(up.lastUploadAt)}`
              : 'Enviado sozinho ao fim de cada luta.'
    return `<div class="card">
      <p class="eyebrow">Gravações</p>
      <p class="small">A captura é gravada o tempo todo neste PC: nada se perde se ele travar.</p>
      <p class="small ${up.error ? 'warn-text' : ''}">${esc(upload)}</p>
      <div class="row-actions"><button class="ghost" data-act="save">Salvar agora</button><button class="ghost" data-act="folder">Abrir pasta</button></div>
    </div>`
  }

  function sessionView(s: AppState): string {
    if (s.server === 'unconfigured') {
      return emptyCard('Sessões indisponíveis', 'Esta é uma versão de desenvolvimento, sem servidor. A gravação funciona normalmente.')
    }
    if (!s.account) return signInView(s)
    if (!s.session) {
      const offline =
        s.server === 'error'
          ? `<div class="alert bad">Sem conexão com o servidor${s.serverError ? `: ${esc(s.serverError)}` : ''}. A gravação continua.</div>`
          : ''
      if (s.pendingJoin) return `${offline}${joinCard(s, true)}`
      return `${offline}<div class="grid-2">${openCard(s)}${joinCard(s, false)}</div>`
    }
    return s.session.myRoles.includes('caller') ? callerView(s, s.session) : memberView(s, s.session)
  }

  function signInView(s: AppState): string {
    return `<div class="card hero-card">
      <p class="eyebrow">Bem-vindo</p>
      <h1>Entre com o Discord</h1>
      <p class="lead">Uma vez só. É o que permite abrir sessões, entrar nelas e enviar as gravações. As batalhas ficam públicas no site (ou protegidas por senha, se o caller quiser).</p>
      <div class="row-actions"><button class="primary discord" data-act="sign-in" ${s.signingIn ? 'disabled' : ''}>${s.signingIn ? 'Continue no navegador…' : 'Entrar com Discord'}</button></div>
      <p class="hint">A gravação já funciona sem login; ela fica só no seu PC até você entrar numa sessão.</p>
    </div>`
  }

  function openCard(s: AppState): string {
    const d = openDraft()
    const noChar = !s.capture.character
    return `<form class="card form">
      <div><p class="eyebrow">Caller</p><h2>Abrir sessão</h2></div>
      <div class="field"><span>Comp</span>
        <div class="inline-row"><select name="open-comp">${s.comps.map((c) => `<option ${c.name === d.comp ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
        <button class="ghost small" type="button" data-act="comps">Comps…</button></div>
      </div>
      <fieldset class="field"><legend>Seu sinal de drop</legend>
        <div class="signal">
          <label class="field inline"><span>Skill</span><select name="open-slot">${slotOptions(d.dropSlot)}</select></label>
          ${keyField(s, 'open', d.dropKey)}
        </div>
        <p class="hint">Usar essa skill (qualquer arma) ou apertar a tecla marca um <b>provável drop</b>: forte indício, não verdade. A tecla funciona mesmo silenciado.</p>
      </fieldset>
      <details class="field"><summary>Senhas (opcional)</summary>
        <label class="field"><span>Senha da sessão</span><input name="session-password" type="password" autocomplete="new-password" value="${esc(d.sessionPassword)}" placeholder="vazio = sessão aberta"></label>
        <p class="hint">Pedida para entrar na sessão e para ver o relatório completo no site.</p>
        <label class="field"><span>Senha do caller</span><input name="caller-password" type="password" autocomplete="new-password" value="${esc(d.callerPassword)}"></label>
        <p class="hint">Também libera o relatório e permite excluí-lo do site depois (some para todos; os dados ficam guardados).</p>
      </details>
      <div class="row-actions"><button class="primary" data-act="open" type="button" ${noChar ? 'disabled' : ''}>Abrir sessão</button></div>
      ${noChar ? '<p class="hint warn">Entre no jogo: o caller é o seu personagem.</p>' : ''}
    </form>`
  }

  function joinCard(s: AppState, fromLink: boolean): string {
    const j = ui.join
    return `<form class="card form ${fromLink ? 'highlight' : ''}">
      <div><p class="eyebrow">${fromLink ? 'Convite' : 'Jogador'}</p><h2>${fromLink ? 'Entrar na sessão do link' : 'Entrar numa sessão'}</h2></div>
      <label class="field"><span>Código ou link</span><input name="join-code" value="${esc(j.code || s.pendingJoin || '')}" placeholder="K7QX-2MZ" autocomplete="off" spellcheck="false"></label>
      ${j.needsPassword ? `<label class="field"><span>Senha da sessão</span><input name="join-password" type="password" value="${esc(j.password)}"></label>` : ''}
      <div class="row-actions"><button class="primary" data-act="join" type="button">Entrar</button>
      ${fromLink ? '<button class="ghost" data-act="dismiss-join" type="button">Agora não</button>' : ''}</div>
      <p class="hint">Peça o link ao caller. Dentro da sessão o app envia suas gravações sozinho no fim de cada luta.</p>
    </form>`
  }

  function keyField(s: AppState, target: string, key: string | null): string {
    return `<div class="field inline"><span>Tecla</span>${
      ui.capturing === target
        ? '<span class="key waiting">Pressione a tecla…</span>'
        : key
          ? `<span class="key">${esc(key)}</span><button class="link" data-act="clear-key" data-target="${target}" type="button">remover</button>`
          : `<button class="ghost small" data-act="key" data-target="${target}" type="button" ${s.capture.keyHook ? '' : 'disabled'}>Definir tecla</button>`
    }</div>`
  }

  function mySignalEditor(s: AppState, v: SessionView, role: 'attack' | 'defense'): string {
    const sig = mySignal(v, role)
    const flash = s.lastSignal && s.lastSignal.kind === role && Date.now() - s.lastSignal.at < 4000
    return `<div class="card">
      <div class="roster-head"><h2>${role === 'attack' ? 'Seu sinal de drop' : 'Seu sinal de defesa'}</h2>
        <span class="call-flash ${flash ? 'on' : ''}">${flash ? (role === 'attack' ? 'Call registrada' : 'Defesa marcada') : ''}</span></div>
      <div class="signal">
        <label class="field inline"><span>Skill</span><select name="my-slot" data-role="${role}">${slotOptions(sig.slot)}</select></label>
        ${keyField(s, role, sig.key)}
      </div>
      <p class="hint">${
        role === 'attack'
          ? 'Quando você usar essa skill ou apertar a tecla, o app marca um provável drop.'
          : 'Use a skill da sua reação (ex.: Demon Armor na armadura) ou uma tecla: o app marca o momento da defesa.'
      }</p>
    </div>`
  }

  function callerView(s: AppState, v: SessionView): string {
    const info = v.info
    const subs = info.callers.filter((c) => c.name !== info.caller).map((c) => c.name)
    return `<div class="card session-head">
      <div>
        <p class="eyebrow">${esc(info.comp)} · aberta às ${clock(info.openedAt)}</p>
        <h1>Você é o caller</h1>
        <p class="lead">${subs.length ? `Sub-callers: ${subs.map(esc).join(', ')} · ` : ''}${
          info.defenseCallers.length ? `Defesa: ${info.defenseCallers.map((c) => esc(c.name)).join(', ')}` : 'Sem callers de defesa'
        }</p>
      </div>
      <div class="head-actions">
        <button class="ghost danger" data-act="close">Encerrar sessão</button>
        <button class="ghost danger" data-act="delete" title="Some do site para todos (os dados ficam guardados)">Excluir</button>
      </div>
    </div>
    <div class="card share">
      <div><p class="eyebrow">Link da sessão</p>
        <div class="code-big">${esc(v.code ?? '…')}</div>
        <p class="small mono">${esc(v.link ?? '')}</p></div>
      <div class="row-actions">
        <button class="primary small" data-act="copy" data-text="${esc(v.link ?? '')}">Copiar link</button>
        <button class="ghost small" data-act="copy" data-text="${esc(v.code ?? '')}">Copiar código</button>
        <button class="ghost small" data-act="renew" title="Se o link vazou: o antigo deixa de funcionar">Gerar novo código</button>
      </div>
    </div>
    ${mySignalEditor(s, v, 'attack')}
    ${v.myRoles.includes('defense') ? mySignalEditor(s, v, 'defense') : ''}
    ${v.roster ? rosterView(v.roster) : ''}`
  }

  function memberView(s: AppState, v: SessionView): string {
    const info = v.info
    const subs = info.callers.filter((c) => c.name !== info.caller).map((c) => c.name)
    return `<div class="card hero-card">
      <p class="eyebrow">${esc(info.comp)} · aberta às ${clock(info.openedAt)}</p>
      <h1>Gravando para a sessão de ${esc(info.caller ?? info.openedBy)}</h1>
      <p class="lead">${
        v.myRoles.length
          ? `Seu papel: <b>${v.myRoles.map((r) => ROLE_LABEL[r]).join(', ')}</b>. Configure seu sinal abaixo.`
          : 'Pode minimizar: fechar a janela mantém o app gravando na bandeja (perto do relógio).'
      }</p>
      <dl class="facts wide">
        <div><dt>Caller</dt><dd>${esc(info.caller ?? '—')}</dd></div>
        <div><dt>Sub-callers</dt><dd>${esc(subs.join(', ') || '—')}</dd></div>
        <div><dt>Defesa</dt><dd>${esc(info.defenseCallers.map((c) => c.name).join(', ') || '—')}</dd></div>
      </dl>
      <button class="link" data-act="leave">Sair da sessão</button>
    </div>
    ${v.myRoles.includes('subCaller') ? mySignalEditor(s, v, 'attack') : ''}
    ${v.myRoles.includes('defense') ? mySignalEditor(s, v, 'defense') : ''}`
  }

  function rosterView(r: Roster): string {
    const q = norm(ui.search)
    const rows = r.rows.filter((row) => !q || norm(row.character).includes(q))
    return `<div class="stats">
      <div class="stat"><b>${r.recording}</b><span>gravando na luta${r.fightCluster ? ` · mapa ${esc(r.fightCluster)}` : ''}</span></div>
      <div class="stat ${r.problems ? 'bad' : ''}"><b>${r.problems}</b><span>com problema</span></div>
      <div class="stat ${r.withoutApp.length ? 'warn' : ''}"><b>${r.withoutApp.length}</b><span>na luta sem o app</span></div>
    </div>
    ${r.suggestions.length ? `<ul class="suggestions">${r.suggestions.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    <div class="card roster">
      <div class="roster-head"><h2>Gravadores <span class="dim">${r.rows.length}</span></h2>
        ${r.rows.length > 6 ? `<label class="search"><input name="search" type="search" placeholder="Buscar jogador" value="${esc(ui.search)}" autocomplete="off"></label>` : ''}</div>
      <div class="table-wrap"><table>
        <thead><tr><th>Jogador</th><th>Status</th><th>Papéis</th><th class="num">Último dado</th><th></th></tr></thead>
        <tbody>${rows.map(rowView).join('') || '<tr><td colspan="5" class="dim">Ninguém neste filtro.</td></tr>'}</tbody>
      </table></div>
    </div>
    <div class="card without">
      <div class="roster-head"><h2>Na luta sem o app <span class="dim">${r.withoutApp.length}</span></h2>
        <button class="primary small" data-act="invite" ${r.withoutApp.length ? '' : 'disabled'}>Copiar convite para o Discord</button></div>
      ${
        r.withoutApp.length
          ? `<div class="chips">${r.withoutApp.map((n) => `<span class="chip">${esc(n)}</span>`).join('')}</div>`
          : '<p class="small dim">Todos os jogadores da sua guilda/aliança que os gravadores veem estão com o app.</p>'
      }
    </div>`
  }

  function rowView(row: RosterRow): string {
    const age = row.lastPacketAgoMs == null ? '—' : row.lastPacketAgoMs < 2000 ? 'agora' : `${Math.round(row.lastPacketAgoMs / 1000)}s`
    const name = row.character
    const has = (r: 'caller' | 'subCaller' | 'defense') => row.roles.includes(r)
    const known = name !== '(entrando no jogo)'
    const toggle = (role: 'subCaller' | 'defense', label: string) =>
      `<button class="tag-btn ${has(role) ? 'on' : ''}" data-act="role" data-name="${esc(name)}" data-role="${role}" data-on="${has(role) ? '0' : '1'}" ${known ? '' : 'disabled'} title="${has(role) ? 'Tirar' : 'Dar'} o papel">${label}</button>`
    const isCaller = has('caller')
    return `<tr class="sev-${row.severity}">
      <td><b>${esc(name)}</b><div class="small dim">${esc(row.guild)}</div></td>
      <td><span class="pill st-${row.status}"><span class="dot"></span>${esc(ROW_LABEL[row.status])}</span>${row.action ? `<div class="small action">${esc(row.action)}</div>` : ''}</td>
      <td class="roles">${isCaller ? '<span class="tag">caller</span>' : toggle('subCaller', 'Sub-caller')}${toggle('defense', 'Defesa')}</td>
      <td class="num">${age}</td>
      <td class="num nowrap">${
        isCaller || !known
          ? ''
          : `<button class="link" data-act="role" data-name="${esc(name)}" data-role="caller" data-on="1" title="Passar a sessão para este jogador">Tornar caller</button>${
              row.userId ? ` <button class="link danger-text" data-act="remove" data-user="${esc(row.userId)}">Remover</button>` : ''
            }`
      }</td>
    </tr>`
  }

  function compsView(s: AppState): string {
    const item = (c: CompEntry) => `<li class="${ui.compPrevious === c.name ? 'active' : ''}">
        <button class="comp-item" data-act="comp-edit" data-name="${esc(c.name)}"><b>${esc(c.name)}</b><span class="dim small">${c.source === 'template' ? 'modelo' : 'minha'} · ${c.comp.attack.roles.length} funções</span></button>
        ${c.source === 'mine' ? `<button class="link" data-act="comp-export" data-name="${esc(c.name)}">Exportar</button>` : ''}
      </li>`
    return `<div class="comps-head">
      <div><p class="eyebrow">Caller</p><h1>Comps</h1><p class="lead">Cada comp diz quais armas fazem qual função, a ordem do drop, a âncora e as reações de defesa. Ela vai junto com a sessão: a análise usa exatamente a sua.</p></div>
      <div class="row-actions"><button class="ghost" data-act="back">Voltar</button><button class="ghost" data-act="comp-import">Importar arquivo</button><button class="primary" data-act="comp-new">Nova comp</button></div>
    </div>
    <div class="comps-grid">
      <ul class="comp-list card">${s.comps.map(item).join('')}</ul>
      <div>${
        ui.compDraft
          ? compEditor(ui.compDraft, ui.catalog, ui.compPrevious)
          : '<div class="card"><p class="dim">Escolha uma comp para editar (um modelo vira uma cópia sua) ou crie uma nova.</p></div>'
      }</div>
    </div>`
  }
}

function mySignal(v: SessionView, role: 'attack' | 'defense'): { slot: SlotName | null; key: string | null } {
  if (role === 'attack') {
    const mine = v.info.callers.find((c) => c.name === v.me)
    return { slot: mine?.dropSlot ?? null, key: mine?.dropKey ?? null }
  }
  const mine = v.info.defenseCallers.find((c) => c.name === v.me)
  return { slot: mine?.slot ?? null, key: mine?.key ?? null }
}

function fieldValue(t: HTMLInputElement): unknown {
  if (t.type === 'number') return Number(t.value)
  if (t.dataset.kind === 'slots') return t.value ? [t.value] : []
  return t.value
}

export function slotOptions(selected: SlotName | null): string {
  return SLOT_OPTIONS.map(([v, l]) => `<option value="${v}" ${v === (selected ?? '') ? 'selected' : ''}>${l}</option>`).join('')
}

function emptyCard(title: string, text: string): string {
  return `<div class="card hero-card"><h1>${esc(title)}</h1><p class="lead">${esc(text)}</p></div>`
}

const clock = (t: number) => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
const norm = (v: string) =>
  v
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
export function esc(v: unknown): string {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c] ?? c)
}
