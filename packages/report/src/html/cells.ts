// Pieces every part of the page shares: icons, a player's or a skill's cell, legends, "i" tips, facts,
// the severity order of the tables' rows.

import {
  type AttackReport,
  type BattleSummary,
  boostLabel,
  boostSummary,
  type DefenseReport,
  type PhaseFeats,
  type PhaseReport,
  type PlayerReport,
} from '@ang/analysis'
import { LOCALE } from '@ang/i18n'
import { esc } from '../format'
import { attackStatusOf, EFFECT_LABELS, statusOf } from '../labels'
import type { Ctx } from './localize'

const ICONS: Record<string, string> = {
  sword: '<path d="M14.5 3H21v6.5L10 20.5 7.5 18 3 22l-1-1 4-4.5L3.5 14Z"/>',
  shield: '<path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5Z"/>',
  counter: '<path d="M4 12a8 8 0 0 1 14-5.3V3h2v7h-7V8h3.9A6 6 0 1 0 18 12h2A8 8 0 0 1 4 12Z"/>',
  trade: '<path d="M7 7h11l-3-3 1.4-1.4L22 8l-5.6 5.4L15 12l3-3H7Zm10 10H6l3 3-1.4 1.4L2 16l5.6-5.4L9 12l-3 3h11Z"/>',
  call: '<path d="M3 10v4h3l5 4V6L6 10Zm13.5 2A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4ZM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6Z"/>',
  alert: '<path d="M12 2 1 21h22Zm-1 7h2v6h-2Zm0 8h2v2h-2Z"/>',
  search: '<path d="M10 3a7 7 0 0 1 5.6 11.2l4.6 4.6-1.4 1.4-4.6-4.6A7 7 0 1 1 10 3Zm0 2a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z"/>',
}

export type AttackRow = AttackReport['players'][number]

type DefenseRow = DefenseReport['players'][number]

export type SurvivalRow = DefenseReport['survival'][number]

/** Problems first: errors (>= ERROR_SEVERITY) above notes worth knowing (cooldown, knocked down, out of view, far), then the rest. */
export const attackSeverity = (r: AttackRow) => attackStatusOf(r.status, r).severity

export const defenseSeverity = (r: DefenseRow) => statusOf(r.status).severity

export const survivalSeverity = (s: SurvivalRow) => (s.died ? 3 : s.knockedDown ? 2 : 0)

/** Stable: rows with the same severity keep their (chronological) order. */
export const bySeverity = <T>(rows: T[], severity: (r: T) => number) => [...rows].sort((a, b) => severity(b) - severity(a))

/** Search key: lower case, no accents (the client normalizes the query the same way). */
export const searchKey = (name: string) =>
  name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

/** A table row of a player, found by the search. */
export const rowAttrs = (name: string) => ` data-player="${esc(searchKey(name))}"`

/** An enemy engage dealing less than this to us, with nobody dead, barely touched us. */
export const LOW_IMPACT_DAMAGE = 1000

/** "1 aliado atingido" / "3 aliados atingidos". */
export const count = (c: Ctx, n: number, one: string, many: string) => `${n} ${n === 1 ? c.L(one) : c.L(many)}`

export const filterEmpty = (c: Ctx) => `<p class="filter-empty" hidden>${c.L('Nenhum jogador neste filtro.')}</p>`

export const boostText = (c: Ctx, boosts: AttackRow['boosts']) => {
  const text = boostSummary(boosts, (spell) => c.L(boostLabel(spell, c.spellName)))
  // "Casaco Real há 9s" → "Royal Jacket 9s ago"
  return c.lang === 'en' ? text.replace(/ há (\d+)s/g, ' $1s ago') : text
}

