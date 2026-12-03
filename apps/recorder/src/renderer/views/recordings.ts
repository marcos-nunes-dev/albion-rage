// The recordings page: what this PC captured and what was sent.

import type { PastFight } from '../../shared/api'
import { button, card, facts, hint, pill } from '../lib/components'
import { clock, esc, when } from '../lib/html'
import { type Ctx, slotOptions } from '../state'
import { youCard } from './session'

export function recordingsPage(c: Ctx): string {
  const { s } = c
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
  return `<div class="grid-main">
    ${card(
      `${facts([
        ['Pasta', `<span class="mono small">${esc(s.capture.folder ?? '—')}</span>`],
        ['Segmentos salvos', String(s.capture.savedSegments)],
        ['Placa de rede', esc(s.capture.iface ?? '—')],
        ['Versão do app', esc(s.update.current)],
      ])}
      ${hint('A captura é gravada o tempo todo neste PC: nada se perde se ele travar.')}
      <p class="upload-line ${up.error ? 'text-warn' : up.uploading ? 'text-info' : ''}">${esc(upload)}</p>
      <div class="actions">
        ${button({ act: 'save', label: 'Salvar agora', icon: 'save' })}
        ${button({ act: 'folder', label: 'Abrir pasta', icon: 'folder' })}
      </div>`,
      { eyebrow: 'Neste PC', title: 'Gravações', cls: 'enter' },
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

const size = (bytes: number) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1).replace('.', ',')} GB` : `${Math.round(bytes / 1e6)} MB`)

/** Where the recordings go and how long they stay (main/retention.ts). */
function storageCard({ s, ui }: Ctx): string {
  const chosen = s.settings.recordingsDir ?? s.storage.defaultDir
  const lost = s.storage.unavailable
  const restart = !lost && chosen !== s.storage.dir
  const usage = ui.storage.usage
  const keep = s.settings.keepDays
  return card(
    `${facts([
      ['Pasta', `<span class="mono small">${esc(s.storage.dir)}</span>`],
      ['Espaço usado', usage ? `${size(usage.bytes)} · ${usage.days} ${usage.days === 1 ? 'dia' : 'dias'}` : '…'],
    ])}
    ${when(lost, () => hint(`A pasta escolhida (<span class="mono">${esc(lost)}</span>) não estava disponível quando o app abriu (disco desconectado?): gravando na pasta padrão. Conecte o disco e reinicie o app, ou escolha outra pasta.`, 'warn'))}
    ${when(restart, () => `${hint(`A nova pasta (<span class="mono">${esc(chosen)}</span>) passa a valer quando o app reiniciar. As gravações antigas continuam na pasta atual.`, 'warn')}<div class="actions">${button({ act: 'relaunch', label: 'Reiniciar agora', icon: 'refresh', variant: 'primary', small: true })}</div>`)}
    <div class="actions">
      ${button({ act: 'dir-choose', label: 'Trocar pasta', icon: 'folder', small: true })}
      ${button({ act: 'clear-all', label: 'Limpar tudo', icon: 'trash', variant: 'danger', small: true })}
      ${when(s.settings.recordingsDir, () => button({ act: 'dir-reset', label: 'Usar a pasta padrão', variant: 'subtle', small: true }))}
    </div>
    <label class="field"><span>Guardar gravações por</span>
      <select name="keep-days">${KEEP_OPTIONS.map(([v, l]) => `<option value="${v}" ${v === keep ? 'selected' : ''}>${l}</option>`).join('')}</select>
    </label>
    ${hint(
      keep
        ? 'Depois desse prazo o app apaga sozinho as gravações deste PC. O que ainda não subiu para o servidor nunca é apagado. A captura bruta (<span class="mono">captura-*.pcap</span>, a maior parte do espaço) fica no máximo 2 dias.'
        : 'Nada é apagado: a pasta cresce uns 100 MB por dia de jogo.',
    )}
    ${when(keep > 0 && keep < 7, () => hint('Com menos de 7 dias, uma luta esquecida sem sessão pode sumir antes de você enviar (o servidor aceita até 7 dias).', 'warn'))}
    ${hint('"Limpar tudo" apaga as gravações deste PC na hora (a gravação em andamento fica). Se algo ainda não subiu para o servidor, ele pergunta antes.')}`,
    { eyebrow: 'Neste PC', title: 'Pasta e limpeza', cls: 'enter' },
  )
}

