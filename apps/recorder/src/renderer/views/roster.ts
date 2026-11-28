// The caller's live roster: who is recording, problems first, roles and who is fighting without the app.

import { ROW_LABEL, type Roster, type RosterRow } from '@ang/session'
import { button, card, pill, stat, type Tone } from '../lib/components'
import { ago, esc, norm } from '../lib/html'
import { icon } from '../lib/icons'
import type { Ctx } from '../state'

/** Row severity (0 fine … 4 broken) to a tone. */
const toneOf = (severity: number): Tone => (severity >= 3 ? 'bad' : severity >= 1 ? 'warn' : 'good')

export function roster({ ui }: Ctx, r: Roster): string {
  const q = norm(ui.search)
  const rows = r.rows.filter((row) => !q || norm(row.character).includes(q))
  return `<div class="stats enter">
      ${stat(r.recording, `gravando na luta${r.fightCluster ? ` · mapa ${esc(r.fightCluster)}` : ''}`, 'good')}
      ${stat(r.problems, 'com problema', r.problems ? 'bad' : 'neutral')}
      ${stat(r.withoutApp.length, 'na luta sem o app', r.withoutApp.length ? 'warn' : 'neutral')}
    </div>
    ${r.suggestions.length ? `<ul class="suggestions">${r.suggestions.map((x) => `<li>${icon('bolt', 14)}<span>${esc(x)}</span></li>`).join('')}</ul>` : ''}
    ${card(
      `<div class="table-wrap"><table class="table">
        <thead><tr><th>Jogador</th><th>Status</th><th>Papéis</th><th class="num">Último dado</th><th></th></tr></thead>
        <tbody>${rows.map(row).join('') || '<tr><td colspan="5" class="muted">Ninguém neste filtro.</td></tr>'}</tbody>
      </table></div>`,
      {
        cls: 'roster',
        title: `${icon('users', 18)} Gravadores <span class="count">${r.rows.length}</span>`,
        aside:
          r.rows.length > 6
            ? `<label class="search">${icon('search', 15)}<input name="search" type="search" placeholder="Buscar jogador" value="${esc(ui.search)}" autocomplete="off"></label>`
            : '',
      },
    )}
    ${card(
      r.withoutApp.length
        ? `<div class="chips">${r.withoutApp.map((n) => `<span class="chip">${esc(n)}</span>`).join('')}</div>`
        : '<p class="small muted">Todos os jogadores da sua guilda e aliança que os gravadores veem estão com o app.</p>',
      {
        title: `Na luta sem o app <span class="count">${r.withoutApp.length}</span>`,
        aside: button({
          act: 'invite',
          label: 'Copiar convite',
          variant: 'primary',
          icon: 'copy',
          small: true,
          disabled: !r.withoutApp.length,
        }),
      },
    )}`
}

function row(r: RosterRow): string {
  const name = r.character
  const has = (role: 'caller' | 'subCaller' | 'defense') => r.roles.includes(role)
  const known = name !== '(entrando no jogo)'
  const toggle = (role: 'subCaller' | 'defense', label: string) =>
    `<button type="button" class="toggle ${has(role) ? 'on' : ''}" data-act="role" data-name="${esc(name)}" data-role="${role}" data-on="${
      has(role) ? '0' : '1'
    }" ${known ? '' : 'disabled'} aria-pressed="${has(role)}" title="${has(role) ? 'Tirar' : 'Dar'} o papel">${label}</button>`
  const isCaller = has('caller')
  return `<tr class="tone-row-${toneOf(r.severity)}">
    <td><div class="player"><b>${esc(name)}</b><span class="small muted">${esc(r.guild)}</span></div></td>
    <td>${pill(ROW_LABEL[r.status], toneOf(r.severity), true)}${r.action ? `<div class="small muted row-action">${esc(r.action)}</div>` : ''}</td>
    <td class="roles">${isCaller ? pill('caller', 'primary') : toggle('subCaller', 'Sub-caller')}${toggle('defense', 'Defesa')}</td>
    <td class="num muted">${ago(r.lastPacketAgoMs)}</td>
    <td class="num nowrap">${
      isCaller || !known
        ? ''
        : `${button({ act: 'role', label: 'Tornar caller', variant: 'link', small: true, title: 'Passar a sessão para este jogador', attrs: { name, role: 'caller', on: '1' } })}${
            r.userId ? button({ act: 'remove', label: 'Remover', variant: 'link', small: true, attrs: { user: r.userId } }) : ''
          }`
    }</td>
  </tr>`
}
