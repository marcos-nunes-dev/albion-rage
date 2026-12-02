// Self-contained HTML debrief of a BattleReport (the website will be the real UI).
// Charts: Apache ECharts, inlined so the file works offline. Design context: .impeccable.md.

import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import {
  type AttackReport,
  type BattleReport,
  type BattleSummary,
  boostLabel,
  boostSummary,
  type DefenseReport,
  type Perspective,
  type PhaseReport,
  type PlayerReport,
  type SingleFall,
  WEAPON_ROLES,
} from '@ang/analysis'
import { logoSvg } from '@ang/brand'

// the site's fonts (the report matches the site)
const FONTS_URL = 'https://fonts.googleapis.com/css2?family=Inter:wght@400..700&family=JetBrains+Mono:wght@500;700&display=swap'

import { CLIENT_JS } from './client'
import { clock, date, duration, esc, json, signed } from './format'
import { attackStatusOf, DEFENSE_LABELS, defenseStatusOf, EFFECT_LABELS, ERROR_SEVERITY, KIND, STATUS, statusOf, type Tone } from './labels'
import { CSS } from './styles'
/** What the report says about each input file (CLI inputs fit it as they are). */
export interface ReportSource {
  file: string
  recording?: { anomalies: Record<string, number> }
  segments: { meta: { recorder: unknown } }[]
  rejected: number
}

export interface RenderOptions {
  /** ECharts bundle to inline (hosts whose bundler rewrites module resolution pass it explicitly). */
  echartsSource?: string
  /**
   * Load the chart library from this address instead of inlining it (the site: one cached file instead
   * of ~1 MB more in every report page). The CLI's file keeps it inline (self-contained).
   */
  echartsUrl?: string
  /**
   * The two heaviest tabs (drops and defenses, events: most of a big fight's page) come empty and are
   * fetched when opened, from `${panelsUrl}?b=<battle>&aba=phases|events` (renderReportPanel). The
   * CLI's file keeps everything inline.
   */
  panelsUrl?: string
  /** Links shown at the start of the top bar (the site: back to the battles, who recorded). */
  links?: { href: string; label: string }[]
  /** A seal in the top bar (the site: whether the game's killboard confirmed the battle). */
  seal?: { ok: boolean; text: string; title: string }
  /**
   * The site's friendly address of this report (/batalhas/f0a2fef7-a-x-b): each tab and each player's
   * fight gets its own path under it in the address bar (…/jogadores, …/jogadores/Nome), to share.
   */
  share?: {
    base: string
    title?: string
    /** The battle as a document for an AI (absolute address): the "Perguntar a uma IA" menu. */
    ai?: string
  }
}

const require = createRequire(import.meta.url)
let echartsSource: string | null = null
function echarts(): string {
  echartsSource ??= readFileSync(require.resolve('echarts/dist/echarts.min.js'), 'utf8')
  return echartsSource
}

const ICONS: Record<string, string> = {
  sword: '<path d="M14.5 3H21v6.5L10 20.5 7.5 18 3 22l-1-1 4-4.5L3.5 14Z"/>',
  shield: '<path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5Z"/>',
  counter: '<path d="M4 12a8 8 0 0 1 14-5.3V3h2v7h-7V8h3.9A6 6 0 1 0 18 12h2A8 8 0 0 1 4 12Z"/>',
  trade: '<path d="M7 7h11l-3-3 1.4-1.4L22 8l-5.6 5.4L15 12l3-3H7Zm10 10H6l3 3-1.4 1.4L2 16l5.6-5.4L9 12l-3 3h11Z"/>',
  call: '<path d="M3 10v4h3l5 4V6L6 10Zm13.5 2A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4ZM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6Z"/>',
  search: '<path d="M10 3a7 7 0 0 1 5.6 11.2l4.6 4.6-1.4 1.4-4.6-4.6A7 7 0 1 1 10 3Zm0 2a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z"/>',
}

type AttackRow = AttackReport['players'][number]
type DefenseRow = DefenseReport['players'][number]
type SurvivalRow = DefenseReport['survival'][number]

/** Problems first: errors (>= ERROR_SEVERITY) above notes worth knowing (cooldown, knocked down, out of view, far), then the rest. */
const attackSeverity = (r: AttackRow) => attackStatusOf(r.status).severity
const defenseSeverity = (r: DefenseRow) => statusOf(r.status).severity
const survivalSeverity = (s: SurvivalRow) => (s.died ? 3 : s.knockedDown ? 2 : 0)
/** Stable: rows with the same severity keep their (chronological) order. */
const bySeverity = <T>(rows: T[], severity: (r: T) => number) => [...rows].sort((a, b) => severity(b) - severity(a))

/** Search key: lower case, no accents (the client normalizes the query the same way). */
const searchKey = (name: string) =>
  name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
/** A table row of a player, found by the search. */
const rowAttrs = (name: string) => ` data-player="${esc(searchKey(name))}"`
/** An enemy engage dealing less than this to us, with nobody dead, barely touched us. */
const LOW_IMPACT_DAMAGE = 1000
/** "1 aliado atingido" / "3 aliados atingidos". */
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const FILTER_EMPTY = '<p class="filter-empty" hidden>Nenhum jogador neste filtro.</p>'

/** The side the report being rendered is written for, when several sides recorded (set by renderReport). */
let side: Perspective | null = null

/** Display names (PT-BR) of the spells of the report being rendered (set by renderReport). */
let spellNames: Record<string, string> = {}
const spellName = (id: string | null | undefined) => (id ? (spellNames[id] ?? id) : '—')

const boostText = (boosts: AttackRow['boosts']) => boostSummary(boosts, (spell) => boostLabel(spell, spellName))

/** Colors come from caller-made comps: only plain hex reaches a style attribute. */
const safeColor = (c: string) => (/^#[0-9a-f]{3,8}$/i.test(c) ? c : '#888888')

const icon = (name: string) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] ?? ''}</svg>`

export function renderReport(report: BattleReport, sources: ReportSource[] = [], options: RenderOptions = {}): string {
  spellNames = report.spellNames ?? {}
  // several sides recorded: this report is one side's reading, and says whose everywhere "we" would mislead
  side = report.perspective && report.perspective.sides.length > 1 ? report.perspective : null
  const fights = report.battles.filter((b) => b.engagements.length > 0)
  const quiet = report.battles.filter((b) => b.engagements.length === 0)
  const data = {
    spellNames,
    perspective: side,
    battles: fights.map((b, bi) => ({
      id: bi,
      key: b.key,
      startT: b.startT,
      durationSeconds: b.durationSeconds,
      timeline: b.damageTimeline,
      falls: (b.falls ?? []).map((f) => ({ ...f, sec: f.offsetMs / 1000, clock: clock(f.at) })),
      recorders: b.recorders.map((r) => r.name),
      clockStart: b.start,
      players: b.players.map((p) => ({
        name: p.name,
        guild: p.guild,
        alliance: p.alliance,
        friendly: p.friendly,
        weapon: p.weapon,
        weaponId: p.weaponId ?? null,
        weaponRole: p.weaponRole ?? 'Dano',
        hasApp: p.hasApp,
        role: p.attackRole ?? p.defenseRole ?? null,
        key: searchKey(p.name),
        metrics: p.metrics,
      })),
      series: b.series ?? null,
      // each of our players over the fight (breakdown.ts) and when the sides were fighting
      breakdowns: b.breakdowns ?? null,
      fight: b.fight ?? null,
      // with a count, brawl or mixed, and the brawl reading (analysis/styles.ts)
      style: b.style ?? null,
      sides: b.sides ?? null,
      // weapon icon + keyed loadout of each player, for the chart tooltips
      minimap: b.minimap ?? null,
      gear: Object.fromEntries(b.players.map((p) => [p.name, { guild: p.guild, weapon: p.weaponId ?? null, loadout: p.loadout ?? {} }])),
      phases: phasesOf(b).map((p, pi) => (options.panelsUrl ? lightPhase(phaseData(b, bi, p, pi)) : phaseData(b, bi, p, pi))),
    })),
  }

  // the order of the weapon roles (analysis/weapon-roles.ts), for the page script
  // ...and the status labels and tones (labels.ts), so the charts say what the tables say
  Object.assign(data, { weaponRoles: WEAPON_ROLES, status: STATUS, defenseLabels: DEFENSE_LABELS, effectLabels: EFFECT_LABELS })
  return `<!doctype html>
<html lang="pt-BR" data-theme="dark"${options.share ? ` data-share-base="${esc(options.share.base)}"` : ''}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(options.share?.title ?? report.comp)} · Albion Rage</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="${FONTS_URL}" rel="stylesheet">${
    options.share?.ai
      ? `
<link rel="alternate" type="text/markdown" title="Relatório para IA" href="${esc(options.share.ai)}">`
      : ''
  }
<style>${CSS}</style>
</head>
<body>
<header class="topbar">
  <div class="tb-left">
    ${options.links?.length ? `<a class="tb-logo" href="${esc(options.links[0]?.href ?? '/')}" aria-label="Albion Rage: início">${logoSvg(30)}</a>` : `<span class="tb-logo">${logoSvg(30)}</span>`}
    <nav class="tb-crumbs" aria-label="Caminho">
      ${options.links?.length ? options.links.map((l) => `<a href="${esc(l.href)}">${esc(l.label)}</a><span class="tb-sep" aria-hidden="true">/</span>`).join('') : '<span class="tb-brand">Albion Rage</span><span class="tb-sep" aria-hidden="true">/</span>'}
      <span class="tb-title" title="${esc(options.share?.title ?? report.comp)}">${esc(options.share?.title ?? report.comp)}</span>
      ${options.seal ? `<span class="tb-seal${options.seal.ok ? ' ok' : ''}" role="img" aria-label="${esc(options.seal.text)}" data-tip="${esc(`${options.seal.text}. ${options.seal.title}`)}" tabindex="0">${hicon(options.seal.ok ? 'check' : 'clock')}</span>` : ''}
    </nav>
  </div>
  ${fights.length ? FINDER : ''}
  <div class="tb-actions">
    ${options.share?.ai ? aiMenu(options.share.ai, side?.label) : ''}
    ${options.share ? `<button class="tb-btn" type="button" data-share-copy title="Copia o endereço do que está na tela: a aba, ou o jogador aberto">${hicon('link')}<span class="tb-label">Copiar link</span></button>` : ''}
    <button class="tb-btn tb-icon theme-toggle" type="button" aria-label="Alternar tema claro/escuro" title="Tema claro/escuro">${hicon('sun', 'i-sun')}${hicon('moon', 'i-moon')}</button>
  </div>
