// The app's one screen: on top, who is being recorded and where (the recording never stops); below,
// the fights recorded on this PC, each one sent to the site with one click (no live sessions).

import { logoSvg, worksWithItems } from '@ang/brand'
import type { PastFight, SendCall } from '../../shared/api'
import { locale, message, t } from '../../shared/i18n'
import { alert, button, hint, pill } from '../lib/components'
import { clock, esc, when } from '../lib/html'
import { icon } from '../lib/icons'
import { CAPTURE_STATUS, type Ctx, callValue, slotOptions } from '../state'

/** Under the choice, what it means in plain words (Portuguese keys, shown through t()). */
const CALL_HINT: Record<SendCall | 'none', string> = {
  none: 'Escolha como foi o call para enviar.',
  brawl: 'Sem contagem: ninguém contava, cada um soltou a skill quando pôde.',
  count: 'Com contagem: o time soltava junto na contagem.',
  unknown: 'Tudo bem: o estilo sai só do que a luta mostra.',
}

export function homePage(c: Ctx): string {
  const { s } = c
  const offline =
    s.server === 'error'
      ? alert(
          s.serverError
            ? t('Sem conexão com o servidor: {error}. A gravação continua.', { error: message(s.serverError) })
            : t('Sem conexão com o servidor. A gravação continua.'),
          'warn',
        )
      : ''
  return `${offline}${loginNotice(c)}${statusHero(c)}${fightsCard(c)}`
}

/** Once (until dismissed): the app opens with Windows, in the tray, and where to turn that off. */
function loginNotice({ s }: Ctx): string {
  if (s.loginNoticeSeen || !s.settings.openAtLogin || !s.checkupSeen) return ''
  return `<div class="alert alert-info login-notice" role="status">${icon('bolt', 16)}<span>${t(
    'O {app} abre sozinho quando o Windows liga, minimizado na bandeja e já gravando. Para desligar: Configs, "Iniciar com o Windows".',
    { app: 'Albion Rage' },
  )}</span><span class="actions">${button({ act: 'settings-open', label: t('Configs'), small: true, variant: 'subtle' })}${button({ act: 'login-notice-ok', label: t('Entendi'), small: true })}</span></div>`
}

/** The game names our character only on entering a map: an app opened after the game has to wait for it. */
const CHAR_PENDING =
  'O app abriu com o jogo já rodando e ainda não sabe qual é o seu personagem. Troque de mapa (passe por um portal, entre numa casa ou ilha) ou relogue o personagem.'

/** The character known (a past run, a log-in) but not the map: the game says the map only on entering one. */
const MAP_PENDING =
  'O app abriu com você já dentro do mapa: está gravando, mas não sabe em qual mapa está. Troque de mapa uma vez (passe por um portal, entre numa casa ou ilha) para o relatório mostrar o mapa.'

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

/**
 * Who is being recorded, where, and what goes up: the top of the screen, big and lit like a banner (the
 * player looks at it to know the app is working; the fights list scrolls below).
 */
