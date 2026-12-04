// The session page: sign in, open or join a session, then the caller's or the member's view.

import { BRAND } from '@ang/brand'
import { ROLE_LABEL } from '@ang/session'
import type { SessionView } from '../../shared/api'
import { alert, button, card, emptyState, facts, hint, pill } from '../lib/components'
import { clock, esc, when } from '../lib/html'
import { icon } from '../lib/icons'
import { CAPTURE_STATUS, type Ctx, mySignal, slotOptions } from '../state'
import { roster } from './roster'

export function sessionPage(c: Ctx): string {
  const { s } = c
  if (s.server === 'unconfigured') {
    return emptyState('Sessões indisponíveis', 'Esta é uma versão de desenvolvimento, sem servidor. A gravação funciona normalmente.')
  }
  if (!s.account) return signIn(c)
  const v = s.session
  if (!v) {
    const offline =
      s.server === 'error' ? alert(`Sem conexão com o servidor${s.serverError ? `: ${s.serverError}` : ''}. A gravação continua.`) : ''
    if (s.pendingJoin) return `${offline}<div class="grid-main">${joinCard(c, true)}${youCard(c)}</div>`
    const last = s.reportSession
      ? card(
          `<p class="small muted">O servidor analisa as gravações no fim de cada luta: o relatório fica no site.</p><div class="actions">${button({ act: 'report', label: 'Abrir relatório', variant: 'primary', icon: 'export', small: true })}</div>`,
          {
            eyebrow: 'Última sessão',
            title: 'Relatório da luta',
          },
        )
      : ''
    return `${offline}<div class="grid-main"><div class="stack">${openCard(c)}${joinCard(c, false)}</div><div class="stack">${last}${youCard(c)}${forgotCard()}</div></div>`
  }
  return v.myRoles.includes('caller') ? callerView(c, v) : memberView(c, v)
}

function signIn({ s }: Ctx): string {
  return `<div class="hero">
    <div class="hero-glow"></div>
    <p class="eyebrow">Bem-vindo ao ${BRAND.name}</p>
    <h2 class="hero-title">Entre com o Discord e grave as lutas do seu grupo</h2>
    <p class="lead">Uma vez só. É o que permite abrir sessões, entrar nelas e enviar as gravações. As batalhas ficam públicas no site, ou protegidas por senha se o caller quiser.</p>
    <div class="actions"><button type="button" class="btn btn-discord" data-act="sign-in" ${s.signingIn ? 'disabled' : ''}>${icon('discord', 20)}<span>${
      s.signingIn ? 'Continue no navegador…' : 'Entrar com Discord'
    }</span></button></div>
    ${hint('A gravação já funciona sem login: ela fica só no seu PC até você entrar numa sessão.')}
  </div>`
}

/** The game names our character only on entering a map: an app opened after the game has to wait for it. */
const CHAR_PENDING =
  'O app abriu com o jogo já rodando e ainda não sabe qual é o seu personagem. Troque de mapa (passe por um portal, entre numa casa ou ilha) ou relogue o personagem e o botão libera.'

/** The character known (a past run, a log-in) but not the map: the game says the map only on entering one. */
const MAP_PENDING =
  'O app abriu com você já dentro do mapa: está gravando, mas não sabe em qual mapa está. Troque de mapa uma vez (passe por um portal, entre numa casa ou ilha) para o relatório mostrar o mapa. O que já foi gravado não se perde: o site junta essa luta com a dos outros que gravaram.'

/**
 * Whether the game's packets are still coming: a live dot, not their count (a six-digit number read as the
 * app filling the disk, 2026-12-04). Packets seen growing in the last few seconds = receiving.
 */
const flow = { count: 0, at: 0 }
function gameLink(packets: number): string {
  if (packets > flow.count) flow.at = Date.now()
  flow.count = packets
  if (!packets) return '<span class="muted">aguardando o jogo</span>'
  return Date.now() - flow.at < 8000 ? '<span class="link-live"><i class="pulse"></i>recebendo</span>' : '<span class="muted">parado</span>'
}