</header>
<main>
  ${side && fights.length ? sidesBar(side, !!options.share) : ''}
  ${fights.length ? fights.map((b, i) => renderBattle(b, i, options.panelsUrl)).join('\n') : emptyState(report)}
  ${quiet.length ? `<p class="quiet">Sem combate entre jogadores em: ${quiet.map((b) => `${esc(b.clusterName ?? `mapa ${b.cluster ?? '?'}`)} (${b.durationSeconds}s)`).join(' · ')}.</p>` : ''}
  ${sourcesNote(sources)}
  <footer class="foot" title="dados do jogo ${esc(report.gameDataVersion)}">CC é a duração nominal das skills (antes de diminishing returns e cleanses) · cobertura = parte da luta em que algum gravador via o jogador.</footer>
</main>
<script type="application/json" id="report-data">${json(data)}</script>
${options.echartsUrl ? `<script src="${esc(options.echartsUrl)}"></script>` : `<script>${options.echartsSource ?? echarts()}</script>`}
<script>${CLIENT_JS}</script>
</body>
</html>`
}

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
}
const hicon = (name: string, cls = '') =>
  `<svg class="hico${cls ? ` ${cls}` : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${HEADER_ICONS[name] ?? ''}</svg>`

const FINDER = `<div class="finder" role="search">
    <label class="search">${icon('search')}<input type="search" placeholder="Buscar jogador" aria-label="Buscar jogador" autocomplete="off" spellcheck="false"><span class="finder-count" aria-live="polite"></span><kbd>/</kbd></label>
  </div>`

/**
 * Ask an AI about the fight, the reader's own: the document for AIs to download and attach anywhere,
 * or ChatGPT / Claude opened with a first question and the document's address (they read it).
 */
function aiMenu(doc: string, sideLabel?: string): string {
  const ask = `Leia o relatório desta luta de Albion Online: ${doc}

Nele, "nós" é ${sideLabel ? `o lado ${sideLabel} (mais de um lado gravou a luta; este relatório é o ponto de vista de ${sideLabel})` : 'o lado que gravou a luta'}. Me dê um resumo: quem levou a melhor e por quê, os 3 principais erros do nosso lado e os 3 destaques. Depois, vou fazer perguntas sobre a luta. Responda em português e use os números do relatório.`
  const q = encodeURIComponent(ask)
  return `<details class="ai-menu">
    <summary title="Use a sua IA para perguntar sobre esta luta">${hicon('sparkle')}<span class="tb-label">Perguntar à IA</span>${hicon('chevron', 'tb-chev')}</summary>
    <div class="ai-menu-body">
      <a href="${esc(`${doc}?baixar=1`)}" download>Baixar o relatório para IA <span class="dim">(.md)</span></a>
      <a href="https://chatgpt.com/?q=${q}" target="_blank" rel="noopener">Abrir no ChatGPT</a>
      <a href="https://claude.ai/new?q=${q}" target="_blank" rel="noopener">Abrir no Claude</a>
      <button type="button" data-ai-copy="${esc(ask)}">Copiar o pedido para outra IA</button>
      <p>A luta inteira num arquivo que cabe numa conversa. Anexe na IA que preferir.</p>
    </div>
  </details>`
}

/**
 * Several sides recorded the fight: each has its own report from everyone's recordings. Says whose
 * this one is (a shared link must never pass one side's reading off as the other's) and switches.
 */
function sidesBar(p: Perspective, links: boolean): string {
  const others = p.sides.length === 2 ? `<b>${esc(p.sides.find((s) => s.key !== p.key)?.label ?? '')}</b>` : 'todos os outros lados'
  const pill = (s: Perspective['sides'][number]) => {
    const body = `${esc(s.label)}<span>${s.accounts === 1 ? '1 gravou' : `${s.accounts} gravaram`}</span>`
    if (s.key === p.key) return `<span class="side-pill current" aria-current="true">${body}</span>`
    return links
      ? `<a class="side-pill" href="?lado=${esc(s.key)}" data-side="${esc(s.key)}" target="_top">${body}</a>`
      : `<span class="side-pill">${body}</span>`
  }
  return `<nav class="sides-bar" aria-label="Lados que gravaram a luta">
    <p><b>${p.sides.length} lados gravaram esta luta.</b> Este é o ponto de vista de <b>${esc(p.label)}</b>: aqui, "nós" é ${esc(p.label)} e os adversários são ${others}. Cada lado tem o seu relatório, feito com as gravações de todos.</p>
    <div class="sides-pick"><span class="dim">Ver pelo lado de</span>${p.sides.map(pill).join('')}</div>
  </nav>`
}

function phasesOf(b: BattleSummary): PhaseReport[] {
  return b.engagements.flatMap((e) => e.phases)
}

// --- battle --------------------------------------------------------------------------------

function renderBattle(b: BattleSummary, bi: number, panelsUrl?: string): string {
  const lazy = !!panelsUrl
  const lazyAttr = (which: string) =>
    lazy ? ` data-lazy="${esc(`${panelsUrl}${panelsUrl?.includes('?') ? '&' : '?'}b=${bi}&aba=${which}`)}"` : ''
  const phases = phasesOf(b)
  const tab = (id: string) => `b${bi}-${id}`
  const singles = b.singles ?? []

  // The numbers (cards, us × them, players, comps) are drawn by the page script from the data, for
  // the whole fight or the stretch picked on the fight chart: [data-view] marks where each goes.
  return `<section class="battle reveal" data-battle="${bi}">
  ${fightMini(b)}
  ${b.style?.detected === 'mixed' ? '<div class="mixed-alert" data-mixed-alert hidden></div>' : ''}
  ${fightHead(b, bi)}

  <div class="panel rhythm">
    <div class="panel-head"><h2>Ritmo da luta${tip(
      'Só dano entre jogadores dos dois lados, somado a cada 5 s: para cima o que causamos, para baixo o que recebemos. Dano em mobs e reflexo de dano ficam de fora. Arraste as pontas da barra de baixo para escolher um trecho: o resto da página passa a contar só ele.',
    )}</h2>${legend(
      [
        [
          '<span class="t-help">▮</span><span class="t-taken">▮</span>',
          'dano causado (para cima) e recebido (para baixo), a cada poucos segundos',
        ],
        ['<span class="sw-block"></span>', 'fases: ataque, contra-drop, troca, defesa (cor = como foi); clique para abrir'],
        ['<span class="t-good">●</span>', 'inimigo abatido'],
        ['<span class="t-bad">✕</span>', 'aliado morto'],
      ],
      'Arraste as pontas da barra de baixo para ver só um trecho: tudo abaixo passa a mostrar só ele.',
    )}</div>
    <div class="chart chart-rhythm" data-chart="rhythm" data-battle="${bi}" role="img" aria-label="Dano causado e recebido ao longo da luta"></div>
  </div>
  <div class="range-bar" data-range-bar hidden><span data-range-text></span><button type="button" class="chip-btn" data-range-clear>ver a luta inteira</button></div>

  <nav class="tabs" role="tablist" aria-label="Seções do relatório">
    <button type="button" role="tab" class="tab" aria-selected="true" aria-controls="${tab('overview')}">Visão geral</button>
    <button type="button" role="tab" class="tab" aria-selected="false" aria-controls="${tab('brawl')}" data-mode-tab="brawl mixed" hidden>Brawl</button>
    <button type="button" role="tab" class="tab" aria-selected="false" aria-controls="${tab('phases')}"><span data-phases-label>Drops e defesas</span> <span class="tab-count" data-count="phases">${phases.length}</span></button>
    <button type="button" role="tab" class="tab" aria-selected="false" aria-controls="${tab('players')}">Jogadores <span class="tab-count" data-count="players">${b.players.length}</span></button>
    <button type="button" role="tab" class="tab" aria-selected="false" aria-controls="${tab('comps')}">Comps</button>
    <button type="button" role="tab" class="tab" aria-selected="false" aria-controls="${tab('events')}">Eventos <span class="tab-count" data-count="events">${singles.length}</span></button>
    <button type="button" role="tab" class="tab" aria-selected="false" aria-controls="${tab('config')}" data-mode-tab="mixed" hidden>Configuração</button>
  </nav>

  <div class="tab-panel" id="${tab('overview')}" role="tabpanel">
    <div data-view="versus"></div>
  </div>

  <div class="tab-panel" id="${tab('phases')}" role="tabpanel" hidden${lazyAttr('phases')}>
${lazy ? LAZY_PLACEHOLDER : phasesPanel(b, bi)}
  </div>

  <div class="tab-panel" id="${tab('brawl')}" role="tabpanel" hidden>
    <div data-view="brawl"></div>
  </div>

  <div class="tab-panel" id="${tab('config')}" role="tabpanel" hidden>
    <div data-view="config"></div>
  </div>

  <div class="tab-panel" id="${tab('players')}" role="tabpanel" hidden>
    <div data-view="players"></div>
  </div>

  <div class="tab-panel" id="${tab('comps')}" role="tabpanel" hidden>
    <div data-view="comps"></div>
  </div>

  <div class="tab-panel" id="${tab('events')}" role="tabpanel" hidden${lazyAttr('events')}>
${lazy ? LAZY_PLACEHOLDER : eventsPanel(b, bi)}
  </div>
</section>`
}

const LAZY_PLACEHOLDER = '    <p class="dim lazy-loading">Carregando…</p>'

/** The drops and defenses tab's content (inline, or fetched when opened: renderReportPanel). */
function phasesPanel(b: BattleSummary, bi: number): string {
  const phases = phasesOf(b)
  const players = new Map(b.players.map((p) => [p.name, p]))
  const drops = phases.filter((p) => p.attack).length
  const deaths = phases.filter((p) => p.defense?.survival.some((s) => s.died)).length
  return `    <div class="phase-filters" role="group" aria-label="Filtrar fases">
      <button type="button" class="chip-btn" aria-pressed="true" data-kinds="">Todas <span>${phases.length}</span></button>
      <button type="button" class="chip-btn" aria-pressed="false" data-kinds="attack counter trade">Nossos drops <span>${drops}</span></button>
      <button type="button" class="chip-btn" aria-pressed="false" data-kinds="defense trade">Defesas <span>${phases.filter((p) => p.defense).length}</span></button>
      <button type="button" class="chip-btn" aria-pressed="false" data-kinds="deaths">Com mortes nossas <span>${deaths}</span></button>
      ${tip(
        'Uma fase por drop ou engage, achada por uma rajada de dano de vários jogadores juntos. "Confirmado": um sinal da sessão (a tecla ou a skill de quem chama) coincidiu com a rajada; sem ele, a fase foi achada só pelo dano. Contra-drop: nosso drop logo depois do deles. Troca: os dois no mesmo instante.',
      )}
    </div>
    ${
      b.dropGroup
        ? `<p class="hint">Os drops e as reações às defesas julgam só quem joga nas nossas calls: ${esc(b.dropGroup.guilds.join(', '))} e o grupo de quem gravou (${b.dropGroup.players} jogadores). As outras guildas do nosso lado têm outro caller: aparecem no dano, nas mortes e em quem sobreviveu, não nas notas.</p>`
        : ''
    }
    <p class="filter-empty" data-range-empty hidden>Nenhuma fase neste trecho.</p>
    <div class="phases">
      ${phases.map((p, pi) => renderPhase(p, `b${bi}p${pi}`, pi + 1, players, (p.t - b.startT) / 1000)).join('\n')}
    </div>`
}

