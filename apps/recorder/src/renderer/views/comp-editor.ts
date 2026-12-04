// The comp editor: a form over the comp JSON (validated by the main process with the analysis'
// schema when saved). Weapons and items are picked by name from the game's catalog.

import { type Comp, parseComp, type SlotName } from '@ang/analysis'
import type { WeaponOption } from '../../shared/api'
import { lang, t } from '../../shared/i18n'
import { button, hint } from '../lib/components'
import { esc } from '../lib/html'
import { icon } from '../lib/icons'
import { slotOptions } from '../state'

/** Role colors: distinct on the dark surface (validated order, never cycled past 8 roles by a template). */
const PALETTE = ['#3ea6ff', '#ff7a45', '#2ee6d6', '#f6c46a', '#ff4d8d', '#a58bff', '#7bd88f', '#c9c9d4']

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
      label: t('Nova função'),
      color,
      order,
      match: { weapons: [], items: [] },
      drop: { slots: ['E'], spells: [], any: false },
    })
  } else {
    comp.defense.roles.push({
      id,
      label: t('Nova reação'),
      color,
      match: { weapons: [], items: [] },
      drop: { slots: ['armor'], spells: [], any: false },
      windowMs: [-1500, 1000],
      minTogether: 1,
      togetherMs: 1000,
      activeMs: 4000,
    })
  }
}

/** A blank comp: two roles, everything else from the schema's defaults (one source for each number). */
export function newComp(): Comp {
  const role = (id: string, label: string, color: string, order: number) => ({
    id,
    label,
    color,
    order,
    match: { weapons: ['2H_AXE_AVALON'] },
  })
  const comp = parseComp({
    name: t('Nova comp'),
    attack: { anchorRole: 'r2', roles: [role('r1', t('Dano'), PALETTE[0] as string, 1), role('r2', t('Âncora'), PALETTE[4] as string, 2)] },
  })
  // the editor starts empty: the caller picks the weapons
  for (const r of comp.attack.roles) r.match.weapons = []
  return comp
}

type Catalog = { weapons: WeaponOption[]; items: WeaponOption[] } | null

