// The checkup (Diagnóstico): a full-screen step by step of what the app needs to record (Npcap, the
// capture, the game, ExitLag/NoPing/VPN, the game's traffic, the character, the account, the server,
// the version), each with what to do when it fails. Opens by itself on the first run and from the rail.
// The steps come from shared/checkup.ts; the window re-probes the PC every few seconds (actions.ts).

import { BRAND, logoSvg } from '@ang/brand'
import { type CheckStep, checkupSteps, checkupVerdict, type StepStatus } from '../../shared/checkup'
import { message, t } from '../../shared/i18n'
import { button, langSwitch } from '../lib/components'
import { esc, when } from '../lib/html'
import { type IconName, icon } from '../lib/icons'
import type { Ctx } from '../state'

const STATUS_ICON: Record<StepStatus, IconName> = { ok: 'check', warn: 'alert', bad: 'x', wait: 'clock', info: 'info' }
const STATUS_LABEL: Record<StepStatus, string> = { ok: 'ok', warn: 'atenção', bad: 'resolver', wait: 'aguardando', info: 'info' }

export function checkupScreen({ s, ui }: Ctx): string {
  const c = ui.checkup
  // the game open and nothing seen yet: counted from the first time this screen noticed it
  if (c.probe?.gameRunning && s.capture.status !== 'recording') c.blindSince ??= Date.now()
  else c.blindSince = null
  const steps = c.probe ? checkupSteps(c.probe, s, { blindForMs: c.blindSince == null ? 0 : Date.now() - c.blindSince }) : null
  const verdict = steps ? checkupVerdict(steps) : { status: 'wait' as const, title: t('Verificando o seu PC…') }
  const done = verdict.status === 'ok'
  return `<div class="checkup" role="dialog" aria-modal="true" aria-labelledby="checkup-title">
    <div class="checkup-card">
      <header class="checkup-head">
        ${logoSvg(44)}
        <div>
          <p class="eyebrow">${c.firstRun ? t('Primeira vez no {app}', { app: BRAND.name }) : t('Diagnóstico')}</p>
          <h1 id="checkup-title">${c.firstRun ? t('Vamos conferir se está tudo pronto para gravar') : t('Checagem do app')}</h1>
        </div>
        <div class="corner-lang">${langSwitch('row')}</div>
      </header>
      <div class="checkup-verdict st-${verdict.status}" role="status">${icon(STATUS_ICON[verdict.status], 18)}<span>${esc(verdict.title)}</span></div>
      ${
        steps
          ? `<ol class="steps">${steps.map((st, i) => stepRow(st, i, c.installing)).join('')}</ol>`
          : `<div class="steps-loading">${icon('clock', 18)}<span>${t('Conferindo o Npcap, o jogo e a rede…')}</span></div>`
      }
      ${when(c.note, () => `<p class="checkup-note">${icon('info', 16)}<span>${esc(message(c.note))}</span></p>`)}
      <footer class="checkup-foot">
        ${button({ act: 'checkup-refresh', label: t('Verificar de novo'), variant: 'ghost', icon: 'refresh' })}
        ${button({ act: 'checkup-close', label: done ? t('Continuar para o app') : c.firstRun ? t('Continuar mesmo assim') : t('Fechar'), variant: done ? 'primary' : 'subtle' })}
      </footer>
      <p class="checkup-hint">${t('A checagem se atualiza sozinha enquanto esta tela está aberta. Ela fica sempre em <b>Diagnóstico</b>, no menu à esquerda.')}</p>
    </div>
  </div>`
}

function stepRow(st: CheckStep, i: number, installing: boolean): string {
  const open = st.status === 'bad' || st.status === 'warn' || (st.detail.length > 0 && st.status !== 'wait')
  const action = st.action
    ? button({
        act: st.action.act,
        label: st.action.act === 'npcap-install' && installing ? t('Abrindo o download…') : st.action.label,
        variant: st.status === 'bad' ? 'primary' : 'ghost',
        icon: st.action.act === 'npcap-install' ? 'download' : st.action.act === 'sign-in' ? 'discord' : 'download',
        small: true,
        disabled: st.action.disabled || (st.action.act === 'npcap-install' && installing),
      })
    : ''
  return `<li class="step st-${st.status}" data-step="${st.id}">
    <span class="step-dot" aria-hidden="true"><b>${i + 1}</b>${icon(STATUS_ICON[st.status], 14)}</span>
    <div class="step-body">
      <div class="step-line"><span class="step-title">${esc(st.title)}</span><span class="step-tag">${t(STATUS_LABEL[st.status])}</span></div>
      <p class="step-summary">${esc(st.summary)}</p>
      ${when(open && st.detail.length, () => `<ul class="step-detail">${st.detail.map((d) => `<li>${esc(message(d))}</li>`).join('')}</ul>`)}
      ${when(action, () => `<div class="step-action">${action}</div>`)}
    </div>
  </li>`
}
