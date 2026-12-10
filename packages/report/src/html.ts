// Self-contained HTML debrief of a BattleReport (the website will be the real UI).
// Charts: Apache ECharts, inlined so the file works offline (the caller reads it: no I/O here). Design context: .impeccable.md.

import {
  type AttackReport,
  alliancesOf,
  type BattleReport,
  type BattleSummary,
  boostLabel,
  boostSummary,
  coverageOf,
  type DefenseReport,
  DROPS_GOOD,
  DROPS_WARN,
  dropsOf,
  ENGAGE_NEEDS_HEAL,
  fightSpanOf,
  GUILDS_SHOWN,
  MIN_ACTIVE_S,
  NAME_SHARE,
  NEAR_MS,
  NO_GUILD,
  NOT_GRADED,
  type Perspective,
  type PhaseReport,
  type PlayerReport,
  pressureOf,
  REAL_GROUP,
  ROLE_PLURAL,
  recordersOf,
  SEEN_BARELY,
  SEEN_PARTIAL,
  SEEN_WELL,
  type SingleFall,
  scoreOf,
  sideNameOf,
  sideNamesOf,
  syncedSubgroup,
  UNDERCOUNT_ALLIES,
  WEAPON_ROLES,
} from '@ang/analysis'
import { logoSvg } from '@ang/brand'
import { EN, type Lang, LOCALE, localize, t, TIME_ZONE as ZONES } from '@ang/i18n'

// the site's fonts (the report matches the site)
const FONTS_URL = 'https://fonts.googleapis.com/css2?family=Inter:wght@400..700&family=JetBrains+Mono:wght@500;700&display=swap'

import { CLIENT_JS } from './client'
import { clock as clockOf, date as dateOf, duration, esc, json, signed as signedOf } from './format'
import { attackStatusOf, DEFENSE_LABELS, defenseStatusOf, EFFECT_LABELS, ERROR_SEVERITY, KIND, STATUS, statusOf, type Tone } from './labels'
import { inline } from './markdown'
import { CSS } from './styles'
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
}

/** English names from the game: spells by unique name, items by base name ("2H_KNUCKLES_SET3"). */
export interface ReportNames {
  spells?: Record<string, string>
  items?: Record<string, string>
}

const ICONS: Record<string, string> = {
  sword: '<path d="M14.5 3H21v6.5L10 20.5 7.5 18 3 22l-1-1 4-4.5L3.5 14Z"/>',
  shield: '<path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5Z"/>',
  counter: '<path d="M4 12a8 8 0 0 1 14-5.3V3h2v7h-7V8h3.9A6 6 0 1 0 18 12h2A8 8 0 0 1 4 12Z"/>',
  trade: '<path d="M7 7h11l-3-3 1.4-1.4L22 8l-5.6 5.4L15 12l3-3H7Zm10 10H6l3 3-1.4 1.4L2 16l5.6-5.4L9 12l-3 3h11Z"/>',
  call: '<path d="M3 10v4h3l5 4V6L6 10Zm13.5 2A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4ZM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6Z"/>',
  alert: '<path d="M12 2 1 21h22Zm-1 7h2v6h-2Zm0 8h2v2h-2Z"/>',
  search: '<path d="M10 3a7 7 0 0 1 5.6 11.2l4.6 4.6-1.4 1.4-4.6-4.6A7 7 0 1 1 10 3Zm0 2a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z"/>',
}

type AttackRow = AttackReport['players'][number]
type DefenseRow = DefenseReport['players'][number]
type SurvivalRow = DefenseReport['survival'][number]

/** Problems first: errors (>= ERROR_SEVERITY) above notes worth knowing (cooldown, knocked down, out of view, far), then the rest. */
const attackSeverity = (r: AttackRow) => attackStatusOf(r.status, r).severity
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

/**
 * One render's reader and report: the language, the side it is written for and the spells' names, with
 * the texts, times and numbers in that language. Made once per render and passed down (no module state:
 * two renders at once, a page in Portuguese and a tab in English, never see each other's).
 */
export interface Ctx {
  lang: Lang
  /** The side the report is written for, when several sides recorded. */
  side: Perspective | null
  /** Display names of the report's spells, in the reader's language. */
  spellNames: Record<string, string>
  /** A text in the report's language (the Portuguese text is the key: @ang/i18n). */
  L: (text: string, vars?: Record<string, string | number>) => string
  /** Times and numbers in the report's language (English: UTC, the game's server time). */
  clock: (iso: string) => string
  signed: (ms: number) => string
  date: (iso: string) => string
  num: (v: number) => string
  spellName: (id: string | null | undefined) => string
}

function contextOf(lang: Lang, spellNames: Record<string, string>, side: Perspective | null): Ctx {
  return {
    lang,
    side,
    spellNames,
    L: (text, vars) => t(lang, text, vars),
    clock: (iso) => clockOf(iso, lang),
    signed: (ms) => signedOf(ms, lang),
    date: (iso) => dateOf(iso, lang),
    num: (v) => v.toLocaleString(LOCALE[lang]),
    spellName: (id) => (id ? (spellNames[id] ?? id) : '—'),
  }
}

/** "1 aliado atingido" / "3 aliados atingidos". */
const count = (c: Ctx, n: number, one: string, many: string) => `${n} ${n === 1 ? c.L(one) : c.L(many)}`
const filterEmpty = (c: Ctx) => `<p class="filter-empty" hidden>${c.L('Nenhum jogador neste filtro.')}</p>`

const boostText = (c: Ctx, boosts: AttackRow['boosts']) => {
  const text = boostSummary(boosts, (spell) => c.L(boostLabel(spell, c.spellName)))
  // "Casaco Real há 9s" → "Royal Jacket 9s ago"
  return c.lang === 'en' ? text.replace(/ há (\d+)s/g, ' $1s ago') : text
}

/** Colors come from caller-made comps: only plain hex reaches a style attribute. */
const safeColor = (c: string) => (/^#[0-9a-f]{3,8}$/i.test(c) ? c : '#888888')

const icon = (name: string) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] ?? ''}</svg>`

export function renderReport(original: BattleReport, sources: ReportSource[] = [], options: RenderOptions): string {
  if (options.echartsSource == null && !options.echartsUrl)
    throw new Error('renderReport: pass echartsSource (echarts/dist/echarts.min.js) or echartsUrl')
  const { report, c } = prepare(original, options)
  const { L, lang, side, spellNames, clock } = c
  // the drops and events tabs, fetched in the reader's language
  const panelsUrl =
    options.panelsUrl && lang === 'en' ? `${options.panelsUrl}${options.panelsUrl.includes('?') ? '&' : '?'}lang=en` : options.panelsUrl
  const fights = report.battles.filter((b) => b.engagements.length > 0)
  const quiet = report.battles.filter((b) => b.engagements.length === 0)
  const data = {
    spellNames,
    perspective: side,
    // the page script's language: its texts (only the ones it uses), numbers and clock
    lang,
    locale: LOCALE[lang],
    timeZone: ZONES[lang],
    i18n: clientTexts(lang),
    itemNames: report.itemNames ?? {},
    battles: fights.map((b, bi) => ({
      id: bi,
      key: b.key,
      startT: b.startT,
      durationSeconds: b.durationSeconds,
      timeline: b.damageTimeline,
      falls: (b.falls ?? []).map((f) => ({ ...f, sec: f.offsetMs / 1000, clock: clock(f.at) })),
      // the whole fight's score (analysis totals.ts); a stretch or one group of theirs is counted from the falls
      score: scoreOf(b),
      // the drops' accuracy (analysis totals.ts), the overview's ring for the whole fight
      drops: dropsOf(b),
      // each side's "visto" on average (analysis totals.ts), the overview's Cobertura
      coverage: coverageOf(b),
      // "Dano × cura deles" of the whole fight (analysis totals.ts), the overview's and the Brawl tab's
      pressure: pressureOf(b),
      // who recorded is never published (a list of the tool's users): how many of ours sent their whole
      // recording (a light copy sees no one, the other side's see us from there), and our recorders' guilds
      recorderCount: recordersOf(b),
      recorderGuilds: b.recorders.flatMap((r) => {
        const p = b.players.find((x) => x.name === r.name)
        return p?.friendly ? [p.guild] : []
      }),
      clockStart: b.start,
      // several fights read as one: where each sits on the timeline, for the real clock of a moment
      parts: b.parts
        ? b.parts.map((p) => ({ start: p.start, offsetS: p.offsetS, seconds: p.seconds, zone: p.clusterName ?? p.cluster }))
        : null,
      minimaps: b.minimaps ?? null,
      // each engagement's span and who we fought in it: the overview can show the fight against one of them
      engagements: b.engagements.map((e) => ({
        startSec: (Date.parse(e.start) - Date.parse(b.start)) / 1000,
        endSec: (Date.parse(e.end) - Date.parse(b.start)) / 1000,
        opponents: e.opponents,
      })),
      players: b.players.map((p) => ({
        name: p.name,
        guild: p.guild,
        alliance: p.alliance,
        friendly: p.friendly,
        weapon: p.weapon,
        weaponId: p.weaponId ?? null,
        weaponRole: p.weaponRole ?? 'Dano',
        // every job they do: attack and defenses (CC + Runa Guarda)
        role:
          [p.attackRole, p.defenseRole]
            .filter((x): x is string => !!x)
            .flatMap((x) => x.split(' + '))
            .map((x) => L(x))
            .join(' + ') || null,
        key: searchKey(p.name),
        metrics: p.metrics,
        // the whole build and the gear changed in the map (the Comps tab)
        build: p.gear ?? null,
        swaps: p.swaps ?? [],
      })),
      series: b.series ?? null,
      // each of our players over the fight (breakdown.ts) and when the sides were fighting
      // without `source`: whether a player recorded is never published
      breakdowns: b.breakdowns ? Object.fromEntries(Object.entries(b.breakdowns).map(([k, { source: _, ...v }]) => [k, v])) : null,
      fight: b.fight ?? null,
      // with a count, brawl or mixed, and the brawl reading (analysis/styles.ts)
      style: b.style ?? null,
      sides: b.sides ?? null,
      // weapon icon + keyed loadout of each player, for the chart tooltips
      minimap: b.minimap ?? null,
      gear: Object.fromEntries(b.players.map((p) => [p.name, { guild: p.guild, weapon: p.weaponId ?? null, loadout: p.loadout ?? {} }])),
      phases: phasesOf(b).map((p, pi) => {
        const data = panelsUrl ? lightPhase(phaseData(c, b, bi, p, pi)) : phaseData(c, b, bi, p, pi)
        // several fights read as one: the zone's map of the fight it was in
        const map = phaseMaps(b)[pi]
        return map == null ? data : { ...data, map }
      }),
    })),
  }

  // the order of the weapon roles (analysis/weapon-roles.ts), for the page script
  // ...and the status labels and tones (labels.ts), so the charts say what the tables say
  Object.assign(data, {
    weaponRoles: WEAPON_ROLES,
    // a side's name and its groups (analysis side-names.ts): the page script redraws them per stretch
    nameShare: NAME_SHARE,
    realGroup: REAL_GROUP,
    undercountAllies: UNDERCOUNT_ALLIES,
    dropsGood: DROPS_GOOD,
    dropsWarn: DROPS_WARN,
    guildsShown: GUILDS_SHOWN,
    // each role's players (the role duel's headers)
    rolePlural: Object.fromEntries(Object.entries(ROLE_PLURAL).map(([k, v]) => [k, L(v)])),
    // the fighting time a player needs to be compared (breakdown.ts)
    minActiveS: MIN_ACTIVE_S,
    // the player's page states these rules (breakdown.ts)
    engageNeedsHeal: ENGAGE_NEEDS_HEAL,
    nearS: NEAR_MS / 1000,
    // how much of the fight a player has to be seen in (presence.ts)
    seen: { barely: SEEN_BARELY, partial: SEEN_PARTIAL, well: SEEN_WELL },
    // the statuses a drop's grade leaves out (evaluate.ts tally)
    notGraded: [...NOT_GRADED],
    status: Object.fromEntries(Object.entries(STATUS).map(([k, v]) => [k, { ...v, label: L(v.label) }])),
    defenseLabels: Object.fromEntries(Object.entries(DEFENSE_LABELS).map(([k, v]) => [k, L(v)])),
    effectLabels: Object.fromEntries(Object.entries(EFFECT_LABELS).map(([k, v]) => [k, L(v)])),
  })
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
<script type="application/json" id="report-data">${json(data)}</script>
${options.echartsUrl ? `<script src="${esc(options.echartsUrl)}"></script>` : `<script>${options.echartsSource}</script>`}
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
const hicon = (name: string, cls = '') =>
  `<svg class="hico${cls ? ` ${cls}` : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${HEADER_ICONS[name] ?? ''}</svg>`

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

