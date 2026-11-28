// The comp editor: a form over the comp JSON (validated by the main process with the analysis'
// schema when saved). Weapons and items are picked by name from the game's catalog.

import type { Comp, SlotName } from '@ang/analysis'
import type { WeaponOption } from '../shared/api'
import { esc, slotOptions } from './ui'

const PALETTE = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#8a63d2', '#4aa3a2', '#a3a14a']

export function setPath(target: object, path: string, value: unknown): void {
  const parts = path.split('.')
  let node = target as Record<string, unknown>
  for (const part of parts.slice(0, -1)) node = node[part] as Record<string, unknown>
  node[parts.at(-1) as string] = value
}

export function getList(comp: Comp, path: string): string[] | null {
  let node: unknown = comp
  for (const part of path.split('.')) node = (node as Record<string, unknown> | undefined)?.[part]
  return Array.isArray(node) ? (node as string[]) : null
}

const nextId = (comp: Comp) => {
  const used = new Set([...comp.attack.roles.map((r) => r.id), ...comp.defense.roles.map((r) => r.id)])
  let i = used.size + 1
  while (used.has(`r${i}`)) i++
  return `r${i}`
}

export function newRole(comp: Comp, kind: 'attack' | 'defense'): void {
  const id = nextId(comp)
  const color = PALETTE[(comp.attack.roles.length + comp.defense.roles.length) % PALETTE.length] as string
  if (kind === 'attack') {
    const order = Math.max(0, ...comp.attack.roles.map((r) => r.order)) + 1
    comp.attack.roles.push({
      id,
      label: 'Nova função',
      color,
      order,
      match: { weapons: [], items: [] },
      drop: { slots: ['E'], spells: [], any: false },
    })
  } else {
    comp.defense.roles.push({
      id,
      label: 'Nova reação',
      color,
      match: { weapons: [], items: [] },
      drop: { slots: ['armor'], spells: [], any: false },
      windowMs: [-1500, 1000],
      minTogether: 1,
      togetherMs: 1000,
    })
  }
}

export function newComp(): Comp {
  return {
    name: 'Nova comp',
    guilds: [],
    alliances: [],
    attack: {
      anchorRole: 'r2',
      deadlineBeforeAnchorMs: 500,
      orderToleranceMs: 150,
      roles: [
        {
          id: 'r1',
          label: 'Dano',
          color: '#3987e5',
          order: 1,
          match: { weapons: [], items: [] },
          drop: { slots: ['E'], spells: [], any: false },
        },
        {
          id: 'r2',
          label: 'Âncora',
          color: '#d55181',
          order: 2,
          match: { weapons: [], items: [] },
          drop: { slots: ['E'], spells: [], any: false },
        },
      ],
    },
    defense: { roles: [] },
    detection: {
      engagementGapSeconds: 15,
      burstWindowSeconds: 3,
      burstMinPlayers: 3,
      effectWindowMs: 2500,
      tradeWindowMs: 1000,
      counterWindowSeconds: 5,
      coverageWindowSeconds: 3,
    },
    spatial: { outlierMeters: 6, directionToleranceDegrees: 35 },
  }
}

