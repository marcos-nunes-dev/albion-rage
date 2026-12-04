// The caller's live roster: who is recording, problems first, roles and who is fighting without the app.

import { type PlayerWithoutApp, ROW_LABEL, type Role, type Roster, type RosterRow } from '@ang/session'
import { t } from '../../shared/i18n'
import { button, card, pill, stat, type Tone } from '../lib/components'
import { ago, esc, norm } from '../lib/html'
import { icon } from '../lib/icons'
import type { Ctx } from '../state'

/** Row severity (0 fine … 4 broken) to a tone. */
const toneOf = (severity: number): Tone => (severity >= 3 ? 'bad' : severity >= 1 ? 'warn' : 'good')

export function roster({ ui }: Ctx, r: Roster & { fightClusterName: string | null }): string {
  const inView = r.withoutApp.filter((p) => p.inView).length
  const q = norm(ui.search)
  const rows = r.rows.filter((row) => !q || norm(row.character).includes(q))
  return `<div class="stats enter">
      ${stat(
        r.recording,
        `${t('gravando na luta')}${r.fightCluster ? ` · ${esc(r.fightClusterName ?? t('mapa {id}', { id: r.fightCluster }))}` : ''}`,
        'good',
      )}
      ${stat(r.problems, t('com problema'), r.problems ? 'bad' : 'neutral')}
      ${stat(inView, t('na luta sem o app'), inView ? 'warn' : 'neutral')}
    </div>
    ${r.suggestions.length ? `<ul class="suggestions">${r.suggestions.map((x) => `<li>${icon('bolt', 14)}<span>${esc(x)}</span></li>`).join('')}</ul>` : ''}
    ${card(
      `<div class="table-wrap"><table class="table">
        <thead><tr><th>${t('Jogador')}</th><th>${t('Status')}</th><th>${t('Papéis')}</th><th class="num">${t('Último dado')}</th><th></th></tr></thead>
        <tbody>${rows.map(row).join('') || `<tr><td colspan="5" class="muted">${t('Ninguém neste filtro.')}</td></tr>`}</tbody>
      </table></div>`,
      {
        cls: 'roster',
        title: `${icon('users', 18)} ${t('Gravadores')} <span class="count">${r.rows.length}</span>`,
        aside:
          r.rows.length > 6
            ? `<label class="search">${icon('search', 15)}<input name="search" type="search" placeholder="${t('Buscar jogador')}" value="${esc(ui.search)}" autocomplete="off"></label>`
            : '',
      },
    )}
    ${card(
      r.withoutApp.length
        ? `<ul class="no-app">${r.withoutApp.map(noApp).join('')}</ul>
          <p class="small muted">${t('Quem chama ou marca defesa não precisa do app: a skill dele (E para drop, armadura para defesa), vista por algum gravador, ajuda a análise a achar os drops. Os papéis não aparecem no relatório.')}</p>`
        : `<p class="small muted">${t('Todos os jogadores da sua guilda e aliança que os gravadores veem estão com o app.')}</p>`,
      {
        title: `${t('Na luta sem o app')} <span class="count">${inView}</span>`,
        aside: button({
          act: 'invite',
          label: t('Copiar convite'),
          variant: 'primary',
          icon: 'copy',
          small: true,
          disabled: !inView,
        }),
      },
    )}`
}

/** Role on/off for a player (with or without the app). */
function toggle(name: string, roles: Role[], role: 'subCaller' | 'defense', label: string, enabled = true): string {
  const on = roles.includes(role)
  return `<button type="button" class="toggle ${on ? 'on' : ''}" data-act="role" data-name="${esc(name)}" data-role="${role}" data-on="${
    on ? '0' : '1'
  }" ${enabled ? '' : 'disabled'} aria-pressed="${on}" title="${on ? t('Tirar o papel') : t('Dar o papel')}">${label}</button>`
}

function noApp(p: PlayerWithoutApp): string {
  return `<li class="${p.inView ? '' : 'muted'}"><b>${esc(p.name)}</b>${p.inView ? '' : ` <span class="small">${t('fora da tela')}</span>`}<span class="roles">${toggle(
    p.name,
    p.roles,
    'subCaller',
    t('Caller'),
  )}${toggle(p.name, p.roles, 'defense', t('Defesa'))}</span></li>`
}

function row(r: RosterRow): string {
  const name = r.character
  const known = name !== '(entrando no jogo)'
  const isOwner = r.roles.includes('caller')
  return `<tr class="tone-row-${toneOf(r.severity)}">
    <td><div class="player"><b>${esc(known ? name : t(name))}</b><span class="small muted">${esc(r.guild)}</span></div></td>
    <td>${pill(t(ROW_LABEL[r.status]), toneOf(r.severity), true)}${r.action ? `<div class="small muted row-action">${esc(r.action)}</div>` : ''}</td>
    <td class="roles">${isOwner ? pill(t('dono'), 'primary') : ''}${toggle(name, r.roles, 'subCaller', t('Caller'), known)}${toggle(name, r.roles, 'defense', t('Defesa'), known)}</td>
    <td class="num muted">${ago(r.lastPacketAgoMs)}</td>
    <td class="num nowrap">${
      isOwner || !known
        ? ''
        : `${button({ act: 'role', label: t('Passar a sessão'), variant: 'link', small: true, title: t('Este jogador passa a gerenciar a sessão'), attrs: { name, role: 'caller', on: '1' } })}${
            r.userId ? button({ act: 'remove', label: t('Remover'), variant: 'link', small: true, attrs: { user: r.userId } }) : ''
          }`
    }</td>
  </tr>`
}