function phasesOf(b: BattleSummary): PhaseReport[] {
  return b.engagements.flatMap((e) => e.phases)
}

/** Several fights read as one: each phase's zone map (an index in `minimaps`), in phasesOf's order. */
function phaseMaps(b: BattleSummary): (number | null)[] {
  return b.engagements.flatMap((e) => e.phases.map(() => e.minimap ?? null))
}

// --- battle --------------------------------------------------------------------------------

function renderBattle(c: Ctx, b: BattleSummary, bi: number, panelsUrl?: string): string {
  const { L } = c
  const lazy = !!panelsUrl
  const lazyAttr = (which: string) =>
    lazy ? ` data-lazy="${esc(`${panelsUrl}${panelsUrl?.includes('?') ? '&' : '?'}b=${bi}&aba=${which}`)}"` : ''
  const phases = phasesOf(b)
  const tab = (id: string) => `b${bi}-${id}`
  const singles = b.singles ?? []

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
      ),
    )}</h2>${legend(
      c,
      [
        [
          '<span class="t-help">▮</span><span class="t-taken">▮</span>',
          L('dano causado (para cima) e recebido (para baixo), a cada poucos segundos'),
        ],
        ['<span class="sw-block"></span>', L('fases: ataque, contra-drop, troca, defesa (cor = como foi); clique para abrir')],
        ['<b>+3</b>', L('em cima de um drop nosso: inimigos que caíram nos 5 s depois dele')],
        ['<b>2†</b>', L('em cima de um engage deles: aliados mortos nele')],
        ['<span class="t-good">●</span>', L('inimigo abatido')],
        ['<span class="t-bad">✕</span>', L('aliado morto')],
        ['<span class="t-bad">⊗</span>', L('aliado morto fora de qualquer fase (um pick, alguém pego sozinho)')],
      ],
      L('Arraste as pontas da barra de baixo para ver só um trecho: tudo abaixo passa a mostrar só ele.'),
    )}</div>
    <div class="chart chart-rhythm" data-chart="rhythm" data-battle="${bi}" role="img" aria-label="${L('Dano causado e recebido ao longo da luta')}"></div>
  </div>
  <div class="range-bar" data-range-bar hidden><span data-range-text></span><button type="button" class="chip-btn" data-range-clear>${L('ver a luta inteira')}</button></div>

  <nav class="tabs" role="tablist" aria-label="${L('Seções do relatório')}">
    <button type="button" role="tab" class="tab" aria-selected="true" aria-controls="${tab('overview')}">${hicon('overview')}${L('Visão geral')}</button>
    <button type="button" role="tab" class="tab" aria-selected="false" aria-controls="${tab('brawl')}" data-mode-tab="brawl mixed" hidden>${hicon('brawl')}Brawl</button>
    <button type="button" role="tab" class="tab" aria-selected="false" aria-controls="${tab('phases')}">${hicon('phases')}<span data-phases-label>${L('Drops e defesas')}</span> <span class="tab-count" data-count="phases">${phases.length}</span></button>
    <button type="button" role="tab" class="tab" aria-selected="false" aria-controls="${tab('players')}">${hicon('players')}${L('Jogadores')} <span class="tab-count" data-count="players">${b.players.length}</span></button>
    <button type="button" role="tab" class="tab" aria-selected="false" aria-controls="${tab('comps')}">${hicon('comps')}Comps</button>
    <button type="button" role="tab" class="tab" aria-selected="false" aria-controls="${tab('events')}">${hicon('events')}${L('Eventos')} <span class="tab-count" data-count="events">${singles.length}</span></button>
    <button type="button" role="tab" class="tab" aria-selected="false" aria-controls="${tab('config')}" data-mode-tab="mixed" hidden>${hicon('config')}${L('Configuração')}</button>
  </nav>

  <div class="tab-panel" id="${tab('overview')}" role="tabpanel">
    <div data-view="versus"></div>
  </div>

  <div class="tab-panel" id="${tab('phases')}" role="tabpanel" hidden${lazyAttr('phases')}>
${lazy ? lazyPlaceholder(c) : phasesPanel(c, b, bi)}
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
${lazy ? lazyPlaceholder(c) : eventsPanel(c, b, bi)}
  </div>