const day = (t: number) => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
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
    ? hint('Esqueceu de abrir a sessão? O app grava o tempo todo: procure a luta nas gravações deste PC (últimos 7 dias) e envie só ela.')
    : p.loading && !list.length
      ? hint('Salvando a gravação em andamento e procurando as lutas…')
      : !list.length
        ? hint('Nenhuma luta achada nas gravações dos últimos 7 dias.')
        : `<ul class="past-list">${list.map((f) => pastRow(c, f)).join('')}</ul>`
  return card(
    `${body}
    ${when(p.sent, () => `<p class="upload-line text-info">Sessão criada e enviando. ${p.sent?.link ? `<span class="mono small">${esc(p.sent.link)}</span> ${button({ act: 'copy', label: 'Copiar link', icon: 'copy', small: true, attrs: { text: p.sent.link } })}` : ''}</p>`)}
    <div class="actions">
      ${button({ act: 'past-scan', label: p.loading ? 'Procurando…' : list ? 'Procurar de novo' : 'Procurar lutas', icon: 'search', disabled: p.loading })}
      ${when(p.scannedAt && !p.loading, () => `<span class="small muted">última busca às ${clock(p.scannedAt as number)}</span>`)}
    </div>
    ${hint('A luta que acabou de acontecer aparece aqui sem fechar o jogo: a busca salva a gravação em andamento antes de procurar. Se ela não estiver na lista, clique em <b>Procurar de novo</b> depois que a luta acabar.')}
    ${when(!signedIn && list?.length, () => hint('Entre com o Discord para enviar.', 'warn'))}`,
    { eyebrow: 'Sem sessão', title: 'Lutas gravadas sem sessão', cls: 'enter past' },
  )
}

function pastRow(c: Ctx, f: PastFight): string {
  const p = c.ui.past
  const open = p.open === f.id
  const where = f.clusterName ?? (f.cluster ? `mapa ${f.cluster}` : 'mapa desconhecido')
  const guilds = f.guilds
    .slice(0, 3)
    .map((g) => `${g.ours ? '<b>' : ''}${esc(g.name)}${g.ours ? '</b>' : ''} ${g.players}`)
    .join(' · ')
  const head = `<div class="past-head">
      <div>
        <p class="past-when">${day(f.from)} · ${clock(f.from)} · ${length(f.to - f.from)} · ${esc(where)}</p>
        <p class="past-what">${f.deaths} ${f.deaths === 1 ? 'morte' : 'mortes'}${f.ourKills || f.ourDeaths ? ` (abates ${f.ourKills} × ${f.ourDeaths} mortes nossas)` : ''} · ${guilds}</p>
      </div>
      ${f.sent ? pill('Enviada', 'good') : open ? '' : button({ act: 'past-open', label: 'Enviar', icon: 'upload', small: true, attrs: { id: f.id }, disabled: !c.s.account })}
    </div>`
  if (!open) return `<li class="past-item">${head}</li>`
  const d = p.draft
  const ours = f.players.filter((x) => x.ours)
  const others = f.players.filter((x) => !x.ours)
  const opt = (name: string) => `<option value="${esc(name)}" ${name === d.caller ? 'selected' : ''}>${esc(name)}</option>`
  return `<li class="past-item open">${head}
    <form class="form" autocomplete="off">
      <label class="field"><span>Comp</span><select name="past-comp">${c.s.comps
        .map((x) => `<option ${x.name === d.comp ? 'selected' : ''}>${esc(x.name)}</option>`)
        .join('')}</select></label>
      <div class="field-row">
        <label class="field inline"><span>Quem chamou os drops</span><select name="past-caller">
          <option value="" ${d.caller ? '' : 'selected'}>Ninguém marcado</option>
          ${when(ours.length, () => `<optgroup label="Nosso lado">${ours.map((x) => opt(x.name)).join('')}</optgroup>`)}
          ${when(others.length, () => `<optgroup label="Outros">${others.map((x) => opt(x.name)).join('')}</optgroup>`)}
        </select></label>
        <label class="field inline"><span>Skill do call</span><select name="past-slot">${slotOptions(d.dropSlot)}</select></label>
      </div>
      <label class="field"><span>Senha da sessão (opcional)</span><input name="past-password" type="password" value="${esc(d.sessionPassword)}" placeholder="vazio = relatório aberto"></label>
      ${hint('Só essa luta sobe, numa sessão criada para o horário dela. O relatório fica pronto em alguns minutos e, se for uma luta de verdade, aparece no site.')}
      <div class="actions">
        ${button({ act: 'past-send', label: p.sending ? 'Enviando…' : 'Enviar luta', icon: 'upload', variant: 'primary', disabled: p.sending })}
        ${button({ act: 'past-cancel', label: 'Cancelar', small: true })}
      </div>
    </form>
  </li>`
}