export function youCard({ s }: Ctx): string {
  const cap = s.capture
  const st = CAPTURE_STATUS[cap.status] ?? { label: cap.status, hint: '', tone: 'warn' as const }
  const who = cap.character
  const note =
    st.hint ||
    (!who && cap.status === 'recording' ? CHAR_PENDING : '') ||
    (who && cap.status === 'recording' && !cap.cluster ? MAP_PENDING : '') ||
    (cap.helper === 'searching' ? 'Procurando o tráfego do jogo nas placas de rede…' : '')
  return card(
    `<div class="you-name">${who ? esc(who.name) : '<span class="muted">personagem não detectado</span>'}</div>
    ${facts([
      ['Guilda', who?.guild ? esc(who.guild) : '—'],
      ['Aliança', who?.alliance ? esc(who.alliance) : '—'],
      // the map unknown while recording: the word a player sees without reading the note below
      [
        'Mapa',
        cap.cluster
          ? esc(cap.clusterName ?? cap.cluster)
          : who && cap.status === 'recording'
            ? '<b class="text-warn">ATENÇÃO: troque de mapa</b>'
            : '—',
      ],
      ['Jogo', gameLink(cap.packets)],
    ])}
    ${when(note, () => hint(esc(note), cap.status === 'recording' && who && cap.cluster ? 'muted' : 'warn'))}
    ${when(cap.error && cap.status !== 'recording', () => hint(esc(cap.error), 'bad'))}
    ${when(['noCapture', 'noTraffic', 'outdated'].includes(cap.status), () => `<div class="actions">${button({ act: 'checkup-open', label: 'Abrir diagnóstico', icon: 'pulse', variant: 'primary', small: true })}</div>`)}`,
    { cls: 'you', eyebrow: 'Você' },
  )
}

/** The way back for a fight recorded without a session: the recording is still on this PC (recordings.ts pastCard). */
function forgotCard(): string {
  return card(
    `<p class="small">Calma: <b>a luta não se perdeu</b>. O app grava o tempo todo, mesmo sem sessão, e guarda as gravações dos últimos 7 dias neste PC.</p>
    <p class="small muted">Em Gravações, escolha a luta, marque o caller e envie: o relatório sai igual.</p>
    <div class="actions">${button({ act: 'nav', label: 'Enviar uma luta já gravada', icon: 'record', small: true, attrs: { page: 'recordings' } })}</div>`,
    { eyebrow: 'Esqueceu de abrir a sessão?', cls: 'forgot' },
  )
}

function openCard(c: Ctx): string {
  const { s } = c
  const d = c.openDraft()
  const noChar = !s.capture.character
  const hasPasswords = !!(d.sessionPassword || d.callerPassword)
  return card(
    `<form class="form" autocomplete="off">
      <label class="field"><span>Comp</span>
        <div class="field-row"><select name="open-comp">${s.comps
          .map((x) => `<option ${x.name === d.comp ? 'selected' : ''}>${esc(x.name)}</option>`)
          .join('')}</select>${button({ act: 'nav', label: 'Editar comps', icon: 'comps', small: true, attrs: { page: 'comps' } })}</div>
      </label>
      <label class="check"><input type="checkbox" name="open-caller" ${d.iAmCaller ? 'checked' : ''}><span>Sou o caller desta luta</span></label>
      ${
        d.iAmCaller
          ? `<fieldset class="field"><legend>Seu sinal de drop</legend>
        <div class="field-row">
          <label class="field inline"><span>Skill</span><select name="open-slot">${slotOptions(d.dropSlot)}</select></label>
          ${keyField(c, 'open', d.dropKey)}
        </div>
        ${hint('Usar essa skill (com qualquer arma) ou apertar a tecla marca um <b>provável drop</b>: só ajuda a análise a achar os drops, não aparece no relatório. A tecla funciona mesmo com o Discord silenciado.')}
      </fieldset>`
          : hint(
              'Você abre e gerencia a sessão, mas suas skills não contam como call. Na sessão, você pode marcar quem chama, mesmo sem o app.',
            )
      }
      <details class="disclosure" ${hasPasswords ? 'open' : ''}>
        <summary>${icon('lock', 15)}<span>Senhas</span><span class="muted small">opcional</span></summary>
        <div class="disclosure-body">
          <label class="field"><span>Senha da sessão</span><input name="session-password" type="password" autocomplete="new-password" value="${esc(
            d.sessionPassword,
          )}" placeholder="vazio = sessão aberta"></label>
          ${hint('Pedida para entrar na sessão e para ver o relatório completo no site.')}
          <label class="field"><span>Senha do caller</span><input name="caller-password" type="password" autocomplete="new-password" value="${esc(
            d.callerPassword,
          )}"></label>
          ${hint('Também libera o relatório e permite excluí-lo do site depois (some para todos; os dados ficam guardados).')}
        </div>
      </details>
      <div class="actions">${button({ act: 'open', label: 'Abrir sessão', variant: 'primary', icon: 'bolt', disabled: noChar })}</div>
      ${when(noChar, () =>
        hint(s.capture.status === 'recording' ? CHAR_PENDING : 'Entre no jogo: a sessão fica no nome do seu personagem.', 'warn'),
      )}
    </form>`,
    { eyebrow: 'Gravar com o grupo', title: 'Abrir sessão', cls: 'enter' },
  )
}