</section>`
}

const lazyPlaceholder = ({ L }: Ctx) => `    <p class="dim lazy-loading">${L('Carregando…')}</p>`

/** The drops and defenses tab's content (inline, or fetched when opened: renderReportPanel). */
function phasesPanel(c: Ctx, b: BattleSummary, bi: number): string {
  const { L } = c
  const phases = phasesOf(b)
  const players = new Map(b.players.map((p) => [p.name, p]))
  const { drops } = dropsOf(b)
  const deaths = phases.filter((p) => p.defense?.survival.some((s) => s.died)).length
  return `    <div class="phase-filters" role="group" aria-label="${L('Filtrar fases')}">
      <button type="button" class="chip-btn" aria-pressed="true" data-kinds="">${L('Todas')} <span>${phases.length}</span></button>
      <button type="button" class="chip-btn" aria-pressed="false" data-kinds="attack counter trade">${L('Nossos drops')} <span>${drops}</span></button>
      <button type="button" class="chip-btn" aria-pressed="false" data-kinds="defense trade">${L('Defesas')} <span>${phases.filter((p) => p.defense).length}</span></button>
      <button type="button" class="chip-btn" aria-pressed="false" data-kinds="deaths">${L('Com mortes nossas')} <span>${deaths}</span></button>
      ${tip(
        L(
          'Uma fase por drop ou engage, achada por uma rajada de dano de vários jogadores juntos. "Confirmado": um sinal da sessão (a tecla ou a skill de quem chama) coincidiu com a rajada; sem ele, a fase foi achada só pelo dano. Contra-drop: nosso drop logo depois do deles. Troca: os dois no mesmo instante.',
        ),
      )}
    </div>
    ${
      b.dropGroup
        ? `<p class="hint">${L(
            'Os drops e as reações às defesas julgam só quem joga nas nossas calls: {guilds} e o grupo de quem gravou ({n} jogadores). As outras guildas do nosso lado têm outro caller: aparecem no dano, nas mortes e em quem sobreviveu, não nas notas.',
            { guilds: esc(b.dropGroup.guilds.join(', ')), n: b.dropGroup.players },
          )}</p>`
        : ''
    }
    <p class="filter-empty" data-range-empty hidden>${L('Nenhuma fase neste trecho.')}</p>
    <div class="phases">
      ${phases.map((p, pi) => renderPhase(c, p, `b${bi}p${pi}`, pi + 1, players, (p.t - b.startT) / 1000)).join('\n')}
    </div>`
}

/** The events tab's content (inline, or fetched when opened: renderReportPanel). */
function eventsPanel(c: Ctx, b: BattleSummary, bi: number): string {
  const { L } = c
  const phases = phasesOf(b)
  const players = new Map(b.players.map((p) => [p.name, p]))
  const singles = b.singles ?? []
  const tab = (id: string) => `b${bi}-${id}`
  // falls nobody recorded (a big fight, few recording): known only from the game's death notice
  const unseen = singles.filter((s) => !s.attackers.length && !s.sequence.length && !s.help.length && !s.own.length).length
  return `${
    unseen >= 3
      ? `
    <p class="hint">${L('{n} das {of} quedas aconteceram fora da visão de quem gravava: delas só se sabe quem caiu e quem matou.', { n: unseen, of: singles.length })}</p>`
      : ''
  }
    ${
      singles.length
        ? `<div class="ev-filters" role="group" aria-label="${L('Filtrar eventos')}">
      <button type="button" class="chip-btn" aria-pressed="true" data-ev="">${L('Todos')} <span>${singles.length}</span></button>
      <button type="button" class="chip-btn" aria-pressed="false" data-ev="ours">${L('Mortes nossas')} <span>${singles.filter((s) => s.ours).length}</span></button>
      <button type="button" class="chip-btn" aria-pressed="false" data-ev="kills">${L('Abates')} <span>${singles.filter((s) => !s.ours).length}</span></button>
      <button type="button" class="chip-btn" aria-pressed="false" data-ev="out">${L('Fora de drop')} <span>${singles.filter((s) => s.phase == null).length}</span></button>
    </div>
    <div class="phases events">${singles.map((s, i) => renderSingle(c, s, `${tab('ev')}-${s.id}`, i + 1, players, 0, phases, bi)).join('\n')}</div>`
        : `<p class="dim">${L('Nenhuma morte ou abate nesta luta.')}</p>`
    }`
}

/** A phase as the page script reads it (its charts, tables and the overview's numbers). */
function phaseData(c: Ctx, b: BattleSummary, bi: number, p: PhaseReport, pi: number) {
  const { L } = c
  return {
    id: `b${bi}p${pi}`,
    battleKey: b.key,
    t: p.t,
    kind: p.kind,
    startSec: (p.t - b.startT) / 1000,
    endSec: (p.t + p.durationMs - b.startT) / 1000,
    index: pi + 1,
    clock: c.clock(p.at),
    label: L(KIND[p.kind]?.label ?? p.kind),
    ...stripOf(c, p),
    tally: Object.fromEntries(playerTally(c, [p])),
    attack: p.attack && {
      ...p.attack,
      players: bySeverity(p.attack.players, attackSeverity).map((r) => ({
        ...r,
        key: searchKey(r.name),
        severity: attackSeverity(r),
        boostText: boostText(c, r.boosts),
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
        // the drop's grade (tally): right is on time and on the drop's point
        ...(r.outlier ? { outlier: true } : {}),
        ...(r.wrongDirection ? { wrongDirection: true } : {}),
        distance: r.distance ?? null,
        reach: r.reach ? { total: r.reach.total } : null,
      })),
    },
    defense: p.defense && omit(p.defense, HEAVY_DEFENSE),
  }
}

/** The details lightPhase left out, by phase id (the page script merges them in when the tab arrives). */
function heavyPhases(c: Ctx, b: BattleSummary, bi: number): Record<string, unknown> {
  return Object.fromEntries(
    phasesOf(b).map((p, pi) => {
      const d = phaseData(c, b, bi, p, pi)
      return [d.id, { attack: d.attack && pick(d.attack, HEAVY_ATTACK), defense: d.defense && pick(d.defense, HEAVY_DEFENSE) }]
    }),
  )
}

/** One tab's content of a report rendered with panelsUrl (what its page fetches when the tab opens). */
export function renderReportPanel(
  original: BattleReport,
  bi: number,
  which: 'phases' | 'events',
  options: { lang?: Lang; names?: ReportNames } = {},
): string | null {
  if (!original.battles.filter((x) => x.engagements.length > 0)[bi]) return null
  const { report, c } = prepare(original, options)
  const b = report.battles.filter((x) => x.engagements.length > 0)[bi] as BattleSummary
  return which === 'phases'
    ? `${phasesPanel(c, b, bi)}
    <script type="application/json" data-phase-data>${json(heavyPhases(c, b, bi))}</script>`
    : eventsPanel(c, b, bi)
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

interface Tally {
  /** Execution errors (late, did not use, off target…). */
  errors: string[]
  /** Worth knowing, not a fault: skill on cooldown, knocked down, out of view. */
  notes: string[]
}

/** Problems of each player across the fight: one incident per player per phase (the worst), not one per flag. */
function playerTally({ L }: Ctx, phases: PhaseReport[]): Map<string, Tally> {
  const tally = new Map<string, Tally>()
  const get = (name: string) => {
    const t = tally.get(name) ?? { errors: [], notes: [] }
    tally.set(name, t)
    return t
  }
  for (const p of phases) {
    for (const r of p.attack?.players ?? []) {
      const severity = attackSeverity(r)
      const label = L(attackStatusOf(r.status, r).label)
      if (severity >= ERROR_SEVERITY) get(r.name).errors.push(label)
      else if (severity > 0) get(r.name).notes.push(label)
    }
    for (const r of p.defense?.players ?? []) {
      const severity = statusOf(r.status).severity
      const label = L('Defesa: {s}', { s: L(defenseStatusOf(r.status).label).toLowerCase() })
      if (severity >= ERROR_SEVERITY) get(r.name).errors.push(label)
      else if (severity > 0) get(r.name).notes.push(label)
    }
  }
  return tally
}

/** Phase markers above the rhythm chart; markers that would overlap go to the next row. */
/** How a phase shows on the fight chart: color, short text, and the facts of its tooltip. */
function stripOf(c: Ctx, p: PhaseReport): { tone: Tone; short: string; facts: string[] } {
  const { L } = c
  if (p.attack) {
    const a = p.attack
    const fu = a.followUp
    return {
      tone: fu.kills ? 'good' : 'neutral',
      short: fu.kills ? `+${fu.kills}` : '',
      facts: [
        L(a.enemiesHit === 1 ? '{n} inimigo atingido' : '{n} inimigos atingidos', { n: a.enemiesHit }),
        fu.kills || fu.knockdowns
          ? L('{x} em 5 s', {
              x: [
                fu.knockdowns ? count(c, fu.knockdowns, 'derrubado', 'derrubados') : '',
                fu.kills ? count(c, fu.kills, 'abate', 'abates') : '',
              ]
                .filter(Boolean)
                .join(' · '),
            })
          : L('ninguém caiu em 5 s'),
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
          count(c, new Set(d.enemies.map((e) => e.name)).size, 'inimigo no engage', 'inimigos no engage'),
          L(d.ourPlayersHit === 1 ? '{d} de dano em {n} aliado' : '{d} de dano em {n} aliados', {
            d: c.num(d.damageTaken),
            n: d.ourPlayersHit,
          }),
          dead.length ? L('mortos: {names}', { names: dead.join(', ') }) : L('ninguém morreu'),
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

function renderPhase(c: Ctx, p: PhaseReport, id: string, index: number, players: Map<string, PlayerReport>, startSec: number): string {
  const { L, clock } = c
  const kind = KIND[p.kind] ?? { label: p.kind, plural: p.kind, icon: '' }
  const facts: string[] = []
  if (p.attack) {
    facts.push(L('acertamos {n}', { n: p.attack.enemiesHit }))
    const fu = p.attack.followUp
    if (fu.kills) facts.push(`<span class="t-good">${count(c, fu.kills, 'abate', 'abates')}</span>`)
  }
  // Roles set in the session are only hints: the report never says whose signal confirmed a phase.
  const confidence =
    p.confidence === 'confirmed'
      ? `<span class="conf conf-call" title="${L('Um sinal da sessão coincidiu com a rajada')}">${L('Confirmado')}</span>`
      : ''
  if (p.defense) {
    const dead = p.defense.survival.filter((x) => x.died).length
    const enemies = new Set(p.defense.enemies.map((e) => e.name)).size
    facts.push(`${count(c, enemies, 'inimigo acertou', 'inimigos acertaram')} ${count(c, p.defense.ourPlayersHit, 'aliado', 'aliados')}`)
    if (dead) facts.push(`<span class="t-bad"><b>${count(c, dead, 'morto', 'mortos')}</b></span>`)
    else if (p.defense.damageTaken < LOW_IMPACT_DAMAGE) facts.push(`<span class="dim">${L('sem impacto')}</span>`)
  }

  const names = [
    ...new Set([...(p.attack?.players ?? []), ...(p.defense?.players ?? []), ...(p.defense?.survival ?? [])].map((r) => searchKey(r.name))),
  ]
  return `<details class="phase kind-${p.kind} reveal" id="${id}" data-kind="${p.kind}" data-start="${startSec.toFixed(1)}" data-end="${(startSec + p.durationMs / 1000).toFixed(1)}"${p.defense?.survival.some((x) => x.died) ? ' data-deaths="1"' : ''} data-players="${esc(names.join('|'))}">
  <summary>
    <span class="phase-index">${String(index).padStart(2, '0')}</span>
    <span class="kind-tag kind-${p.kind}" data-tip="${esc(L(KIND_TIPS[p.kind] ?? ''))}">${icon(kind.icon)}${esc(L(kind.label))}${p.wave && p.wave > 1 ? `<span class="wave" title="${L('Re-drop: {n}ª onda logo depois da anterior', { n: p.wave })}">${L('{n}ª onda', { n: p.wave })}</span>` : ''}</span>
    <span class="phase-time">${clock(p.at)}${confidence}</span>
    <span class="phase-facts">${facts.join('<span class="dot-sep"></span>')}</span>
    <span class="ring-spacer"></span>
    <span class="chev" aria-hidden="true"></span>
  </summary>
  <div class="phase-body">
    ${p.attack && p.defense ? `<h3 class="phase-part">${L('Nosso drop')}</h3>` : ''}
    ${p.attack?.otherGroup ? `<p class="hint">${L('Drop de outro grupo do nosso lado (outra guilda, outro caller): aparece aqui, mas ninguém é julgado nele.')}</p>` : ''}
    ${p.attack?.earlyOpen ? `<p class="hint">${earlyOpenLine(c, p.attack.earlyOpen, (x) => `<b>${esc(x)}</b>`)}</p>` : ''}
    ${p.attack ? renderAttack(c, p.attack, id, players) : ''}
    ${p.attack && p.defense ? `<h3 class="phase-part">${L('Engage inimigo')}</h3>` : ''}
    ${p.defense ? renderDefense(c, p.defense, id, players) : ''}
  </div>
