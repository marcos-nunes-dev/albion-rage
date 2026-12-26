// The page itself (top bar, the battle's head, its tabs) and one lazy tab of it (renderReportPanel).

import {
  alliancesOf,
  type BattleReport,
  type BattleSummary,
  FOLLOW_UP_MS,
  fightSpanOf,
  GUILDS_SHOWN,
  NO_GUILD,
  type Perspective,
  type PlayerReport,
  sideNameOf,
  sideNamesOf,
} from '@ang/analysis'
import { logoSvg } from '@ang/brand'
import type { Lang } from '@ang/i18n'
import { CLIENT_JS } from '../client'
import { duration, esc, json } from '../format'
import { inline } from '../markdown'
import { CSS } from '../styles'
import { isLazyTab, type LazyTabId, REPORT_TABS, type ReportTab } from '../tabs'
import { count, hicon, icon, legend, phasesOf, tip } from './cells'
import { type Ctx, prepare, type ReportNames } from './localize'
import { breakdownOf, pageData } from './payload'
import { phasePiece, phasesPanel } from './phase'
import { eventPiece, eventsPanel } from './singles'

const FONTS_URL = 'https://fonts.googleapis.com/css2?family=Inter:wght@400..700&family=JetBrains+Mono:wght@500;700&display=swap'

/** What the report says about each input file (CLI inputs fit it as they are). */
export interface ReportSource {
  file: string
  recording?: { anomalies: Record<string, number> }
  segments: { meta: { recorder: unknown } }[]
  rejected: number
}

/**
 * How a report is rendered. The chart library comes one of two ways: `echartsSource`, the ECharts bundle
 * (echarts/dist/echarts.min.js) inlined so the file works offline (this package does no I/O: the CLI and
 * the site read the file), or `echartsUrl`, loaded from that address (the site: one cached file instead of
 * ~1 MB more in every report page).
 */
export type RenderOptions = RenderOptionsBase &
  ({ echartsSource: string; echartsUrl?: undefined } | { echartsUrl: string; echartsSource?: undefined })

export interface RenderOptionsBase {
  /**
   * The heavy tabs (tabs.ts `lazy`: drops and defenses, events, most of a big fight's page) come empty and
   * are fetched when opened, from `${panelsUrl}?b=<battle>&aba=<tab id>` (renderReportPanel). The CLI's file
   * keeps everything inline.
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
    /** The page's address the reader's place is kept under (…/jogadores/Nome); none: the address stays. */
    base?: string
    title?: string
    /** The battle as a document for an AI (absolute address): the "Perguntar a uma IA" menu. */
    ai?: string
  }
  /** The reader's language (default Portuguese, the source text): @ang/i18n. */
  lang?: Lang
  /** The game's English names, for a report in English (the stored report has the Portuguese ones). */
  names?: ReportNames
  /** A line above the report (the site: a battle analyzed by an older version of the analysis), already in the reader's language. */
  notice?: string
  /** The site's footer under the report, the same as every other page's (the site: lib/site-footer.ts), already in the reader's language. */
  siteFooter?: SiteFooter
}

/** The site's footer: its brand column and its columns of links, texts and a name to copy. */
export interface SiteFooter {
  version: string | null
  note: string
  columns: { title: string; items: SiteFooterItem[] }[]
}

export type SiteFooterItem =
  | { kind: 'link'; href: string; label: string; external?: boolean }
  /** A paragraph; `{ b }` parts in bold. */
  | { kind: 'text'; parts: (string | { b: string })[] }
  /** A name to paste somewhere else (the author's Discord): click to copy. */
  | { kind: 'copy'; text: string; title: string; hint: string; done: string }

