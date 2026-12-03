// The frame around every page: the icon rail (Blitz-style), the top bar with the capture status,
// the update banner, the toast, the blocking "update required" screen and the checkup (Diagnóstico).

import { BRAND, logoSvg } from '@ang/brand'
import { alert, armed, armKey, button, progress } from '../lib/components'
import { esc, join, when } from '../lib/html'
import { type IconName, icon } from '../lib/icons'
import { CAPTURE_STATUS, type Ctx, type Page } from '../state'
import { checkupScreen } from './checkup'

const PAGES: { page: Page; label: string; icon: IconName }[] = [
  { page: 'session', label: 'Sessão', icon: 'session' },
  { page: 'comps', label: 'Comps', icon: 'comps' },
  { page: 'recordings', label: 'Gravações', icon: 'record' },
]

const TITLES: Record<Page, string> = { session: 'Sessão', comps: 'Comps', recordings: 'Gravações' }

export function shell(c: Ctx, content: string): string {
  const { s, ui } = c
  if (s.update.state.kind === 'required') return requiredUpdate(c)
  if (ui.checkup.open) return checkupScreen(c)
  const st = CAPTURE_STATUS[s.capture.status] ?? { label: s.capture.status, hint: '', tone: 'warn' as const }
  const live = s.session ? `<span class="live-tag">${icon('record', 12)} ${esc(s.session.info.comp)}</span>` : ''
  return `<div class="frame">
    <nav class="rail" aria-label="Navegação">
      <div class="rail-logo" title="${BRAND.name}">${logoSvg(30)}</div>
      ${PAGES.map(
        (p) =>
          `<button type="button" class="rail-item ${ui.page === p.page ? 'on' : ''}" data-act="nav" data-page="${p.page}" aria-current="${
            ui.page === p.page ? 'page' : 'false'
          }">${icon(p.icon, 20)}<span>${p.label}</span>${p.page === 'session' && s.session ? '<i class="rail-badge"></i>' : ''}</button>`,
      ).join('')}
      <div class="rail-spacer"></div>
      <button type="button" class="rail-item" data-act="checkup-open" title="Confere o Npcap, o jogo, ExitLag/VPN e a conta">${icon('pulse', 20)}<span>Diagnóstico</span>${
        ['noCapture', 'noTraffic', 'outdated'].includes(s.capture.status) ? '<i class="rail-badge bad"></i>' : ''
      }</button>
      ${account(c)}
    </nav>
    <div class="stage">
      <header class="topbar">
        <div class="topbar-title"><h1>${TITLES[ui.page]}</h1>${live}</div>
        <div class="capture tone-${st.tone}" role="status" title="${esc(st.hint)}"><span class="pulse"></span>${esc(st.label)}${
          s.capture.character ? `<span class="capture-who">${esc(s.capture.character.name)}</span>` : ''
        }</div>
      </header>
      ${updateBanner(c)}
      <main class="page page-${ui.page}">
        ${when(ui.error, () => alert(ui.error as string))}
        ${content}
      </main>
    </div>
    ${ui.toast ? `<div class="toast" role="status" data-id="${ui.toast.id}">${icon('check', 16)}<span>${esc(ui.toast.text)}</span></div>` : ''}
  </div>`
}

function account({ s }: Ctx): string {
  if (!s.account) return ''
  const avatar = s.account.avatarUrl
    ? `<img src="${esc(s.account.avatarUrl)}" alt="" referrerpolicy="no-referrer">`
    : `<span class="avatar-fallback">${esc(s.account.name.slice(0, 1).toUpperCase())}</span>`
  return `<div class="rail-account" title="${esc(s.account.name)}">
    ${avatar}
    ${(() => {
      // armed by a first click (actions.ts confirmTwice): highlighted until the second click
      const on = (armed.get(armKey('sign-out', [])) ?? 0) > Date.now()
      const tip = on ? 'Clique de novo para sair' : 'Sair da conta'
      return `<button type="button" class="rail-signout${on ? ' armed' : ''}" data-act="sign-out" title="${tip}" aria-label="${tip}">${icon('logout', 16)}</button>`
    })()}
  </div>`
}

function updateBanner({ s }: Ctx): string {
  const st = s.update.state
  if (st.kind !== 'available') return ''
  const p = s.update.progress
  return `<div class="banner" role="status">
    ${icon('download', 18)}
    <span class="banner-text"><b>Versão ${esc(st.version.latest)} disponível</b>${st.version.notes ? ` · ${esc(st.version.notes)}` : ''}</span>
    ${p != null ? `${progress(p)}<span class="small">${p}%</span>` : button({ act: 'update', label: 'Atualizar agora', variant: 'primary', small: true })}
    ${when(s.update.error, () => `<span class="small text-bad">${esc(s.update.error)}</span>`)}
  </div>`
}

function requiredUpdate({ s }: Ctx): string {
  const st = s.update.state
  if (st.kind !== 'required') return ''
  const p = s.update.progress
  return `<div class="blocking">
    <div class="blocking-card">
      ${logoSvg(56)}
      <p class="eyebrow">Atualização obrigatória</p>
      <h1>Atualize o ${BRAND.name} para continuar</h1>
      <p class="lead">O jogo mudou e a sua versão (${esc(s.update.current)}) não entende mais os dados. A versão ${esc(
        st.version.latest,
      )} corrige isso. Até atualizar, as sessões e o envio ficam parados; a captura bruta continua salva no seu PC.</p>
      ${when(st.version.notes, () => `<p class="small muted">${esc(st.version.notes)}</p>`)}
      <div class="actions">${
        p != null
          ? `${progress(p)}<span>${p}%</span>`
          : button({ act: 'update', label: 'Atualizar agora', variant: 'primary', icon: 'download' })
      }</div>
      ${join(s.update.error && alert(s.update.error))}
    </div>
  </div>`
}