</details>`
}

/**
 * A CC that opened the drop alone, well before its bulk (evaluate.ts earlyOpen): said in one line, since every
 * player's timing in the drop counts from the bulk, not from that first CC. `name` marks the player's name up.
 */
function earlyOpenLine(c: Ctx, o: NonNullable<AttackReport['earlyOpen']>, name: (s: string) => string = (s) => s): string {
  const { L, lang, spellName } = c
  return L('{tank} abriu com {spell} {s} s antes do grosso do drop: o tempo de cada um conta a partir do grosso.', {
    tank: name(o.name),
    spell: spellName(o.spell),
    s: (o.leadMs / 1000).toLocaleString(LOCALE[lang], { maximumFractionDigits: 1 }),
  })
}

/** A drop of this many of ours mixes the whole zerg: the group that landed together tells the count. */
const BIG_DROP_USERS = 12

/** The group that landed together inside a big drop (same spot, same second), and its weapons. */
function groupFact(c: Ctx, uses: NonNullable<AttackReport['sequence']>, players: Map<string, PlayerReport>): string {
  const { L } = c
  const firsts = new Map<string, { name: string; at: [number, number]; t: number }>()
  for (const u of uses)
    if (u.at && u.effectMs != null && !firsts.has(u.name)) firsts.set(u.name, { name: u.name, at: u.at as [number, number], t: u.effectMs })
  if (new Set(uses.map((u) => u.name)).size < BIG_DROP_USERS) return ''
  const group = syncedSubgroup([...firsts.values()])
  const weapons = new Map<string, number>()
  for (const n of group) {
    const w = (players.get(n)?.weapon ?? '').replace(/ \d\.\d$/, '')
    if (w) weapons.set(w, (weapons.get(w) ?? 0) + 1)
  }
  const top = [...weapons]
    .sort((x, y) => y[1] - x[1])
    .slice(0, 3)
    .map(([w, n]) => (n > 1 ? `${esc(w)} ×${n}` : esc(w)))
    .join(' · ')
  return fact(
    L('Grupo junto'),
    group.size >= 4 ? count(c, group.size, 'jogador', 'jogadores') : `<span class="dim">${L('ninguém junto')}</span>`,
    group.size >= 4 ? top : '',
    false,
    L(
      'Num drop do zerg inteiro, o grupo que soltou junto: as áreas a até 10 m umas das outras, no mesmo segundo. É a marca de quem dropou na contagem; o resto bateu em volta.',
    ),
  )
}

function renderAttack(c: Ctx, a: AttackReport, id: string, players: Map<string, PlayerReport>): string {
  const { L } = c
  const fu = a.followUp
  const uses = a.sequence ?? []
  const lanes = new Set(uses.map((x) => x.name)).size
  const picks = [...uses.map((x) => x.name), ...(a.setup ?? []).map((x) => x.name)]
  const setupOnly = new Set((a.setup ?? []).map((x) => x.name).filter((n) => !uses.some((u) => u.name === n))).size
  return `<div class="phase-summary">
    ${fact(L('Inimigos atingidos'), String(a.enemiesHit), '', false, L('Inimigos diferentes acertados pelas skills de drop, contados uma vez cada.'))}
    ${fact(L('Dano'), dmg(c, a.damage), a.spread80 != null ? L('80% das miras em {m} m', { m: a.spread80.toFixed(1) }) : '', false, L('Dano das skills de drop nos inimigos. "80% das miras em X m": o raio em volta do centro do drop onde caíram 80% das nossas skills; quanto menor, mais junto o drop.'))}
    ${groupFact(c, uses, players)}
    ${fact(L('Em 5 s'), fu.kills || fu.knockdowns ? [fu.kills ? count(c, fu.kills, 'abate', 'abates') : '', fu.knockdowns ? count(c, fu.knockdowns, 'derrubado', 'derrubados') : ''].filter(Boolean).join(' · ') : `<span class="dim">${L('ninguém caiu')}</span>`, '', false, L('Inimigos que caíram (derrubados ou mortos) nos 5 s depois do drop: o que o drop converteu.'))}
    ${enemyDefenseFact(c, a)}
  </div>
  <div class="viz">
    <figure class="panel-inset"><figcaption>${L('O drop, skill a skill')} ${playerPick(c, id, picks)} ${legend(
      c,
      [
        ['<span class="legend-icon"></span>', L('skill de drop (E) de um jogador, maior, no momento em que caiu (nº = ordem no drop)')],
        [
          '<span class="legend-icon small"></span>',
          L('as outras skills que ele usou em volta do drop (Q, W, armadura, capacete, bota, poção), com a tecla'),
        ],
        ['<span class="legend-icon setup"></span>', L('setup: CC ou purge que ele pôs nos inimigos (colorido, com o efeito embaixo)')],
        ['<span class="legend-icon faded"></span>', L('não acertou ninguém (ou acertou fora da visão de quem gravava)')],
        ['◇┄', L('cast: de quando ele começou até a skill cair')],
        ['<span class="t-good">■</span>', L('defesa inimiga queimada antes do drop')],
        ['<span class="t-bad">■</span>', L('defesa inimiga ativa quando o drop caiu')],
        ['<span class="t-good">✕</span>', L('inimigo que caiu depois do drop')],
        mapKey(c),
      ],
      L(
        '0 = primeira skill do drop (clique numa skill para medir a partir dela). Uma linha por jogador, na ordem em que usou. Nomes apagados: sem função de drop (cura, suporte). Roda do mouse = zoom no tempo.',
      ),
    )} <span class="zero-tip">${icon('alert')}${L('1ª skill errada? Clique na skill certa no gráfico para mudar o 0.')}</span></figcaption>
      <div class="chart-scroll"><div class="chart chart-timeline" data-chart="timeline" data-phase="${id}" style="--lanes:${lanes + setupOnly + 1}" role="img" aria-label="${L('O drop, skill a skill')}"></div></div></figure>
    <figure class="panel-inset"><figcaption>${L('Miras e inimigos')} ${playerPick(c, id, picks)} ${legend(
      c,
      [
        [
          '<span class="legend-num">1</span>',
          L('nossa skill (nº = ordem no drop), na cor da função: no centro do círculo, ou no começo do cone/linha (onde o jogador estava)'),
        ],
        [
          '<span class="legend-area"></span>',
          L('área da skill como o jogo desenha (círculo, cone ou linha; cone e linha saem de quem usou) · tracejada = não acertou ninguém'),
        ],
        [
          '<span class="t-accent">✦</span>',
          L(
            'centro do drop: onde as áreas das nossas skills se concentraram (o ponto do meio de todas) · círculo vermelho tracejado = 6 m',
          ),
        ],
        ['▲', L('na borda: mirou mais longe (a distância vem escrita)')],
        ['<span class="t-taken">●</span>', L('inimigo atingido pelo drop')],
        ['<span class="t-taken">○</span>', L('inimigo ali, não atingido')],
        ['<span class="t-good">✕</span>', L('inimigo que caiu depois do drop')],
      ],
      L(
        'Inimigos onde estavam quando o drop caiu (os apagados: posição aproximada). Roda do mouse = zoom · arraste = mover · ⤢ = tela cheia.',
      ),
    )}</figcaption>
      <div class="chart chart-radar" data-chart="radar" data-phase="${id}" role="img" aria-label="${L('Mapa das miras')}"></div></figure>
  </div>
  ${attackTables(c, a, players)}`
}

/** Why a player did not drop, as one verdict: could they have, or not (cooldown, too far, unseen…)? */
function dropVerdict(c: Ctx, r: AttackRow): { label: string; tone: Tone; order: number } {
  const { L } = c
  if (r.status === 'notUsed')
    return r.distance != null && r.reach != null && r.distance <= r.reach.total
      ? { label: L('Dava para dropar'), tone: 'bad', order: 0 }
      : { label: L('Não usou (posição não vista)'), tone: 'warn', order: 1 }
  if (r.status === 'far') return { label: L('Longe demais'), tone: 'neutral', order: 2 }
  if (r.status === 'cooldown' || r.status === 'maybeCooldown') return { label: L(statusOf(r.status).label), tone: 'neutral', order: 3 }
  return { label: L(statusOf(r.status).label), tone: 'neutral', order: 4 }
}

const COOLDOWN_STATE: Record<string, string> = { ready: 'pronta', cooldown: 'em recarga', maybe: 'talvez', unknown: '?' }

/** How far a player could have come: "skill 15 m + área 5 m + 17 m a pé em 3 s + Botas 7 m". */
function reachText(c: Ctx, r: NonNullable<AttackRow['reach']>): string {
  const { L, spellName } = c
  const parts = [L('skill {m} m', { m: r.skill })]
  if (r.area) parts.push(L('área {m} m', { m: r.area }))
  parts.push(L('{m} m a pé em {s} s', { m: r.walk, s: Math.round(r.seconds) }))
  if (r.bootsSpell)
    parts.push(
      r.boots
        ? `${spellName(r.bootsSpell)} ${r.boots} m`
        : `${spellName(r.bootsSpell)} ${r.bootsState === 'cooldown' ? L('em recarga') : '0 m'}`,
    )
  return parts.join(' + ')
}

/** Meters from a point to the drop's center, as a cell. */
const distFrom = (p: [number, number] | null, center: [number, number] | null) =>
  p && center ? `${Math.hypot(p[0] - center[0], p[1] - center[1]).toFixed(1)} m` : '—'

/** Our side of the drop: every skill in the order it landed, and who did not drop and why. */
function attackTables(c: Ctx, a: AttackReport, players: Map<string, PlayerReport>): string {
  const { L, signed, spellName } = c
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
        ? ` <span class="boost" title="${L('Acelerou a recarga desde o drop anterior: {x}', { x: esc(boostText(c, r.boosts)) })}">↻</span>`
        : ''
      const victims = e.victims?.length ? ` title="${esc(e.victims.join(', '))}"` : ''
      return `<tr${rowAttrs(e.name)}${e.role ? '' : ' class="outside"'}><td class="num dim">${i + 1}</td><td class="num mono" data-ms="${e.effectMs ?? e.castMs}">${signed((e.effectMs ?? e.castMs) - ref)}</td>
        <td>${whoCell(c, e.name, null, players, 18)}${boost}</td><td>${skillCell(c, e.name, e.spell, players, 18)}</td>
        <td class="dim">${e.roleLabel ? esc(e.roleLabel) : e.job ? esc(e.job) : L('sem função de drop')}</td>
        <td class="num"${victims}>${e.effectMs == null && !e.enemies ? `<span class="dim">${L('errou')}</span>` : e.enemies || '—'}</td><td class="num">${dmg(c, e.damage)}</td>
        <td class="num">${distFrom(e.at ?? e.aim ?? null, a.reference)}</td></tr>`
    })
    .join('')
  const absentRows = absent
    .map((r) => ({ r, v: dropVerdict(c, r) }))
    .sort((x, y) => x.v.order - y.v.order)
    .map(({ r, v }) => {
      const reach = r.reach ? `<span title="${esc(reachText(c, r.reach))}">≈ ${r.reach.total.toFixed(1)} m</span>` : '—'
      return `<tr${rowAttrs(r.name)}><td>${whoCell(c, r.name, null, players, 18)}</td><td class="dim">${esc(r.roleLabel)}</td>
        <td>${r.cooldown ? L(COOLDOWN_STATE[r.cooldown.state] ?? '?') : '—'}</td>
        <td class="num">${r.distance == null ? `<span class="dim">${L('não vista')}</span>` : `${r.distance.toFixed(1)} m`}</td><td class="num">${reach}</td>
        <td><span class="badge tone-${v.tone}" title="${esc(r.issues.join(' · '))}">${esc(v.label)}</span>${
          setupOf(r.name).length
            ? `<div class="sub">${L('fez setup:')} ${setupOf(r.name)
                .map((x) => `${esc(spellName(x.spell))} (${esc(effectLabel(c, x.effect))})`)
                .join(', ')}</div>`
            : ''
        }</td></tr>`
    })
    .join('')
  const setupRows = setup
    .map(
      (
        x,
      ) => `<tr${rowAttrs(x.name)}><td class="num mono" data-ms="${x.castMs}">${signed(x.castMs - ref)}</td><td>${whoCell(c, x.name, null, players, 18)}</td><td>${skillCell(c, x.name, x.spell, players, 18)}</td>
        <td>${esc(effectLabel(c, x.effect))}</td><td class="num" title="${esc(x.enemies.join(', '))}">${x.enemies.length}</td><td class="dim">${x.role ? esc(x.role) : x.job ? esc(x.job) : L('sem função de drop')}</td></tr>`,
    )
    .join('')
  return `<div class="attack-tables">
    <figure class="panel-inset"><figcaption>${L('Ordem em que as skills caíram')}${tip(L('momento a partir da primeira skill do drop (ou da clicada no gráfico) · inimigos: passe o mouse para ver quem · dist. = do meio da área da skill ao centro do drop · aliados sem função de drop (cura, suporte) esmaecidos'))}</figcaption>
      <div class="table-scroll"><table class="grid-table compact sequence">
        <thead><tr><th class="num">#</th><th class="num">${L('Momento')}</th><th>${L('Jogador')}</th><th>Skill</th><th>${L('Função')}</th><th class="num">${L('Inimigos')}</th><th class="num">${L('Dano')}</th><th class="num">${L('Dist.')}</th></tr></thead>
        <tbody>${seqRows}</tbody></table>${filterEmpty(c)}</div></figure>
    ${
      setupRows
        ? `<figure class="panel-inset"><figcaption>${L('Setup do drop')}${tip(L('CC e purge nos inimigos de 3 s antes do drop até 2 s depois dele, com skills que não são a de drop (o stun, o silêncio, o puxão, os buffs tirados) · inimigos: passe o mouse para ver quem'))}</figcaption>
      <div class="table-scroll"><table class="grid-table compact sequence">
        <thead><tr><th class="num">${L('Momento')}</th><th>${L('Jogador')}</th><th>Skill</th><th>${L('Efeito')}</th><th class="num">${L('Inimigos')}</th><th>${L('Função')}</th></tr></thead>
        <tbody>${setupRows}</tbody></table>${filterEmpty(c)}</div></figure>`
        : ''
    }
    ${
      absentRows
        ? `<figure class="panel-inset"><figcaption>${L('Quem não dropou')}${tip(L('distância de onde estava quando o drop abriu · alcance = skill + área + a pé + bota (se pronta); passe o mouse para ver a conta'))}</figcaption>
      <div class="table-scroll"><table class="grid-table compact sequence">
        <thead><tr><th>${L('Jogador')}</th><th>${L('Função')}</th><th>Skill</th><th class="num">${L('Distância')}</th><th class="num">${L('Alcance')}</th><th>${L('Veredito')}</th></tr></thead>
        <tbody>${absentRows}</tbody></table>${filterEmpty(c)}</div></figure>`
        : ''
    }
  </div>`
}

const effectLabel = (c: Ctx, e: string) => c.L(EFFECT_LABELS[e] ?? e)

/** The enemy's defensive answers around our drop: burned before it (bait worked) or up when it landed. */
function enemyDefenseFact(c: Ctx, a: AttackReport): string {
  const { L, signed } = c
  const burned = a.enemyDefenses.filter((d) => d.timing === 'burned')
  const active = a.enemyDefenses.filter((d) => d.timing === 'active')
  const list = (xs: AttackReport['enemyDefenses']) => xs.map((d) => `${d.label} · ${d.name} ${signed(d.offsetMs)}`).join('\n')
  const info = L(
    'Defesas inimigas (escudos, imunidades, cleanses de área) em volta do nosso drop. Queimada antes: usada antes de o drop cair, ou seja, a isca funcionou. Ativa no drop: estava de pé quando o drop caiu e segurou parte dele.',
  )
  if (!a.enemyDefenses.length) return fact(L('Defesas inimigas'), `<span class="dim">${L('nenhuma vista')}</span>`, '', false, info)
  return fact(
    L('Defesas inimigas'),
    [
      burned.length
        ? `<span class="t-good" title="${esc(list(burned))}">${L(burned.length > 1 ? '{n} queimadas antes' : '{n} queimada antes', { n: burned.length })}</span>`
        : '',
      active.length
        ? `<span class="t-bad" title="${esc(list(active))}">${L(active.length > 1 ? '{n} ativas no drop' : '{n} ativa no drop', { n: active.length })}</span>`
        : '',
    ]
      .filter(Boolean)
      .join('<br>'),
    L('passe o mouse para ver quais'),
    false,
    info,
  )
}

/** The engage ally by ally (client.ts defense()): lanes = enemies + each ally hit + defenders not hit. */
function defenseChart(c: Ctx, d: DefenseReport, id: string): string {
  const { L, lang } = c
  const hit = d.survival.filter((s) => s.hit || s.fall)
  const lanes = 1 + hit.length + d.players.filter((p) => !hit.some((s) => s.name === p.name)).length
  // everyone on the chart: hit, defenders, and whoever helped them
  const names = [
    ...new Set([
      ...hit.map((s) => s.name),
      ...d.players.map((p) => p.name),
      ...hit.flatMap((s) => (s.helpTimeline ?? []).map((x) => x.name)),
    ]),
  ].sort((a, b) => a.localeCompare(b, LOCALE[lang]))
  return `<figure class="panel-inset"><figcaption>${L('O engage, aliado a aliado')} ${playerPick(c, id, names)} ${legend(
    c,
    [
      ['<span class="t-taken">▲</span>', L('skill inimiga (nº = ordem, como na tabela e no mapa); na linha de um aliado: o acertou')],
      ['<span class="t-good">■</span>', L('o que o aliado usou em si (poção, armadura, capacete, botas)')],
      [
        '<span class="t-help">●</span>',
        L('ajuda que chegou de outro aliado (cura, escudo, cleanse…); passe o mouse: se a skill dele já estava pronta e quanto demorou'),
      ],
      [
        '<span class="legend-slow"></span>',
        L(
          'ajuda que podia ter vindo antes: a skill estava pronta, o aliado já tinha sido atingido e quem ajudou estava no alcance, e chegou 1.5 s+ depois',
        ),
      ],
      ['◆', L('reação da função defensiva')],
      ['<span class="t-bad">✕</span>', L('aliado caiu (vermelho = morreu, amarelo = derrubado)')],
    ],
    L('0 = início do engage. Uma linha por aliado atingido, na ordem em que foi acertado. Nome em vermelho = morreu.'),
  )}</figcaption>
    <div class="chart-scroll"><div class="chart chart-defense" data-chart="defense" data-phase="${id}" style="--lanes:${lanes}" role="img" aria-label="${L('O engage inimigo, aliado a aliado')}"></div></div></figure>`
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

function legend(c: Ctx, items: [string, string][], note = '', layers: { phase: string; list: Layer[] } | null = null): string {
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
function playerPick(c: Ctx, id: string, names: string[]): string {
  const { L, lang } = c
  const sorted = [...new Set(names)].sort((a, b) => a.localeCompare(b, LOCALE[lang]))
  return `<select class="lane-filter" data-lane-filter="${id}" aria-label="${L('Mostrar só um jogador')}"><option value="">${L('Todos os jogadores')}</option>${sorted
    .map((n) => `<option value="${esc(n)}">${esc(n)}</option>`)
    .join('')}</select>`
}

/** The zone's map under both maps (the colors of game-data names/minimaps). */
const mapKey = ({ L }: Ctx): [string, string] => [
  '<span class="legend-map"></span>',
  L(
    'mapa do jogo, na posição real, nas cores do minimapa: chão claro na cor do bioma (mais claro = mais alto), pedras e penhascos escuros, <span style="color:#5b9be0">água</span>, <span style="color:#e3aa8c">estrada</span>, construções em cinza; o escuro em volta fica fora da zona · role para afastar e ver onde no mapa foi a luta',
  ),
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

/** Defense statuses that expected a reaction (the others: cooldown, out of reach, down, unseen, no danger). */
const EXPECTED = new Set(['ok', 'late', 'early', 'notUsed'])

/** The top of a defense: who came, what it cost, and how many of each defensive role reacted. */
function defenseSummary(c: Ctx, d: DefenseReport): string {
  const { L, num } = c
  const guilds = [...new Set(d.enemies.map((e) => e.guild).filter(Boolean))]
  const dead = d.survival.filter((x) => x.died).length
  const roles = d.groups
    .map((g) => {
      // only who was expected to react counts: on cooldown, out of reach, down, unseen or no danger is not a miss
      const mine = d.players.filter((p) => p.role === g.role)
      const used = mine.filter((p) => p.offsetMs != null).length
      const of = mine.filter((p) => p.offsetMs != null || EXPECTED.has(p.status)).length
      const calm = mine.some((p) => p.status === 'calm')
      return { label: g.label, used, of, calm, any: mine.length }
    })
    .filter((r) => r.any > 0)
    .map((r) => {
      if (!r.of)
        return `<li><span class="ps-dot tone-neutral"></span>${esc(r.label)}<b class="dim">${r.calm ? L('não precisou') : L('ninguém em condição')}</b></li>`
      const tone = r.used === r.of ? 'good' : r.used ? 'warn' : 'bad'
      return `<li><span class="ps-dot tone-${tone}"></span>${esc(r.label)}<b>${L('{a} de {b}', { a: r.used, b: r.of })}</b></li>`
    })
    .join('')
  return `<div class="phase-summary">
    ${fact(L('Quem atacou'), guilds.length ? guilds.map(esc).join('<br>') : '?')}
    ${fact(L('Dano recebido'), num(d.damageTaken), '', false, L('Dano que o engage causou nos nossos jogadores, do começo dele até alguns segundos depois. Abaixo de 1.000 a fase aparece como "sem impacto".'))}
    ${fact(L('Aliados atingidos'), String(d.ourPlayersHit), dead ? `<span class="t-bad">${count(c, dead, 'morto', 'mortos')}</span>` : L('ninguém morreu'), false, L('Aliados diferentes acertados pelas skills do engage.'))}
    ${roles ? fact(L('Reagiram (função defensiva)'), `<ul class="ps-roles">${roles}</ul>`, '', true, L('Para cada função defensiva (quem abre a proteção, quem limpa…), quantos dos jogadores dela usaram a skill de defesa a tempo neste engage.')) : ''}
  </div>`
}

function renderDefense(c: Ctx, d: DefenseReport, id: string, players: Map<string, PlayerReport>): string {
  const { L, signed, spellName } = c
  const summary = defenseSummary(c, d)
  const rows = bySeverity(d.players, defenseSeverity)
    .map((r) => {
      const s = defenseStatusOf(r.status)
      return `<tr${rowAttrs(r.name)}><td><span class="swatch" style="--c:${esc(safeColor(r.color))}"></span><b>${esc(r.name)}</b><div class="sub">${esc(spellName(r.spell))}</div></td><td class="dim">${esc(r.roleLabel)}</td>
        <td class="num mono">${r.offsetMs == null ? '—' : signed(r.offsetMs)}</td><td><span class="badge tone-${s.tone}">${L(s.label)}</span>${r.issues.length ? `<div class="sub">${r.issues.map(esc).join(' · ')}</div>` : ''}</td></tr>`
    })
    .join('')
  // the front line against the engage, in the same table: who put CC on the enemies opening it, and
  // who could have (a CC skill ready, an engager within reach)
  const stopRows = [
    ...(d.stoppers?.did ?? []).map(
      (
        x,
      ) => `<tr${rowAttrs(x.name)}><td><b>${esc(x.name)}</b><div class="sub">${esc(spellName(x.spell))}</div></td><td class="dim">${L('Estopar o engage')}</td>
        <td class="num mono">${signed(x.offsetMs)}</td><td><span class="badge tone-good">${L('Estopou')}</span><div class="sub">${L('CC em {x}', { x: x.enemies.map(esc).join(', ') })}</div></td></tr>`,
    ),
    ...(d.stoppers?.could ?? []).map(
      (
        x,
      ) => `<tr${rowAttrs(x.name)}><td><b>${esc(x.name)}</b><div class="sub">${esc(spellName(x.spell))}</div></td><td class="dim">${L('Estopar o engage')}</td>
        <td class="num mono">—</td><td><span class="badge tone-warn">${L('Podia estopar')}</span><div class="sub">${L('skill pronta, a {d} m de quem abriu o engage (alcance ≈ {r} m)', { d: x.distance.toFixed(1), r: x.reach.toFixed(1) })}</div></td></tr>`,
    ),
  ].join('')
  const table =
    rows || stopRows
      ? `<div class="table-scroll"><table class="grid-table">
    <thead><tr><th>${L('Jogador')}</th><th>${L('Reação')}</th><th class="num">${L('Momento')}</th><th>Status</th></tr></thead>
    <tbody>${rows}${stopRows}</tbody>
  </table>${filterEmpty(c)}</div>`
      : `<p class="dim">${L('Nenhum jogador com função defensiva estava na luta.')}</p>`
  return `${summary}
  ${defenseChart(c, d, id)}
  ${table}
  ${survivalTable(c, d)}
  ${helpTable(c, d, players)}
  ${enemyAttackSection(c, d, id, players)}`
}

/** Who helped hold the engage: healing on the other allies and support skills put on them, when. */
function helpTable(c: Ctx, d: DefenseReport, players: Map<string, PlayerReport>): string {
  const { L, signed } = c
  const help = d.help ?? []
  if (!help.length) return ''
  const rows = help
    .map(
      (h) => `<tr${rowAttrs(h.name)}><td>${whoCell(c, h.name, null, players, 18)}</td>
        <td class="num">${dmg(c, h.healing)}</td><td class="num dim">${dmg(c, h.overheal)}</td>
        <td><span class="skills-inline">${h.support
          .map(
            (x) =>
              `${skillCell(c, h.name, x.spell, players, 18)} <span class="dim">${L('em {n}', { n: x.allies })} · ${signed(x.offsetMs)}</span>`,
          )
          .join('')}</span></td></tr>`,
    )
    .join('')
  return `<figure class="panel-inset"><figcaption>${L('Quem ajudou a defender')}${tip(L('cura e skills de suporte em aliados atingidos durante o engage · momento = primeiro uso, relativo ao engage · defesas que só protegem quem usa (Pureza, Dragão, Clérigo) não entram · quem estopou o engage está na tabela de reações'))}</figcaption>
  <div class="table-scroll"><table class="grid-table compact sequence">
    <thead><tr><th>${L('Jogador')}</th><th class="num">${L('Cura')}</th><th class="num">Overheal</th><th>${L('Skills em aliados')}</th></tr></thead>
    <tbody>${rows}</tbody></table>${filterEmpty(c)}</div></figure>`
}

// --- single events: deaths and kills outside every drop -----------------------------------

/** Seconds before the fall, as "-3.2 s" ("0 s" at the fall). */
const beforeFall = ({ lang }: Ctx, ms: number) =>
  Math.abs(ms) < 50 ? '0 s' : `${lang === 'en' ? (ms / 1000).toFixed(1) : (ms / 1000).toFixed(1).replace('.', ',')} s`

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
  c: Ctx,
  s: SingleFall,
  id: string,
  index: number,
  players: Map<string, PlayerReport>,
  startSec: number,
  phases: PhaseReport[],
  bi: number,
): string {
  const { L, clock } = c
  // where it happened: a phase (its card has the full analysis) or outside every phase
  const ph = s.phase != null ? phases[s.phase] : undefined
  const ctx = ph
    ? `<button type="button" class="ev-ctx ctx-${ph.kind}" data-open-phase="b${bi}p${s.phase}" data-tip="${L('Aconteceu durante esta fase: o card dela tem a análise completa (quem dropou, quem defendeu, quem caiu). Clique para abrir.')}">${esc(L(KIND[ph.kind]?.label ?? ph.kind))} ${String((s.phase as number) + 1).padStart(2, '0')} →</button>`
    : `<span class="ev-ctx ctx-out" data-tip="${L('Fora de qualquer drop ou engage: um pick, alguém pego sozinho, uma troca entre os drops.')}">${L('fora de drop')}</span>`
  const verb = L(s.ours ? (s.type === 'death' ? 'morreu' : 'foi derrubado') : s.type === 'death' ? 'abatido' : 'derrubado')
  const tone = s.ours ? 't-bad' : 't-good'
  const top = s.attackers[0]
  const helped = s.help.reduce((n, x) => n + x.healing, 0)
  const facts = [
    `<span class="${tone}"><b>${esc(s.victim)}</b> ${verb}</span>`,
    s.by ? L('por <b>{name}</b>', { name: esc(s.by) }) : '',
    s.attackers.length ? count(c, s.attackers.length, 'atacante', 'atacantes') : '',
  ].filter(Boolean)
  const attackerRows = s.attackers
    .map(
      (a) => `<tr${rowAttrs(a.name)}><td>${whoCell(c, a.name, a.guild, players, 20)}</td><td class="num">${dmg(c, a.damage)}</td>
        <td class="num dim">${s.damage ? `${Math.round((a.damage / s.damage) * 100)}%` : '—'}</td><td class="num dim">${a.hits}</td>
        <td><span class="skills-inline">${a.spells
          .slice(0, 4)
          .map((x) => `${skillCell(c, a.name, x.spell, players, 18)} <span class="dim">${dmg(c, x.damage)}</span>`)
          .join('')}</span></td></tr>`,
    )
    .join('')
  const sequenceRows = s.sequence
    .map((l) => {
      const what =
        l.kind === 'damage'
          ? `<span class="t-taken">−${dmg(c, l.amount)}</span>`
          : l.kind === 'heal'
            ? `<span class="t-good">+${dmg(c, l.amount)}</span>`
            : `<span class="t-warn">${esc(L(CC_LABEL[l.cc ?? ''] ?? l.cc ?? 'CC'))}</span>`
      return `<tr${rowAttrs(l.name)}><td class="num mono">${beforeFall(c, l.offsetMs)}</td><td>${whoCell(c, l.name, null, players, 18)}</td>
        <td>${skillCell(c, l.name, l.spell, players, 18)}</td><td>${what}${l.count > 1 ? ` <span class="dim">×${l.count}</span>` : ''}</td></tr>`
    })
    .join('')
  const helpRows = s.help
    .map(
      (x) => `<tr${rowAttrs(x.name)}><td>${whoCell(c, x.name, null, players, 18)}</td><td class="num">${dmg(c, x.healing)}</td>
        <td><span class="skills-inline">${x.spells.map((y) => skillCell(c, x.name, y.spell, players, 18)).join('')}</span></td></tr>`,
    )
    .join('')
  const own = s.own.length
    ? `<span class="skills-inline">${s.own
        .map((o) => `${skillCell(c, s.victim, o.spell, players, 18)} <span class="dim">${beforeFall(c, o.offsetMs)}</span>`)
        .join('')}</span>`
    : `<span class="dim">${L('nenhuma skill vista nos 15 s antes')}</span>`
  const summary = `<div class="phase-summary">
    ${fact(L(s.ours ? 'Quem caiu' : 'Inimigo'), whoCell(c, s.victim, s.victimGuild, players, 22))}
    ${fact(L(s.ours ? 'Matou' : 'Golpe final'), s.by ? whoCell(c, s.by, s.byGuild, players, 22) : `<span class="dim">${L('não visto')}</span>`)}
    ${fact(L('Tempo até cair'), s.ttkMs != null ? beforeFall(c, s.ttkMs).replace('-', '') : '—', L('do primeiro golpe visto à queda'))}
    ${fact(L('Dano recebido'), dmg(c, s.damage), top ? L('{p}% de {name}', { p: Math.round((top.damage / Math.max(1, s.damage)) * 100), name: esc(top.name) }) : '')}
    ${fact(
      L('Ajuda recebida'),
      helped ? `+${dmg(c, helped)}` : `<span class="dim">${L('nenhuma cura de aliado')}</span>`,
      `${count(c, s.help.length, 'aliado ajudou', 'aliados ajudaram')}${s.healing > helped ? ` · ${L('+{d} da própria cura', { d: dmg(c, s.healing - helped) })}` : ''}`,
    )}
  </div>`
  const names = [...new Set([s.victim, ...(s.by ? [s.by] : []), ...s.attackers.map((a) => a.name), ...s.help.map((h) => h.name)])].map(
    searchKey,
  )
  // a fall out of every recorder's view (a big fight, one recorder): only who fell and who killed are known;
  // one line instead of four empty tables
  const unseen = !s.attackers.length && !s.sequence.length && !s.help.length && !s.own.length
  const body = unseen
    ? `${summaryUnseen(c, s, players)}<p class="hint">${L('Caiu fora da visão de quem gravava: o jogo avisou a morte e quem matou, mas nenhum golpe, cura ou skill dos 15 s antes chegou à gravação.')}</p>`
    : null
  return `<details class="phase kind-single reveal" id="${id}" data-kind="single" data-ctx="${ph ? ph.kind : 'out'}" data-ours="${s.ours ? 1 : 0}" data-sec="${(startSec + s.offsetMs / 1000).toFixed(1)}" data-start="${(startSec + s.offsetMs / 1000 - 15).toFixed(1)}" data-end="${(startSec + s.offsetMs / 1000).toFixed(1)}" data-players="${esc(names.join('|'))}">
  <summary>
    <span class="phase-index">${String(index).padStart(2, '0')}</span>
    <span class="kind-tag kind-${s.ours ? 'defense' : 'attack'}">${L(s.ours ? (s.type === 'death' ? 'Morte' : 'Derrubado') : s.type === 'death' ? 'Abate' : 'Derrubada')}</span>
    <span class="phase-time">${clock(s.at)}${ctx}</span>
    <span class="phase-facts">${facts.join('<span class="dot-sep"></span>')}${unseen ? `<span class="dot-sep"></span><span class="dim">${L('fora da visão')}</span>` : ''}</span>
    <span class="ring-spacer"></span>
    <span class="chev" aria-hidden="true"></span>
  </summary>
  <div class="phase-body">
    ${
      body ??
      `${summary}
    <figure class="panel-inset"><figcaption>${L('Quem deu dano')}${tip(L(s.ours ? 'nos 15 s antes da queda · % = parte do dano que ele recebeu' : 'nos 15 s antes da queda · % = parte do dano que o inimigo recebeu'))}</figcaption>
      ${
        attackerRows
          ? `<div class="table-scroll"><table class="grid-table compact sequence"><thead><tr><th>${L('Jogador')}</th><th class="num">${L('Dano')}</th><th class="num">%</th><th class="num">${L('Golpes')}</th><th>Skills</th></tr></thead><tbody>${attackerRows}</tbody></table>${filterEmpty(c)}</div>`
          : `<p class="dim">${L('Nenhum dano visto (fora da visão de quem gravava).')}</p>`
      }</figure>
    <figure class="panel-inset"><figcaption>${L('O que aconteceu, em ordem')}${tip(L(s.ours ? 'tempo até a queda · dano, cura e CC que ele recebeu (golpes seguidos da mesma skill juntos)' : 'tempo até a queda · dano, cura e CC que o inimigo recebeu (golpes seguidos da mesma skill juntos)'))}</figcaption>
      ${
        sequenceRows
          ? `<div class="table-scroll"><table class="grid-table compact sequence"><thead><tr><th class="num">${L('Momento')}</th><th>${L('Quem')}</th><th>Skill</th><th>${L('Efeito')}</th></tr></thead><tbody>${sequenceRows}</tbody></table>${filterEmpty(c)}</div>`
          : `<p class="dim">${L('Nada visto antes da queda.')}</p>`
      }</figure>
    <div class="attack-tables">
      <figure class="panel-inset"><figcaption>${L('Ajuda recebida')}</figcaption>
        ${
          helpRows
            ? `<div class="table-scroll"><table class="grid-table compact sequence"><thead><tr><th>${L('Aliado')}</th><th class="num">${L('Cura')}</th><th>Skills</th></tr></thead><tbody>${helpRows}</tbody></table>${filterEmpty(c)}</div>`
            : `<p class="dim">${L('Ninguém ajudou (ou fora da visão de quem gravava).')}</p>`
        }</figure>
      <figure class="panel-inset"><figcaption>${L(s.ours ? 'O que ele usou' : 'O que o inimigo usou')} <span class="hint">${L('as próprias skills nos 15 s antes')}</span></figcaption>
        <p>${own}</p></figure>
    </div>`
    }
  </div>