function statusHero({ s }: Ctx): string {
  const cap = s.capture
  const st = CAPTURE_STATUS[cap.status] ?? { label: cap.status, hint: '', tone: 'warn' as const }
  const who = cap.character
  const note =
    t(st.hint) ||
    (!who && cap.status === 'recording' ? t(CHAR_PENDING) : '') ||
    (who && cap.status === 'recording' && !cap.cluster ? t(MAP_PENDING) : '') ||
    (cap.helper === 'searching' ? t('Procurando o tráfego do jogo nas placas de rede…') : '')
  const up = s.uploads
  const upload = up.uploading
    ? t('Enviando para o servidor…')
    : up.error
      ? t('Envio pendente ({n}): {error}', { n: up.pending, error: message(up.error) })
      : up.pending
        ? up.pending === 1
          ? t('1 arquivo esperando envio.')
          : t('{n} arquivos esperando envio.', { n: up.pending })
        : up.lastUploadAt
          ? t('Tudo enviado · {time}', { time: clock(up.lastUploadAt) })
          : ''
  const side = !s.account
    ? s.server === 'unconfigured'
      ? `<p class="small muted">${t('Versão de desenvolvimento, sem servidor: a gravação funciona, o envio não.')}</p>`
      : `<div class="actions"><button type="button" class="btn btn-discord" data-act="sign-in" ${s.signingIn ? 'disabled' : ''}>${icon('discord', 20)}<span>${
          s.signingIn ? t('Continue no navegador…') : t('Entrar com Discord')
        }</span></button></div><p class="small muted">${t('Só para enviar lutas: a gravação funciona sem login.')}</p>`
    : when(
        upload,
        () =>
          `<p class="upload-line ${up.error ? 'text-warn' : up.uploading ? 'text-info' : 'muted'}">${icon(up.uploading ? 'upload' : up.error ? 'alert' : 'check', 15)}<span>${esc(upload)}</span></p>`,
      )
  const where = cap.cluster
    ? esc(cap.clusterName ?? cap.cluster)
    : who && cap.status === 'recording'
      ? `<b class="text-warn">${t('ATENÇÃO: troque de mapa')}</b>`
      : '—'
  return `<section class="status-hero tone-${st.tone} enter">
    <div class="hero-glow"></div>
    <div class="status-hero-body">
      ${logoSvg(56)}
      <p class="status-line"><span class="status-dot"></span>${esc(t(st.label))}</p>
      <h1 class="status-name">${who ? esc(who.name) : `<span class="muted">${t('personagem não detectado')}</span>`}</h1>
      <p class="status-guild">${who ? [who.guild, who.alliance].filter(Boolean).map(esc).join(' · ') || t('sem guilda') : '&nbsp;'}</p>
      <dl class="status-facts">
        <div><dt>${t('Mapa')}</dt><dd>${where}</dd></div>
        <div><dt>${t('Jogo')}</dt><dd>${gameLink(cap.packets)}</dd></div>
      </dl>
      ${when(note, () => hint(esc(note), cap.status === 'recording' && who && cap.cluster ? 'muted' : 'warn'))}
      ${when(cap.error && cap.status !== 'recording', () => hint(esc(message(cap.error)), 'bad'))}
      ${when(['noCapture', 'noTraffic', 'outdated'].includes(cap.status), () => `<div class="actions">${button({ act: 'checkup-open', label: t('Abrir diagnóstico'), icon: 'pulse', variant: 'primary' })}</div>`)}
      ${side}
      ${worksWith()}
    </div>
  </section>`
}

const day = (ms: number) => new Date(ms).toLocaleDateString(locale(), { day: '2-digit', month: '2-digit' })
const length = (ms: number) => `${Math.floor(ms / 60_000)}m${String(Math.round((ms % 60_000) / 1000)).padStart(2, '0')}s`

/**
 * The fights in this PC's recordings of the last 7 days (main/past-fights.ts), newest first. One click
 * sends a fight: the server opens a session for its window and the report goes to the site.
 */
function fightsCard(c: Ctx): string {
  const f = c.ui.fights
  const list = f.fights
  const body = !list
    ? `<p class="fights-empty">${f.loading ? t('Salvando a gravação em andamento e procurando as lutas…') : t('Procurando as lutas…')}</p>`
    : !list.length
      ? `<p class="fights-empty">${t('Nenhuma luta nos últimos 7 dias. Uma luta aparece aqui sozinha quando acaba (4+ jogadores de cada lado e 2+ mortes).')}</p>`
      : `<div class="table-wrap"><table class="table fights">
          <thead><tr><th>${t('Quando')}</th><th>${t('Mapa')}</th><th>${t('Guildas')}</th><th class="num" title="${t('Todas as mortes que este PC viu na luta, dos dois lados. O placar sai no relatório.')}">${t('Mortes')}</th><th>${t('Situação')}</th><th></th></tr></thead>
          <tbody>${list.map((x) => fightRow(c, x)).join('')}</tbody>
        </table></div>`
  const head = `<header class="card-head">
      <div><p class="eyebrow">${t('Neste PC · últimos 7 dias')}</p><h2>${t('Lutas gravadas')}${list?.length ? ` <span class="count">${list.length}</span>` : ''}</h2></div>
      <div class="actions">
        ${when(f.scannedAt && !f.loading, () => `<span class="small muted">${t('atualizada às {time}', { time: clock(f.scannedAt as number) })}</span>`)}
        ${button({ act: 'fights-scan', label: f.loading ? t('Procurando…') : t('Procurar de novo'), icon: 'refresh', small: true, disabled: f.loading })}
      </div>
    </header>`
  return `<section class="card fights-card enter">${head}${body}
    ${hint(t('A lista se atualiza sozinha quando uma luta acaba. Enviar sobe só aquela luta: o relatório fica pronto em alguns minutos e, se for uma luta de verdade, aparece no site.'))}
    ${when(!c.s.account && list?.length, () => hint(t('Entre com o Discord para enviar.'), 'warn'))}
  </section>`
}

/** What the recording works with (@ang/brand works-with), small and faded at the foot of the status. */
function worksWith(): string {
  return `<p class="works-with"><span class="works-lead">${t('Funciona com')}</span>${worksWithItems()}</p>`
}