/** The events tab's content (inline, or fetched when opened: renderReportPanel). */
function eventsPanel(b: BattleSummary, bi: number): string {
  const phases = phasesOf(b)
  const players = new Map(b.players.map((p) => [p.name, p]))
  const singles = b.singles ?? []
  const tab = (id: string) => `b${bi}-${id}`
  return `    <p class="hint events-intro">Todas as mortes nossas e os inimigos que derrubamos, em ordem, cada um com o que aconteceu nos 15 s antes. A etiqueta diz onde aconteceu: num drop ou engage (o card da fase tem a análise completa) ou fora de drop (um pick, alguém pego sozinho, uma troca entre os drops).</p>
    ${
      singles.length
        ? `<div class="ev-filters" role="group" aria-label="Filtrar eventos">
      <button type="button" class="chip-btn" aria-pressed="true" data-ev="">Todos <span>${singles.length}</span></button>
      <button type="button" class="chip-btn" aria-pressed="false" data-ev="ours">Mortes nossas <span>${singles.filter((s) => s.ours).length}</span></button>
      <button type="button" class="chip-btn" aria-pressed="false" data-ev="kills">Abates <span>${singles.filter((s) => !s.ours).length}</span></button>
      <button type="button" class="chip-btn" aria-pressed="false" data-ev="out">Fora de drop <span>${singles.filter((s) => s.phase == null).length}</span></button>
    </div>
    <div class="phases events">${singles.map((s, i) => renderSingle(s, `${tab('ev')}-${s.id}`, i + 1, players, 0, phases, bi)).join('\n')}</div>`
        : '<p class="dim">Nenhuma morte ou abate nesta luta.</p>'
    }`
}

/** A phase as the page script reads it (its charts, tables and the overview's numbers). */
function phaseData(b: BattleSummary, bi: number, p: PhaseReport, pi: number) {
  return {
    id: `b${bi}p${pi}`,
    battleKey: b.key,
    t: p.t,
    kind: p.kind,
    startSec: (p.t - b.startT) / 1000,
    endSec: (p.t + p.durationMs - b.startT) / 1000,
    index: pi + 1,
    clock: clock(p.at),
    label: KIND[p.kind]?.label ?? p.kind,
    ...stripOf(p),
    tally: Object.fromEntries(playerTally([p])),
    attack: p.attack && {
      ...p.attack,
      players: bySeverity(p.attack.players, attackSeverity).map((r) => ({
        ...r,
        key: searchKey(r.name),
        severity: attackSeverity(r),
        boostText: boostText(r.boosts),
      })),
    },
    defense: p.defense && {
      ...p.defense,
      players: bySeverity(p.defense.players, defenseSeverity).map((r) => ({
        ...r,
        key: searchKey(r.name),
        severity: defenseSeverity(r),
      })),
      survival: p.defense.survival.map((x) => ({ ...x, key: searchKey(x.name), severity: survivalSeverity(x) })),
    },
  }
}
type PhaseData = ReturnType<typeof phaseData>

/** What only a phase's own card draws (its charts and tables): sent with the drops tab when it is fetched. */
const HEAVY_ATTACK = ['sequence', 'setup', 'combos', 'enemies', 'enemyDefenses', 'players'] as const
const HEAVY_DEFENSE = ['survival', 'enemyAttack', 'help', 'groups', 'stoppers', 'enemies', 'players'] as const
const pick = <T extends object>(o: T, keys: readonly string[]) => Object.fromEntries(Object.entries(o).filter(([k]) => keys.includes(k)))
const omit = <T extends object>(o: T, keys: readonly string[]) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)))

/**
 * A phase without its card's details, for a page whose drops tab is fetched when opened: the overview
 * needs only when it was, its numbers and who could drop (the "skills de drop usadas" count).
 */
function lightPhase(p: PhaseData) {
  return {
    ...p,
    attack: p.attack && {
      ...omit(p.attack, HEAVY_ATTACK),
      players: p.attack.players.map((r) => ({
        name: r.name,
        castMs: r.castMs,
        status: r.status,
        distance: r.distance ?? null,
        reach: r.reach ? { total: r.reach.total } : null,
      })),
    },
    defense: p.defense && omit(p.defense, HEAVY_DEFENSE),
  }
}

/** The details lightPhase left out, by phase id (the page script merges them in when the tab arrives). */
function heavyPhases(b: BattleSummary, bi: number): Record<string, unknown> {
  return Object.fromEntries(
    phasesOf(b).map((p, pi) => {
      const d = phaseData(b, bi, p, pi)
      return [d.id, { attack: d.attack && pick(d.attack, HEAVY_ATTACK), defense: d.defense && pick(d.defense, HEAVY_DEFENSE) }]
    }),
  )
}

/** One tab's content of a report rendered with panelsUrl (what its page fetches when the tab opens). */
export function renderReportPanel(report: BattleReport, bi: number, which: 'phases' | 'events'): string | null {
  const b = report.battles.filter((x) => x.engagements.length > 0)[bi]
  if (!b) return null
  spellNames = report.spellNames ?? {}
  side = report.perspective && report.perspective.sides.length > 1 ? report.perspective : null
  return which === 'phases'
    ? `${phasesPanel(b, bi)}
    <script type="application/json" data-phase-data>${json(heavyPhases(b, bi))}</script>`
    : eventsPanel(b, bi)
}

/** How much a player was in the fight: damage dealt and taken against the other side, and healing. */
const involvement = (m: PlayerReport['metrics']) => m.damageToPlayers + m.damageFromOpponents + m.healing

/**
 * One side's alliances, each with its guilds and players, the ones most in the fight first (guilds without
 * an alliance last, together): a third party that barely fought never heads the side's name.
 */
function alliancesOf(
  list: PlayerReport[],
): { alliance: string; players: number; weight: number; guilds: { name: string; players: number }[] }[] {
  const groups = new Map<string, { weight: number; guilds: Map<string, number> }>()
  for (const p of list) {
    const alliance = p.alliance || ''
    const guild = p.guild || '(sem guilda)'
    const g = groups.get(alliance) ?? { weight: 0, guilds: new Map<string, number>() }
    g.guilds.set(guild, (g.guilds.get(guild) ?? 0) + 1)
    g.weight += involvement(p.metrics)
    groups.set(alliance, g)
  }
  return [...groups]
    .map(([alliance, g]) => ({
      alliance,
      players: [...g.guilds.values()].reduce((a, b) => a + b, 0),
      weight: g.weight,
      guilds: [...g.guilds].map(([name, players]) => ({ name, players })).sort((a, b) => b.players - a.players),
    }))
    .sort((a, b) => Number(a.alliance === '') - Number(b.alliance === '') || b.weight - a.weight || b.players - a.players)
}

/** An alliance with less than this share of its side's fighting is a third party: not in the side's name. */
const NAME_SHARE = 0.05

/** Guild chips shown per alliance; the rest is counted ("+3"). */
const GUILDS_SHOWN = 4

/** A side of the matchup: its name, its players, and each alliance's biggest guilds (the page redraws it per stretch). */
function team(list: PlayerReport[], label: string, cls: string): string {
  const alliances = alliancesOf(list)
  const total = alliances.reduce((n, a) => n + a.weight, 0)
  // the name: the alliances that fought (a third party passing by stays in the chips), else the guilds
  const named = alliances.filter((a) => a.alliance && (a === alliances[0] || !total || a.weight >= total * NAME_SHARE))
  const title = named.length ? named.map((a) => a.alliance) : (alliances[0]?.guilds ?? []).map((g) => g.name)
  const shown = title.slice(0, 3)
  // a single guild with no alliance is already the name
  const single = alliances.length === 1 && !named.length && (alliances[0]?.guilds.length ?? 0) <= 1
  const groups = alliances
    .map(
      (a) =>
        `<span class="ally">${a.alliance ? `<b>${esc(a.alliance)}</b>` : '<b class="dim">sem aliança</b>'}${a.guilds
          .slice(0, GUILDS_SHOWN)
          .map((g) => `<span class="guild-chip">${esc(g.name)}<span class="guild-n">${g.players}</span></span>`)
          .join('')}${a.guilds.length > GUILDS_SHOWN ? `<span class="guild-more">+${a.guilds.length - GUILDS_SHOWN}</span>` : ''}</span>`,
    )
    .join('')
  return `<div class="team ${cls}">
    <span class="team-label"><i class="side-dot"></i>${esc(label)} · ${count(list.length, 'jogador', 'jogadores')}</span>
    <div class="team-name">${shown.map(esc).join('<i>·</i>')}${title.length > shown.length ? `<small>+${title.length - shown.length}</small>` : ''}</div>
    ${single || !list.length ? '' : `<div class="team-guilds">${groups}</div>`}
  </div>`
}

/** Where and when: the map's name, the day, the clock and the length. */
function whereWhen(b: BattleSummary): { zone: string; when: string } {
  return {
    zone: b.clusterName ? esc(b.clusterName) : `Mapa ${esc(b.cluster ?? '?')}`,
    when: `${date(b.start)} · ${clock(b.start)}–${clock(b.end)} · ${duration(b.durationSeconds)}`,
  }
}

/**
 * Who fought whom, where and when, the score between them and the key numbers (the page draws the
 * numbers for the stretch shown). Scrolled past, it folds into the slim bar of fightMini.
 */
function fightHead(b: BattleSummary, bi: number): string {
  const ours = b.players.filter((p) => p.friendly)
  const theirs = b.players.filter((p) => !p.friendly)
  const { zone, when } = whereWhen(b)
  return `<header class="fight-head">
    <div class="matchup-band">
      <div class="fh-top">
        <p class="fh-meta"><b>${zone}</b><span class="has-tip" data-tip="Horário do PC de quem gravou: do começo ao fim do que as gravações juntaram desta luta.">${when}</span></p>
        ${b.style ? '<div class="mode-bar" data-mode-bar hidden></div>' : ''}
      </div>
      <div class="matchup" data-view="matchup">
        ${team(ours, side ? side.label : 'Nós', 'team-ours')}
        <div class="fh-score"></div>
        ${team(theirs, side ? 'Adversários' : 'Eles', 'team-theirs')}
      </div>
      <div class="kpis" data-view="kpis" data-battle="${bi}"></div>
    </div>
  </header>`
}

