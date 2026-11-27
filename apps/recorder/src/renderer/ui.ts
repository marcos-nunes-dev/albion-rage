// The recorder window. Renders AppState to HTML and patches the DOM with morphdom, so presence
// updates every few seconds never steal focus from a field the user is typing in.

import type { SlotName } from '@ang/analysis'
import { inviteText, ROW_LABEL, type Roster, type RosterRow, type SessionInfo } from '@ang/session'
import morphdom from 'morphdom'
import type { AppState, OpenSessionRequest, RecorderApi } from '../shared/api'

type Draft = OpenSessionRequest

interface Ui {
  search: string
  draft: Draft | null
  capturingKey: boolean
  showForm: boolean
  toast: string | null
  error: string | null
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

const ROLE: Record<string, string> = { admin: 'admin', officer: 'oficial', member: 'membro' }

const SLOT_OPTIONS: [SlotName | '', string][] = [
  ['', 'Nenhuma'],
  ['Q', 'Q'],
  ['W', 'W'],
  ['E', 'E'],
  ['armor', 'Armadura'],
  ['head', 'Capacete'],
  ['shoes', 'Botas'],
]
const slotLabel = (s: SlotName | null) => SLOT_OPTIONS.find(([v]) => v === s)?.[1] ?? '—'

export function mount(root: HTMLElement, api: RecorderApi): void {
  let state: AppState | null = null
  const ui: Ui = { search: '', draft: null, capturingKey: false, showForm: false, toast: null, error: null }

  const render = () => {
    if (!state) return
    const html = `<div id="app">${view(state, ui)}</div>`
    morphdom(root, html, {
      // Never overwrite what the user is typing.
      onBeforeElUpdated: (from) => !(from === document.activeElement && (from.tagName === 'INPUT' || from.tagName === 'SELECT')),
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
      ui.error = (error as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
    }
    render()
  }

  api.onState((s) => {
    state = s
    render()
  })
  void api.getState().then((s) => {
    state = s
    render()
  })
  // The "call registered" flash fades with time, not with state changes.
  setInterval(() => {
    if (state?.lastCallAt && Date.now() - state.lastCallAt < 4000) render()
  }, 1000)

  root.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement
    if (t.name === 'search') {
      ui.search = t.value
      render()
    }
  })
  root.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement
    const draft = ensureDraft()
    if (!draft) return
    if (t.name === 'scope') draft.scope = t.value as Draft['scope']
    if (t.name === 'comp') draft.comp = t.value
    if (t.name === 'slot') draft.dropSlot = (t.value || null) as SlotName | null
    render()
  })
  root.addEventListener('submit', (e) => e.preventDefault())
  root.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')
    if (!el || !state) return
    const s = state
    switch (el.dataset.act) {
      case 'show-form':
        ui.showForm = !ui.showForm
        render()
        break
      case 'key': {
        const draft = ensureDraft()
        if (!draft) return
        ui.capturingKey = true
        render()
        void api.captureKey().then((key) => {
          ui.capturingKey = false
          if (key) draft.dropKey = key
          render()
        })
        break
      }
      case 'clear-key': {
        const draft = ensureDraft()
        if (draft) draft.dropKey = null
        render()
        break
      }
      case 'open': {
        const draft = ensureDraft()
        if (!draft) return
        void run(async () => {
          const mode = await api.openSession(draft)
          ui.showForm = false
          toast(mode === 'opened' ? 'Sessão aberta: a guild já pode entrar.' : 'Você entrou como sub-caller da sessão aberta.')
        })
        break
      }
      case 'close':
        void run(() => api.closeSession())
        break
      case 'accept':
        void run(() => api.accept(el.dataset.id as string))
        break
      case 'decline':
        void run(() => api.decline(el.dataset.id as string))
        break
      case 'invite': {
        const session = s.session?.joined
        if (!session) return
        const names = s.session?.roster?.withoutApp ?? []
        void api.copy(inviteText(session, names)).then(() => toast('Convite copiado: cole no Discord.'))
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
      case 'sign-in':
        void run(() => api.signIn())
        break
      case 'sign-out':
        void run(() => api.signOut())
        break
      case 'update':
        void run(() => api.installUpdate())
        break
    }
  })

  function ensureDraft(): Draft | null {
    if (!state) return null
    ui.draft ??= {
      scope: 'guild',
      comp: state.settings.comp || state.comps[0] || '',
      dropSlot: state.settings.dropSlot,
      dropKey: state.settings.dropKey,
    }
    return ui.draft
  }

  // --- views -------------------------------------------------------------------------------------

  function view(s: AppState, u: Ui): string {
    const st = STATUS[s.capture.status] ?? { label: s.capture.status, hint: '' }
    if (s.update.state.kind === 'required') return requiredUpdateView(s)
    return `<header class="top">
      <div class="brand"><span class="mark"></span>Albion <span class="sep">/</span> <b>Gravador</b></div>
      <div class="top-right">${accountChip(s)}<div class="status st-${s.capture.status}" role="status"><span class="dot"></span>${esc(st.label)}</div></div>
    </header>
    ${updateBanner(s)}
    <main class="layout">
      <section class="main">${u.error ? `<div class="alert bad">${esc(u.error)}</div>` : ''}${sessionView(s, u)}</section>
      <aside class="side">${youCard(s)}${recordingsCard(s)}</aside>
    </main>
    ${u.toast ? `<div class="toast" role="status">${esc(u.toast)}</div>` : ''}`
  }

  function accountChip(s: AppState): string {
    if (!s.account) return ''
    const role = s.membership ? ` · ${ROLE[s.membership.role] ?? s.membership.role}` : ''
    return `<div class="account">${s.account.avatarUrl ? `<img src="${esc(s.account.avatarUrl)}" alt="" referrerpolicy="no-referrer">` : '<span class="avatar"></span>'}
      <span>${esc(s.account.name)}<span class="dim">${esc(role)}</span></span>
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
      ${s.membership ? `<p class="hint">Guilda vinculada à sua conta${s.membership.role === 'admin' ? ' · você é admin' : ''}.</p>` : ''}
      ${s.claimError ? `<p class="hint warn">${esc(s.claimError)}</p>` : ''}
      ${hint ? `<p class="hint ${c.status === 'recording' ? '' : 'warn'}">${esc(hint)}</p>` : ''}
      ${c.error && c.status !== 'recording' ? `<p class="hint warn">${esc(c.error)}</p>` : ''}
    </div>`
  }

  function recordingsCard(s: AppState): string {
    return `<div class="card">
      <p class="eyebrow">Gravações</p>
      <p class="small">Salvas no fim (ao sair) e quando você pedir. A captura bruta é gravada continuamente: nada se perde se o PC travar.</p>
      <p class="small dim mono">${esc(s.capture.folder ?? '')}</p>
      <div class="row-actions"><button class="ghost" data-act="save">Salvar agora</button><button class="ghost" data-act="folder">Abrir pasta</button></div>
      ${s.capture.savedSegments ? `<p class="small">${s.capture.savedSegments} segmento(s) salvos nesta execução.</p>` : ''}
      ${uploadLine(s)}
    </div>`
  }

  function uploadLine(s: AppState): string {
    if (!s.account) return ''
    const up = s.uploads
    const text = up.uploading
      ? 'Enviando para o servidor…'
      : up.error
        ? `Envio pendente (${up.pending}): ${up.error}`
        : up.pending
          ? `${up.pending} arquivo(s) esperando envio.`
          : up.lastUploadAt
            ? `Tudo enviado · ${clock(up.lastUploadAt)}`
            : 'Enviado sozinho ao fim de cada luta.'
    return `<p class="small ${up.error ? 'warn-text' : ''}">${esc(text)}</p>`
  }

  function sessionView(s: AppState, u: Ui): string {
    if (s.server === 'unconfigured') return offlineView(s)
    if (!s.account) return signInView(s)
    if (s.server !== 'online') return offlineView(s)
    if (!s.capture.character) {
      return emptyCard(
        'Entre no jogo',
        'Com o app aberto, entre no personagem. O app lê o nome, a guilda e a aliança direto do jogo e mostra as sessões da sua guild.',
      )
    }
    if (s.claimError) return emptyCard('Personagem não vinculado', s.claimError)
    if (!s.capture.character.guild)
      return emptyCard('Sem guilda', 'As sessões de luta são por guilda. A gravação continua normalmente no seu PC.')
    const ss = s.session
    if (!ss) return emptyCard('Conectando…', 'Vinculando seu personagem à guilda no servidor.')
    if (ss.invite) return inviteView(ss.invite)
    if (ss.joined && ss.isCaller) return callerView(s, ss.joined, ss.roster, u)
    if (ss.joined) return memberView(s, ss.joined, u)
    if (ss.waitingForCaller) {
      return `${emptyCard('Caller offline', 'Você continua gravando para a sessão. Quando o caller voltar, tudo segue normal.')}${u.showForm ? openForm(s, u, 'Assumir como caller') : ''}`
    }
    return `<div class="card hero-card">
      <p class="eyebrow">${esc(ss.me.guild || 'Sem guilda')}</p>
      <h1>Nenhuma sessão aberta</h1>
      <p class="lead">O app já está gravando. Quando o caller abrir a sessão, você entra nela sozinho. Se você é o caller, abra a sessão para a guild:</p>
    </div>${openForm(s, u, 'Abrir sessão')}`
  }

  function signInView(s: AppState): string {
    return `<div class="card hero-card">
      <p class="eyebrow">Bem-vindo</p>
      <h1>Entre com o Discord</h1>
      <p class="lead">Uma vez só. Sua conta do Discord fica ligada ao personagem que o app vê no jogo, e é ela que dá acesso às sessões e aos relatórios da sua guilda (outras guildas não veem nada).</p>
      <div class="row-actions"><button class="primary discord" data-act="sign-in" ${s.signingIn ? 'disabled' : ''}>${s.signingIn ? 'Continue no navegador…' : 'Entrar com Discord'}</button></div>
      <p class="hint">A gravação já funciona sem login; ela fica só no seu PC até você entrar.</p>
    </div>`
  }

  function offlineView(s: AppState): string {
    const why =
      s.server === 'unconfigured'
        ? 'Esta é uma versão de desenvolvimento, sem servidor. A gravação funciona normalmente; as sessões de luta ficam desligadas.'
        : `Não deu para falar com o servidor agora${s.serverError ? ` (${s.serverError})` : ''}. A gravação continua; as sessões voltam sozinhas quando a conexão voltar.`
    return emptyCard('Sessões de luta indisponíveis', why)
  }

  function inviteView(session: SessionInfo): string {
    return `<div class="card hero-card invite">
      <p class="eyebrow">Convite da aliança</p>
      <h1>${esc(session.openedBy)} abriu uma sessão</h1>
      <p class="lead">Sessão da aliança <b>${esc(session.scope.name)}</b>, aberta pela guilda <b>${esc(session.openerGuild)}</b>. Gravar para ela envia o que você captura para o relatório dessa guilda.</p>
      <div class="row-actions"><button class="primary" data-act="accept" data-id="${esc(session.id)}">Gravar para a sessão</button>
      <button class="ghost" data-act="decline" data-id="${esc(session.id)}">Agora não</button></div>
    </div>`
  }

  function memberView(s: AppState, session: SessionInfo, u: Ui): string {
    return `<div class="card hero-card">
      <p class="eyebrow">${scopeLabel(session)} · ${esc(session.comp)}</p>
      <h1>Gravando para a sessão de ${esc(session.openedBy)}</h1>
      <p class="lead">Pode minimizar: fechar a janela mantém o app gravando na bandeja (perto do relógio).</p>
      <dl class="facts wide">
        <div><dt>Caller${session.callers.length > 1 ? 's' : ''}</dt><dd>${session.callers.map((c) => esc(c.name)).join(', ')}</dd></div>
        <div><dt>Aberta às</dt><dd>${clock(session.openedAt)}</dd></div>
      </dl>
      <button class="link" data-act="show-form">${u.showForm ? 'Cancelar' : 'Também sou caller (sub-caller)'}</button>
    </div>${u.showForm ? openForm(s, u, 'Entrar como sub-caller') : ''}`
  }

  function openForm(s: AppState, u: Ui, submit: string): string {
    const d = ensureDraft() as Draft
    const me = s.session?.me
    return `<form class="card form open-form">
      <fieldset class="field"><legend>Para quem</legend>
        <div class="segmented">
          <label><input type="radio" name="scope" value="guild" ${d.scope === 'guild' ? 'checked' : ''}><span>Guilda <b>${esc(me?.guild || '—')}</b></span></label>
          <label class="${me?.alliance ? '' : 'disabled'}"><input type="radio" name="scope" value="alliance" ${d.scope === 'alliance' ? 'checked' : ''} ${me?.alliance ? '' : 'disabled'}><span>Aliança <b>${esc(me?.alliance || 'sem aliança')}</b></span></label>
        </div>
        <p class="hint">Aliança dá a visão mais ampla: jogadores das outras guildas são convidados e confirmam antes de gravar.</p>
      </fieldset>
      <label class="field"><span>Comp</span><select name="comp">${s.comps.map((c) => `<option ${c === d.comp ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
      <fieldset class="field"><legend>Sinal de drop</legend>
        <div class="signal">
          <label class="field inline"><span>Skill</span><select name="slot">${SLOT_OPTIONS.map(([v, l]) => `<option value="${v}" ${v === (d.dropSlot ?? '') ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <div class="field inline"><span>Tecla</span>${
            u.capturingKey
              ? '<span class="key waiting">Pressione a tecla…</span>'
              : d.dropKey
                ? `<span class="key">${esc(d.dropKey)}</span><button class="link" data-act="clear-key" type="button">remover</button>`
                : `<button class="ghost" data-act="key" type="button" ${s.capture.keyHook ? '' : 'disabled'}>Definir tecla</button>`
          }</div>
        </div>
        <p class="hint">Quando você usar essa skill (qualquer arma) ou apertar essa tecla, o app marca um <b>provável drop</b>. É um forte indício, não uma verdade: dá para fingir, ser silenciado ou chamar só na voz. A tecla funciona mesmo silenciado.${s.capture.keyHook ? '' : ' (Tecla indisponível neste PC.)'}</p>
      </fieldset>
      <div class="row-actions"><button class="primary" data-act="open" type="button">${esc(submit)}</button></div>
    </form>`
  }

  function callerView(s: AppState, session: SessionInfo, roster: Roster | null, u: Ui): string {
    const me = session.callers.find((c) => c.name === s.session?.me.character)
    const signal =
      [me?.dropSlot ? `skill ${slotLabel(me.dropSlot)}` : '', me?.dropKey ? `tecla ${me.dropKey}` : ''].filter(Boolean).join(' · ') ||
      'só voz'
    const flash = s.lastCallAt != null && Date.now() - s.lastCallAt < 4000
    const others = session.callers.filter((c) => c.name !== me?.name).map((c) => c.name)
    return `<div class="card session-head">
      <div>
        <p class="eyebrow">${scopeLabel(session)} · ${esc(session.comp)} · aberta às ${clock(session.openedAt)}</p>
        <h1>Você é o caller</h1>
        <p class="lead">Sinal de drop: <b>${esc(signal)}</b>${others.length ? ` · sub-caller${others.length > 1 ? 's' : ''}: ${others.map(esc).join(', ')}` : ''}</p>
      </div>
      <div class="head-actions">
        <span class="call-flash ${flash ? 'on' : ''}" aria-live="polite">${flash ? 'Call registrada' : ''}</span>
        <button class="ghost danger" data-act="close">Encerrar sessão</button>
      </div>
    </div>
    ${roster ? rosterView(roster, u) : ''}`
  }

  function rosterView(r: Roster, u: Ui): string {
    const q = norm(u.search)
    const match = (name: string) => !q || norm(name).includes(q)
    const rows = r.rows.filter((row) => match(row.character))
    const without = r.withoutApp.filter(match)
    return `<div class="stats">
      <div class="stat"><b>${r.recording}</b><span>gravando na luta${r.fightCluster ? ` · mapa ${esc(r.fightCluster)}` : ''}</span></div>
      <div class="stat ${r.problems ? 'bad' : ''}"><b>${r.problems}</b><span>com problema</span></div>
      <div class="stat ${r.withoutApp.length ? 'warn' : ''}"><b>${r.withoutApp.length}</b><span>na luta sem o app</span></div>
    </div>
    ${r.suggestions.length ? `<ul class="suggestions">${r.suggestions.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    <div class="card roster">
      <div class="roster-head"><h2>Gravadores <span class="dim">${r.rows.length}</span></h2>
        ${r.rows.length + r.withoutApp.length > 6 ? `<label class="search"><input name="search" type="search" placeholder="Buscar jogador" value="${esc(u.search)}" autocomplete="off"></label>` : ''}</div>
      <div class="table-wrap"><table>
        <thead><tr><th>Status</th><th>Jogador</th><th>Mapa</th><th class="num">Último dado</th><th>O que fazer</th></tr></thead>
        <tbody>${rows.map(rowView).join('') || '<tr><td colspan="5" class="dim">Nenhum gravador neste filtro.</td></tr>'}</tbody>
      </table></div>
    </div>
    <div class="card without">
      <div class="roster-head"><h2>Na luta sem o app <span class="dim">${r.withoutApp.length}</span></h2>
        <button class="primary small" data-act="invite" ${r.withoutApp.length ? '' : 'disabled'}>Copiar convite para o Discord</button></div>
      ${
        without.length
          ? `<div class="chips">${without.map((n) => `<span class="chip">${esc(n)}</span>`).join('')}</div>`
          : `<p class="small dim">${r.withoutApp.length ? 'Ninguém neste filtro.' : 'Todos os membros que os gravadores veem estão com o app.'}</p>`
      }
    </div>`
  }

  function rowView(row: RosterRow): string {
    const age = row.lastPacketAgoMs == null ? '—' : row.lastPacketAgoMs < 2000 ? 'agora' : `${Math.round(row.lastPacketAgoMs / 1000)}s`
    return `<tr class="sev-${row.severity}">
      <td><span class="pill st-${row.status}"><span class="dot"></span>${esc(ROW_LABEL[row.status])}</span></td>
      <td><b>${esc(row.character)}</b>${row.isCaller ? ' <span class="tag">caller</span>' : ''}<div class="small dim">${esc(row.guild)}</div></td>
      <td>${row.cluster ? esc(row.cluster) : '—'}</td>
      <td class="num">${age}</td>
      <td class="small">${esc(row.action) || '<span class="dim">—</span>'}</td>
    </tr>`
  }
}

function emptyCard(title: string, text: string): string {
  return `<div class="card hero-card"><h1>${esc(title)}</h1><p class="lead">${esc(text)}</p></div>`
}

const scopeLabel = (s: SessionInfo) => `${s.scope.kind === 'guild' ? 'Guilda' : 'Aliança'} ${esc(s.scope.name)}`
const clock = (t: number) => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
const norm = (v: string) =>
  v
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
function esc(v: unknown): string {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c] ?? c)
}