function joinCard({ s, ui }: Ctx, fromLink: boolean): string {
  const j = ui.join
  return card(
    `<form class="form" autocomplete="off">
      <label class="field"><span>Código ou link</span><input class="input-code" name="join-code" value="${esc(
        j.code || s.pendingJoin || '',
      )}" placeholder="K7QX-2MZ" spellcheck="false"></label>
      ${when(
        j.needsPassword,
        () =>
          `<label class="field reveal"><span>Senha da sessão</span><input name="join-password" type="password" value="${esc(j.password)}" autofocus></label>`,
      )}
      <div class="actions">${button({ act: 'join', label: 'Entrar', variant: fromLink ? 'primary' : 'ghost', icon: 'users' })}${
        fromLink ? button({ act: 'dismiss-join', label: 'Agora não', variant: 'subtle' }) : ''
      }</div>
      ${hint('Peça o link ao caller. Dentro da sessão o app envia suas gravações sozinho no fim de cada luta.')}
    </form>`,
    {
      eyebrow: fromLink ? 'Convite' : 'Jogador',
      title: fromLink ? 'Entrar na sessão do link' : 'Entrar numa sessão',
      cls: fromLink ? 'enter highlight' : 'enter',
    },
  )
}

function keyField({ s, ui }: Ctx, target: string, key: string | null): string {
  const body =
    ui.capturing === target
      ? '<span class="kbd kbd-wait">Pressione a tecla…</span>'
      : key
        ? `<span class="kbd">${esc(key)}</span>${button({ act: 'clear-key', label: 'remover', variant: 'link', small: true, attrs: { target } })}`
        : button({ act: 'key', label: 'Definir tecla', icon: 'key', small: true, disabled: !s.capture.keyHook, attrs: { target } })
  return `<div class="field inline"><span>Tecla</span><div class="field-row">${body}</div></div>`
}

function signalCard(c: Ctx, v: SessionView, role: 'attack' | 'defense'): string {
  const sig = mySignal(v, role)
  const last = c.s.lastSignal
  const flash = !!last && last.kind === role && Date.now() - last.at < 4000
  return card(
    `<div class="field-row">
      <label class="field inline"><span>Skill</span><select name="my-slot" data-role="${role}">${slotOptions(sig.slot)}</select></label>
      ${keyField(c, role, sig.key)}
    </div>
    ${hint(
      role === 'attack'
        ? 'Quando você usar essa skill ou apertar a tecla, o app marca um provável drop.'
        : 'Use a skill da sua reação (ex.: Demon Armor na armadura) ou uma tecla: o app marca o momento da defesa.',
    )}`,
    {
      cls: `signal ${flash ? 'flash' : ''}`,
      eyebrow: role === 'attack' ? 'Ataque' : 'Defesa',
      title: `${icon(role === 'attack' ? 'sword' : 'shield', 18)} ${role === 'attack' ? 'Seu sinal de drop' : 'Seu sinal de defesa'}`,
      aside: `<span class="signal-flash" aria-live="polite">${flash ? (role === 'attack' ? 'Call registrada' : 'Defesa marcada') : ''}</span>`,
    },
  )
}