const siteFooterItem = (item: SiteFooterItem): string => {
  if (item.kind === 'link')
    return `<a href="${esc(item.href)}"${item.external ? ' target="_blank" rel="noreferrer"' : ''}>${esc(item.label)}</a>`
  if (item.kind === 'text') return `<p>${item.parts.map((p) => (typeof p === 'string' ? esc(p) : `<b>${esc(p.b)}</b>`)).join('')}</p>`
  return `<button type="button" class="copy-text" data-copy-text="${esc(item.text)}" data-copy-done="${esc(item.done)}" title="${esc(item.title)}">${esc(item.text)}<small>${esc(item.hint)}</small></button>`
}

const siteFooter = (f: SiteFooter): string => `<footer class="site-foot">
  <div class="site-foot-inner">
    <div class="site-foot-brand">${logoSvg(18)}${f.version ? `<span class="mono">app v${esc(f.version)}</span>` : ''}<p>${esc(f.note)}</p></div>
    ${f.columns.map((col) => `<div class="site-foot-col"><span>${esc(col.title)}</span>${col.items.map(siteFooterItem).join('')}</div>`).join('')}
  </div>
</footer>`

export function renderReport(original: BattleReport, sources: ReportSource[] = [], options: RenderOptions): string {
  if (options.echartsSource == null && !options.echartsUrl)
    throw new Error('renderReport: pass echartsSource (echarts/dist/echarts.min.js) or echartsUrl')
  const { report, c } = prepare(original, options)
  const { L, lang, side } = c
  // the drops and events tabs, fetched in the reader's language
  const panelsUrl =
    options.panelsUrl && lang === 'en' ? `${options.panelsUrl}${options.panelsUrl.includes('?') ? '&' : '?'}lang=en` : options.panelsUrl
  const fights = report.battles.filter((b) => b.engagements.length > 0)
  const quiet = report.battles.filter((b) => b.engagements.length === 0)
  const data = pageData(c, report, fights, panelsUrl)
  const title = options.share?.title ?? versusTitle(c, report)
  return `<!doctype html>
<html lang="${lang === 'en' ? 'en' : 'pt-BR'}" data-theme="dark"${options.share?.base ? ` data-share-base="${esc(options.share.base)}"` : ''}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Albion Rage</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="${FONTS_URL}" rel="stylesheet">${
    options.share?.ai
      ? `
<link rel="alternate" type="text/markdown" title="${L('Relatório para IA')}" href="${esc(options.share.ai)}">`
      : ''
  }
<style>${CSS}</style>
<script>try{var t=localStorage.getItem('ang-theme');if(t)document.documentElement.dataset.theme=t}catch(e){}</script>
</head>
<body>
<header class="topbar">
  <div class="tb-left">
    ${options.links?.length ? `<a class="tb-logo" href="${esc(options.links[0]?.href ?? '/')}" aria-label="${L('Albion Rage: início')}">${logoSvg(30)}</a>` : `<span class="tb-logo">${logoSvg(30)}</span>`}
    <nav class="tb-crumbs" aria-label="${L('Caminho')}">
      ${options.links?.length ? options.links.map((l) => `<a href="${esc(l.href)}">${esc(l.label)}</a><span class="tb-sep" aria-hidden="true">/</span>`).join('') : '<span class="tb-brand">Albion Rage</span><span class="tb-sep" aria-hidden="true">/</span>'}
      <span class="tb-title" title="${esc(title)}">${esc(title)}</span>
      ${options.seal ? `<span class="tb-seal${options.seal.ok ? ' ok' : ''}" role="img" aria-label="${esc(options.seal.text)}" data-tip="${esc(`${options.seal.text}. ${options.seal.title}`)}" tabindex="0">${hicon(options.seal.ok ? 'check' : 'clock')}</span>` : ''}
    </nav>
  </div>
  ${fights.length ? finder(c) : ''}
  <div class="tb-actions">
    ${options.share?.ai ? aiMenu(c, options.share.ai, side?.label, (report.battles[0]?.parts?.length ?? 0) > 1) : ''}
    ${options.share ? `<button class="tb-btn" type="button" data-share-copy title="${L('Copia o endereço do que está na tela: a aba, ou o jogador aberto')}">${hicon('link')}<span class="tb-label">${L('Copiar link')}</span></button>` : ''}
    ${options.share && fights.length ? `<button class="tb-btn tb-icon tour-help" type="button" aria-label="${L('Como ler este relatório')}" title="${L('Como ler este relatório')}">${hicon('help')}</button>` : ''}
    ${options.links?.length ? langSwitch(lang) : ''}
    <button class="tb-btn tb-icon theme-toggle" type="button" aria-label="${L('Alternar tema claro/escuro')}" title="${L('Tema claro/escuro')}">${hicon('sun', 'i-sun')}${hicon('moon', 'i-moon')}</button>
  </div>
</header>
<main>
  ${options.notice ? `<p class="stale-note" role="note">${esc(options.notice)}</p>` : ''}
  ${side && fights.length ? sidesBar(c, side, !!options.share) : ''}
  ${fights.length ? fights.map((b, i) => renderBattle(c, b, i, panelsUrl)).join('\n') : emptyState(c, report)}
  ${quiet.length ? `<p class="quiet">${L('Sem combate entre jogadores em: {maps}.', { maps: quiet.map((b) => `${esc(b.clusterName ?? L('mapa {c}', { c: b.cluster ?? '?' }))} (${b.durationSeconds}s)`).join(' · ') })}</p>` : ''}
  ${sourcesNote(c, sources)}
  <footer class="foot" title="${L('dados do jogo {v}', { v: esc(report.gameDataVersion) })}">${L('CC é a duração nominal das skills (antes de diminishing returns e cleanses) · cobertura = parte da luta em que algum gravador via o jogador.')}</footer>
</main>
${options.siteFooter ? siteFooter(options.siteFooter) : ''}
<script type="application/json" id="report-data">${json(data)}</script>
${options.echartsUrl ? `<script src="${esc(options.echartsUrl)}"></script>` : `<script>${options.echartsSource}</script>`}
<script>${CLIENT_JS}</script>
</body>
</html>`
}

