// The recordings page: what this PC captured and what was sent.

import { button, card, facts, hint } from '../lib/components'
import { clock, esc } from '../lib/html'
import type { Ctx } from '../state'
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
  </div>`
}