export function compEditor(comp: Comp, catalog: { weapons: WeaponOption[]; items: WeaponOption[] } | null, saved: string | null): string {
  const names = new Map([...(catalog?.weapons ?? []), ...(catalog?.items ?? [])].map((o) => [o.base, o.name]))
  const chips = (path: string, list: string[], kind: 'weapons' | 'items') => `<div class="chips-edit">
      ${list.map((base, i) => `<span class="chip" title="${esc(base)}">${esc(names.get(base) ?? base)}<button class="chip-x" data-act="chip-del" data-path="${path}" data-index="${i}" aria-label="remover">×</button></span>`).join('')}
      <input data-chips="${path}" list="dl-${kind}" placeholder="${kind === 'weapons' ? 'Adicionar arma…' : 'Adicionar item…'}" autocomplete="off">
    </div>`
  const slot = (path: string, slots: SlotName[]) =>
    `<select data-field="${path}" data-kind="slots">${slotOptions(slots[0] ?? null)}</select>`

  const attack = comp.attack.roles
    .map(
      (r, i) => `<div class="role-card" style="--c:${esc(r.color)}">
      <div class="role-top">
        <input class="role-name" data-field="attack.roles.${i}.label" value="${esc(r.label)}" aria-label="Nome da função">
        <label class="mini">Ordem <input type="number" min="1" data-field="attack.roles.${i}.order" value="${r.order}"></label>
        <label class="mini">Cor <input type="color" data-field="attack.roles.${i}.color" value="${esc(r.color)}"></label>
        <label class="mini">Skill de drop ${slot(`attack.roles.${i}.drop.slots`, r.drop.slots)}</label>
        ${comp.attack.anchorRole === r.id ? '<span class="tag">âncora</span>' : ''}
        <button class="link danger-text" data-act="role-del" data-kind="attack" data-index="${i}">remover</button>
      </div>
      <div class="field"><span>Armas</span>${chips(`attack.roles.${i}.match.weapons`, r.match.weapons, 'weapons')}</div>
    </div>`,
    )
    .join('')
  const defense = comp.defense.roles
    .map(
      (r, i) => `<div class="role-card" style="--c:${esc(r.color)}">
      <div class="role-top">
        <input class="role-name" data-field="defense.roles.${i}.label" value="${esc(r.label)}" aria-label="Nome da reação">
        <label class="mini">Skill ${slot(`defense.roles.${i}.drop.slots`, r.drop.slots)}</label>
        <label class="mini">De (ms) <input type="number" step="100" data-field="defense.roles.${i}.windowMs.0" value="${r.windowMs[0]}"></label>
        <label class="mini">Até (ms) <input type="number" step="100" data-field="defense.roles.${i}.windowMs.1" value="${r.windowMs[1]}"></label>
        <label class="mini">Juntos <input type="number" min="1" data-field="defense.roles.${i}.minTogether" value="${r.minTogether}"></label>
        <button class="link danger-text" data-act="role-del" data-kind="defense" data-index="${i}">remover</button>
      </div>
      <div class="field"><span>Itens que definem a função</span>${chips(`defense.roles.${i}.match.items`, r.match.items, 'items')}</div>
    </div>`,
    )
    .join('')

  return `<form class="card form comp-form">
    <datalist id="dl-weapons">${(catalog?.weapons ?? []).map((o) => `<option value="${esc(o.name)}">${esc(o.base)}</option>`).join('')}</datalist>
    <datalist id="dl-items">${(catalog?.items ?? []).map((o) => `<option value="${esc(o.name)}">${esc(o.base)}</option>`).join('')}</datalist>
    <label class="field"><span>Nome</span><input data-field="name" value="${esc(comp.name)}"></label>

    <div class="section-head"><h2>Ataque</h2><button class="ghost small" type="button" data-act="role-add" data-kind="attack">+ Função</button></div>
    <p class="hint">Ordem = sequência esperada do dano (mesma ordem cai junto). A âncora é a função que fecha o drop: as outras devem cair antes dela.</p>
    ${attack}
    <div class="signal">
      <label class="field inline"><span>Âncora</span><select data-field="attack.anchorRole">${comp.attack.roles.map((r) => `<option value="${esc(r.id)}" ${r.id === comp.attack.anchorRole ? 'selected' : ''}>${esc(r.label)}</option>`).join('')}</select></label>
      <label class="field inline"><span>Antes da âncora (ms)</span><input type="number" step="50" data-field="attack.deadlineBeforeAnchorMs" value="${comp.attack.deadlineBeforeAnchorMs}"></label>
    </div>

    <div class="section-head"><h2>Defesa</h2><button class="ghost small" type="button" data-act="role-add" data-kind="defense">+ Reação</button></div>
    <p class="hint">Janela em ms em relação ao início do engage inimigo (negativo = antes). "Juntos" = quantos precisam reagir ao mesmo tempo.</p>
    ${defense || '<p class="dim small">Nenhuma reação de defesa.</p>'}

    <div class="row-actions">
      <button class="primary" type="button" data-act="comp-save">Salvar</button>
      ${saved ? `<button class="ghost" type="button" data-act="comp-export" data-name="${esc(saved)}">Exportar arquivo</button>` : ''}
      ${saved ? `<button class="ghost danger" type="button" data-act="comp-delete" data-name="${esc(saved)}">Excluir</button>` : ''}
    </div>
  </form>`
}