/** Colors come from caller-made comps: only plain hex reaches a style attribute. */
export const safeColor = (c: string) => (/^#[0-9a-f]{3,8}$/i.test(c) ? c : '#888888')

export const icon = (name: string) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] ?? ''}</svg>`

/** The header's icons: drawn with a stroke, lighter than the report's filled ones next to the buttons. */
const HEADER_ICONS: Record<string, string> = {
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  link: '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.1 1.1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.1-1.1"/>',
  sparkle:
    '<path d="M11 3.5 12.6 8 17 9.6l-4.4 1.6L11 15.7l-1.6-4.5L5 9.6 9.4 8z"/><path d="M18 14.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>',
  moon: '<path d="M20 14.6A8.2 8.2 0 0 1 9.4 4a8.2 8.2 0 1 0 10.6 10.6z"/>',
  chevron: '<path d="m7 10 5 5 5-5"/>',
  help: '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.4a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.2-2.4 3.7"/><path d="M12 17h.01"/>',
  // the tabs: an icon each, so the bar reads as a menu at a glance
  overview:
    '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
  brawl:
    '<path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="m13 19 6-6M16 16l4 4M19 21l2-2"/><path d="M9.5 17.5 21 6V3h-3L6.5 14.5"/><path d="m11 19-6-6M8 16l-4 4M5 21l-2-2"/>',
  phases: '<path d="M12 3 5 6v5c0 4.4 3 8.3 7 9.5 4-1.2 7-5.1 7-9.5V6z"/>',
  players:
    '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18.5 14.5a6.5 6.5 0 0 1 3 5.5"/>',
  comps: '<path d="m12 3 9 4.5-9 4.5-9-4.5z"/><path d="m3 12 9 4.5 9-4.5"/><path d="m3 16.5 9 4.5 9-4.5"/>',
  events: '<path d="M8 6h13M8 12h13M8 18h13"/><path d="M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
  config:
    '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
}

export const hicon = (name: string, cls = '') =>
  `<svg class="hico${cls ? ` ${cls}` : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${HEADER_ICONS[name] ?? ''}</svg>`

export function phasesOf(b: BattleSummary): PhaseReport[] {
  return b.engagements.flatMap((e) => e.phases)
}

/** Several fights read as one: each phase's zone map (an index in `minimaps`), in phasesOf's order. */
export function phaseMaps(b: BattleSummary): (number | null)[] {
  return b.engagements.flatMap((e) => e.phases.map(() => e.minimap ?? null))
}

export const effectLabel = (c: Ctx, e: string) => c.L(EFFECT_LABELS[e] ?? e)

/**
 * A chart's legend: a small "Legenda" chip that opens a popover on hover/focus (the legends stay
 * out of the way until asked for). Items are [symbol html, text]; `note` explains how to read it.
 */
/**
 * A chart's layers, shown or hidden from inside its legend (client.ts: layer checkboxes, per phase).
 * The names are the chart's series names.
 */
export type Layer = [name: string, shownByDefault: boolean]

export function legend(c: Ctx, items: [string, string][], note = '', layers: { phase: string; list: Layer[] } | null = null): string {
  const { L } = c
  const toggles = layers
    ? `<span class="legend-layers"><span class="legend-note">${L('Camadas')}</span>${layers.list
        .map(
          ([name, on]) =>
            `<label class="legend-toggle"><input type="checkbox" data-layer="${esc(L(name))}" data-layer-phase="${esc(layers.phase)}"${on ? ' checked' : ''}> ${esc(L(name))}</label>`,
        )
        .join('')}</span>`
    : ''
  return `<span class="legend" tabindex="0"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20Zm0 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm-1 6h2v7h-2Zm0-3h2v2h-2Z"/></svg>${L('Legenda')}<span class="legend-pop" role="tooltip">${
    note ? `<span class="legend-note">${note}</span>` : ''
  }<span class="legend-list">${items.map(([sym, text]) => `<span class="legend-item"><span class="legend-sym">${sym}</span><span>${text}</span></span>`).join('')}</span>${toggles}</span></span>`
}

/**
 * The player select of a phase's charts: picking someone in one chart shows only them in every chart
 * of that phase (client.ts laneFilter, synced by phase id).
 */
export function playerPick(c: Ctx, id: string, names: string[]): string {
  const { L, lang } = c
  const sorted = [...new Set(names)].sort((a, b) => a.localeCompare(b, LOCALE[lang]))
  return `<select class="lane-filter" data-lane-filter="${id}" aria-label="${L('Mostrar só um jogador')}"><option value="">${L('Todos os jogadores')}</option>${sorted
    .map((n) => `<option value="${esc(n)}">${esc(n)}</option>`)
    .join('')}</select>`
}

/** The zone's map under both maps (the colors of game-data names/minimaps). */
export const mapKey = ({ L }: Ctx): [string, string] => [
  '<span class="legend-map"></span>',
  L(
    'mapa do jogo, na posição real, nas cores do minimapa: chão claro na cor do bioma (mais claro = mais alto), pedras e penhascos escuros, <span style="color:#5b9be0">água</span>, <span style="color:#e3aa8c">estrada</span>, construções em cinza; o escuro em volta fica fora da zona · role para afastar e ver onde no mapa foi a luta',
  ),
]