function callerView(c: Ctx, v: SessionView): string {
  const info = v.info
  const calling = v.myRoles.includes('subCaller')
  const others = info.callers.filter((x) => x.name !== v.me).map((x) => x.name)
  return `<section class="session-hero enter">
      <div class="session-hero-main">
        <p class="eyebrow">${esc(info.comp)} · aberta às ${clock(info.openedAt)}</p>
        <h2>${icon('crown', 22)} ${calling ? 'Você é o caller' : 'Você abriu a sessão'}</h2>
        <div class="role-line">
          ${others.length ? pill(`${calling ? 'Outros callers' : 'Callers'}: ${others.join(', ')}`, 'info') : pill(calling ? 'Sem outros callers' : 'Sem caller marcado')}
          ${info.defenseCallers.length ? pill(`Defesa: ${info.defenseCallers.map((x) => x.name).join(', ')}`, 'good') : pill('Sem callers de defesa')}
          ${button({
            act: 'role',
            label: calling ? 'Não sou o caller' : 'Sou o caller',
            variant: 'link',
            small: true,
            title: 'Os papéis só ajudam a análise a achar os drops; o relatório não diz quem chamou',
            attrs: { name: v.me ?? '', role: 'subCaller', on: calling ? '0' : '1' },
          })}
        </div>
      </div>
      <div class="share">
        <p class="eyebrow">Código da sessão</p>
        <button type="button" class="code-big" data-act="copy" data-text="${esc(v.code ?? '')}" title="Copiar código">${esc(v.code ?? '…')}</button>
        <div class="actions">
          ${button({ act: 'report', label: 'Relatório', icon: 'export', small: true, title: 'Abrir o relatório desta sessão no site' })}
          ${button({ act: 'copy', label: 'Copiar link', variant: 'primary', icon: 'link', small: true, attrs: { text: v.link ?? '' } })}
          ${button({ act: 'renew', label: 'Novo código', icon: 'refresh', small: true, title: 'Se o link vazou: o antigo deixa de funcionar' })}
        </div>
      </div>
    </section>
    <div class="grid-2">
      ${calling ? signalCard(c, v, 'attack') : ''}
      ${v.myRoles.includes('defense') ? signalCard(c, v, 'defense') : sessionActions()}
    </div>
    ${v.roster ? roster(c, v.roster) : ''}
    ${v.myRoles.includes('defense') ? sessionActions() : ''}`
}

function sessionActions(): string {
  return card(
    `<p class="small muted">Encerrar para de receber gravações; o relatório fica no site. Excluir tira a sessão do site para todos (os dados ficam guardados).</p>
    <div class="actions">
      ${button({ act: 'close', label: 'Encerrar sessão', icon: 'x' })}
      ${button({ act: 'delete', label: 'Excluir do site', variant: 'danger', icon: 'trash' })}
    </div>`,
    { eyebrow: 'Sessão', title: 'Encerrar' },
  )
}

function memberView(c: Ctx, v: SessionView): string {
  const info = v.info
  const callers = info.callers.map((x) => x.name)
  return `<section class="session-hero member enter">
      <div class="session-hero-main">
        <p class="eyebrow">${esc(info.comp)} · aberta às ${clock(info.openedAt)}</p>
        <h2>Gravando na sessão de ${esc(info.caller ?? info.openedBy)}</h2>
        <p class="lead">${
          v.myRoles.length
            ? `Seu papel: <b>${v.myRoles.map((r) => ROLE_LABEL[r]).join(', ')}</b>. Configure seu sinal abaixo.`
            : 'Pode minimizar: fechar a janela mantém o app gravando na bandeja, perto do relógio.'
        }</p>
        ${facts([
          ['Callers', esc(callers.join(', ') || '—')],
          ['Defesa', esc(info.defenseCallers.map((x) => x.name).join(', ') || '—')],
        ])}
      </div>
      <div class="share">
        ${button({ act: 'report', label: 'Abrir relatório', variant: 'primary', icon: 'export', small: true, title: 'O relatório desta sessão no site' })}
        ${button({ act: 'leave', label: 'Sair da sessão', icon: 'logout', small: true })}
      </div>
    </section>
    <div class="grid-2">
      ${v.myRoles.includes('subCaller') ? signalCard(c, v, 'attack') : ''}
      ${v.myRoles.includes('defense') ? signalCard(c, v, 'defense') : ''}
      ${youCard(c)}
    </div>`
}