/** The header folded: a slim bar that stays at the top while the battle scrolls (shown by the page script). */
function fightMini(b: BattleSummary): string {
  const { zone } = whereWhen(b)
  return `<div class="fight-mini-wrap"><div class="fight-mini" aria-hidden="true">
    <div class="fm-match" data-view="mini"></div>
    <span class="fm-where">${zone} · ${duration(b.durationSeconds)}</span>
    <button type="button" class="fm-top" data-mini-top tabindex="-1" title="Voltar ao topo da batalha">↑</button>
  </div></div>`
}

interface Tally {
  /** Execution errors (late, did not use, off target…). */
  errors: string[]
  /** Worth knowing, not a fault: skill on cooldown, knocked down, out of view. */
  notes: string[]
}

/** Problems of each player across the fight: one incident per player per phase (the worst), not one per flag. */
function playerTally(phases: PhaseReport[]): Map<string, Tally> {
  const tally = new Map<string, Tally>()
  const get = (name: string) => {
    const t = tally.get(name) ?? { errors: [], notes: [] }
    tally.set(name, t)
    return t
  }
  for (const p of phases) {
    for (const r of p.attack?.players ?? []) {
      const severity = attackSeverity(r)
      const label = attackStatusOf(r.status).label
      if (severity >= ERROR_SEVERITY) get(r.name).errors.push(label)
      else if (severity > 0) get(r.name).notes.push(label)
    }
    for (const r of p.defense?.players ?? []) {
      const severity = statusOf(r.status).severity
      const label = `Defesa: ${defenseStatusOf(r.status).label.toLowerCase()}`
      if (severity >= ERROR_SEVERITY) get(r.name).errors.push(label)
      else if (severity > 0) get(r.name).notes.push(label)
    }
  }
  return tally
}

/** Phase markers above the rhythm chart; markers that would overlap go to the next row. */
/** How a phase shows on the fight chart: color, short text, and the facts of its tooltip. */
function stripOf(p: PhaseReport): { tone: Tone; short: string; facts: string[] } {
  if (p.attack) {
    const a = p.attack
    const fu = a.followUp
    return {
      tone: fu.kills ? 'good' : 'neutral',
      short: fu.kills ? `+${fu.kills}` : '',
      facts: [
        `${a.enemiesHit} inimigos atingidos`,
        fu.kills || fu.knockdowns
          ? `${[fu.knockdowns ? count(fu.knockdowns, 'derrubado', 'derrubados') : '', fu.kills ? count(fu.kills, 'abate', 'abates') : '']
              .filter(Boolean)
              .join(' · ')} em 5 s`
          : 'ninguém caiu em 5 s',
      ].filter(Boolean),
    }
  }
  const d = p.defense
  const dead = d?.survival.filter((s) => s.died).map((s) => s.name) ?? []
  return {
    // an engage that barely touched us (little damage, nobody dead) is grey: it is not a fight to study
    tone: dead.length ? 'bad' : (d?.damageTaken ?? 0) < LOW_IMPACT_DAMAGE ? 'neutral' : 'warn',
    short: dead.length ? `${dead.length}†` : '',
    facts: d
      ? [
          `${new Set(d.enemies.map((e) => e.name)).size} inimigos no engage`,
          `${d.damageTaken.toLocaleString('pt-BR')} de dano em ${d.ourPlayersHit} aliados`,
          dead.length ? `mortos: ${dead.join(', ')}` : 'ninguém morreu',
        ]
      : [],
  }
}

// --- phases --------------------------------------------------------------------------------

const KIND_TIPS: Record<string, string> = {
  attack: 'Ataque: nosso drop, sem um drop deles logo antes.',
  counter: 'Contra-drop: nosso drop logo depois de um drop deles, respondendo.',
  trade: 'Troca: nós e eles dropamos quase no mesmo instante.',
  defense: 'Defesa: eles dropam em nós.',
}

function renderPhase(p: PhaseReport, id: string, index: number, players: Map<string, PlayerReport>, startSec: number): string {
  const kind = KIND[p.kind] ?? { label: p.kind, plural: p.kind, icon: '' }
  const facts: string[] = []
  if (p.attack) {
    facts.push(`acertamos ${p.attack.enemiesHit}`)
    const fu = p.attack.followUp
    if (fu.kills) facts.push(`<span class="t-good">${count(fu.kills, 'abate', 'abates')}</span>`)
  }
  // Roles set in the session are only hints: the report never says whose signal confirmed a phase.
  const confidence =
    p.confidence === 'confirmed' ? '<span class="conf conf-call" title="Um sinal da sessão coincidiu com a rajada">Confirmado</span>' : ''
  if (p.defense) {
    const dead = p.defense.survival.filter((x) => x.died).length
    const enemies = new Set(p.defense.enemies.map((e) => e.name)).size
    facts.push(`${count(enemies, 'inimigo acertou', 'inimigos acertaram')} ${count(p.defense.ourPlayersHit, 'aliado', 'aliados')}`)
    if (dead) facts.push(`<span class="t-bad"><b>${count(dead, 'morto', 'mortos')}</b></span>`)
    else if (p.defense.damageTaken < LOW_IMPACT_DAMAGE) facts.push('<span class="dim">sem impacto</span>')
  }

  const names = [
    ...new Set([...(p.attack?.players ?? []), ...(p.defense?.players ?? []), ...(p.defense?.survival ?? [])].map((r) => searchKey(r.name))),
  ]
  return `<details class="phase kind-${p.kind} reveal" id="${id}" data-kind="${p.kind}" data-start="${startSec.toFixed(1)}" data-end="${(startSec + p.durationMs / 1000).toFixed(1)}"${p.defense?.survival.some((x) => x.died) ? ' data-deaths="1"' : ''} data-players="${esc(names.join('|'))}">
  <summary>
    <span class="phase-index">${String(index).padStart(2, '0')}</span>
    <span class="kind-tag kind-${p.kind}" data-tip="${esc(KIND_TIPS[p.kind] ?? '')}">${icon(kind.icon)}${esc(kind.label)}${p.wave && p.wave > 1 ? `<span class="wave" title="Re-drop: ${p.wave}ª onda logo depois da anterior">${p.wave}ª onda</span>` : ''}</span>
    <span class="phase-time">${clock(p.at)}${confidence}</span>
    <span class="phase-facts">${facts.join('<span class="dot-sep"></span>')}</span>
    <span class="ring-spacer"></span>
    <span class="chev" aria-hidden="true"></span>
  </summary>
  <div class="phase-body">
    ${p.attack && p.defense ? '<h3 class="phase-part">Nosso drop</h3>' : ''}
    ${p.attack?.otherGroup ? '<p class="hint">Drop de outro grupo do nosso lado (outra guilda, outro caller): aparece aqui, mas ninguém é julgado nele.</p>' : ''}
    ${p.attack ? renderAttack(p.attack, id, players) : ''}
    ${p.attack && p.defense ? '<h3 class="phase-part">Engage inimigo</h3>' : ''}
    ${p.defense ? renderDefense(p.defense, id, players) : ''}
  </div>
</details>`
}

function renderAttack(a: AttackReport, id: string, players: Map<string, PlayerReport>): string {
  const order = a.roleOrder.actual.map((g, i) => `<span class="order-step"><i>${i + 1}</i>${esc(g.label)}</span>`).join('')
  const fu = a.followUp
  const uses = a.sequence ?? []
  const lanes = new Set(uses.map((x) => x.name)).size
  const picks = [...uses.map((x) => x.name), ...(a.setup ?? []).map((x) => x.name)]
  const setupOnly = new Set((a.setup ?? []).map((x) => x.name).filter((n) => !uses.some((u) => u.name === n))).size
  return `<div class="phase-summary">
    ${fact('Funções, na ordem em que caíram', `<span class="ps-order">${order || '—'}</span>`, '', true, 'A ordem em que cada função da comp acertou o drop, pela primeira skill de cada uma. Compare com a ordem planejada da comp.')}
    ${fact('Inimigos atingidos', String(a.enemiesHit), '', false, 'Inimigos diferentes acertados pelas skills de drop, contados uma vez cada.')}
    ${fact('Dano', dmg(a.damage), a.spread80 != null ? `80% das miras em ${a.spread80.toFixed(1)} m` : '', false, 'Dano das skills de drop nos inimigos. "80% das miras em X m": o raio em volta do centro do drop onde caíram 80% das nossas skills; quanto menor, mais junto o drop.')}
    ${setupFact(a)}
    ${fact('Em 5 s', fu.kills || fu.knockdowns ? [fu.kills ? count(fu.kills, 'abate', 'abates') : '', fu.knockdowns ? count(fu.knockdowns, 'derrubado', 'derrubados') : ''].filter(Boolean).join(' · ') : '<span class="dim">ninguém caiu</span>', '', false, 'Inimigos que caíram (derrubados ou mortos) nos 5 s depois do drop: o que o drop converteu.')}
    ${enemyDefenseFact(a)}
  </div>
  <div class="viz">
    <figure class="panel-inset"><figcaption>O drop, skill a skill ${playerPick(id, picks)} ${legend(
      [
        ['<span class="legend-icon"></span>', 'skill de drop (E) de um jogador, maior, no momento em que caiu (nº = ordem no drop)'],
        [
          '<span class="legend-icon small"></span>',
          'as outras skills que ele usou em volta do drop (Q, W, armadura, capacete, bota, poção), com a tecla',
        ],
        ['<span class="legend-icon setup"></span>', 'setup: CC ou purge que ele pôs nos inimigos (colorido, com o efeito embaixo)'],
        ['<span class="legend-icon faded"></span>', 'não acertou ninguém (ou acertou fora da visão de quem gravava)'],
        ['◇┄', 'cast: de quando ele começou até a skill cair'],
        ['<span class="t-good">■</span>', 'defesa inimiga queimada antes do drop'],
        ['<span class="t-bad">■</span>', 'defesa inimiga ativa quando o drop caiu'],
        ['<span class="t-good">✕</span>', 'inimigo que caiu depois do drop'],
        MAP_KEY,
      ],
      '0 = primeira skill do drop. Uma linha por jogador, na ordem em que usou. Nomes apagados: fora da comp. Roda do mouse = zoom no tempo.',
    )}</figcaption>
      <div class="chart-scroll"><div class="chart chart-timeline" data-chart="timeline" data-phase="${id}" style="--lanes:${lanes + setupOnly + 1}" role="img" aria-label="O drop, skill a skill"></div></div></figure>
    <figure class="panel-inset"><figcaption>Miras e inimigos ${playerPick(id, picks)} ${legend(
      [
        [
          '<span class="legend-num">1</span>',
          'nossa skill (nº = ordem no drop), na cor da função: no centro do círculo, ou no começo do cone/linha (onde o jogador estava)',
        ],
        [
          '<span class="legend-area"></span>',
          'área da skill como o jogo desenha (círculo, cone ou linha; cone e linha saem de quem usou) · tracejada = não acertou ninguém',
        ],
        [
          '<span class="t-accent">✦</span>',
          'centro do drop: onde as áreas das nossas skills se concentraram (o ponto do meio de todas) · círculo vermelho tracejado = 6 m',
        ],
        ['▲', 'na borda: mirou mais longe (a distância vem escrita)'],
        ['<span class="t-taken">●</span>', 'inimigo atingido pelo drop'],
        ['<span class="t-taken">○</span>', 'inimigo ali, não atingido'],
        ['<span class="t-good">✕</span>', 'inimigo que caiu depois do drop'],
      ],
      'Inimigos onde estavam quando o drop caiu (os apagados: posição aproximada). Roda do mouse = zoom · arraste = mover · ⤢ = tela cheia.',
    )}</figcaption>
      <div class="chart chart-radar" data-chart="radar" data-phase="${id}" role="img" aria-label="Mapa das miras"></div></figure>
  </div>
  ${attackTables(a, players)}`
}

