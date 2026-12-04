// The session page: sign in, open or join a session, then the caller's or the member's view.

import { BRAND } from '@ang/brand'
import { ROLE_LABEL } from '@ang/session'
import type { SessionView } from '../../shared/api'
import { message, t } from '../../shared/i18n'
import { alert, button, card, emptyState, facts, hint, pill } from '../lib/components'
import { clock, esc, when } from '../lib/html'
import { icon } from '../lib/icons'
import { CAPTURE_STATUS, type Ctx, mySignal, slotOptions } from '../state'
import { roster } from './roster'

export function sessionPage(c: Ctx): string {
  const { s } = c
  if (s.server === 'unconfigured') {
    return emptyState(t('Sessões indisponíveis'), t('Esta é uma versão de desenvolvimento, sem servidor. A gravação funciona normalmente.'))
  }
  if (!s.account) return signIn(c)
  const v = s.session
  if (!v) {
    const offline =
      s.server === 'error'
        ? alert(
            s.serverError
              ? t('Sem conexão com o servidor: {error}. A gravação continua.', { error: message(s.serverError) })
              : t('Sem conexão com o servidor. A gravação continua.'),
          )
        : ''
    if (s.pendingJoin) return `${offline}<div class="grid-main">${joinCard(c, true)}${youCard(c)}</div>`
    const last = s.reportSession
      ? card(
          `<p class="small muted">${t('O servidor analisa as gravações no fim de cada luta: o relatório fica no site.')}</p><div class="actions">${button({ act: 'report', label: t('Abrir relatório'), variant: 'primary', icon: 'export', small: true })}</div>`,
          {
            eyebrow: t('Última sessão'),
            title: t('Relatório da luta'),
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
    <p class="eyebrow">${t('Bem-vindo ao {app}', { app: BRAND.name })}</p>
    <h2 class="hero-title">${t('Entre com o Discord e grave as lutas do seu grupo')}</h2>
    <p class="lead">${t('Uma vez só. É o que permite abrir sessões, entrar nelas e enviar as gravações. As batalhas ficam públicas no site, ou protegidas por senha se o caller quiser.')}</p>
    <div class="actions"><button type="button" class="btn btn-discord" data-act="sign-in" ${s.signingIn ? 'disabled' : ''}>${icon('discord', 20)}<span>${
      s.signingIn ? t('Continue no navegador…') : t('Entrar com Discord')
    }</span></button></div>
    ${hint(t('A gravação já funciona sem login: ela fica só no seu PC até você entrar numa sessão.'))}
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
  if (!packets) return `<span class="muted">${t('aguardando o jogo')}</span>`
  return Date.now() - flow.at < 8000
    ? `<span class="link-live"><i class="pulse"></i>${t('recebendo')}</span>`
    : `<span class="muted">${t('parado')}</span>`
}

export function youCard({ s }: Ctx): string {
  const cap = s.capture
  const st = CAPTURE_STATUS[cap.status] ?? { label: cap.status, hint: '', tone: 'warn' as const }
  const who = cap.character
  const note =
    t(st.hint) ||
    (!who && cap.status === 'recording' ? t(CHAR_PENDING) : '') ||
    (who && cap.status === 'recording' && !cap.cluster ? t(MAP_PENDING) : '') ||
    (cap.helper === 'searching' ? t('Procurando o tráfego do jogo nas placas de rede…') : '')
  return card(
    `<div class="you-name">${who ? esc(who.name) : `<span class="muted">${t('personagem não detectado')}</span>`}</div>
    ${facts([
      [t('Guilda'), who?.guild ? esc(who.guild) : '—'],
      [t('Aliança'), who?.alliance ? esc(who.alliance) : '—'],
      // the map unknown while recording: the word a player sees without reading the note below
      [
        t('Mapa'),
        cap.cluster
          ? esc(cap.clusterName ?? cap.cluster)
          : who && cap.status === 'recording'
            ? `<b class="text-warn">${t('ATENÇÃO: troque de mapa')}</b>`
            : '—',
      ],
      [t('Jogo'), gameLink(cap.packets)],
    ])}
    ${when(note, () => hint(esc(note), cap.status === 'recording' && who && cap.cluster ? 'muted' : 'warn'))}
    ${when(cap.error && cap.status !== 'recording', () => hint(esc(message(cap.error)), 'bad'))}
    ${when(['noCapture', 'noTraffic', 'outdated'].includes(cap.status), () => `<div class="actions">${button({ act: 'checkup-open', label: t('Abrir diagnóstico'), icon: 'pulse', variant: 'primary', small: true })}</div>`)}`,
    { cls: 'you', eyebrow: t('Você') },
  )
}

/** The way back for a fight recorded without a session: the recording is still on this PC (recordings.ts pastCard). */
function forgotCard(): string {
  return card(
    `<p class="small">${t('Calma: <b>a luta não se perdeu</b>. O app grava o tempo todo, mesmo sem sessão, e guarda as gravações dos últimos 7 dias neste PC.')}</p>
    <p class="small muted">${t('Em Gravações, escolha a luta, marque o caller e envie: o relatório sai igual.')}</p>
    <div class="actions">${button({ act: 'nav', label: t('Enviar uma luta já gravada'), icon: 'record', small: true, attrs: { page: 'recordings' } })}</div>`,
    { eyebrow: t('Esqueceu de abrir a sessão?'), cls: 'forgot' },
  )
}

function openCard(c: Ctx): string {
  const { s } = c
  const d = c.openDraft()
  const noChar = !s.capture.character
  const hasPasswords = !!(d.sessionPassword || d.callerPassword)
  return card(
    `<form class="form" autocomplete="off">
      <label class="field"><span>${t('Comp')}</span>
        <div class="field-row"><select name="open-comp">${s.comps
          .map((x) => `<option ${x.name === d.comp ? 'selected' : ''}>${esc(x.name)}</option>`)
          .join('')}</select>${button({ act: 'nav', label: t('Editar comps'), icon: 'comps', small: true, attrs: { page: 'comps' } })}</div>
      </label>
      <label class="check"><input type="checkbox" name="open-caller" ${d.iAmCaller ? 'checked' : ''}><span>${t('Sou o caller desta luta')}</span></label>
      ${
        d.iAmCaller
          ? `<fieldset class="field"><legend>${t('Seu sinal de drop')}</legend>
        <div class="field-row">
          <label class="field inline"><span>${t('Skill')}</span><select name="open-slot">${slotOptions(d.dropSlot)}</select></label>
          ${keyField(c, 'open', d.dropKey)}
        </div>
        ${hint(t('Usar essa skill (com qualquer arma) ou apertar a tecla marca um <b>provável drop</b>: só ajuda a análise a achar os drops, não aparece no relatório. A tecla funciona mesmo com o Discord silenciado.'))}
      </fieldset>`
          : hint(
              t(
                'Você abre e gerencia a sessão, mas suas skills não contam como call. Na sessão, você pode marcar quem chama, mesmo sem o app.',
              ),
            )
      }
      <details class="disclosure" ${hasPasswords ? 'open' : ''}>
        <summary>${icon('lock', 15)}<span>${t('Senhas')}</span><span class="muted small">${t('opcional')}</span></summary>
        <div class="disclosure-body">
          <label class="field"><span>${t('Senha da sessão')}</span><input name="session-password" type="password" autocomplete="new-password" value="${esc(
            d.sessionPassword,
          )}" placeholder="${t('vazio = sessão aberta')}"></label>
          ${hint(t('Pedida para entrar na sessão e para ver o relatório completo no site.'))}
          <label class="field"><span>${t('Senha do caller')}</span><input name="caller-password" type="password" autocomplete="new-password" value="${esc(
            d.callerPassword,
          )}"></label>
          ${hint(t('Também libera o relatório e permite excluí-lo do site depois (some para todos; os dados ficam guardados).'))}
        </div>
      </details>
      <div class="actions">${button({ act: 'open', label: t('Abrir sessão'), variant: 'primary', icon: 'bolt', disabled: noChar })}</div>
      ${when(noChar, () =>
        hint(s.capture.status === 'recording' ? t(CHAR_PENDING) : t('Entre no jogo: a sessão fica no nome do seu personagem.'), 'warn'),
      )}
    </form>`,
    { eyebrow: t('Gravar com o grupo'), title: t('Abrir sessão'), cls: 'enter' },
  )
}

function joinCard({ s, ui }: Ctx, fromLink: boolean): string {
  const j = ui.join
  return card(
    `<form class="form" autocomplete="off">
      <label class="field"><span>${t('Código ou link')}</span><input class="input-code" name="join-code" value="${esc(
        j.code || s.pendingJoin || '',
      )}" placeholder="K7QX-2MZ" spellcheck="false"></label>
      ${when(
        j.needsPassword,
        () =>
          `<label class="field reveal"><span>${t('Senha da sessão')}</span><input name="join-password" type="password" value="${esc(j.password)}" autofocus></label>`,
      )}
      <div class="actions">${button({ act: 'join', label: t('Entrar'), variant: fromLink ? 'primary' : 'ghost', icon: 'users' })}${
        fromLink ? button({ act: 'dismiss-join', label: t('Agora não'), variant: 'subtle' }) : ''
      }</div>
      ${hint(t('Peça o link ao caller. Dentro da sessão o app envia suas gravações sozinho no fim de cada luta.'))}
    </form>`,
    {
      eyebrow: fromLink ? t('Convite') : t('Jogador'),
      title: fromLink ? t('Entrar na sessão do link') : t('Entrar numa sessão'),
      cls: fromLink ? 'enter highlight' : 'enter',
    },
  )
}

function keyField({ s, ui }: Ctx, target: string, key: string | null): string {
  const body =
    ui.capturing === target
      ? `<span class="kbd kbd-wait">${t('Pressione a tecla…')}</span>`
      : key
        ? `<span class="kbd">${esc(key)}</span>${button({ act: 'clear-key', label: t('remover'), variant: 'link', small: true, attrs: { target } })}`
        : button({ act: 'key', label: t('Definir tecla'), icon: 'key', small: true, disabled: !s.capture.keyHook, attrs: { target } })
  return `<div class="field inline"><span>${t('Tecla')}</span><div class="field-row">${body}</div></div>`
}

function signalCard(c: Ctx, v: SessionView, role: 'attack' | 'defense'): string {
  const sig = mySignal(v, role)
  const last = c.s.lastSignal
  const flash = !!last && last.kind === role && Date.now() - last.at < 4000
  return card(
    `<div class="field-row">
      <label class="field inline"><span>${t('Skill')}</span><select name="my-slot" data-role="${role}">${slotOptions(sig.slot)}</select></label>
      ${keyField(c, role, sig.key)}
    </div>
    ${hint(
      role === 'attack'
        ? t('Quando você usar essa skill ou apertar a tecla, o app marca um provável drop.')
        : t('Use a skill da sua reação (ex.: Demon Armor na armadura) ou uma tecla: o app marca o momento da defesa.'),
    )}`,
    {
      cls: `signal ${flash ? 'flash' : ''}`,
      eyebrow: role === 'attack' ? t('Ataque') : t('Defesa'),
      title: `${icon(role === 'attack' ? 'sword' : 'shield', 18)} ${role === 'attack' ? t('Seu sinal de drop') : t('Seu sinal de defesa')}`,
      aside: `<span class="signal-flash" aria-live="polite">${flash ? (role === 'attack' ? t('Call registrada') : t('Defesa marcada')) : ''}</span>`,
    },
  )
}

function callerView(c: Ctx, v: SessionView): string {
  const info = v.info
  const calling = v.myRoles.includes('subCaller')
  const others = info.callers.filter((x) => x.name !== v.me).map((x) => x.name)
  return `<section class="session-hero enter">
      <div class="session-hero-main">
        <p class="eyebrow">${esc(info.comp)} · ${t('aberta às {time}', { time: clock(info.openedAt) })}</p>
        <h2>${icon('crown', 22)} ${calling ? t('Você é o caller') : t('Você abriu a sessão')}</h2>
        <div class="role-line">
          ${others.length ? pill(`${calling ? t('Outros callers') : t('Callers')}: ${others.join(', ')}`, 'info') : pill(calling ? t('Sem outros callers') : t('Sem caller marcado'))}
          ${info.defenseCallers.length ? pill(`${t('Defesa')}: ${info.defenseCallers.map((x) => x.name).join(', ')}`, 'good') : pill(t('Sem callers de defesa'))}
          ${button({
            act: 'role',
            label: calling ? t('Não sou o caller') : t('Sou o caller'),
            variant: 'link',
            small: true,
            title: t('Os papéis só ajudam a análise a achar os drops; o relatório não diz quem chamou'),
            attrs: { name: v.me ?? '', role: 'subCaller', on: calling ? '0' : '1' },
          })}
        </div>
      </div>
      <div class="share">
        <p class="eyebrow">${t('Código da sessão')}</p>
        <button type="button" class="code-big" data-act="copy" data-text="${esc(v.code ?? '')}" title="${t('Copiar código')}">${esc(v.code ?? '…')}</button>
        <div class="actions">
          ${button({ act: 'report', label: t('Relatório'), icon: 'export', small: true, title: t('Abrir o relatório desta sessão no site') })}
          ${button({ act: 'copy', label: t('Copiar link'), variant: 'primary', icon: 'link', small: true, attrs: { text: v.link ?? '' } })}
          ${button({ act: 'renew', label: t('Novo código'), icon: 'refresh', small: true, title: t('Se o link vazou: o antigo deixa de funcionar') })}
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
    `<p class="small muted">${t('Encerrar para de receber gravações; o relatório fica no site. Excluir tira a sessão do site para todos (os dados ficam guardados).')}</p>
    <div class="actions">
      ${button({ act: 'close', label: t('Encerrar sessão'), icon: 'x' })}
      ${button({ act: 'delete', label: t('Excluir do site'), variant: 'danger', icon: 'trash' })}
    </div>`,
    { eyebrow: t('Sessão'), title: t('Encerrar') },
  )
}

function memberView(c: Ctx, v: SessionView): string {
  const info = v.info
  const callers = info.callers.map((x) => x.name)
  return `<section class="session-hero member enter">
      <div class="session-hero-main">
        <p class="eyebrow">${esc(info.comp)} · ${t('aberta às {time}', { time: clock(info.openedAt) })}</p>
        <h2>${t('Gravando na sessão de {name}', { name: esc(info.caller ?? info.openedBy) })}</h2>
        <p class="lead">${
          v.myRoles.length
            ? t('Seu papel: <b>{roles}</b>. Configure seu sinal abaixo.', { roles: v.myRoles.map((r) => t(ROLE_LABEL[r])).join(', ') })
            : t('Pode minimizar: fechar a janela mantém o app gravando na bandeja, perto do relógio.')
        }</p>
        ${facts([
          [t('Callers'), esc(callers.join(', ') || '—')],
          [t('Defesa'), esc(info.defenseCallers.map((x) => x.name).join(', ') || '—')],
        ])}
      </div>
      <div class="share">
        ${button({ act: 'report', label: t('Abrir relatório'), variant: 'primary', icon: 'export', small: true, title: t('O relatório desta sessão no site') })}
        ${button({ act: 'leave', label: t('Sair da sessão'), icon: 'logout', small: true })}
      </div>
    </section>
    <div class="grid-2">
      ${v.myRoles.includes('subCaller') ? signalCard(c, v, 'attack') : ''}
      ${v.myRoles.includes('defense') ? signalCard(c, v, 'defense') : ''}
      ${youCard(c)}
    </div>`
}