</details>`
}

/** An unseen fall's summary: who fell and who killed, nothing else is known. */
function summaryUnseen(c: Ctx, s: SingleFall, players: Map<string, PlayerReport>): string {
  const { L } = c
  return `<div class="phase-summary">
    ${fact(L(s.ours ? 'Quem caiu' : 'Inimigo'), whoCell(c, s.victim, s.victimGuild, players, 22))}
    ${fact(L(s.ours ? 'Matou' : 'Golpe final'), s.by ? whoCell(c, s.by, s.byGuild, players, 22) : `<span class="dim">${L('não visto')}</span>`)}
  </div>`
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

function whoCell(c: Ctx, name: string, guild: string | null, players: Map<string, PlayerReport>, size = 26): string {
  const { L } = c
  // the caster of a heal or a hit the recorders saw land but never saw cast
  if (!name || name === '?') return `<span class="who"><span><b class="dim">${L('não visto')}</b></span></span>`
  const p = players.get(name)
  return `<span class="who">${p?.weaponId ? iconImg('item', p.weaponId, size) : ''}<span><b>${esc(name)}</b>${guild ? `<span class="sub">${esc(guild)}</span>` : ''}</span></span>`
}

function skillCell(c: Ctx, name: string, spell: string, players: Map<string, PlayerReport>, size = 22): string {
  const { spellName } = c
  if (!spell) return '—'
  const key = keyOf(players.get(name), spell)
  return `<span class="skill">${iconImg('spell', spell, size)}${key ? `<kbd>${esc(key)}</kbd>` : ''}<span>${esc(spellName(spell))}</span></span>`
}

const dmg = (c: Ctx, v: number) => (v ? c.num(v) : '—')

/** The enemy's side of the engage: order their skills landed, who dealt the damage, what killed, where. */
function enemyAttackSection(c: Ctx, d: DefenseReport, id: string, players: Map<string, PlayerReport>): string {
  const { L, signed } = c
  const a = d.enemyAttack
  if (!a || (!a.sequence.length && !a.deaths.length)) return ''
  const sequence = a.sequence
    .map(
      (e, i) => `<tr><td class="num dim">${i + 1}</td><td class="num mono">${signed(e.offsetMs)}</td>
        <td>${whoCell(c, e.name, null, players, 18)}</td><td>${skillCell(c, e.name, e.spell, players, 18)}</td>
        <td class="num">${dmg(c, e.damage)}</td><td class="num">${e.allies || '—'}</td></tr>`,
    )
    .join('')
  const byEnemy = a.byEnemy
    .slice(0, 12)
    .map(
      (
        e,
      ) => `<tr><td>${whoCell(c, e.name, null, players, 18)}</td><td class="num">${dmg(c, e.damage)}</td><td class="num">${e.kills || '—'}</td>
        <td><span class="skills-inline">${e.spells.map((s) => `${skillCell(c, e.name, s.spell, players, 18)} <span class="dim">${dmg(c, s.damage)}</span>`).join('')}</span></td></tr>`,
    )
    .join('')
  const deaths = a.deaths
    .map(
      (
        x,
      ) => `<li${rowAttrs(x.name)}><div class="death-head">${whoCell(c, x.name, null, players)}<span class="badge tone-bad">${L('Morreu {t}', { t: signed(x.offsetMs) })}</span>${x.by ? `<span class="dim">${L('por <b>{name}</b>', { name: esc(x.by) })}</span>` : ''}</div>
        ${
          x.sources.length
            ? `<div class="death-sources">${x.sources.map((s) => `<div class="skill-line">${skillCell(c, s.name, s.spell, players)} <span class="dim">${L('de {name}', { name: esc(s.name) })} · ${dmg(c, s.damage)}</span></div>`).join('')}</div>`
            : `<div class="sub">${L('o dano que matou não chegou a nenhum gravador (longe de quem gravava)')}</div>`
        }</li>`,
    )
    .join('')
  const unseen = a.sequence.filter((e) => !e.damage).length
  return `<details class="enemy-attack"><summary>${L('Ataque inimigo')} <span class="hint">${L('{s} skills em ordem · {e} inimigos causaram dano · {d} mortes', { s: a.sequence.length, e: a.byEnemy.length, d: a.deaths.length })}</span></summary>
  <div class="enemy-attack-grid">
    <figure class="panel-inset"><figcaption>${L('Ordem em que as skills caíram')}${tip(L('0 = início do engage') + (unseen ? L(' · dano — = nenhum acerto visto (errou, ou acertou fora da visão de quem gravava)') : '') + L(' · ataques básicos ficam de fora'))}</figcaption>
      <div class="table-scroll"><table class="grid-table compact sequence">
        <thead><tr><th class="num">#</th><th class="num">${L('Momento')}</th><th>${L('Inimigo')}</th><th>Skill</th><th class="num">${L('Dano')}</th><th class="num">${L('Aliados')}</th></tr></thead>
        <tbody>${sequence}</tbody></table></div></figure>
    <figure class="panel-inset"><figcaption>${L('Onde aconteceu')} ${playerPick(c, id, [...a.sequence.flatMap((e) => e.victims ?? []), ...a.deaths.map((x) => x.name)])} ${legend(
      c,
      [
        [
          '<span class="legend-num enemy">1</span>',
          L(
            'skill inimiga (nº = ordem), no centro do círculo ou no começo do cone/linha (onde o inimigo estava); em volta, a área como o jogo desenha',
          ),
        ],
        ['<span class="t-bad">✕</span>', L('aliado que morreu, onde morreu')],
        ['<span class="t-good">●</span>', L('aliado atingido que sobreviveu')],
        ['<span class="t-taken">▲</span>', L('inimigo, onde lançou a skill')],
        ['┄', L('skill → aliado que ela acertou')],
        ['<span class="t-warn">→</span>', L('puxão ou empurrão num aliado')],
        mapKey(c),
      ],
      L('Roda do mouse = zoom · arraste = mover · ⤢ = tela cheia.'),
      { phase: id, list: ENEMY_MAP_LAYERS },
    )}</figcaption>
      <div class="chart chart-enemy-map" data-chart="enemyMap" data-phase="${id}" role="img" aria-label="${L('Mapa do ataque inimigo')}"></div></figure>
  </div>
  ${
    byEnemy
      ? `<figure class="panel-inset"><figcaption>${L('Quem causou o dano')} <span class="hint">${L('dano em aliados visto pelos gravadores')}</span></figcaption>
    <div class="table-scroll"><table class="grid-table compact sequence">
      <thead><tr><th>${L('Inimigo')}</th><th class="num">${L('Dano')}</th><th class="num">${L('Abates')}</th><th>${L('Skills principais')}</th></tr></thead>
      <tbody>${byEnemy}</tbody></table></div></figure>`
      : ''
  }
  ${deaths ? `<figure class="panel-inset"><figcaption>${L('O que matou cada aliado')} <span class="hint">${L('dano recebido nos 6s antes da morte')}</span></figcaption><ul class="deaths">${deaths}</ul></figure>` : ''}