/** Why a player did not drop, as one verdict: could they have, or not (cooldown, too far, unseen…)? */
function dropVerdict(r: AttackRow): { label: string; tone: Tone; order: number } {
  if (r.status === 'notUsed')
    return r.distance != null && r.reach != null && r.distance <= r.reach.total
      ? { label: 'Dava para dropar', tone: 'bad', order: 0 }
      : { label: 'Não usou (posição não vista)', tone: 'warn', order: 1 }
  if (r.status === 'far') return { label: 'Longe demais', tone: 'neutral', order: 2 }
  if (r.status === 'cooldown' || r.status === 'maybeCooldown') return { label: statusOf(r.status).label, tone: 'neutral', order: 3 }
  return { label: statusOf(r.status).label, tone: 'neutral', order: 4 }
}

const COOLDOWN_STATE: Record<string, string> = { ready: 'pronta', cooldown: 'em recarga', maybe: 'talvez', unknown: '?' }

/** How far a player could have come: "skill 15 m + área 5 m + 17 m a pé em 3 s + Botas 7 m". */
function reachText(r: NonNullable<AttackRow['reach']>): string {
  const parts = [`skill ${r.skill} m`]
  if (r.area) parts.push(`área ${r.area} m`)
  parts.push(`${r.walk} m a pé em ${Math.round(r.seconds)} s`)
  if (r.bootsSpell)
    parts.push(
      r.boots
        ? `${spellName(r.bootsSpell)} ${r.boots} m`
        : `${spellName(r.bootsSpell)} ${r.bootsState === 'cooldown' ? 'em recarga' : '0 m'}`,
    )
  return parts.join(' + ')
}

/** Meters from a point to the drop's center, as a cell. */
const distFrom = (p: [number, number] | null, center: [number, number] | null) =>
  p && center ? `${Math.hypot(p[0] - center[0], p[1] - center[1]).toFixed(1)} m` : '—'

/** Our side of the drop: every skill in the order it landed, and who did not drop and why. */
function attackTables(a: AttackReport, players: Map<string, PlayerReport>): string {
  const sequence = a.sequence ?? []
  const absent = a.players.filter((r) => r.castMs == null && r.status !== 'anchor')
  const setup = a.setup ?? []
  const setupOf = (name: string) => setup.filter((x) => x.name === name)
  if (!sequence.length && !absent.length) return ''
  const ref = Math.min(...sequence.map((e) => e.effectMs ?? e.castMs))
  const row = new Map(a.players.map((r) => [r.name, r]))
  const seqRows = sequence
    .map((e, i) => {
      const r = row.get(e.name)
      const boost = r?.boosts.length
        ? ` <span class="boost" title="Acelerou a recarga desde o drop anterior: ${esc(boostText(r.boosts))}">↻</span>`
        : ''
      const victims = e.victims?.length ? ` title="${esc(e.victims.join(', '))}"` : ''
      return `<tr${rowAttrs(e.name)}${e.role ? '' : ' class="outside"'}><td class="num dim">${i + 1}</td><td class="num mono">${signed((e.effectMs ?? e.castMs) - ref)}</td>
        <td>${whoCell(e.name, null, players, 18)}${boost}</td><td>${skillCell(e.name, e.spell, players, 18)}</td>
        <td class="dim">${e.roleLabel ? esc(e.roleLabel) : 'fora da comp'}</td>
        <td class="num"${victims}>${e.effectMs == null && !e.enemies ? '<span class="dim">errou</span>' : e.enemies || '—'}</td><td class="num">${dmg(e.damage)}</td>
        <td class="num">${distFrom(e.at ?? e.aim ?? null, a.reference)}</td></tr>`
    })
    .join('')
  const absentRows = absent
    .map((r) => ({ r, v: dropVerdict(r) }))
    .sort((x, y) => x.v.order - y.v.order)
    .map(({ r, v }) => {
      const reach = r.reach ? `<span title="${esc(reachText(r.reach))}">≈ ${r.reach.total.toFixed(1)} m</span>` : '—'
      return `<tr${rowAttrs(r.name)}><td>${whoCell(r.name, null, players, 18)}</td><td class="dim">${esc(r.roleLabel)}</td>
        <td>${r.cooldown ? (COOLDOWN_STATE[r.cooldown.state] ?? '?') : '—'}</td>
        <td class="num">${r.distance == null ? '<span class="dim">não vista</span>' : `${r.distance.toFixed(1)} m`}</td><td class="num">${reach}</td>
        <td><span class="badge tone-${v.tone}" title="${esc(r.issues.join(' · '))}">${esc(v.label)}</span>${
          setupOf(r.name).length
            ? `<div class="sub">fez setup: ${setupOf(r.name)
                .map((x) => `${esc(spellName(x.spell))} (${esc(effectLabel(x.effect))})`)
                .join(', ')}</div>`
            : ''
        }</td></tr>`
    })
    .join('')
  const setupRows = setup
    .map(
      (
        x,
      ) => `<tr${rowAttrs(x.name)}><td class="num mono">${signed(x.castMs - ref)}</td><td>${whoCell(x.name, null, players, 18)}</td><td>${skillCell(x.name, x.spell, players, 18)}</td>
        <td>${esc(effectLabel(x.effect))}</td><td class="num" title="${esc(x.enemies.join(', '))}">${x.enemies.length}</td><td class="dim">${x.role ? esc(x.role) : 'fora da comp'}</td></tr>`,
    )
    .join('')
  return `<div class="attack-tables">
    <figure class="panel-inset"><figcaption>Ordem em que as skills caíram <span class="hint">momento a partir da primeira skill do drop · inimigos: passe o mouse para ver quem · dist. = do meio da área da skill ao centro do drop · aliados fora da comp esmaecidos</span></figcaption>
      <div class="table-scroll"><table class="grid-table compact sequence">
        <thead><tr><th class="num">#</th><th class="num">Momento</th><th>Jogador</th><th>Skill</th><th>Função</th><th class="num">Inimigos</th><th class="num">Dano</th><th class="num">Dist.</th></tr></thead>
        <tbody>${seqRows}</tbody></table>${FILTER_EMPTY}</div></figure>
    ${
      setupRows
        ? `<figure class="panel-inset"><figcaption>Setup do drop <span class="hint">CC e purge nos inimigos de 3 s antes do drop até 2 s depois dele, com skills que não são a de drop (o stun, o silêncio, o puxão, os buffs tirados) · inimigos: passe o mouse para ver quem</span></figcaption>
      <div class="table-scroll"><table class="grid-table compact sequence">
        <thead><tr><th class="num">Momento</th><th>Jogador</th><th>Skill</th><th>Efeito</th><th class="num">Inimigos</th><th>Função</th></tr></thead>
        <tbody>${setupRows}</tbody></table>${FILTER_EMPTY}</div></figure>`
        : ''
    }
    ${
      absentRows
        ? `<figure class="panel-inset"><figcaption>Quem não dropou <span class="hint">distância de onde estava quando o drop abriu · alcance = skill + área + a pé + bota (se pronta); passe o mouse para ver a conta</span></figcaption>
      <div class="table-scroll"><table class="grid-table compact sequence">
        <thead><tr><th>Jogador</th><th>Função</th><th>Skill</th><th class="num">Distância</th><th class="num">Alcance</th><th>Veredito</th></tr></thead>
        <tbody>${absentRows}</tbody></table>${FILTER_EMPTY}</div></figure>`
        : ''
    }
  </div>`
}

const effectLabel = (e: string) => EFFECT_LABELS[e] ?? e

/** The drop's setup in one fact: how many players put CC or purges on how many enemies. */
function setupFact(a: AttackReport): string {
  const setup = a.setup ?? []
  const info =
    'CC (stun, silêncio, puxão…) e purge nos inimigos de 3 s antes do drop até 2 s depois, com skills que não são a de drop: o que segura os inimigos no lugar para o drop pegar.'
  if (!setup.length) return fact('Setup', '<span class="dim">nenhum CC fora do drop</span>', '', false, info)
  const players = new Set(setup.map((x) => x.name)).size
  const enemies = new Set(setup.flatMap((x) => x.enemies)).size
  const kinds = [...new Set(setup.map((x) => effectLabel(x.effect)))].join(', ')
  return fact('Setup', `${count(players, 'jogador', 'jogadores')}`, `${kinds} em ${count(enemies, 'inimigo', 'inimigos')}`, false, info)
}

/** The enemy's defensive answers around our drop: burned before it (bait worked) or up when it landed. */
function enemyDefenseFact(a: AttackReport): string {
  const burned = a.enemyDefenses.filter((d) => d.timing === 'burned')
  const active = a.enemyDefenses.filter((d) => d.timing === 'active')
  const list = (xs: AttackReport['enemyDefenses']) => xs.map((d) => `${d.label} · ${d.name} ${signed(d.offsetMs)}`).join('\n')
  const info =
    'Defesas inimigas (escudos, imunidades, cleanses de área) em volta do nosso drop. Queimada antes: usada antes de o drop cair, ou seja, a isca funcionou. Ativa no drop: estava de pé quando o drop caiu e segurou parte dele.'
  if (!a.enemyDefenses.length) return fact('Defesas inimigas', '<span class="dim">nenhuma vista</span>', '', false, info)
  return fact(
    'Defesas inimigas',
    [
      burned.length
        ? `<span class="t-good" title="${esc(list(burned))}">${burned.length} queimada${burned.length > 1 ? 's' : ''} antes</span>`
        : '',
      active.length
        ? `<span class="t-bad" title="${esc(list(active))}">${active.length} ativa${active.length > 1 ? 's' : ''} no drop</span>`
        : '',
    ]
      .filter(Boolean)
      .join('<br>'),
    'passe o mouse para ver quais',
    false,
    info,
  )
}

