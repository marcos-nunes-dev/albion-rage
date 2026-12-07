// Configurações: where the recordings go, how long they stay, starting with Windows, the language and the app's details. A full
// screen over the app (like the Diagnóstico), opened from the gear in the rail.

import { BRAND, logoSvg } from '@ang/brand'
import { sizeText, t } from '../../shared/i18n'
import { button, facts, hint, langSwitch } from '../lib/components'
import { esc, when } from '../lib/html'
import type { Ctx } from '../state'

const KEEP_OPTIONS: [number, string][] = [
  [1, '1 dia (pouco espaço)'],
  [3, '3 dias'],
  [7, '7 dias (padrão)'],
  [14, '14 dias'],
  [30, '30 dias'],
  [0, 'Sempre (nunca apagar)'],
]

export function settingsScreen({ s, ui }: Ctx): string {
  const chosen = s.settings.recordingsDir ?? s.storage.defaultDir
  const lost = s.storage.unavailable
  const restart = !lost && chosen !== s.storage.dir
  const usage = ui.storage.usage
  const keep = s.settings.keepDays
  return `<div class="checkup settings" role="dialog" aria-modal="true" aria-labelledby="settings-title">
    <div class="checkup-card">
      <header class="checkup-head">
        ${logoSvg(44)}
        <div>
          <p class="eyebrow">${esc(BRAND.name)}</p>
          <h1 id="settings-title">${t('Configurações')}</h1>
        </div>
        <div class="corner-lang">${langSwitch('row')}</div>
      </header>

      <section class="settings-block">
        <h2>${t('Pasta das gravações')}</h2>
        ${facts([
          [t('Pasta'), `<span class="mono small">${esc(s.storage.dir)}</span>`],
          [
            t('Espaço usado'),
            usage ? `${sizeText(usage.bytes)} · ${usage.days === 1 ? t('1 dia') : t('{n} dias', { n: usage.days })}` : '…',
          ],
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
          ${button({ act: 'folder', label: t('Abrir pasta'), icon: 'folder', small: true })}
          ${button({ act: 'dir-choose', label: t('Trocar pasta'), icon: 'folder', small: true })}
          ${when(s.settings.recordingsDir, () => button({ act: 'dir-reset', label: t('Usar a pasta padrão'), variant: 'subtle', small: true }))}
        </div>
      </section>

      <section class="settings-block">
        <h2>${t('Guardar gravações por')}</h2>
        <label class="field"><select name="keep-days" aria-label="${t('Guardar gravações por')}">${KEEP_OPTIONS.map(([v, l]) => `<option value="${v}" ${v === keep ? 'selected' : ''}>${t(l)}</option>`).join('')}</select></label>
        ${hint(
          keep
            ? t(
                'Depois desse prazo o app apaga sozinho as gravações deste PC. O que ainda não subiu para o servidor nunca é apagado. A captura bruta (<span class="mono">captura-*.pcap</span>, a maior parte do espaço) fica no máximo 2 dias.',
              )
            : t('Nada é apagado: a pasta cresce uns 100 MB por dia de jogo.'),
        )}
        ${when(keep > 0 && keep < 7, () => hint(t('Com menos de 7 dias, uma luta pode sumir antes de você enviar (o servidor aceita até 7 dias).'), 'warn'))}
        <div class="actions">${button({ act: 'clear-all', label: t('Limpar tudo'), icon: 'trash', variant: 'danger', small: true })}</div>
        ${hint(t('"Limpar tudo" apaga as gravações deste PC na hora (a gravação em andamento fica). Se algo enviado ainda não subiu para o servidor, ele pergunta antes.'))}
      </section>

      <section class="settings-block">
        <h2>${t('Iniciar com o Windows')}</h2>
        <label class="check"><input type="checkbox" name="open-at-login" ${s.settings.openAtLogin ? 'checked' : ''} /> ${t('Abrir o {app} ao ligar o PC', { app: esc(BRAND.name) })}</label>
        ${hint(t('Ele abre minimizado na bandeja, já gravando: nenhuma luta fica de fora por esquecer de abrir o app.'))}
      </section>

      <section class="settings-block">
        <h2>${t('Este PC')}</h2>
        ${facts([
          [t('Versão do app'), esc(s.update.current)],
          [t('Placa de rede'), esc(s.capture.iface ?? '—')],
          [t('Segmentos salvos'), String(s.capture.savedSegments)],
          [t('Conta'), s.account ? esc(s.account.name) : '—'],
        ])}
      </section>

      <footer class="checkup-foot">
        ${button({ act: 'settings-close', label: t('Fechar'), variant: 'primary' })}
      </footer>
    </div>
  </div>`
}