export function compEditor(comp: Comp, catalog: Catalog, saved: string | null): string {
  const names = new Map([...(catalog?.weapons ?? []), ...(catalog?.items ?? [])].map((o) => [o.base, o]))
  // the game's names in the app's language: the Brazilian client's (with the English one as a hint, the
  // name many players know) or the English one alone; a typed name matches either (ui.ts addChip)
  const en = lang() === 'en'
  const nameOf = (o: WeaponOption) => (en ? o.en : o.name)
  const hintOf = (o: WeaponOption) => (en ? '' : o.en)
  const chips = (path: string, list: string[], kind: 'weapons' | 'items') => `<div class="chips-edit">
      ${list
        .map(
          (base, i) =>
            `<span class="chip" title="${esc([names.get(base) && hintOf(names.get(base) as WeaponOption), base].filter(Boolean).join(' · '))}"><img src="https://render.albiononline.com/v1/item/T8_${encodeURIComponent(base)}.png?size=40" alt="" width="20" height="20" loading="lazy">${esc(names.get(base) ? nameOf(names.get(base) as WeaponOption) : base)}<button type="button" class="chip-x" data-act="chip-del" data-path="${path}" data-index="${i}" aria-label="${t('remover')}">${icon('x', 12)}</button></span>`,
        )
        .join('')}
      <input data-chips="${path}" list="dl-${kind}" placeholder="${kind === 'weapons' ? t('Adicionar arma…') : t('Adicionar item…')}" autocomplete="off">
    </div>`
  const slot = (path: string, slots: SlotName[]) =>
    `<select data-field="${path}" data-kind="slots">${slotOptions(slots[0] ?? null)}</select>`
  const remove = (kind: 'attack' | 'defense', i: number) =>
    `<button type="button" class="icon-btn danger" data-act="role-del" data-kind="${kind}" data-index="${i}" title="${t('Remover')}" aria-label="${t('Remover')}">${icon('trash', 15)}</button>`

  const attack = [...comp.attack.roles.entries()]
    .sort(([, a], [, b]) => a.order - b.order)
    .map(
      ([i, r]) => `<div class="role-card" style="--c:${esc(r.color)}">
      <div class="role-top">
        <span class="role-order">${r.order}</span>
        <input class="role-name" data-field="attack.roles.${i}.label" value="${esc(r.label)}" aria-label="${t('Nome da função')}">
        ${comp.attack.anchorRole === r.id ? `<span class="pill tone-primary">${t('âncora')}</span>` : ''}
        ${remove('attack', i)}
      </div>
      <div class="role-fields">
        <label class="mini">${t('Ordem')} <input type="number" min="1" data-field="attack.roles.${i}.order" value="${r.order}"></label>
        <label class="mini">${t('Skill de drop')} ${slot(`attack.roles.${i}.drop.slots`, r.drop.slots)}</label>
        <label class="mini">${t('Cor')} <input type="color" data-field="attack.roles.${i}.color" value="${esc(r.color)}"></label>
      </div>
      <div class="field"><span>${t('Armas')}</span>${chips(`attack.roles.${i}.match.weapons`, r.match.weapons, 'weapons')}</div>
    </div>`,
    )
    .join('')
  const defense = comp.defense.roles
    .map(
      (r, i) => `<div class="role-card" style="--c:${esc(r.color)}">
      <div class="role-top">
        ${icon('shield', 16)}
        <input class="role-name" data-field="defense.roles.${i}.label" value="${esc(r.label)}" aria-label="${t('Nome da reação')}">
        ${remove('defense', i)}
      </div>
      <div class="role-fields">
        <label class="mini">${t('Skill')} ${slot(`defense.roles.${i}.drop.slots`, r.drop.slots)}</label>
        <label class="mini">${t('De (ms)')} <input type="number" step="100" data-field="defense.roles.${i}.windowMs.0" value="${r.windowMs[0]}"></label>
        <label class="mini">${t('Até (ms)')} <input type="number" step="100" data-field="defense.roles.${i}.windowMs.1" value="${r.windowMs[1]}"></label>
        <label class="mini">${t('Juntos')} <input type="number" min="1" data-field="defense.roles.${i}.minTogether" value="${r.minTogether}"></label>
        <label class="mini" title="${t('Quanto tempo a skill protege depois do cast (usado para saber se a defesa inimiga ainda estava ativa no nosso drop)')}">${t('Protege por (ms)')} <input type="number" step="500" data-field="defense.roles.${i}.activeMs" value="${r.activeMs}"></label>
      </div>
      <div class="field"><span>${t('Armas')}</span>${chips(`defense.roles.${i}.match.weapons`, r.match.weapons, 'weapons')}</div>
      <div class="field"><span>${t('Itens (armadura, capacete, botas)')}</span>${chips(`defense.roles.${i}.match.items`, r.match.items, 'items')}</div>
    </div>`,
    )
    .join('')

  return `<form class="card form comp-form enter" autocomplete="off">
    <datalist id="dl-weapons">${(catalog?.weapons ?? []).map((o) => `<option value="${esc(nameOf(o))}">${esc(hintOf(o))}</option>`).join('')}</datalist>
    <datalist id="dl-items">${(catalog?.items ?? []).map((o) => `<option value="${esc(nameOf(o))}">${esc(hintOf(o))}</option>`).join('')}</datalist>
    <label class="field"><span>${t('Nome da comp')}</span><input class="input-title" data-field="name" value="${esc(comp.name)}"></label>

    <div class="section-head"><h3>${icon('sword', 17)} ${t('Ataque')}</h3>${button({ act: 'role-add', label: t('Função'), icon: 'plus', small: true, attrs: { kind: 'attack' } })}</div>
    ${hint(t('Ordem = sequência esperada do dano (mesma ordem cai junto). A âncora é a referência de tempo: no kite ela fecha o drop (as outras caem antes); no clap ela abre (as outras caem logo depois).'))}
    <div class="role-list">${attack}</div>
    <div class="field-row">
      <label class="field inline"><span>${t('Âncora')}</span><select data-field="attack.anchorRole">${comp.attack.roles
        .map((r) => `<option value="${esc(r.id)}" ${r.id === comp.attack.anchorRole ? 'selected' : ''}>${esc(r.label)}</option>`)
        .join('')}</select></label>
      <label class="field inline"><span>${t('A âncora…')}</span><select data-field="attack.anchorMode">
        <option value="end" ${comp.attack.anchorMode === 'end' ? 'selected' : ''}>${t('fecha o drop (kite: Permafrost por último)')}</option>
        <option value="start" ${comp.attack.anchorMode === 'start' ? 'selected' : ''}>${t('abre o drop (clap: o puxão primeiro)')}</option>
      </select></label>
      ${
        comp.attack.anchorMode === 'start'
          ? `<label class="field inline"><span>${t('Resto cai até (ms depois)')}</span><input type="number" step="100" data-field="attack.followWindowMs" value="${comp.attack.followWindowMs}"></label>`
          : `<label class="field inline"><span>${t('Antes da âncora (ms)')}</span><input type="number" step="50" data-field="attack.deadlineBeforeAnchorMs" value="${comp.attack.deadlineBeforeAnchorMs}"></label>`
      }
    </div>

    <div class="section-head"><h3>${icon('shield', 17)} ${t('Defesa')}</h3>${button({ act: 'role-add', label: t('Reação'), icon: 'plus', small: true, attrs: { kind: 'defense' } })}</div>
    ${hint(t('Janela em ms em relação ao início do engage inimigo (negativo = antes). "Juntos" = quantos precisam reagir ao mesmo tempo.'))}
    <div class="role-list">${defense || `<p class="small muted">${t('Nenhuma reação de defesa.')}</p>`}</div>

    <div class="actions sticky-actions">
      ${button({ act: 'comp-save', label: t('Salvar'), variant: 'primary', icon: 'save' })}
      ${saved ? button({ act: 'comp-export', label: t('Exportar arquivo'), icon: 'export', attrs: { name: saved } }) : ''}
      ${saved ? button({ act: 'comp-delete', label: t('Excluir'), variant: 'danger', icon: 'trash', attrs: { name: saved } }) : ''}
    </div>
  </form>`
}