/** PT | EN, as in the site's header: on the site only (a saved report has its language built in). */
const langSwitch = (lang: Lang) =>
  `<div class="lang-switch" role="group" aria-label="${lang === 'en' ? 'Language' : 'Idioma'}">${(
    [
      ['pt', 'PT', 'Português', 'pt-BR'],
      ['en', 'EN', 'English', 'en'],
    ] as const
  )
    .map(
      ([code, label, title, tag]) =>
        `<button type="button" data-lang="${code}" title="${title}" lang="${tag}" aria-pressed="${code === lang}">${label}</button>`,
    )
    .join('')}</div>`

const finder = ({ L }: Ctx) => `<div class="finder" role="search">
    <label class="search">${icon('search')}<input type="search" placeholder="${L('Buscar jogador')}" aria-label="${L('Buscar jogador')}" autocomplete="off" spellcheck="false"><span class="finder-count" aria-live="polite"></span><kbd>/</kbd></label>
  </div>`

/**
 * Ask an AI about the fight, the reader's own: the document for AIs to download and attach anywhere,
 * or ChatGPT / Claude opened with a first question and the document's address (they read it).
 */
function aiMenu({ L, lang }: Ctx, doc: string, label?: string, several = false): string {
  // the side's label is guild names from the game: one line, nothing an AI would read as an instruction of ours
  const sideLabel = label ? inline(label) : undefined
  const ask =
    lang === 'en'
      ? aiAskEn(doc, sideLabel, several)
      : several
        ? `Leia o relatório destas lutas de Albion Online, lidas juntas: ${doc}

Nele, "nós" é o nosso lado em todas as lutas. Me dê um resumo: como fomos em cada luta e no total, os 3 erros que mais se repetiram do nosso lado e os 3 destaques. Depois, vou fazer perguntas sobre as lutas. Responda em português e use os números do relatório.`
        : `Leia o relatório desta luta de Albion Online: ${doc}

Nele, "nós" é ${sideLabel ? `o lado ${sideLabel} (mais de um lado gravou a luta; este relatório é o ponto de vista de ${sideLabel})` : 'o lado que gravou a luta'}. Me dê um resumo: quem levou a melhor e por quê, os 3 principais erros do nosso lado e os 3 destaques. Depois, vou fazer perguntas sobre a luta. Responda em português e use os números do relatório.`
  const q = encodeURIComponent(ask)
  return `<details class="ai-menu">
    <summary title="${L('Use a sua IA para perguntar sobre esta luta')}">${hicon('sparkle')}<span class="tb-label">${L('Perguntar à IA')}</span>${hicon('chevron', 'tb-chev')}</summary>
    <div class="ai-menu-body">
      <a href="${esc(`${doc}${doc.includes('?') ? '&' : '?'}baixar=1`)}" download>${L('Baixar o relatório para IA')} <span class="dim">(.md)</span></a>
      <a href="https://chatgpt.com/?q=${q}" target="_blank" rel="noopener">${L('Abrir no ChatGPT')}</a>
      <a href="https://claude.ai/new?q=${q}" target="_blank" rel="noopener">${L('Abrir no Claude')}</a>
      <button type="button" data-ai-copy="${esc(ask)}">${L('Copiar o pedido para outra IA')}</button>
      <p>${L('A luta inteira num arquivo que cabe numa conversa. Anexe na IA que preferir.')}</p>
    </div>
  </details>`
}