</details>`
}

const SURVIVAL_COLUMNS: { kind: string; label: string }[] = [
  { kind: 'potion', label: 'Poção' },
  { kind: 'armor', label: 'Armadura' },
  { kind: 'head', label: 'Capacete' },
  { kind: 'shoes', label: 'Botas' },
]

/** Who was hit by the engage and what they used to survive (potion, armor/helmet/boots skills). */
function survivalTable(c: Ctx, d: DefenseReport): string {
  const { L, signed, num, spellName } = c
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
          `<span class="used${late ? ' off' : ''}" title="${esc(spellName(a.spell))} · ${signed(a.offsetMs)}${late ? L(' · fora da janela da função') : ''}">${iconImg('spell', a.spell, 24)}<span class="dim mono">${signed(a.offsetMs)}</span></span>`,
      )
      .join('')}</td>`
  }
  // reports from before the help data have no column
  const helped = rows.some((s) => s.helpedBy !== undefined)
  const helpCell = (s: SurvivalRow) => {
    const list = s.helpedBy ?? []
    if (!list.length) return s.died ? `<span class="t-bad">${L('ninguém')}</span>` : '<span class="dim">—</span>'
    return `<span class="help-list">${list
      .slice(0, 3)
      .map(
        (h) =>
          // the skills first and big; who and how much healed, small beside them
          `<span class="helper">${
            h.spells.length
              ? `<span class="help-skills">${h.spells.map((x) => `<span title="${esc(spellName(x))} · ${esc(h.name)}">${iconImg('spell', x, 22)}</span>`).join('')}</span>`
              : ''
          }<span class="helper-text"><span>${esc(h.name)}</span>${h.healing ? `<small title="${L('cura efetiva')}">${num(h.healing)}</small>` : ''}</span></span>`,
      )
      .join('')}${list.length > 3 ? `<span class="dim">+${list.length - 3}</span>` : ''}</span>`
  }
  const outcome = (s: SurvivalRow) =>
    s.died
      ? `<span class="badge tone-bad">${L('Morreu')}</span>`
      : s.knockedDown
        ? `<span class="badge tone-warn">${L('Derrubado')}</span>`
        : `<span class="badge tone-good">${L('Sobreviveu')}</span>`
  return `<figure class="panel-inset survival"><figcaption>${L('Sobrevivência no engage')} <span class="hint">${count(c, rows.filter((s) => s.hit).length, 'atingido', 'atingidos')} · ${L('{n} poção', { n: count(c, used, 'tomou', 'tomaram') })}</span>${tip(
    L('momento relativo ao engage') + (helped ? L(' · ajuda recebida: cura e skills de aliados (nos mortos, nos 6 s antes da morte)') : ''),
  )}</figcaption>
  <div class="table-scroll"><table class="grid-table compact">
    <thead><tr><th>${L('Jogador')}</th><th class="num">${L('Dano recebido')}</th>${SURVIVAL_COLUMNS.map((c) => `<th>${L(c.label)}</th>`).join('')}<th>${L('Resultado')}</th>${
      helped ? `<th>${L('Ajuda recebida')}</th>` : ''
    }</tr></thead>
    <tbody>${rows
      .map(
        (s) => `<tr${rowAttrs(s.name)}><td><b>${esc(s.name)}</b></td><td class="num">${s.damageTaken ? num(s.damageTaken) : '—'}</td>
        ${SURVIVAL_COLUMNS.map((c) => cell(s, c.kind)).join('')}<td>${outcome(s)}</td>${helped ? `<td>${helpCell(s)}</td>` : ''}</tr>`,
      )
      .join('')}</tbody>
  </table>${filterEmpty(c)}</div></figure>`
}