/** The engage ally by ally (client.ts defense()): lanes = enemies + each ally hit + defenders not hit. */
function defenseChart(d: DefenseReport, id: string): string {
  const hit = d.survival.filter((s) => s.hit || s.fall)
  const lanes = 1 + hit.length + d.players.filter((p) => !hit.some((s) => s.name === p.name)).length
  // everyone on the chart: hit, defenders, and whoever helped them
  const names = [
    ...new Set([
      ...hit.map((s) => s.name),
      ...d.players.map((p) => p.name),
      ...hit.flatMap((s) => (s.helpTimeline ?? []).map((x) => x.name)),
    ]),
  ].sort((a, b) => a.localeCompare(b, 'pt-BR'))
  return `<figure class="panel-inset"><figcaption>O engage, aliado a aliado ${playerPick(id, names)} ${legend(
    [
      ['<span class="t-taken">▲</span>', 'skill inimiga (nº = ordem, como na tabela e no mapa); na linha de um aliado: o acertou'],
      ['<span class="t-good">■</span>', 'o que o aliado usou em si (poção, armadura, capacete, botas)'],
      [
        '<span class="t-help">●</span>',
        'ajuda que chegou de outro aliado (cura, escudo, cleanse…); passe o mouse: se a skill dele já estava pronta e quanto demorou',
      ],
      [
        '<span class="legend-slow"></span>',
        'ajuda que podia ter vindo antes: a skill estava pronta, o aliado já tinha sido atingido e quem ajudou estava no alcance, e chegou 1.5 s+ depois',
      ],
      ['◆', 'reação da função defensiva'],
      ['<span class="t-bad">✕</span>', 'aliado caiu (vermelho = morreu, amarelo = derrubado)'],
    ],
    '0 = início do engage. Uma linha por aliado atingido, na ordem em que foi acertado. Nome em vermelho = morreu.',
  )}</figcaption>
    <div class="chart-scroll"><div class="chart chart-defense" data-chart="defense" data-phase="${id}" style="--lanes:${lanes}" role="img" aria-label="O engage inimigo, aliado a aliado"></div></div></figure>`
}

/**
 * A chart's legend: a small "Legenda" chip that opens a popover on hover/focus (the legends stay
 * out of the way until asked for). Items are [symbol html, text]; `note` explains how to read it.
 */
/**
 * A chart's layers, shown or hidden from inside its legend (client.ts: layer checkboxes, per phase).
 * The names are the chart's series names.
 */
type Layer = [name: string, shownByDefault: boolean]

function legend(items: [string, string][], note = '', layers: { phase: string; list: Layer[] } | null = null): string {
  const toggles = layers
    ? `<span class="legend-layers"><span class="legend-note">Camadas</span>${layers.list
        .map(
          ([name, on]) =>
            `<label class="legend-toggle"><input type="checkbox" data-layer="${esc(name)}" data-layer-phase="${esc(layers.phase)}"${on ? ' checked' : ''}> ${esc(name)}</label>`,
        )
        .join('')}</span>`
    : ''
  return `<span class="legend" tabindex="0"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20Zm0 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm-1 6h2v7h-2Zm0-3h2v2h-2Z"/></svg>Legenda<span class="legend-pop" role="tooltip">${
    note ? `<span class="legend-note">${note}</span>` : ''
  }<span class="legend-list">${items.map(([sym, text]) => `<span class="legend-item"><span class="legend-sym">${sym}</span><span>${text}</span></span>`).join('')}</span>${toggles}</span></span>`
}

/**
 * The player select of a phase's charts: picking someone in one chart shows only them in every chart
 * of that phase (client.ts laneFilter, synced by phase id).
 */
function playerPick(id: string, names: string[]): string {
  const sorted = [...new Set(names)].sort((a, b) => a.localeCompare(b, 'pt-BR'))
  return `<select class="lane-filter" data-lane-filter="${id}" aria-label="Mostrar só um jogador"><option value="">Todos os jogadores</option>${sorted
    .map((n) => `<option value="${esc(n)}">${esc(n)}</option>`)
    .join('')}</select>`
}

/** The zone's map under both maps (game-data scripts/minimaps.py colors). */
const MAP_KEY: [string, string] = [
  '<span class="legend-map"></span>',
  'mapa do jogo, na posição real, nas cores do minimapa: chão claro na cor do bioma (mais claro = mais alto), pedras e penhascos escuros, <span style="color:#5b9be0">água</span>, <span style="color:#e3aa8c">estrada</span>, construções em cinza; o escuro em volta fica fora da zona · role para afastar e ver onde no mapa foi a luta',
]

/** The layers of 'Onde aconteceu' (series names in client.ts enemyMap) and whether each starts shown. */
const ENEMY_MAP_LAYERS: Layer[] = [
  ['Mapa', true],
  ['Área das skills', true],
  ['Acertos (skill → aliado)', true],
  ['Puxões', false],
  ['Inimigos', true],
  ['Skills inimigas (ordem)', true],
  ['Mortos e derrubados', true],
  ['Atingidos que sobreviveram', true],
  ['Outros aliados', false],
]

/** One labeled fact of a card's summary. */
/** An "i" with the rules behind a number, shown in the page's hover box. */
function tip(text: string): string {
  return `<span class="tip" tabindex="0" role="note" aria-label="${esc(text)}" data-tip="${esc(text)}">i</span>`
}

const fact = (label: string, value: string, sub = '', wide = false, info = '') =>
  `<div class="ps${wide ? ' ps-wide' : ''}"><span class="ps-label">${label}${info ? tip(info) : ''}</span><span class="ps-value">${value}</span>${sub ? `<span class="ps-sub">${sub}</span>` : ''}</div>`

/** The top of a defense: who came, what it cost, and how many of each defensive role reacted. */
function defenseSummary(d: DefenseReport): string {
  const guilds = [...new Set(d.enemies.map((e) => e.guild).filter(Boolean))]
  const dead = d.survival.filter((x) => x.died).length
  const roles = d.groups
    .map((g) => {
      const mine = d.players.filter((p) => p.role === g.role)
      const used = mine.filter((p) => p.offsetMs != null).length
      return { label: g.label, used, of: mine.length }
    })
    .filter((r) => r.of > 0)
    .map((r) => {
      const tone = r.used === r.of ? 'good' : r.used ? 'warn' : 'bad'
      return `<li><span class="ps-dot tone-${tone}"></span>${esc(r.label)}<b>${r.used} de ${r.of}</b></li>`
    })
    .join('')
  return `<div class="phase-summary">
    ${fact('Quem atacou', guilds.length ? guilds.map(esc).join('<br>') : '?')}
    ${fact('Dano recebido', d.damageTaken.toLocaleString('pt-BR'), '', false, 'Dano que o engage causou nos nossos jogadores, do começo dele até alguns segundos depois. Abaixo de 1.000 a fase aparece como "sem impacto".')}
    ${fact('Aliados atingidos', String(d.ourPlayersHit), dead ? `<span class="t-bad">${count(dead, 'morto', 'mortos')}</span>` : 'ninguém morreu', false, 'Aliados diferentes acertados pelas skills do engage.')}
    ${roles ? fact('Reagiram (função defensiva)', `<ul class="ps-roles">${roles}</ul>`, '', true, 'Para cada função defensiva da comp (quem abre a proteção, quem limpa…), quantos dos jogadores dela usaram a skill de defesa a tempo neste engage.') : ''}
  </div>`
}

function renderDefense(d: DefenseReport, id: string, players: Map<string, PlayerReport>): string {
  const summary = defenseSummary(d)
  const rows = bySeverity(d.players, defenseSeverity)
    .map((r) => {
      const s = defenseStatusOf(r.status)
      return `<tr${rowAttrs(r.name)}><td><span class="swatch" style="--c:${esc(safeColor(r.color))}"></span><b>${esc(r.name)}</b><div class="sub">${esc(spellName(r.spell))}</div></td><td class="dim">${esc(r.roleLabel)}</td>
        <td class="num mono">${r.offsetMs == null ? '—' : signed(r.offsetMs)}</td><td><span class="badge tone-${s.tone}">${s.label}</span>${r.issues.length ? `<div class="sub">${r.issues.map(esc).join(' · ')}</div>` : ''}</td></tr>`
    })
    .join('')
  // the front line against the engage, in the same table: who put CC on the enemies opening it, and
  // who could have (a CC skill ready, an engager within reach)
  const stopRows = [
    ...(d.stoppers?.did ?? []).map(
      (
        x,
      ) => `<tr${rowAttrs(x.name)}><td><b>${esc(x.name)}</b><div class="sub">${esc(spellName(x.spell))}</div></td><td class="dim">Estopar o engage</td>
        <td class="num mono">${signed(x.offsetMs)}</td><td><span class="badge tone-good">Estopou</span><div class="sub">CC em ${x.enemies.map(esc).join(', ')}</div></td></tr>`,
    ),
    ...(d.stoppers?.could ?? []).map(
      (
        x,
      ) => `<tr${rowAttrs(x.name)}><td><b>${esc(x.name)}</b><div class="sub">${esc(spellName(x.spell))}</div></td><td class="dim">Estopar o engage</td>
        <td class="num mono">—</td><td><span class="badge tone-warn">Podia estopar</span><div class="sub">skill pronta, a ${x.distance.toFixed(1)} m de quem abriu o engage (alcance ≈ ${x.reach.toFixed(1)} m)</div></td></tr>`,
    ),
  ].join('')
  const table =
    rows || stopRows
      ? `<div class="table-scroll"><table class="grid-table">
    <thead><tr><th>Jogador</th><th>Reação</th><th class="num">Momento</th><th>Status</th></tr></thead>
    <tbody>${rows}${stopRows}</tbody>
  </table>${FILTER_EMPTY}</div>`
      : '<p class="dim">Nenhum jogador com função defensiva da comp estava na luta.</p>'
  return `${summary}
  ${defenseChart(d, id)}
  ${table}
  ${survivalTable(d)}
  ${helpTable(d, players)}
  ${enemyAttackSection(d, id, players)}`
}