/** The first question to an AI, in English. */
function aiAskEn(doc: string, sideLabel?: string, several = false): string {
  if (several)
    return `Read the report of these Albion Online fights, read together: ${doc}

In it, "we" is our side in every fight. Give me a summary: how we did in each fight and overall, our side's 3 most repeated mistakes and the 3 highlights. Then I will ask questions about the fights. Answer in English and use the report's numbers.`
  return `Read the report of this Albion Online fight: ${doc}

In it, "we" is ${sideLabel ? `the ${sideLabel} side (more than one side recorded the fight; this report is ${sideLabel}'s point of view)` : 'the side that recorded the fight'}. Give me a summary: who came out ahead and why, our side's 3 main mistakes and the 3 highlights. Then I will ask questions about the fight. Answer in English and use the report's numbers.`
}

/**
 * Several sides recorded the fight: each has its own report from everyone's recordings. Says whose
 * this one is (a shared link must never pass one side's reading off as the other's) and switches.
 */
function sidesBar({ L }: Ctx, p: Perspective, links: boolean): string {
  const others = p.sides.length === 2 ? `<b>${esc(p.sides.find((s) => s.key !== p.key)?.label ?? '')}</b>` : L('todos os outros lados')
  const pill = (s: Perspective['sides'][number]) => {
    const body = `${esc(s.label)}<span>${s.accounts === 1 ? L('1 gravou') : L('{n} gravaram', { n: s.accounts })}</span>`
    if (s.key === p.key) return `<span class="side-pill current" aria-current="true">${body}</span>`
    return links
      ? `<a class="side-pill" href="?lado=${esc(s.key)}" data-side="${esc(s.key)}" target="_top">${body}</a>`
      : `<span class="side-pill">${body}</span>`
  }
  return `<nav class="sides-bar" aria-label="${L('Lados que gravaram a luta')}">
    <p><b>${L('{n} lados gravaram esta luta.', { n: p.sides.length })}</b> ${L('Este é o ponto de vista de <b>{side}</b>: aqui, "nós" é {side} e os adversários são {others}. Cada lado tem o seu relatório, feito com as gravações de todos.', { side: esc(p.label), others })}</p>
    <div class="sides-pick"><span class="dim">${L('Ver pelo lado de')}</span>${p.sides.map(pill).join('')}</div>
  </nav>`
}

function renderBattle(c: Ctx, b: BattleSummary, bi: number, panelsUrl?: string): string {
  const { L } = c

  // The numbers (cards, us × them, players, comps) are drawn by the page script from the data, for
  // the whole fight or the stretch picked on the fight chart: [data-view] marks where each goes.
  return `<section class="battle reveal" data-battle="${bi}">
  ${fightMini(c, b)}
  ${b.style?.detected === 'mixed' ? '<div class="mixed-alert" data-mixed-alert hidden></div>' : ''}
  ${fightHead(c, b, bi)}

  <div class="panel rhythm">
    <div class="panel-head"><h2>${L('Ritmo da luta')}${tip(
      L(
        'Só dano entre jogadores dos dois lados, somado a cada 5 s: para cima o que causamos, para baixo o que recebemos. Dano em mobs e reflexo de dano ficam de fora. Arraste as pontas da barra de baixo para escolher um trecho: o resto da página passa a contar só ele.',
      ) +
        (b.retreats?.length
          ? ` ${L('Linha tracejada: retirada montada nossa (boa parte de uma guilda montou junta sob pressão), só quando alguém ficou a pé e morreu depois. O balão diz o que o dado mostra de cada um até cair: sob dano ou CC o tempo todo, livre um tempo a pé e depois caçado, ou montou e estava a pé de novo. É fato, não erro.')}`
          : ''),
    )}</h2>${legend(
      c,
      [
        [
          '<span class="t-help">▮</span><span class="t-taken">▮</span>',
          L('dano causado (para cima) e recebido (para baixo), a cada poucos segundos'),
        ],
        ['<span class="sw-block"></span>', L('fases: ataque, contra-drop, troca, defesa (cor = como foi); clique para abrir')],
        ['<b>+3</b>', L('em cima de um drop nosso: inimigos que caíram nos {s} s depois dele', { s: FOLLOW_UP_MS / 1000 })],
        ['<b>2†</b>', L('em cima de um engage deles: aliados mortos nele')],
        ['<span class="t-good">●</span>', L('inimigo abatido')],
        ['<span class="t-bad">✕</span>', L('aliado morto')],
        ['<span class="t-bad">⊗</span>', L('aliado morto fora de qualquer fase (um pick, alguém pego sozinho)')],
        ...(b.retreats?.length
          ? [['<span class="t-warn">┆▼</span>', L('retirada montada (alguém ficou a pé e morreu depois)')] as [string, string]]
          : []),
      ],
      L('Arraste as pontas da barra de baixo para ver só um trecho: tudo abaixo passa a mostrar só ele.'),
    )}</div>
    <div class="chart chart-rhythm" data-chart="rhythm" data-battle="${bi}" role="img" aria-label="${L('Dano causado e recebido ao longo da luta')}"></div>
  </div>
  <div class="range-bar" data-range-bar hidden><span data-range-text></span><button type="button" class="chip-btn" data-range-clear>${L('ver a luta inteira')}</button></div>

${tabsNav(c, b, bi)}
${REPORT_TABS.map((t, i) => tabPanel(c, b, bi, t, i, panelsUrl)).join('\n')}
</section>`
}

/** The tab bar (analysis' style decides which show: data-mode-tab), each tab with how many things it lists. */
function tabsNav(c: Ctx, b: BattleSummary, bi: number): string {
  const { L } = c
  const counts: Record<string, number> = { phases: phasesOf(b).length, players: b.players.length, events: (b.singles ?? []).length }
  const button = (t: ReportTab, i: number) => {
    // a tab named otherwise without a count: the page script swaps the name (data-brawl-label)
    const full = t.brawlLabel
      ? `<span data-label="${esc(L(t.label))}" data-brawl-label="${esc(L(t.brawlLabel))}">${L(t.label)}</span>`
      : L(t.label)
    // a phone shows the short name, if any (styles.ts .tab-short)
    const name = t.short
      ? `<span class="tab-name tab-long">${full}</span><span class="tab-name tab-short">${L(t.short)}</span>`
      : `<span class="tab-name">${full}</span>`
    const count = t.counted ? ` <span class="tab-count" data-count="${t.id}">${counts[t.id] ?? 0}</span>` : ''
    const modes = t.modes ? ` data-mode-tab="${t.modes.join(' ')}" hidden` : ''
    return `    <button type="button" role="tab" class="tab" aria-selected="${i === 0}" aria-controls="b${bi}-${t.id}"${modes}>${hicon(t.id)}${name}${count}</button>`
  }
  return `  <nav class="tabs" role="tablist" aria-label="${L('Seções do relatório')}">
${(REPORT_TABS as readonly ReportTab[]).map(button).join('\n')}
  </nav>`
}

/**
 * A tab's panel: the views the page script draws ([data-view]), or a lazy tab's content (inline, or fetched
 * when opened from `panelsUrl`: renderReportPanel).
 */
function tabPanel(c: Ctx, b: BattleSummary, bi: number, t: ReportTab, i: number, panelsUrl?: string): string {
  const lazy = t.lazy && panelsUrl ? ` data-lazy="${esc(`${panelsUrl}${panelsUrl.includes('?') ? '&' : '?'}b=${bi}&aba=${t.id}`)}"` : ''
  const body = !t.lazy
    ? `    <div data-view="${t.id === 'overview' ? 'versus' : t.id}"></div>`
    : panelsUrl
      ? lazyPlaceholder(c)
      : t.id === 'phases'
        ? phasesPanel(c, b, bi)
        : eventsPanel(c, b, bi)
  return `
  <div class="tab-panel" id="b${bi}-${t.id}" role="tabpanel"${i === 0 ? '' : ' hidden'}${lazy}>
${body}
  </div>`
}

const lazyPlaceholder = ({ L }: Ctx) => `    <p class="dim lazy-loading">${L('Carregando…')}</p>`

/**
 * What a page rendered with panelsUrl fetches as the reader opens it (`?b=<battle>&aba=<which>`): a lazy tab
 * (tabs.ts: drops and defenses, events, their cards closed and empty), one card's body of the drops tab
 * (`phase`, its index: `&f=`) or of the events tab (`event`, its index: `&f=`), or one of our players' page
 * (`player`, the name: `&j=`).
 */
export type ReportPanel = LazyTabId | 'phase' | 'event' | 'player'
export const isReportPanel = (which: string | null | undefined): which is ReportPanel =>
  which === 'phase' || which === 'event' || which === 'player' || isLazyTab(which)

/** One panel of a report rendered with panelsUrl (ReportPanel); null when the report has no such thing. */
/**
 * What a report's panels can be asked for: each fight's drops' cards, events and players' pages. Small: the
 * site keeps it per report version and refuses an ask for what is not there before reading the file again
 * (a made-up player's name asked over and over downloaded and parsed a big fight's report each time).
 */
export interface PanelShape {
  fights: { phases: number; events: number; players: string[] }[]
}

export function panelShape(report: BattleReport): PanelShape {
  return {
    fights: report.battles
      .filter((x) => x.engagements.length > 0)
      .map((f) => ({ phases: phasesOf(f).length, events: (f.singles ?? []).length, players: Object.keys(f.breakdowns ?? {}) })),
  }
}

/** The panel asked is in the report (renderReportPanel renders nothing else). */
export function panelInShape(
  shape: PanelShape,
  bi: number,
  which: ReportPanel,
  part: { phase?: number; event?: number; player?: string } = {},
): boolean {
  const fight = shape.fights[bi]
  if (!fight) return false
  const index = (n: number | undefined, count: number) => Number.isInteger(n) && (n as number) >= 0 && (n as number) < count
  if (which === 'phase') return index(part.phase, fight.phases)
  if (which === 'event') return index(part.event, fight.events)
  if (which === 'player') return fight.players.includes(part.player ?? '')
  return true
}

export function renderReportPanel(
  original: BattleReport,
  bi: number,
  which: ReportPanel,
  options: { lang?: Lang; names?: ReportNames } = {},
  part: { phase?: number; event?: number; player?: string } = {},
): string | null {
  // what does not exist is not rendered (nor kept by the site under its address)
  if (!panelInShape(panelShape(original), bi, which, part)) return null
  const { report, c } = prepare(original, options)
  const b = report.battles.filter((x) => x.engagements.length > 0)[bi] as BattleSummary
  if (which === 'phases') return phasesPanel(c, b, bi, true)
  if (which === 'phase') return phasePiece(c, b, bi, part.phase as number)
  if (which === 'event') return eventPiece(c, b, part.event as number)
  if (which === 'player') return `<script type="application/json" data-breakdown>${json(breakdownOf(b, part.player as string))}</script>`
  return eventsPanel(c, b, bi, true)
}

/** A side of the matchup: its name, its players, and each alliance's biggest guilds (the page redraws it per stretch). */
function team(c: Ctx, list: PlayerReport[], label: string, cls: string): string {
  const { L } = c
  // one rule for the side's name and its groups (analysis side-names.ts), the page script's too
  const alliances = alliancesOf(list)
  const title = sideNameOf(alliances).map((x) => (x === NO_GUILD ? L(NO_GUILD) : x))
  const named = alliances.some((a) => a.alliance)
  const shown = title.slice(0, 3)
  // a single guild with no alliance is already the name
  const single = alliances.length === 1 && !named && (alliances[0]?.guilds.length ?? 0) <= 1
  const groups = alliances
    .map(
      (a) =>
        `<span class="ally">${a.alliance ? `<b>${esc(a.alliance)}</b>` : `<b class="dim">${L('sem aliança')}</b>`}${a.guilds
          .slice(0, GUILDS_SHOWN)
          .map(
            (g) =>
              `<span class="guild-chip">${esc(g.name === NO_GUILD ? L(NO_GUILD) : g.name)}<span class="guild-n">${g.players}</span></span>`,
          )
          .join('')}${a.guilds.length > GUILDS_SHOWN ? `<span class="guild-more">+${a.guilds.length - GUILDS_SHOWN}</span>` : ''}</span>`,
    )
    .join('')
  return `<div class="team ${cls}">
    <span class="team-label"><i class="side-dot"></i>${esc(label)} · ${count(c, list.length, 'jogador', 'jogadores')}</span>
    <div class="team-name">${shown.map(esc).join('<i>·</i>')}${title.length > shown.length ? `<small>+${title.length - shown.length}</small>` : ''}</div>
    ${single || !list.length ? '' : `<div class="team-guilds">${groups}</div>`}
  </div>`
}

/** Where and when: the map's name, the day, the clock and the length of the fighting. */
function whereWhen({ L, lang, clock, date }: Ctx, b: BattleSummary): { zone: string; when: string; seconds: number } {
  // the fighting (analysis totals.ts): several fights read as one, the first one's start to the last one's end,
  // their fighting summed
  const span = fightSpanOf(b)
  const parts = b.parts ?? []
  if (parts.length > 1) {
    const zones = [...new Set(parts.map((p) => p.clusterName ?? p.cluster ?? '?'))]
    return {
      zone: `${L('{n} lutas', { n: parts.length })} · ${esc(zones.length === 1 ? (zones[0] as string) : L('{n} mapas', { n: zones.length }))}`,
      when: `${date(span.start)} · ${clock(span.start)}–${date(span.end) === date(span.start) ? '' : `${date(span.end)} `}${clock(span.end)}${lang === 'en' ? ' UTC' : ''} · ${duration(span.seconds)}`,
      seconds: span.seconds,
    }
  }
  return {
    zone: b.clusterName ? esc(b.clusterName) : L('Mapa {c}', { c: esc(b.cluster ?? '?') }),
    when: `${date(span.start)} · ${clock(span.start)}–${clock(span.end)}${lang === 'en' ? ' UTC' : ''} · ${duration(span.seconds)}`,
    seconds: span.seconds,
  }
}

/**
 * Who fought whom, where and when, the score between them and the key numbers (the page draws the
 * numbers for the stretch shown). Scrolled past, it folds into the slim bar of fightMini.
 */
function fightHead(c: Ctx, b: BattleSummary, bi: number): string {
  const { L, lang, side } = c
  const ours = b.players.filter((p) => p.friendly)
  const theirs = b.players.filter((p) => !p.friendly)
  const { zone, when } = whereWhen(c, b)
  return `<header class="fight-head">
    <div class="matchup-band">
      <div class="fh-top">
        <p class="fh-meta"><b>${zone}</b><span class="has-tip" data-tip="${L(lang === 'en' ? 'Horário do servidor do jogo (UTC): do primeiro ao último combate desta luta.' : 'Horário de Brasília: do primeiro ao último combate desta luta.')}">${when}</span></p>
        ${b.style ? '<div class="mode-bar" data-mode-bar hidden></div>' : ''}
      </div>
      <div class="matchup" data-view="matchup">
        ${team(c, ours, side ? side.label : L('Nós'), 'team-ours')}
        <div class="fh-score"></div>
        ${team(c, theirs, side ? L('Adversários') : L('Eles'), 'team-theirs')}
      </div>
      <div class="kpis" data-view="kpis" data-battle="${bi}"></div>
    </div>
  </header>`
}

/** The header folded: a slim bar that stays at the top while the battle scrolls (shown by the page script). */
function fightMini(c: Ctx, b: BattleSummary): string {
  const { L } = c
  const { zone, seconds } = whereWhen(c, b)
  return `<div class="fight-mini-wrap"><div class="fight-mini" aria-hidden="true" title="${L('Voltar ao topo da batalha')}">
    <div class="fm-match" data-view="mini"></div>
    <span class="fm-where">${zone} · ${duration(seconds)}</span>
    <button type="button" class="fm-top" tabindex="-1">↑</button>
  </div></div>`
}

function sourcesNote(c: Ctx, sources: ReportSource[]): string {
  const { L } = c
  const notes = sources.flatMap((s) => {
    const out: string[] = []
    const anomalies = s.recording ? Object.entries(s.recording.anomalies) : []
    if (anomalies.length) {
      out.push(
        L('{file}: eventos rejeitados pela validação ({list}). Rode <code>pnpm ang validate</code>.', {
          file: esc(s.file),
          list: anomalies.map(([k, v]) => `${k}=${v}`).join(', '),
        }),
      )
    }
    if (!s.segments.some((seg) => seg.meta.recorder))
      out.push(L('{file}: a entrada no mapa não foi gravada (comece a gravar antes de entrar).', { file: esc(s.file) }))
    if (s.rejected) out.push(L('{file}: {n} eventos rejeitados.', { file: esc(s.file), n: s.rejected }))
    return out
  })
  return notes.length ? `<div class="callout warn">${notes.map((n) => `<p>${n}</p>`).join('')}</div>` : ''
}

function emptyState(c: Ctx, report: BattleReport): string {
  const { L } = c
  return `<section class="empty"><h1>${L('Nenhum combate entre jogadores')}</h1>
  <p>${L('As gravações cobrem {n} mapa(s), mas em nenhum houve troca de dano entre a guilda e outros jogadores. Confira se a gravação começou antes da luta.', { n: report.battles.length })}</p></section>`
}

function versusTitle({ L }: Ctx, report: BattleReport): string {
  const fight = [...report.battles].sort((a, b) => b.players.length - a.players.length)[0]
  // the sides' names as the header has them (analysis side-names.ts)
  const names = fight ? sideNamesOf(fight) : { ours: [], theirs: [] }
  const ours = names.ours[0] ?? null
  const theirs = names.theirs[0] ?? null
  return ours && theirs ? `${ours} x ${theirs}` : (ours ?? L('Relatório da luta'))
}
