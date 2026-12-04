// The recordings page: what this PC captured and what was sent.

import type { PastFight } from '../../shared/api'
import { locale, message, sizeText, t } from '../../shared/i18n'
import { button, card, facts, hint, pill } from '../lib/components'
import { clock, esc, when } from '../lib/html'
import { type Ctx, slotOptions } from '../state'
import { youCard } from './session'

export function recordingsPage(c: Ctx): string {
  const { s } = c
  const up = s.uploads
  const upload = !s.session
    ? t('Fora de uma sessão a gravação fica só neste PC.')
    : up.uploading
      ? t('Enviando para o servidor…')
      : up.error
        ? t('Envio pendente ({n}): {error}', { n: up.pending, error: message(up.error) })
        : up.pending
          ? up.pending === 1
            ? t('1 arquivo esperando envio.')
            : t('{n} arquivos esperando envio.', { n: up.pending })
          : up.lastUploadAt
            ? t('Tudo enviado · {time}', { time: clock(up.lastUploadAt) })
            : t('Enviado sozinho ao fim de cada luta.')
  return `<div class="grid-main">
    ${card(
      `${facts([
        [t('Pasta'), `<span class="mono small">${esc(s.capture.folder ?? '—')}</span>`],
        [t('Segmentos salvos'), String(s.capture.savedSegments)],
        [t('Placa de rede'), esc(s.capture.iface ?? '—')],
        [t('Versão do app'), esc(s.update.current)],
      ])}
      ${hint(t('A captura é gravada o tempo todo neste PC: nada se perde se ele travar.'))}
      <p class="upload-line ${up.error ? 'text-warn' : up.uploading ? 'text-info' : ''}">${esc(upload)}</p>
      <div class="actions">
        ${button({ act: 'save', label: t('Salvar agora'), icon: 'save' })}
        ${button({ act: 'folder', label: t('Abrir pasta'), icon: 'folder' })}
      </div>`,
      { eyebrow: t('Neste PC'), title: t('Gravações'), cls: 'enter' },
    )}
    ${youCard(c)}
    ${pastCard(c)}
    ${storageCard(c)}
  </div>`
}

const KEEP_OPTIONS: [number, string][] = [
  [1, '1 dia (pouco espaço)'],
  [3, '3 dias'],
  [7, '7 dias (padrão)'],
  [14, '14 dias'],
  [30, '30 dias'],
  [0, 'Sempre (nunca apagar)'],
]

/** Where the recordings go and how long they stay (main/retention.ts). */
function storageCard({ s, ui }: Ctx): string {
  const chosen = s.settings.recordingsDir ?? s.storage.defaultDir
  const lost = s.storage.unavailable
  const restart = !lost && chosen !== s.storage.dir
  const usage = ui.storage.usage
  const keep = s.settings.keepDays
  return card(
    `${facts([
      [t('Pasta'), `<span class="mono small">${esc(s.storage.dir)}</span>`],
      [t('Espaço usado'), usage ? `${sizeText(usage.bytes)} · ${usage.days === 1 ? t('1 dia') : t('{n} dias', { n: usage.days })}` : '…'],
    ])}
    ${when(lost, () =>
      hint(
        t(
          'A pasta escolhida ({dir}) não estava disponível quando o app abriu (disco desconectado?): gravando na pasta padrão. Conecte o disco e reinicie o app, ou escolha outra pasta.',
          { dir: `<span class="mono">${esc(lost)}</span>` },
        ),
        'warn',
      ),
    )}
    ${when(restart, () => `${hint(t('A nova pasta ({dir}) passa a valer quando o app reiniciar. As gravações antigas continuam na pasta atual.', { dir: `<span class="mono">${esc(chosen)}</span>` }), 'warn')}<div class="actions">${button({ act: 'relaunch', label: t('Reiniciar agora'), icon: 'refresh', variant: 'primary', small: true })}</div>`)}
    <div class="actions">
      ${button({ act: 'dir-choose', label: t('Trocar pasta'), icon: 'folder', small: true })}
      ${button({ act: 'clear-all', label: t('Limpar tudo'), icon: 'trash', variant: 'danger', small: true })}
      ${when(s.settings.recordingsDir, () => button({ act: 'dir-reset', label: t('Usar a pasta padrão'), variant: 'subtle', small: true }))}
    </div>
    <label class="field"><span>${t('Guardar gravações por')}</span>
      <select name="keep-days">${KEEP_OPTIONS.map(([v, l]) => `<option value="${v}" ${v === keep ? 'selected' : ''}>${t(l)}</option>`).join('')}</select>
    </label>
    ${hint(
      keep
        ? t(
            'Depois desse prazo o app apaga sozinho as gravações deste PC. O que ainda não subiu para o servidor nunca é apagado. A captura bruta (<span class="mono">captura-*.pcap</span>, a maior parte do espaço) fica no máximo 2 dias.',
          )
        : t('Nada é apagado: a pasta cresce uns 100 MB por dia de jogo.'),
    )}
    ${when(keep > 0 && keep < 7, () => hint(t('Com menos de 7 dias, uma luta esquecida sem sessão pode sumir antes de você enviar (o servidor aceita até 7 dias).'), 'warn'))}
    ${hint(t('"Limpar tudo" apaga as gravações deste PC na hora (a gravação em andamento fica). Se algo ainda não subiu para o servidor, ele pergunta antes.'))}`,
    { eyebrow: t('Neste PC'), title: t('Pasta e limpeza'), cls: 'enter' },
  )
}