const STATE: Record<PastFight['state'], [string, 'good' | 'info' | 'bad' | 'neutral']> = {
  new: ['Só neste PC', 'neutral'],
  queued: ['Enviando…', 'info'],
  sent: ['Enviada', 'good'],
  failed: ['Recusada', 'bad'],
}

function fightRow(c: Ctx, f: PastFight): string {
  const ui = c.ui.fights
  const open = ui.open === f.id
  const where = f.clusterName ?? (f.cluster ? t('mapa {id}', { id: f.cluster }) : t('mapa desconhecido'))
  const ours = f.guilds.filter((g) => g.ours)
  const theirs = f.guilds.filter((g) => !g.ours)
  const side = (gs: PastFight['guilds']) =>
    gs.length
      ? gs
          .slice(0, 2)
          .map((g) => `${esc(message(g.name))} <span class="muted">${g.players}</span>`)
          .join(', ') + (gs.length > 2 ? ` <span class="muted">+${gs.length - 2}</span>` : '')
      : '—'
  const [label, tone] = STATE[f.state]
  const action =
    f.state === 'sent' || f.state === 'queued'
      ? f.session
        ? button({
            act: 'report',
            label: t('Ver relatório'),
            icon: 'export',
            small: true,
            variant: 'subtle',
            attrs: { session: f.session },
          })
        : ''
      : open
        ? ''
        : button({
            act: 'fight-open',
            label: f.state === 'failed' ? t('Enviar de novo') : t('Enviar'),
            icon: 'upload',
            small: true,
            variant: 'primary',
            attrs: { id: f.id },
            disabled: !c.s.account,
          })
  const row = `<tr class="${open ? 'open' : ''}">
      <td><b>${day(f.from)} · ${clock(f.from)}</b><div class="sub" title="${t('O trecho que sobe: a luta com uma folga antes e depois. A duração da luta sai no relatório.')}">${t('envio de {length}', { length: length(f.to - f.from) })}</div></td>
      <td>${esc(where)}</td>
      <td class="guilds"><span class="ours">${side(ours)}</span><span class="vs">×</span><span>${side(theirs)}</span></td>
      <td class="num">${f.deaths}</td>
      <td>${pill(t(label), tone, f.state === 'queued')}</td>
      <td class="act">${action}</td>
    </tr>`
  if (!open) return row
  const d = ui.draft
  const ourPlayers = f.players.filter((x) => x.ours)
  const sel = (value: string) => (callValue(d) === value ? 'selected' : '')
  // who called is its own answer: naming them never says "count" (a brawl has a shotcaller too)
  const who = (name: string) => `<option value="${esc(name)}" ${d.caller === name ? 'selected' : ''}>${esc(name)}</option>`
  return `${row}<tr class="send-row"><td colspan="6">
      <form class="send-panel" autocomplete="off">
        <div class="send-intro">
          <b>${icon('upload', 16)}${t('Enviar esta luta')}</b>
          <p>${t('Sobe só esta luta. Como foi o call só ajuda a ler a luta: o relatório nunca diz quem marcou.')}</p>
        </div>
        <div class="send-fields">
        <label class="field field-call"><span>${t('Como foi o call?')}</span><select name="fight-call">
          <option value="" disabled ${sel('')}>${t('Escolha…')}</option>
          <option value="call:count" ${sel('call:count')}>${t('Com contagem')}</option>
          <option value="call:brawl" ${sel('call:brawl')}>${t('Sem contagem (brawl)')}</option>
          <option value="call:unknown" ${sel('call:unknown')}>${t('Não sei')}</option>
        </select></label>
        ${when(
          ourPlayers.length,
          () =>
            `<label class="field field-caller"><span>${t('Quem callou')}</span><select name="fight-caller">
          <option value="" ${d.caller ? '' : 'selected'}>${t('Ninguém / não sei')}</option>
          ${ourPlayers.map((x) => who(x.name)).join('')}
        </select></label>`,
        )}
        ${when(
          d.call === 'count' && !!d.caller,
          () =>
            `<label class="field field-slot"><span>${t('Skill do call')}</span><select name="fight-slot">${slotOptions(d.dropSlot)}</select></label>`,
        )}
        </div>
        <div class="send-actions">
          <span class="send-hint">${t(CALL_HINT[d.call ?? 'none'])}</span>
          ${button({ act: 'fight-cancel', label: t('Cancelar'), variant: 'subtle' })}
          ${button({ act: 'fight-send', label: ui.sending ? t('Enviando…') : t('Enviar luta'), icon: 'upload', variant: 'primary', disabled: ui.sending || !d.call })}
        </div>
      </form>
    </td></tr>`
}