/** One labeled fact of a card's summary. */
/** An "i" with the rules behind a number, shown in the page's hover box. */
export function tip(text: string): string {
  return `<span class="tip" tabindex="0" role="note" aria-label="${esc(text)}" data-tip="${esc(text)}">i</span>`
}

export const fact = (label: string, value: string, sub = '', wide = false, info = '') =>
  `<div class="ps${wide ? ' ps-wide' : ''}"><span class="ps-label">${label}${info ? tip(info) : ''}</span><span class="ps-value">${value}</span>${sub ? `<span class="ps-sub">${sub}</span>` : ''}</div>`

/** Icons from the game's render service (allowed by the site's CSP). */
const RENDER = 'https://render.albiononline.com/v1/'

export const iconImg = (kind: 'item' | 'spell', id: string, size: number) =>
  `<img class="game-icon" src="${RENDER}${kind}/${encodeURIComponent(id)}.png?size=${size * 2}" width="${size}" height="${size}" alt="" loading="lazy">`

/** In-game key of a spell in the player's seen loadout (child spells match their parent). */
function keyOf(player: PlayerReport | undefined, spell: string): string | null {
  for (const [key, base] of Object.entries(player?.loadout ?? {})) if (spell === base || spell.startsWith(`${base}_`)) return key
  return null
}

export function whoCell(c: Ctx, name: string, guild: string | null, players: Map<string, PlayerReport>, size = 26): string {
  const { L } = c
  // the caster of a heal or a hit the recorders saw land but never saw cast
  if (!name || name === '?') return `<span class="who"><span><b class="dim">${L('não visto')}</b></span></span>`
  const p = players.get(name)
  return `<span class="who">${p?.weaponId ? iconImg('item', p.weaponId, size) : ''}<span><b title="${esc(name)}">${esc(name)}</b>${guild ? `<span class="sub" title="${esc(guild)}">${esc(guild)}</span>` : ''}</span></span>`
}

export function skillCell(c: Ctx, name: string, spell: string, players: Map<string, PlayerReport>, size = 22): string {
  const { spellName } = c
  if (!spell) return '—'
  const key = keyOf(players.get(name), spell)
  return `<span class="skill">${iconImg('spell', spell, size)}${key ? `<kbd>${esc(key)}</kbd>` : ''}<span>${esc(spellName(spell))}</span></span>`
}

export const dmg = (c: Ctx, v: number) => (v ? c.num(v) : '—')

/**
 * A drop's or a defense's silences and Demon Armor reflect, an area of its own at the end of the phase (Marcos,
 * 2026-12-16: in the summary's boxes it was too thin to read). Two cards side by side: each side's total and bar, then
 * who on each side, with whom they silenced and when, how much each Demon sent back, in how many hits and how much of
 * it with another Demon's aura already on (auras renew, never add). Nothing when none (and in older reports).
 */
