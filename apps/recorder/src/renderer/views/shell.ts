// The frame around every page: the icon rail (Blitz-style), the top bar with the capture status,
// the update banner, the toast, the blocking "update required" screen and the checkup (Diagnóstico).

import { BRAND, logoSvg } from '@ang/brand'
import { lang, message, t } from '../../shared/i18n'
import { alert, armed, armKey, button, langSwitch, progress } from '../lib/components'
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
    <nav class="rail" aria-label="${t('Navegação')}">
      <div class="rail-logo" title="${BRAND.name}">${logoSvg(30)}</div>
      ${PAGES.map(
        (p) =>
          `<button type="button" class="rail-item ${ui.page === p.page ? 'on' : ''}" data-act="nav" data-page="${p.page}" aria-current="${
            ui.page === p.page ? 'page' : 'false'
          }">${icon(p.icon, 20)}<span>${t(p.label)}</span>${p.page === 'session' && s.session ? '<i class="rail-badge"></i>' : ''}</button>`,
      ).join('')}
      <div class="rail-spacer"></div>
      <button type="button" class="rail-item" data-act="checkup-open" title="${t('Confere o Npcap, o jogo, ExitLag/VPN e a conta')}">${icon('pulse', 20)}<span>${t('Diagnóstico')}</span>${
        ['noCapture', 'noTraffic', 'outdated'].includes(s.capture.status) ? '<i class="rail-badge bad"></i>' : ''
      }</button>
      ${langSwitch()}
      ${account(c)}
    </nav>
    <div class="stage">
      <header class="topbar">
        <div class="topbar-title"><h1>${t(TITLES[ui.page])}</h1>${live}</div>
        <div class="capture tone-${st.tone}" role="status" title="${esc(t(st.hint))}"><span class="pulse"></span>${esc(t(st.label))}${
          s.capture.character ? `<span class="capture-who">${esc(s.capture.character.name)}</span>` : ''
        }</div>
      </header>
      ${updateBanner(c)}
      <main class="page page-${ui.page}">
        ${when(ui.error, () => alert(message(ui.error)))}
        ${content}
      </main>
    </div>
    ${ui.toast ? `<div class="toast" role="status" data-id="${ui.toast.id}">${icon('check', 16)}<span>${esc(message(ui.toast.text))}</span></div>` : ''}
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
      const tip = on ? t('Clique de novo para sair') : t('Sair da conta')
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
    <span class="banner-text"><b>${t('Versão {version} disponível', { version: esc(st.version.latest) })}</b>${st.version.notes ? ` · ${esc(st.version.notes)}${notesNote()}` : ''}</span>
    ${p != null ? `${progress(p)}<span class="small">${p}%</span>` : button({ act: 'update', label: t('Atualizar agora'), variant: 'primary', small: true })}
    ${when(s.update.error, () => `<span class="small text-bad">${esc(message(s.update.error))}</span>`)}
  </div>`
}

function requiredUpdate({ s }: Ctx): string {
  const st = s.update.state
  if (st.kind !== 'required') return ''
  const p = s.update.progress
  return `<div class="blocking">
    <div class="blocking-card">
      <div class="corner-lang">${langSwitch('row')}</div>
      ${logoSvg(56)}
      <p class="eyebrow">${t('Atualização obrigatória')}</p>
      <h1>${t('Atualize o {app} para continuar', { app: BRAND.name })}</h1>
      <p class="lead">${t(
        'O jogo mudou e a sua versão ({current}) não entende mais os dados. A versão {latest} corrige isso. Até atualizar, as sessões e o envio ficam parados; a captura bruta continua salva no seu PC.',
        { current: esc(s.update.current), latest: esc(st.version.latest) },
      )}</p>
      ${when(st.version.notes, () => `<p class="small muted">${esc(st.version.notes)}${notesNote()}</p>`)}
      <div class="actions">${
        p != null
          ? `${progress(p)}<span>${p}%</span>`
          : button({ act: 'update', label: t('Atualizar agora'), variant: 'primary', icon: 'download' })
      }</div>
      ${join(s.update.error && alert(message(s.update.error)))}
    </div>
  </div>`
}

/** The release notes are written in Portuguese: said so when the app is in English (as on the site). */
const notesNote = (): string => (lang() === 'en' ? ` <span class="muted">${t('(notas da versão em português)')}</span>` : '')
