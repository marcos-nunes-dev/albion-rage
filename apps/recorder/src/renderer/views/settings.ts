// Configurações: where the recordings go, how long they stay, starting with Windows, the language and the app's details. A full
// screen over the app (like the Diagnóstico), opened from the gear in the rail.

import { BRAND, logoSvg } from '@ang/brand'
import { sizeText, t } from '../../shared/i18n'
import { button, facts, hint, langSwitch } from '../lib/components'
import { esc, when } from '../lib/html'
import type { Ctx } from '../state'

const RAW_OPTIONS: [number, string][] = [
  [0, 'Não gravar'],
  [1, '1 dia (padrão)'],
  [2, '2 dias'],
  [7, '7 dias'],
]

/** Bytes ('' = no limit). */
const MAX_OPTIONS: [number | '', string][] = [
  [1e9, '1 GB'],
  [3e9, '3 GB (padrão)'],
  [10e9, '10 GB'],
  ['', 'Sem limite'],
]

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
  const raw = s.settings.rawDays
  const max = s.settings.maxBytes
  const size = (bytes: number | undefined) => (usage && bytes != null ? sizeText(bytes) : '…')
  const total = usage ? usage.raw + usage.fights + usage.pending : null
  const select = <T extends number | ''>(name: string, label: string, options: [T, string][], value: T) =>
    `<label class="field"><span>${label}</span><select name="${name}">${options.map(([v, l]) => `<option value="${v}" ${v === value ? 'selected' : ''}>${t(l)}</option>`).join('')}</select></label>`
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
        ${facts([[t('Pasta'), `<span class="mono small">${esc(s.storage.dir)}</span>`]])}
        ${when(lost, () =>
          hint(
            t(
              'A pasta escolhida ({dir}) não estava disponível quando o app abriu (disco desconectado?): gravando na pasta padrão. Conecte o disco e reinicie o app, ou escolha outra pasta.',
              { dir: `<span class="mono">${esc(lost)}</span>` },
            ),
            'warn',
          ),
        )}
        ${when(s.storage.oneDrive, () =>
          hint(
            t(
              'Essa pasta fica dentro do OneDrive: ele sobe cada gravação para a nuvem e pode travar o arquivo enquanto o app grava. Troque para uma pasta fora do OneDrive.',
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
        <h2>${t('Espaço em disco')}</h2>
        ${facts([
          [t('Lutas gravadas'), size(usage?.fights)],
          [t('Capturas brutas'), size(usage?.raw)],
          [t('Esperando envio'), size(usage?.pending)],
          [t('Download de atualização'), size(usage?.updaterCache)],
          [
            t('Total das gravações'),
            usage && total != null ? `${sizeText(total)} · ${usage.days === 1 ? t('1 dia') : t('{n} dias', { n: usage.days })}` : '…',
          ],
        ])}
        <div class="settings-fields">
          ${select('keep-days', t('Guardar gravações por'), KEEP_OPTIONS, keep)}
          ${select('raw-days', t('Guardar captura bruta por'), RAW_OPTIONS, raw)}
          ${select('max-bytes', t('Limite de espaço'), MAX_OPTIONS, max ?? '')}
        </div>
        ${hint(
          keep
            ? t('Depois desse prazo o app apaga sozinho as gravações deste PC. O que ainda não subiu para o servidor nunca é apagado.')
            : t('Nada é apagado pelo prazo: só o limite de espaço segura a pasta.'),
        )}
        ${hint(
          raw
            ? t(
                'A captura bruta (<span class="mono">captura-*.pcap.gz</span>) é o tráfego inteiro do jogo, só para investigar um problema: é a maior parte do espaço. As lutas não dependem dela.',
              )
            : t('Sem captura bruta: as lutas continuam gravadas e enviadas normalmente.'),
        )}
        ${when(s.capture.journalError, () =>
          hint(
            t('A captura bruta parou de gravar ({error}): o app tenta de novo a cada {minutes} minutos. As lutas continuam gravadas.', {
              error: `<span class="mono">${esc(s.capture.journalError)}</span>`,
              minutes: s.capture.journalRetryMinutes,
            }),
            'warn',
          ),
        )}
        ${hint(
          max
            ? t(
                'Passando do limite, o app apaga primeiro as capturas brutas mais antigas, depois as gravações mais antigas. O que ainda não subiu fica.',
              )
            : t('Sem limite: a pasta só diminui pelo prazo.'),
        )}
        ${when(keep > 0 && keep < 7, () => hint(t('Com menos de 7 dias, uma luta pode sumir antes de você enviar (o servidor aceita até 7 dias).'), 'warn'))}
        <div class="actions">
          ${button({ act: 'raw-clear', label: t('Apagar capturas brutas agora'), icon: 'trash', small: true, disabled: !usage?.raw })}
          ${button({ act: 'updater-clear', label: t('Limpar download de atualização'), icon: 'trash', small: true, disabled: !usage?.updaterCache })}
          ${button({ act: 'clear-all', label: t('Limpar tudo'), icon: 'trash', variant: 'danger', small: true })}
        </div>
        ${hint(t('"Limpar tudo" apaga as gravações deste PC na hora (a gravação em andamento fica). Se algo enviado ainda não subiu para o servidor, ele pergunta antes.'))}
      </section>

      <section class="settings-block">
        <h2>${t('Iniciar com o Windows')}</h2>
        <label class="check"><input type="checkbox" name="open-at-login" ${s.settings.openAtLogin ? 'checked' : ''} /> ${t('Abrir o {app} ao ligar o PC', { app: esc(BRAND.name) })}</label>
        ${hint(t('Ele abre minimizado na bandeja, já gravando: nenhuma luta fica de fora por esquecer de abrir o app.'))}
      </section>

      <section class="settings-block">
        <h2>Discord</h2>
        <label class="check"><input type="checkbox" name="discord-presence" ${s.settings.discordPresence ? 'checked' : ''} /> ${t('Mostrar no Discord que estou jogando')}</label>
        ${hint(t('Enquanto você joga, seu perfil mostra "Jogando {app}", "Gravando as lutas", o tempo e um link para o site. Sem personagem, guilda nem mapa.', { app: esc(BRAND.name) }))}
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