const day = (t: number) => new Date(t).toLocaleDateString(locale(), { day: '2-digit', month: '2-digit' })
const length = (ms: number) => `${Math.floor(ms / 60_000)}m${String(Math.round((ms % 60_000) / 1000)).padStart(2, '0')}s`

/**
 * Fights recorded without a session: the app records all the time, so a fight a player forgot to open a
 * session for is still on this PC. Pick it, mark who called, and it goes up in a session opened for its
 * window (main/past-fights.ts, controller.ts sendPastFight).
 */
function pastCard(c: Ctx): string {
  const p = c.ui.past
  const signedIn = !!c.s.account
  const list = p.fights
  const body = !list
    ? hint(
        t('Esqueceu de abrir a sessão? O app grava o tempo todo: procure a luta nas gravações deste PC (últimos 7 dias) e envie só ela.'),
      )
    : p.loading && !list.length
      ? hint(t('Salvando a gravação em andamento e procurando as lutas…'))
      : !list.length
        ? hint(t('Nenhuma luta achada nas gravações dos últimos 7 dias.'))
        : `<ul class="past-list">${list.map((f) => pastRow(c, f)).join('')}</ul>`
  return card(
    `${body}
    ${when(p.sent, () => `<p class="upload-line text-info">${t('Sessão criada e enviando.')} ${p.sent?.link ? `<span class="mono small">${esc(p.sent.link)}</span> ${button({ act: 'copy', label: t('Copiar link'), icon: 'copy', small: true, attrs: { text: p.sent.link } })}` : ''}</p>`)}
    <div class="actions">
      ${button({ act: 'past-scan', label: p.loading ? t('Procurando…') : list ? t('Procurar de novo') : t('Procurar lutas'), icon: 'search', disabled: p.loading })}
      ${when(p.scannedAt && !p.loading, () => `<span class="small muted">${t('última busca às {time}', { time: clock(p.scannedAt as number) })}</span>`)}
    </div>
    ${hint(t('A luta que acabou de acontecer aparece aqui sem fechar o jogo: a busca salva a gravação em andamento antes de procurar. Se ela não estiver na lista, clique em <b>Procurar de novo</b> depois que a luta acabar.'))}
    ${when(!signedIn && list?.length, () => hint(t('Entre com o Discord para enviar.'), 'warn'))}`,
    { eyebrow: t('Sem sessão'), title: t('Lutas gravadas sem sessão'), cls: 'enter past' },
  )
}

function pastRow(c: Ctx, f: PastFight): string {
  const p = c.ui.past
  const open = p.open === f.id
  const where = f.clusterName ?? (f.cluster ? t('mapa {id}', { id: f.cluster }) : t('mapa desconhecido'))
  const guilds = f.guilds
    .slice(0, 3)
    .map((g) => `${g.ours ? '<b>' : ''}${esc(message(g.name))}${g.ours ? '</b>' : ''} ${g.players}`)
    .join(' · ')
  const head = `<div class="past-head">
      <div>
        <p class="past-when">${day(f.from)} · ${clock(f.from)} · ${length(f.to - f.from)} · ${esc(where)}</p>
        <p class="past-what">${f.deaths === 1 ? t('1 morte') : t('{n} mortes', { n: f.deaths })}${f.ourKills || f.ourDeaths ? ` ${t('(abates {kills} × {deaths} mortes nossas)', { kills: f.ourKills, deaths: f.ourDeaths })}` : ''} · ${guilds}</p>
      </div>
      ${f.sent ? pill(t('Enviada'), 'good') : open ? '' : button({ act: 'past-open', label: t('Enviar'), icon: 'upload', small: true, attrs: { id: f.id }, disabled: !c.s.account })}
    </div>`
  if (!open) return `<li class="past-item">${head}</li>`
  const d = p.draft
  const ours = f.players.filter((x) => x.ours)
  const others = f.players.filter((x) => !x.ours)
  const opt = (name: string) => `<option value="${esc(name)}" ${name === d.caller ? 'selected' : ''}>${esc(name)}</option>`
  return `<li class="past-item open">${head}
    <form class="form" autocomplete="off">
      <label class="field"><span>${t('Comp')}</span><select name="past-comp">${c.s.comps
        .map((x) => `<option ${x.name === d.comp ? 'selected' : ''}>${esc(x.name)}</option>`)
        .join('')}</select></label>
      <div class="field-row">
        <label class="field inline"><span>${t('Quem chamou os drops')}</span><select name="past-caller">
          <option value="" ${d.caller ? '' : 'selected'}>${t('Ninguém marcado')}</option>
          ${when(ours.length, () => `<optgroup label="${t('Nosso lado')}">${ours.map((x) => opt(x.name)).join('')}</optgroup>`)}
          ${when(others.length, () => `<optgroup label="${t('Outros')}">${others.map((x) => opt(x.name)).join('')}</optgroup>`)}
        </select></label>
        <label class="field inline"><span>${t('Skill do call')}</span><select name="past-slot">${slotOptions(d.dropSlot)}</select></label>
      </div>
      <label class="field"><span>${t('Senha da sessão (opcional)')}</span><input name="past-password" type="password" value="${esc(d.sessionPassword)}" placeholder="${t('vazio = relatório aberto')}"></label>
      ${hint(t('Só essa luta sobe, numa sessão criada para o horário dela. O relatório fica pronto em alguns minutos e, se for uma luta de verdade, aparece no site.'))}
      <div class="actions">
        ${button({ act: 'past-send', label: p.sending ? t('Enviando…') : t('Enviar luta'), icon: 'upload', variant: 'primary', disabled: p.sending })}
        ${button({ act: 'past-cancel', label: t('Cancelar'), small: true })}
      </div>
    </form>
  </li>`
}