// --- bits ----------------------------------------------------------------------------------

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
  <p>${L('As gravações cobrem {n} mapa(s), mas em nenhum houve troca de dano entre a guild e outros jogadores. Confira se a gravação começou antes da luta.', { n: report.battles.length })}</p></section>`
}

/**
 * The report in the reader's language, and the render's context (Ctx): in English, the analysis' stored
 * sentences translated (localize), the spell names and each player's weapon from the game's English names.
 */
function prepare(report: BattleReport, options: { lang?: Lang; names?: ReportNames }): { report: BattleReport; c: Ctx } {
  const lang = options.lang ?? 'pt'
  if (lang === 'pt') return { report, c: contextOf(lang, report.spellNames ?? {}, sideOf(report)) }
  const out = localize(lang, report)
  const spellNames = englishSpells(report.spellNames ?? {}, options.names?.spells)
  const items = options.names?.items
  let itemNames = report.itemNames
  if (items) {
    for (const b of out.battles)
      for (const p of b.players) {
        const english = p.weaponId ? englishItem(p.weaponId, items) : null
        if (english) p.weapon = english
      }
    itemNames = Object.fromEntries(Object.entries(report.itemNames ?? {}).map(([id, pt]) => [id, englishItem(id, items) ?? pt]))
  }
  return { report: { ...out, spellNames, ...(itemNames ? { itemNames } : {}) }, c: contextOf(lang, spellNames, sideOf(out)) }
}

/** Several sides recorded: the report is one side's reading, and says whose everywhere "we" would mislead. */
const sideOf = (report: BattleReport): Perspective | null =>
  report.perspective && report.perspective.sides.length > 1 ? report.perspective : null

/** The English name of each spell the report names (child spells take their parent's: X_EFFECT → X). */
export function englishSpells(portuguese: Record<string, string>, english: Record<string, string> | undefined): Record<string, string> {
  if (!english) return portuguese
  const of = (id: string): string | null => {
    if (id === 'AUTO_ATTACK') return 'Basic attack'
    for (let key = id.split('#')[0] as string; key; key = key.slice(0, Math.max(0, key.lastIndexOf('_')))) {
      const name = english[key]
      if (name) return name
    }
    return null
  }
  return Object.fromEntries(Object.entries(portuguese).map(([id, pt]) => [id, of(id) ?? pt]))
}

/** "T8_2H_KNUCKLES_SET3@2" → "Spiked Gauntlets 8.2" (base name + tier.enchant, as the game shows it). */
export function englishItem(uniqueName: string, items: Record<string, string>): string | null {
  const base = uniqueName.replace(/^T\d+_/, '').replace(/@\d+$/, '')
  const name = items[base]
  if (!name) return null
  const tier = /^T(\d)_/.exec(uniqueName)?.[1]
  const enchant = /@(\d)$/.exec(uniqueName)?.[1] ?? '0'
  return tier ? `${name} ${tier}.${enchant}` : name
}

/** The page script's texts in English: the dictionary's entries for every L('…') in client.ts. */
let clientKeys: string[] | null = null
function clientTexts(lang: Lang): Record<string, string> | null {
  if (lang === 'pt') return null
  clientKeys ??= [...CLIENT_JS.matchAll(/\bL\('((?:[^'\\]|\\.)*)'/g)].map((m) => (m[1] as string).replace(/\\(.)/g, '$1'))
  return Object.fromEntries(clientKeys.flatMap((k) => (EN[k] != null ? [[k, EN[k] as string]] : [])))
}

export { attackStatusOf, STATUS, statusOf } from './labels'

export { inline, type MarkdownOptions, renderReportMarkdown } from './markdown'

/** A session's report title: the biggest guild of each side in its biggest fight ("SLICED x EAZYY"). */
function versusTitle({ L }: Ctx, report: BattleReport): string {
  const fight = [...report.battles].sort((a, b) => b.players.length - a.players.length)[0]
  // the sides' names as the header has them (analysis side-names.ts)
  const names = fight ? sideNamesOf(fight) : { ours: [], theirs: [] }
  const ours = names.ours[0] ?? null
  const theirs = names.theirs[0] ?? null
  return ours && theirs ? `${ours} x ${theirs}` : (ours ?? L('Relatório da luta'))
}
