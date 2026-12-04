// The comps page: the library (templates + mine) and the editor.

import type { CompEntry } from '../../shared/api'
import { t } from '../../shared/i18n'
import { button, emptyState } from '../lib/components'
import { esc } from '../lib/html'
import { icon } from '../lib/icons'
import type { Ctx } from '../state'
import { compEditor } from './comp-editor'

export function compsPage({ s, ui }: Ctx): string {
  const mine = s.comps.filter((c) => c.source === 'mine')
  const templates = s.comps.filter((c) => c.source === 'template')
  const item = (c: CompEntry) => `<li>
      <button type="button" class="comp-item ${ui.compPrevious === c.name || ui.compDraft?.name === c.name ? 'on' : ''}" data-act="comp-edit" data-name="${esc(c.name)}">
        <span class="comp-swatches">${c.comp.attack.roles
          .slice(0, 6)
          .map((r) => `<i style="background:${esc(r.color)}"></i>`)
          .join('')}</span>
        <b>${esc(c.name)}</b>
        <span class="small muted">${t('{roles} funções · {defenses} defesas', { roles: c.comp.attack.roles.length, defenses: c.comp.defense.roles.length })}</span>
      </button>
    </li>`
  const group = (title: string, list: CompEntry[]) =>
    list.length ? `<p class="list-label">${title}</p><ul class="comp-list">${list.map(item).join('')}</ul>` : ''
  return `<div class="page-intro">
      <p class="lead">${t('Cada comp diz quais armas fazem qual função, a ordem do drop, a âncora e as reações de defesa. Ela vai junto com a sessão: a análise usa exatamente a sua.')}</p>
      <div class="actions">
        ${button({ act: 'comp-import', label: t('Importar'), icon: 'import' })}
        ${button({ act: 'comp-new', label: t('Nova comp'), variant: 'primary', icon: 'plus' })}
      </div>
    </div>
    <div class="comps-grid">
      <aside class="card comp-library">${group(t('Minhas'), mine)}${group(t('Modelos'), templates)}</aside>
      <div>${
        ui.compDraft
          ? compEditor(ui.compDraft, ui.catalog, ui.compPrevious)
          : `<div class="card">${emptyState(t('Escolha uma comp'), t('Um modelo vira uma cópia sua ao editar. Ou crie uma do zero e exporte o arquivo para outros callers.'), 'comps')}</div>`
      }</div>
    </div>
    <p class="small muted footnote">${icon('folder', 14)} ${t('As comps ficam em arquivos neste PC. Exportar gera um .json para mandar no Discord.')}</p>`
}