/** Who helped hold the engage: healing on the other allies and support skills put on them, when. */
function helpTable(d: DefenseReport, players: Map<string, PlayerReport>): string {
  const help = d.help ?? []
  if (!help.length) return ''
  const rows = help
    .map(
      (h) => `<tr${rowAttrs(h.name)}><td>${whoCell(h.name, null, players, 18)}</td>
        <td class="num">${dmg(h.healing)}</td><td class="num dim">${dmg(h.overheal)}</td>
        <td><span class="skills-inline">${h.support
          .map((x) => `${skillCell(h.name, x.spell, players, 18)} <span class="dim">em ${x.allies} · ${signed(x.offsetMs)}</span>`)
          .join('')}</span></td></tr>`,
    )
    .join('')
  return `<figure class="panel-inset"><figcaption>Quem ajudou a defender <span class="hint">cura e skills de suporte em aliados atingidos durante o engage · momento = primeiro uso, relativo ao engage · defesas que só protegem quem usa (Pureza, Dragão, Clérigo) não entram · quem estopou o engage está na tabela de reações</span></figcaption>
  <div class="table-scroll"><table class="grid-table compact sequence">
    <thead><tr><th>Jogador</th><th class="num">Cura</th><th class="num">Overheal</th><th>Skills em aliados</th></tr></thead>
    <tbody>${rows}</tbody></table>${FILTER_EMPTY}</div></figure>`
}

// --- single events: deaths and kills outside every drop -----------------------------------

/** Seconds before the fall, as "-3.2 s" ("0 s" at the fall). */
const beforeFall = (ms: number) => (Math.abs(ms) < 50 ? '0 s' : `${(ms / 1000).toFixed(1).replace('.', ',')} s`)

const CC_LABEL: Record<string, string> = {
  stun: 'atordoado',
  root: 'enraizado',
  silence: 'silenciado',
  knockback: 'empurrado',
  pull: 'puxado',
  slow: 'lento',
  fear: 'com medo',
  knockdown: 'derrubado',
}

function renderSingle(
  s: SingleFall,
  id: string,
  index: number,
  players: Map<string, PlayerReport>,
  startSec: number,
  phases: PhaseReport[],
  bi: number,
): string {
  // where it happened: a phase (its card has the full analysis) or outside every phase
  const ph = s.phase != null ? phases[s.phase] : undefined
  const ctx = ph
    ? `<button type="button" class="ev-ctx ctx-${ph.kind}" data-open-phase="b${bi}p${s.phase}" data-tip="Aconteceu durante esta fase: o card dela tem a análise completa (quem dropou, quem defendeu, quem caiu). Clique para abrir.">${esc(KIND[ph.kind]?.label ?? ph.kind)} ${String((s.phase as number) + 1).padStart(2, '0')} →</button>`
    : '<span class="ev-ctx ctx-out" data-tip="Fora de qualquer drop ou engage: um pick, alguém pego sozinho, uma troca entre os drops.">fora de drop</span>'
  const verb = s.ours ? (s.type === 'death' ? 'morreu' : 'foi derrubado') : s.type === 'death' ? 'abatido' : 'derrubado'
  const tone = s.ours ? 't-bad' : 't-good'
  const top = s.attackers[0]
  const helped = s.help.reduce((n, x) => n + x.healing, 0)
  const facts = [
    `<span class="${tone}"><b>${esc(s.victim)}</b> ${verb}</span>`,
    s.by ? `por <b>${esc(s.by)}</b>` : '',
    s.attackers.length ? count(s.attackers.length, 'atacante', 'atacantes') : '',
  ].filter(Boolean)
  const attackerRows = s.attackers
    .map(
      (a) => `<tr${rowAttrs(a.name)}><td>${whoCell(a.name, a.guild, players, 20)}</td><td class="num">${dmg(a.damage)}</td>
        <td class="num dim">${s.damage ? `${Math.round((a.damage / s.damage) * 100)}%` : '—'}</td><td class="num dim">${a.hits}</td>
        <td><span class="skills-inline">${a.spells
          .slice(0, 4)
          .map((x) => `${skillCell(a.name, x.spell, players, 18)} <span class="dim">${dmg(x.damage)}</span>`)
          .join('')}</span></td></tr>`,
    )
    .join('')
  const sequenceRows = s.sequence
    .map((l) => {
      const what =
        l.kind === 'damage'
          ? `<span class="t-taken">−${dmg(l.amount)}</span>`
          : l.kind === 'heal'
            ? `<span class="t-good">+${dmg(l.amount)}</span>`
            : `<span class="t-warn">${esc(CC_LABEL[l.cc ?? ''] ?? l.cc ?? 'CC')}</span>`
      return `<tr${rowAttrs(l.name)}><td class="num mono">${beforeFall(l.offsetMs)}</td><td>${whoCell(l.name, null, players, 18)}</td>
        <td>${skillCell(l.name, l.spell, players, 18)}</td><td>${what}${l.count > 1 ? ` <span class="dim">×${l.count}</span>` : ''}</td></tr>`
    })
    .join('')
  const helpRows = s.help
    .map(
      (x) => `<tr${rowAttrs(x.name)}><td>${whoCell(x.name, null, players, 18)}</td><td class="num">${dmg(x.healing)}</td>
        <td><span class="skills-inline">${x.spells.map((y) => skillCell(x.name, y.spell, players, 18)).join('')}</span></td></tr>`,
    )
    .join('')
  const own = s.own.length
    ? `<span class="skills-inline">${s.own
        .map((o) => `${skillCell(s.victim, o.spell, players, 18)} <span class="dim">${beforeFall(o.offsetMs)}</span>`)
        .join('')}</span>`
    : '<span class="dim">nenhuma skill vista nos 15 s antes</span>'
  const summary = `<div class="phase-summary">
    ${fact(s.ours ? 'Quem caiu' : 'Inimigo', whoCell(s.victim, s.victimGuild, players, 22))}
    ${fact(s.ours ? 'Matou' : 'Golpe final', s.by ? whoCell(s.by, s.byGuild, players, 22) : '<span class="dim">não visto</span>')}
    ${fact('Tempo até cair', s.ttkMs != null ? beforeFall(s.ttkMs).replace('-', '') : '—', 'do primeiro golpe visto à queda')}
    ${fact('Dano recebido', dmg(s.damage), top ? `${Math.round((top.damage / Math.max(1, s.damage)) * 100)}% de ${esc(top.name)}` : '')}
    ${fact(
      'Ajuda recebida',
      helped ? `+${dmg(helped)}` : '<span class="dim">nenhuma cura de aliado</span>',
      `${count(s.help.length, 'aliado ajudou', 'aliados ajudaram')}${s.healing > helped ? ` · +${dmg(s.healing - helped)} da própria cura` : ''}`,
    )}
  </div>`
  const names = [...new Set([s.victim, ...(s.by ? [s.by] : []), ...s.attackers.map((a) => a.name), ...s.help.map((h) => h.name)])].map(
    searchKey,
  )
  return `<details class="phase kind-single reveal" id="${id}" data-kind="single" data-ctx="${ph ? ph.kind : 'out'}" data-ours="${s.ours ? 1 : 0}" data-sec="${(startSec + s.offsetMs / 1000).toFixed(1)}" data-start="${(startSec + s.offsetMs / 1000 - 15).toFixed(1)}" data-end="${(startSec + s.offsetMs / 1000).toFixed(1)}" data-players="${esc(names.join('|'))}">
  <summary>
    <span class="phase-index">${String(index).padStart(2, '0')}</span>
    <span class="kind-tag kind-${s.ours ? 'defense' : 'attack'}">${s.ours ? (s.type === 'death' ? 'Morte' : 'Derrubado') : s.type === 'death' ? 'Abate' : 'Derrubada'}</span>
    <span class="phase-time">${clock(s.at)}${ctx}</span>
    <span class="phase-facts">${facts.join('<span class="dot-sep"></span>')}</span>
    <span class="ring-spacer"></span>
    <span class="chev" aria-hidden="true"></span>
  </summary>
  <div class="phase-body">
    ${summary}
    <figure class="panel-inset"><figcaption>Quem deu dano <span class="hint">nos 15 s antes da queda · % = parte do dano que ${s.ours ? 'ele' : 'o inimigo'} recebeu</span></figcaption>
      ${
        attackerRows
          ? `<div class="table-scroll"><table class="grid-table compact sequence"><thead><tr><th>Jogador</th><th class="num">Dano</th><th class="num">%</th><th class="num">Golpes</th><th>Skills</th></tr></thead><tbody>${attackerRows}</tbody></table>${FILTER_EMPTY}</div>`
          : '<p class="dim">Nenhum dano visto (fora da visão de quem gravava).</p>'
      }</figure>
    <figure class="panel-inset"><figcaption>O que aconteceu, em ordem <span class="hint">tempo até a queda · dano, cura e CC que ${s.ours ? 'ele' : 'o inimigo'} recebeu (golpes seguidos da mesma skill juntos)</span></figcaption>
      ${
        sequenceRows
          ? `<div class="table-scroll"><table class="grid-table compact sequence"><thead><tr><th class="num">Momento</th><th>Quem</th><th>Skill</th><th>Efeito</th></tr></thead><tbody>${sequenceRows}</tbody></table>${FILTER_EMPTY}</div>`
          : '<p class="dim">Nada visto antes da queda.</p>'
      }</figure>
    <div class="attack-tables">
      <figure class="panel-inset"><figcaption>Ajuda recebida <span class="hint">curas e skills de aliados nele</span></figcaption>
        ${
          helpRows
            ? `<div class="table-scroll"><table class="grid-table compact sequence"><thead><tr><th>Aliado</th><th class="num">Cura</th><th>Skills</th></tr></thead><tbody>${helpRows}</tbody></table>${FILTER_EMPTY}</div>`
            : '<p class="dim">Ninguém ajudou (ou fora da visão de quem gravava).</p>'
        }</figure>
      <figure class="panel-inset"><figcaption>O que ${s.ours ? 'ele' : 'o inimigo'} usou <span class="hint">as próprias skills nos 15 s antes</span></figcaption>
        <p>${own}</p></figure>
    </div>
  </div>
</details>`
}

// --- enemy attack ------------------------------------------------------------------------

/** Icons from the game's render service (allowed by the site's CSP). */
const RENDER = 'https://render.albiononline.com/v1/'
const iconImg = (kind: 'item' | 'spell', id: string, size: number) =>
  `<img class="game-icon" src="${RENDER}${kind}/${encodeURIComponent(id)}.png?size=${size * 2}" width="${size}" height="${size}" alt="" loading="lazy">`

/** In-game key of a spell in the player's seen loadout (child spells match their parent). */
function keyOf(player: PlayerReport | undefined, spell: string): string | null {
  for (const [key, base] of Object.entries(player?.loadout ?? {})) if (spell === base || spell.startsWith(`${base}_`)) return key
  return null
}

function whoCell(name: string, guild: string | null, players: Map<string, PlayerReport>, size = 26): string {
  const p = players.get(name)
  return `<span class="who">${p?.weaponId ? iconImg('item', p.weaponId, size) : ''}<span><b>${esc(name)}</b>${guild ? `<span class="sub">${esc(guild)}</span>` : ''}</span></span>`
}

function skillCell(name: string, spell: string, players: Map<string, PlayerReport>, size = 22): string {
  if (!spell) return '—'
  const key = keyOf(players.get(name), spell)
  return `<span class="skill">${iconImg('spell', spell, size)}${key ? `<kbd>${esc(key)}</kbd>` : ''}<span>${esc(spellName(spell))}</span></span>`
}