export function featsPanel(c: Ctx, f: PhaseFeats | undefined, players: Map<string, PlayerReport>): string {
  if (!f || !(f.silences.length || f.reflects.length)) return ''
  const { L, num } = c
  const sec = (ms: number) => `${ms < 0 ? '−' : '+'}${(Math.abs(ms) / 1000).toLocaleString(LOCALE[c.lang], { maximumFractionDigits: 1 })} s`
  const who = (name: string) =>
    name === '?' ? `<span class="who"><span><b class="dim">${L('Demon não visto')}</b></span></span>` : whoCell(c, name, null, players, 20)
  const bar = (a: number, b: number) =>
    a + b
      ? `<div class="feat-bar" aria-hidden="true"><i class="vb-ours" style="--w:${((a / (a + b)) * 100).toFixed(1)}%"></i><i class="vb-theirs" style="--w:${((b / (a + b)) * 100).toFixed(1)}%"></i></div>`
      : ''
  const sides = (rows: (side: number) => string[]) =>
    `<div class="feat-sides">${[0, 1]
      .map((side) => {
        const list = rows(side)
        return `<div class="feat-side feat-${side === 0 ? 'ours' : 'theirs'}"><span class="feat-side-label">${L(side === 0 ? 'Nós' : 'Eles')}</span><ul>${
          list.length ? list.join('') : `<li class="feat-none">${L('ninguém')}</li>`
        }</ul></div>`
      })
      .join('')}</div>`
  const card = (title: string, info: string, a: number, b: number, fmt: (v: number) => string, body: string) =>
    `<article class="feat-card"><header class="feat-head"><span class="feat-title">${title}${tip(info)}</span><span class="feat-score"><b class="side-ours">${fmt(a)}</b><span class="dim">×</span><b class="side-theirs">${fmt(b)}</b></span></header>${bar(a, b)}${body}</article>`

  // silences: one fold per silencer (Marcos, 2026-12-16): their name and how many enemies, then each enemy (the weapon
  // they had on its icon's hover) and when (and how many times, when more than once)
  const CLOCK =
    '<svg class="feat-clock" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>'
  const atTip = L(
    'Quando o silêncio pegou nele: segundos desde o começo desta fase (a primeira skill do drop ou do engage). Mais de um: silenciado mais de uma vez.',
  )
  const silenceRows = (side: number) => {
    const by = new Map<string, Map<string, number[]>>()
    for (const [s0, name, enemy, ms] of f.silences) {
      if (s0 !== side) continue
      const enemies = by.get(name) ?? new Map<string, number[]>()
      const at = enemies.get(enemy) ?? []
      at.push(ms)
      enemies.set(enemy, at)
      by.set(name, enemies)
    }
    return [...by]
      .sort((x, y) => y[1].size - x[1].size)
      .map(([name, enemies]) => {
        const list = [...enemies]
          .sort((x, y) => Math.min(...x[1]) - Math.min(...y[1]))
          .map(([enemy, at]) => {
            // the weapon by its icon, named on hover (Marcos: its name written out was noise)
            const p = players.get(enemy)
            const icon = p?.weaponId
              ? `<span class="feat-icon" data-tip="${esc(p.weapon ?? '')}">${iconImg('item', p.weaponId, 20)}</span>`
              : ''
            return `<li class="feat-enemy"><span class="who">${icon}<span><b title="${esc(enemy)}">${esc(enemy)}</b></span></span><span class="feat-at" data-tip="${esc(atTip)}">${CLOCK}${at.map(sec).join(', ')}</span></li>`
          })
          .join('')
        const count = L(enemies.size === 1 ? '{n} silenciado' : '{n} silenciados', { n: enemies.size })
        return `<li><details class="feat-fold"><summary class="feat-head-row"><svg class="feat-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>${who(name)}<span class="feat-pill">${count}</span></summary><ul class="feat-enemies">${list}</ul></details></li>`
      })
  }
  // reflect: per Demon, the damage; the part with another Demon's aura already up in a popover by it
  const reflectRows = (side: number) =>
    f.reflects
      .filter((r) => r[0] === side)
      .map(([, name, damage, shared]) => {
        const pct = Math.round((shared / Math.max(1, damage)) * 100)
        const stacked = shared
          ? `<span class="tip feat-shared" tabindex="0" role="note" aria-label="${esc(L('{p} com outro Demon junto', { p: `${pct}%` }))}" data-tip="${esc(
              L(
                '{p} deste dano veio com outro Demon do lado canalizando ao mesmo tempo (dividido igual). Sem a posição dos dois, não dá para saber se as auras se cobriam.',
                { p: `${pct}%` },
              ),
            )}">${pct}%</span>`
          : ''
        return `<li><div class="feat-row">${who(name)}<span class="feat-count"><b class="feat-val">${num(damage)}</b>${stacked}</span></div></li>`
      })

  return `<section class="feats">
    <h3 class="phase-part">${L('Silêncio e reflexo')}</h3>
    <div class="feats-grid">
      ${card(
        L('Silêncios'),
        L(
          'Inimigos silenciados por cada lado nesta fase: cada inimigo conta um por uso, só quando o silêncio pegou. Clique num jogador para ver quem ele silenciou e quando (a arma de cada um no ícone).',
        ),
        f.ours.silenced,
        f.theirs.silenced,
        String,
        sides(silenceRows),
      )}
      ${card(
        L('Dano refletido'),
        L(
          'Dano que a Armadura Demoníaca de cada lado devolveu em quem bateu nesta fase, creditado a quem usou a Demoníaca. Com dois ou mais canalizando juntos, o dano é dividido igual; o % ao lado é a parte com outro Demon canalizando ao mesmo tempo.',
        ),
        f.ours.reflected,
        f.theirs.reflected,
        num,
        sides(reflectRows),
      )}
    </div>
  </section>`
}