const dmg = (v: number) => (v ? v.toLocaleString('pt-BR') : '—')

/** The enemy's side of the engage: order their skills landed, who dealt the damage, what killed, where. */
function enemyAttackSection(d: DefenseReport, id: string, players: Map<string, PlayerReport>): string {
  const a = d.enemyAttack
  if (!a || (!a.sequence.length && !a.deaths.length)) return ''
  const sequence = a.sequence
    .map(
      (e, i) => `<tr><td class="num dim">${i + 1}</td><td class="num mono">${signed(e.offsetMs)}</td>
        <td>${whoCell(e.name, null, players, 18)}</td><td>${skillCell(e.name, e.spell, players, 18)}</td>
        <td class="num">${dmg(e.damage)}</td><td class="num">${e.allies || '—'}</td></tr>`,
    )
    .join('')
  const byEnemy = a.byEnemy
    .slice(0, 12)
    .map(
      (e) => `<tr><td>${whoCell(e.name, null, players, 18)}</td><td class="num">${dmg(e.damage)}</td><td class="num">${e.kills || '—'}</td>
        <td><span class="skills-inline">${e.spells.map((s) => `${skillCell(e.name, s.spell, players, 18)} <span class="dim">${dmg(s.damage)}</span>`).join('')}</span></td></tr>`,
    )
    .join('')
  const deaths = a.deaths
    .map(
      (
        x,
      ) => `<li${rowAttrs(x.name)}><div class="death-head">${whoCell(x.name, null, players)}<span class="badge tone-bad">Morreu ${signed(x.offsetMs)}</span>${x.by ? `<span class="dim">por <b>${esc(x.by)}</b></span>` : ''}</div>
        ${
          x.sources.length
            ? `<div class="death-sources">${x.sources.map((s) => `<div class="skill-line">${skillCell(s.name, s.spell, players)} <span class="dim">de ${esc(s.name)} · ${dmg(s.damage)}</span></div>`).join('')}</div>`
            : '<div class="sub">o dano que matou não chegou a nenhum gravador (longe de quem gravava)</div>'
        }</li>`,
    )
    .join('')
  const unseen = a.sequence.filter((e) => !e.damage).length
  return `<details class="enemy-attack"><summary>Ataque inimigo <span class="hint">${a.sequence.length} skills em ordem · ${a.byEnemy.length} inimigos causaram dano · ${a.deaths.length} mortes</span></summary>
  <div class="enemy-attack-grid">
    <figure class="panel-inset"><figcaption>Ordem em que as skills caíram <span class="hint">0 = início do engage${unseen ? ' · dano — = nenhum acerto visto (errou, ou acertou fora da visão de quem gravava)' : ''} · ataques básicos ficam de fora</span></figcaption>
      <div class="table-scroll"><table class="grid-table compact sequence">
        <thead><tr><th class="num">#</th><th class="num">Momento</th><th>Inimigo</th><th>Skill</th><th class="num">Dano</th><th class="num">Aliados</th></tr></thead>
        <tbody>${sequence}</tbody></table></div></figure>
    <figure class="panel-inset"><figcaption>Onde aconteceu ${playerPick(id, [...a.sequence.flatMap((e) => e.victims ?? []), ...a.deaths.map((x) => x.name)])} ${legend(
      [
        [
          '<span class="legend-num enemy">1</span>',
          'skill inimiga (nº = ordem), no centro do círculo ou no começo do cone/linha (onde o inimigo estava); em volta, a área como o jogo desenha',
        ],
        ['<span class="t-bad">✕</span>', 'aliado que morreu, onde morreu'],
        ['<span class="t-good">●</span>', 'aliado atingido que sobreviveu'],
        ['<span class="t-taken">▲</span>', 'inimigo, onde lançou a skill'],
        ['┄', 'skill → aliado que ela acertou'],
        ['<span class="t-warn">→</span>', 'puxão ou empurrão num aliado'],
        MAP_KEY,
      ],
      'Roda do mouse = zoom · arraste = mover · ⤢ = tela cheia.',
      { phase: id, list: ENEMY_MAP_LAYERS },
    )}</figcaption>
      <div class="chart chart-enemy-map" data-chart="enemyMap" data-phase="${id}" role="img" aria-label="Mapa do ataque inimigo"></div></figure>
  </div>
  ${
    byEnemy
      ? `<figure class="panel-inset"><figcaption>Quem causou o dano <span class="hint">dano em aliados visto pelos gravadores</span></figcaption>
    <div class="table-scroll"><table class="grid-table compact sequence">
      <thead><tr><th>Inimigo</th><th class="num">Dano</th><th class="num">Abates</th><th>Skills principais</th></tr></thead>
      <tbody>${byEnemy}</tbody></table></div></figure>`
      : ''
  }
  ${deaths ? `<figure class="panel-inset"><figcaption>O que matou cada aliado <span class="hint">dano recebido nos 6s antes da morte</span></figcaption><ul class="deaths">${deaths}</ul></figure>` : ''}
</details>`
}

const SURVIVAL_COLUMNS: { kind: string; label: string }[] = [
  { kind: 'potion', label: 'Poção' },
  { kind: 'armor', label: 'Armadura' },
  { kind: 'head', label: 'Capacete' },
  { kind: 'shoes', label: 'Botas' },
]

/** Who was hit by the engage and what they used to survive (potion, armor/helmet/boots skills). */
function survivalTable(d: DefenseReport): string {
  const rows = bySeverity(
    d.survival.filter((s) => s.hit || s.actions.length).sort((a, b) => b.damageTaken - a.damageTaken),
    survivalSeverity,
  )
  if (!rows.length) return ''
  const used = rows.filter((s) => s.actions.some((a) => a.kind === 'potion')).length
  const offWindow = new Set(d.players.filter((x) => x.status === 'late' || x.status === 'early').map((x) => x.name))
  // what they used, by name and icon, and when (every use of that kind in the engage)
  const cell = (s: SurvivalRow, kind: string) => {
    const actions = s.actions.filter((a) => a.kind === kind)
    if (!actions.length) return '<td class="dim">—</td>'
    const late = kind !== 'potion' && kind !== 'food' && offWindow.has(s.name)
    return `<td>${actions
      .map(
        (a) =>
          `<span class="used${late ? ' off' : ''}" title="${esc(spellName(a.spell))} · ${signed(a.offsetMs)}${late ? ' · fora da janela da função' : ''}">${iconImg('spell', a.spell, 24)}<span class="dim mono">${signed(a.offsetMs)}</span></span>`,
      )
      .join('')}</td>`
  }
  // reports from before the help data have no column
  const helped = rows.some((s) => s.helpedBy !== undefined)
  const helpCell = (s: SurvivalRow) => {
    const list = s.helpedBy ?? []
    if (!list.length) return s.died ? '<span class="t-bad">ninguém</span>' : '<span class="dim">—</span>'
    return `<span class="help-list">${list
      .slice(0, 3)
      .map(
        (h) =>
          // the skills first and big; who and how much healed, small beside them
          `<span class="helper">${
            h.spells.length
              ? `<span class="help-skills">${h.spells.map((x) => `<span title="${esc(spellName(x))} · ${esc(h.name)}">${iconImg('spell', x, 22)}</span>`).join('')}</span>`
              : ''
          }<span class="helper-text"><span>${esc(h.name)}</span>${h.healing ? `<small title="cura efetiva">${h.healing.toLocaleString('pt-BR')}</small>` : ''}</span></span>`,
      )
      .join('')}${list.length > 3 ? `<span class="dim">+${list.length - 3}</span>` : ''}</span>`
  }
  const outcome = (s: SurvivalRow) =>
    s.died
      ? '<span class="badge tone-bad">Morreu</span>'
      : s.knockedDown
        ? '<span class="badge tone-warn">Derrubado</span>'
        : '<span class="badge tone-good">Sobreviveu</span>'
  return `<figure class="panel-inset survival"><figcaption>Sobrevivência no engage <span class="hint">${count(rows.filter((s) => s.hit).length, 'atingido', 'atingidos')} · ${count(used, 'tomou', 'tomaram')} poção · momento relativo ao engage${
    helped ? ' · ajuda recebida: cura e skills de aliados (nos mortos, nos 6 s antes da morte)' : ''
  }</span></figcaption>
  <div class="table-scroll"><table class="grid-table compact">
    <thead><tr><th>Jogador</th><th class="num">Dano recebido</th>${SURVIVAL_COLUMNS.map((c) => `<th>${c.label}</th>`).join('')}<th>Resultado</th>${
      helped ? '<th>Ajuda recebida</th>' : ''
    }</tr></thead>
    <tbody>${rows
      .map(
        (
          s,
        ) => `<tr${rowAttrs(s.name)}><td><b>${esc(s.name)}</b></td><td class="num">${s.damageTaken ? s.damageTaken.toLocaleString('pt-BR') : '—'}</td>
        ${SURVIVAL_COLUMNS.map((c) => cell(s, c.kind)).join('')}<td>${outcome(s)}</td>${helped ? `<td>${helpCell(s)}</td>` : ''}</tr>`,
      )
      .join('')}</tbody>
  </table>${FILTER_EMPTY}</div></figure>`
}

// --- bits ----------------------------------------------------------------------------------

function sourcesNote(sources: ReportSource[]): string {
  const notes = sources.flatMap((s) => {
    const out: string[] = []
    const anomalies = s.recording ? Object.entries(s.recording.anomalies) : []
    if (anomalies.length) {
      out.push(
        `${esc(s.file)}: eventos rejeitados pela validação (${anomalies.map(([k, v]) => `${k}=${v}`).join(', ')}). Rode <code>pnpm ang validate</code>.`,
      )
    }
    if (!s.segments.some((seg) => seg.meta.recorder))
      out.push(`${esc(s.file)}: a entrada no mapa não foi gravada (comece a gravar antes de entrar).`)
    if (s.rejected) out.push(`${esc(s.file)}: ${s.rejected} eventos rejeitados.`)
    return out
  })
  return notes.length ? `<div class="callout warn">${notes.map((n) => `<p>${n}</p>`).join('')}</div>` : ''
}

function emptyState(report: BattleReport): string {
  return `<section class="empty"><h1>Nenhum combate entre jogadores</h1>
  <p>As gravações cobrem ${report.battles.length} mapa(s), mas em nenhum houve troca de dano entre a guild e outros jogadores. Confira a guilda/aliança em <code>configs/comps</code> e se a gravação começou antes da luta.</p></section>`
}

export { attackStatusOf, STATUS, statusOf } from './labels'

export { type MarkdownOptions, renderReportMarkdown } from './markdown'
