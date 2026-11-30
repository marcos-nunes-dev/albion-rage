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
  type PhaseReport,
  type PlayerReport,
} from '@ang/analysis'
import { GOOGLE_FONTS_URL, logoSvg } from '@ang/brand'
import { CLIENT_JS } from './client'
import { clock, date, duration, esc, json, pct, signed } from './format'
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
  /** Links shown at the start of the top bar (the site: back to the battles, who recorded). */
  links?: { href: string; label: string }[]
}

const require = createRequire(import.meta.url)
let echartsSource: string | null = null
function echarts(): string {
  echartsSource ??= readFileSync(require.resolve('echarts/dist/echarts.min.js'), 'utf8')
  return echartsSource
}

type Tone = 'good' | 'warn' | 'bad' | 'neutral' | 'accent'

const STATUS: Record<string, { label: string; tone: Tone }> = {
  ok: { label: 'No tempo', tone: 'good' },
  late: { label: 'Atrasado', tone: 'bad' },
  early: { label: 'Fora de ordem', tone: 'warn' },
  missed: { label: 'Usou e errou', tone: 'bad' },
  notUsed: { label: 'Não usou', tone: 'bad' },
  cooldown: { label: 'Em recarga', tone: 'neutral' },
  maybeCooldown: { label: 'Talvez em recarga', tone: 'neutral' },
  down: { label: 'Derrubado', tone: 'neutral' },
  uncovered: { label: 'Fora da visão', tone: 'neutral' },
  anchor: { label: 'Âncora', tone: 'accent' },
}

const KIND: Record<string, { label: string; plural: string; icon: string }> = {
  attack: { label: 'Ataque', plural: 'Ataques', icon: 'sword' },
  counter: { label: 'Contra-drop', plural: 'Contra-drops', icon: 'counter' },
  trade: { label: 'Troca', plural: 'Trocas', icon: 'trade' },
  defense: { label: 'Defesa', plural: 'Defesas', icon: 'shield' },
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

/** Problems first: errors (>= 2) above notes worth knowing (1: cooldown, knocked down, out of view), then the rest. */
const SEVERITY: Record<string, number> = { notUsed: 5, missed: 4, late: 4, early: 3, maybeCooldown: 1, cooldown: 1, down: 1, uncovered: 1 }
const ERROR_SEVERITY = 2
const attackSeverity = (r: AttackRow) => (SEVERITY[r.status] ?? 0) + (r.outlier ? 2 : 0) + (r.wrongDirection ? 2 : 0)
const defenseSeverity = (r: DefenseRow) => SEVERITY[r.status] ?? 0
const survivalSeverity = (s: SurvivalRow) => (s.died ? 3 : s.knockedDown ? 2 : 0)
/** Stable: rows with the same severity keep their (chronological) order. */
const bySeverity = <T>(rows: T[], severity: (r: T) => number) => [...rows].sort((a, b) => severity(b) - severity(a))

/** Search key: lower case, no accents (the client normalizes the query the same way). */
const searchKey = (name: string) =>
  name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
const rowAttrs = (name: string, severity: number) => ` data-player="${esc(searchKey(name))}" data-sev="${severity}"`
/** An enemy engage dealing less than this to us, with nobody dead, barely touched us. */
const LOW_IMPACT_DAMAGE = 1000
/** "1 aliado atingido" / "3 aliados atingidos". */
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
/** The anchor label when no anchor player used their skill (see evaluate.ts). */
const NO_ANCHOR = 'primeira skill do drop'
const FILTER_EMPTY = '<p class="filter-empty" hidden>Nenhum jogador neste filtro.</p>'

/** Display names (PT-BR) of the spells of the report being rendered (set by renderReport). */
let spellNames: Record<string, string> = {}
const spellName = (id: string | null | undefined) => (id ? (spellNames[id] ?? id) : '—')

const boostText = (boosts: AttackRow['boosts']) => boostSummary(boosts, (spell) => boostLabel(spell, spellName))

/** Colors come from caller-made comps: only plain hex reaches a style attribute. */
const safeColor = (c: string) => (/^#[0-9a-f]{3,8}$/i.test(c) ? c : '#888888')

const icon = (name: string) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] ?? ''}</svg>`

export function renderReport(report: BattleReport, sources: ReportSource[] = [], options: RenderOptions = {}): string {
  spellNames = report.spellNames ?? {}
  const fights = report.battles.filter((b) => b.engagements.length > 0)
  const quiet = report.battles.filter((b) => b.engagements.length === 0)
  const data = {
    spellNames,
    battles: fights.map((b, bi) => ({
      id: bi,
      key: b.key,
      startT: b.startT,
      durationSeconds: b.durationSeconds,
      timeline: b.damageTimeline,
      falls: (b.falls ?? []).map((f) => ({ ...f, sec: f.offsetMs / 1000, clock: clock(f.at) })),
      // weapon icon + keyed loadout of each player, for the chart tooltips
      gear: Object.fromEntries(b.players.map((p) => [p.name, { guild: p.guild, weapon: p.weaponId ?? null, loadout: p.loadout ?? {} }])),
      phases: phasesOf(b).map((p, pi) => ({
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
        },
      })),
    })),
  }

  return `<!doctype html>
<html lang="pt-BR" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(report.comp)} · Albion Rage</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="${GOOGLE_FONTS_URL}" rel="stylesheet">
<style>${CSS}</style>
</head>
<body>
<header class="topbar">
  <div class="brand">${options.links?.length ? `<a class="brand-home" href="${esc(options.links[0]?.href ?? '/')}">` : ''}${logoSvg(22)}<span>Albion <span class="brand-sub">Rage</span></span>${options.links?.length ? '</a>' : ''}${(
    options.links ?? []
  )
    .map((l) => ` <span class="sep">/</span> <a class="top-link" href="${esc(l.href)}">${esc(l.label)}</a>`)
    .join('')}</div>
  ${fights.length ? FINDER : ''}
  <button class="theme-toggle" type="button" aria-label="Alternar tema claro/escuro">Tema</button>
</header>
<main>
  ${fights.length ? fights.map((b, i) => renderBattle(b, i)).join('\n') : emptyState(report)}
  ${quiet.length ? `<p class="quiet">Sem combate entre jogadores em: ${quiet.map((b) => `mapa ${esc(b.cluster ?? '?')} (${b.durationSeconds}s)`).join(' · ')}.</p>` : ''}
  ${sourcesNote(sources)}
  <footer class="foot" title="dados do jogo ${esc(report.gameDataVersion)}">CC é a duração nominal das skills (antes de diminishing returns e cleanses) · cobertura = parte da luta em que algum gravador via o jogador.</footer>
</main>
<script type="application/json" id="report-data">${json(data)}</script>
<script>${options.echartsSource ?? echarts()}</script>
<script>${CLIENT_JS}</script>
</body>
</html>`
}

const FINDER = `<div class="finder" role="search">
    <label class="search">${icon('search')}<input type="search" placeholder="Buscar jogador" aria-label="Buscar jogador" autocomplete="off" spellcheck="false"><kbd>/</kbd></label>
    <label class="toggle"><input type="checkbox" class="only-problems"> Só problemas e avisos</label>
    <span class="finder-count" aria-live="polite"></span>
  </div>`

function phasesOf(b: BattleSummary): PhaseReport[] {
  return b.engagements.flatMap((e) => e.phases)
}

// --- battle --------------------------------------------------------------------------------

function renderBattle(b: BattleSummary, bi: number): string {
  const phases = phasesOf(b)
  const weaponOf = new Map(b.players.map((p) => [p.name, p.weapon]))
  const players = new Map(b.players.map((p) => [p.name, p]))
  const ours = b.players.filter((p) => p.friendly)
  const theirs = b.players.filter((p) => !p.friendly)
  const tally = playerTally(phases)
  const tab = (id: string) => `b${bi}-${id}`
  const drops = phases.filter((p) => p.attack).length
  const deaths = phases.filter((p) => p.defense?.survival.some((s) => s.died)).length

  return `<section class="battle reveal">
  ${fightHead(b, phases)}

  <nav class="tabs" role="tablist" aria-label="Seções do relatório">
    <button type="button" role="tab" class="tab" aria-selected="true" aria-controls="${tab('overview')}">Visão geral</button>
    <button type="button" role="tab" class="tab" aria-selected="false" aria-controls="${tab('phases')}">Drops e defesas <span class="tab-count">${phases.length}</span></button>
    <button type="button" role="tab" class="tab" aria-selected="false" aria-controls="${tab('players')}">Jogadores <span class="tab-count">${b.players.length}</span></button>
    <button type="button" role="tab" class="tab" aria-selected="false" aria-controls="${tab('comps')}">Comps</button>
  </nav>

  <div class="tab-panel" id="${tab('overview')}" role="tabpanel">
    ${comparison(b)}
    <div class="panel rhythm">
      <div class="panel-head"><h2>Ritmo da luta</h2><p class="hint">clique numa fase para ver o detalhe · roda do mouse = zoom</p></div>
      <div class="chart chart-rhythm" data-chart="rhythm" data-battle="${bi}" role="img" aria-label="Dano causado e recebido ao longo da luta"></div>
    </div>
  </div>

  <div class="tab-panel" id="${tab('phases')}" role="tabpanel" hidden>
    <div class="phase-filters" role="group" aria-label="Filtrar fases">
      <button type="button" class="chip-btn" aria-pressed="true" data-kinds="">Todas <span>${phases.length}</span></button>
      <button type="button" class="chip-btn" aria-pressed="false" data-kinds="attack counter trade">Nossos drops <span>${drops}</span></button>
      <button type="button" class="chip-btn" aria-pressed="false" data-kinds="defense trade">Defesas <span>${phases.filter((p) => p.defense).length}</span></button>
      <button type="button" class="chip-btn" aria-pressed="false" data-kinds="deaths">Com mortes nossas <span>${deaths}</span></button>
    </div>
    <div class="phases">
      ${phases.map((p, pi) => renderPhase(p, `b${bi}p${pi}`, pi + 1, weaponOf, players)).join('\n')}
    </div>
  </div>

  <div class="tab-panel" id="${tab('players')}" role="tabpanel" hidden>
    ${playersTable(ours, tally)}
    ${enemiesTable(theirs)}
  </div>

  <div class="tab-panel" id="${tab('comps')}" role="tabpanel" hidden>
    <div class="comps-grid">
      <div class="panel"><div class="panel-head"><h2>Nossa comp <span class="dim">${ours.length}</span></h2></div>${guildComposition(ours)}</div>
      <div class="panel"><div class="panel-head"><h2>Comps inimigas <span class="dim">${theirs.length}</span></h2></div>${guildComposition(theirs)}</div>
    </div>
  </div>
</section>`
}

/** One side's alliances, each with its guilds and players (guilds without an alliance last, together). */
function alliancesOf(list: PlayerReport[]): { alliance: string; players: number; guilds: { name: string; players: number }[] }[] {
  const groups = new Map<string, Map<string, number>>()
  for (const p of list) {
    const alliance = p.alliance || ''
    const guild = p.guild || '(sem guilda)'
    const guilds = groups.get(alliance) ?? new Map<string, number>()
    guilds.set(guild, (guilds.get(guild) ?? 0) + 1)
    groups.set(alliance, guilds)
  }
  return [...groups]
    .map(([alliance, guilds]) => ({
      alliance,
      players: [...guilds.values()].reduce((a, b) => a + b, 0),
      guilds: [...guilds].map(([name, players]) => ({ name, players })).sort((a, b) => b.players - a.players),
    }))
    .sort((a, b) => Number(a.alliance === '') - Number(b.alliance === '') || b.players - a.players)
}

/** A side of the matchup: its name in big letters, then each alliance with its guilds. */
function team(list: PlayerReport[], label: string, cls: string): string {
  const alliances = alliancesOf(list)
  const named = alliances.filter((a) => a.alliance)
  // the big name: the alliances, else the guilds (the biggest ones when there are many)
  const title = named.length ? named.map((a) => a.alliance) : (alliances[0]?.guilds ?? []).map((g) => g.name)
  const shown = title.slice(0, 3)
  const groups = alliances
    .map(
      (a) => `<div class="ally-group">
        <div class="ally-head"><b>${a.alliance ? esc(a.alliance) : 'Sem aliança'}</b><span>${count(a.players, 'jogador', 'jogadores')}</span></div>
        <div class="ally-guilds">${a.guilds
          .map((g) => `<span class="guild-chip"><b>${esc(g.name)}</b><span class="guild-n">${g.players}</span></span>`)
          .join('')}</div>
      </div>`,
    )
    .join('')
  // a single guild with no alliance is already the big name
  const detail =
    alliances.length === 1 && !named.length && (alliances[0]?.guilds.length ?? 0) <= 1 ? '' : `<div class="ally-groups">${groups}</div>`
  return `<div class="team ${cls}">
    <span class="team-label">${esc(label)} · ${count(list.length, 'jogador', 'jogadores')}</span>
    <div class="team-name">${shown.map(esc).join('<i>·</i>')}${title.length > shown.length ? `<small>+${title.length - shown.length}</small>` : ''}</div>
    ${detail}
  </div>`
}

/** Who fought whom, where and when, and the numbers to read first. */
function fightHead(b: BattleSummary, phases: PhaseReport[]): string {
  const ours = b.players.filter((p) => p.friendly)
  const theirs = b.players.filter((p) => !p.friendly)
  const attacks = phases.flatMap((p) => (p.attack ? [p.attack] : []))
  const good = attacks.reduce((n, a) => n + a.good, 0)
  const graded = attacks.reduce((n, a) => n + a.graded, 0)
  const excused = attacks.reduce((n, a) => n + a.excused, 0)
  const coverage = ours.length ? ours.reduce((s, p) => s + p.metrics.coverage, 0) / ours.length : 0
  const { kills, deaths, verdict } = scoreOf(b)
  const kinds = ['attack', 'counter', 'trade', 'defense']
    .map((k) => [k, phases.filter((p) => p.kind === k).length] as const)
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `<span class="kind-${k}">${n} ${esc((n === 1 ? KIND[k]?.label : KIND[k]?.plural)?.toLowerCase() ?? k)}</span>`)
    .join('')
  return `<header class="fight-head">
    <div class="matchup-band">
      <p class="eyebrow">${b.clusterName ? esc(b.clusterName) : `Mapa ${esc(b.cluster ?? '?')}`} · ${date(b.start)} · ${clock(b.start)}–${clock(b.end)} · ${duration(b.durationSeconds)}</p>
      <div class="matchup" style="--cols:minmax(0,${Math.max(1, alliancesOf(ours).length)}fr) auto minmax(0,${Math.max(1, alliancesOf(theirs).length)}fr)">
        ${team(ours, 'Nós', 'team-ours')}
        <div class="vs-badge" aria-label="contra"><span>VS</span></div>
        ${team(theirs, 'Eles', 'team-theirs')}
      </div>
      <div class="kpis">
        <div class="kpi kpi-score tone-${verdict.tone}"><span class="kpi-label">Placar</span><b>${kills} <i>×</i> ${deaths}</b><span class="kpi-sub">${esc(verdict.text)}</span></div>
        <div class="kpi"><span class="kpi-label">Execução dos drops</span><div class="kpi-row">${ring(graded ? good / graded : null, 'sm')}<span class="kpi-sub" title="Certo = no tempo, na ordem e no ponto. Em recarga, derrubado ou fora da visão não conta contra ninguém.">${good} de ${graded} certas${excused ? `<br>${excused} dispensadas` : ''}</span></div></div>
        <div class="kpi"><span class="kpi-label">Fases</span><b>${phases.length}</b><span class="kpi-sub kinds-line">${kinds}</span></div>
        <div class="kpi"><span class="kpi-label">Cobertura</span><b>${pct(coverage)}</b><span class="kpi-sub">${count(b.recorders.length, 'gravador', 'gravadores')}: ${esc(b.recorders.map((r) => r.name).join(', '))}</span></div>
      </div>
    </div>
  </header>`
}

/** Kills and deaths of the fight, and how it went. */
function scoreOf(b: BattleSummary): { kills: number; deaths: number; verdict: { text: string; tone: Tone } } {
  const sum = (list: PlayerReport[], f: (m: PlayerReport['metrics']) => number) => list.reduce((n, p) => n + f(p.metrics), 0)
  const falls = b.falls
  // older reports have no falls: fall back on the players' counts
  const kills = falls
    ? falls.filter((f) => !f.ours && f.type === 'death').length
    : sum(
        b.players.filter((p) => !p.friendly),
        (m) => m.deaths,
      )
  const deaths = falls
    ? falls.filter((f) => f.ours && f.type === 'death').length
    : sum(
        b.players.filter((p) => p.friendly),
        (m) => m.deaths,
      )
  const verdict: { text: string; tone: Tone } =
    kills > deaths
      ? { text: 'vencemos a troca', tone: 'good' }
      : kills === deaths
        ? { text: 'troca empatada', tone: 'warn' }
        : { text: 'perdemos a troca', tone: 'bad' }
  return { kills, deaths, verdict }
}

/** Us and them, side by side: one row per number, bars sharing the row, the better side marked. */
function comparison(b: BattleSummary): string {
  const ours = b.players.filter((p) => p.friendly)
  const theirs = b.players.filter((p) => !p.friendly)
  const sum = (list: PlayerReport[], f: (m: PlayerReport['metrics']) => number) => list.reduce((n, p) => n + f(p.metrics), 0)
  const { kills, deaths } = scoreOf(b)
  const k = (n: number) => (n >= 10_000 ? `${Math.round(n / 1000)}k` : Math.round(n).toLocaleString('pt-BR'))
  const rows: { label: string; hint?: string; ours: number; theirs: number; better: 'more' | 'less'; fmt?: (n: number) => string }[] = [
    { label: 'Abates', ours: kills, theirs: deaths, better: 'more' },
    {
      label: 'Dano causado',
      ours: sum(ours, (m) => m.damageToPlayers),
      theirs: sum(theirs, (m) => m.damageToPlayers),
      better: 'more',
      fmt: k,
    },
    {
      label: 'Cura',
      hint: 'cura efetiva (sem o que passou da vida cheia)',
      ours: sum(ours, (m) => m.healing),
      theirs: sum(theirs, (m) => m.healing),
      better: 'more',
      fmt: k,
    },
    {
      label: 'Overheal',
      hint: 'cura além da vida que faltava',
      ours: sum(ours, (m) => m.overhealing),
      theirs: sum(theirs, (m) => m.overhealing),
      better: 'less',
      fmt: k,
    },
    {
      label: 'CC aplicado',
      hint: 'segundos de controle nas skills (nominal)',
      ours: sum(ours, (m) => m.ccTotalSeconds),
      theirs: sum(theirs, (m) => m.ccTotalSeconds),
      better: 'more',
      fmt: (n) => `${Math.round(n)} s`,
    },
    { label: 'Poções', ours: sum(ours, (m) => m.potions), theirs: sum(theirs, (m) => m.potions), better: 'more' },
  ]
  if (b.sides) {
    rows.push(
      {
        label: 'Purges',
        hint: 'buffs tirados do outro lado (Dispel Sagrado…)',
        ours: b.sides.ours.purges,
        theirs: b.sides.theirs.purges,
        better: 'more',
      },
      { label: 'Cleanses', ours: b.sides.ours.cleanses, theirs: b.sides.theirs.cleanses, better: 'more' },
      {
        label: 'Desmontados',
        hint: 'vezes que alguém do lado foi desmontado pelo outro',
        ours: b.sides.ours.dismounted,
        theirs: b.sides.theirs.dismounted,
        better: 'less',
      },
    )
  }
  const body = rows
    .map((r) => {
      const total = Math.max(1, r.ours + r.theirs)
      const fmt = r.fmt ?? ((n: number) => Math.round(n).toLocaleString('pt-BR'))
      const win = r.ours === r.theirs ? '' : r.ours > r.theirs === (r.better === 'more') ? 'ours' : 'theirs'
      return `<tr class="win-${win || 'none'}"><th scope="row"${r.hint ? ` title="${esc(r.hint)}"` : ''}>${esc(r.label)}</th>
        <td class="num v-ours">${fmt(r.ours)}</td>
        <td class="vs-bar"><span class="vb vb-ours" style="--w:${((r.ours / total) * 100).toFixed(1)}%"></span><span class="vb vb-theirs" style="--w:${((r.theirs / total) * 100).toFixed(1)}%"></span></td>
        <td class="num v-theirs">${fmt(r.theirs)}</td></tr>`
    })
    .join('')
  return `<div class="panel versus-panel">
    <div class="panel-head"><h2>Nós × Eles</h2><p class="hint">em destaque o lado que levou a melhor em cada linha · visto pelos gravadores</p></div>
    <table class="versus-table"><thead><tr><th></th><th class="num">Nós</th><th></th><th class="num">Eles</th></tr></thead><tbody>${body}</tbody></table>
  </div>`
}

/**
 * The role a weapon usually plays in a ZvZ (a hint for reading comps, not what the player did):
 * support first (Oathkeepers is a mace), then healers, front line, everything else is damage.
 */
const WEAPON_ROLES: [label: string, test: RegExp][] = [
  ['Suporte', /ARCANESTAFF|ARCANE_RINGPAIR|ENIGMATIC|DUALMACE_AVALON|CURSEDSTAFF_CRYSTAL/],
  ['Cura', /HOLYSTAFF|NATURESTAFF/],
  ['Tanque / engage', /MACE|HAMMER|QUARTERSTAFF|ROCKSTAFF|SHAPESHIFTER|COMBATSTAFF|RAM_KEEPER/],
  ['Dano', /./],
]
const roleOf = (p: PlayerReport) => {
  const base = (p.weaponId ?? '').replace(/^T\d_/, '').replace(/@\d$/, '')
  return WEAPON_ROLES.find(([, test]) => test.test(base))?.[0] ?? 'Dano'
}

/** Each guild of a side: its weapons by usual role (same weapon at any tier counts together). */
function guildComposition(list: PlayerReport[]): string {
  if (!list.length) return '<p class="dim">—</p>'
  const guilds = new Map<string, PlayerReport[]>()
  for (const p of list) guilds.set(p.guild || '(sem guilda)', [...(guilds.get(p.guild || '(sem guilda)') ?? []), p])
  const chips = (members: PlayerReport[]) => {
    const weapons = new Map<string, { n: number; id: string | null; who: string[] }>()
    for (const p of members) {
      const name = (p.weapon ?? '?').replace(/ \d\.\d$/, '')
      const w = weapons.get(name) ?? { n: 0, id: p.weaponId ?? null, who: [] }
      w.n++
      w.who.push(p.name)
      weapons.set(name, w)
    }
    return [...weapons]
      .sort((a, b) => b[1].n - a[1].n || a[0].localeCompare(b[0]))
      .map(
        ([name, w]) =>
          `<span class="weapon-chip" title="${esc(w.who.join(', '))}">${w.id ? iconImg('item', w.id, 24) : ''}<span>${esc(name)}</span>${w.n > 1 ? `<b>×${w.n}</b>` : ''}</span>`,
      )
      .join('')
  }
  return `<div class="guild-comps">${[...guilds]
    .sort((a, b) => b[1].length - a[1].length)
    .map(([guild, members]) => {
      const roles = WEAPON_ROLES.map(([label]) => [label, members.filter((p) => roleOf(p) === label)] as const)
        .filter(([, m]) => m.length)
        .map(
          ([label, m]) =>
            `<div class="role-row"><span class="role-label">${esc(label)} <b>${m.length}</b></span><div class="weapon-chips">${chips(m)}</div></div>`,
        )
        .join('')
      return `<div class="guild-comp"><div class="guild-name"><b>${esc(guild)}</b> <span class="dim">${members.length}</span></div><div class="roles">${roles}</div></div>`
    })
    .join('')}</div>
    <p class="hint comp-note">papel provável pela arma · passe o mouse numa arma para ver quem usou</p>`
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
      // the worst thing of this drop names the incident
      const label =
        (SEVERITY[r.status] ?? 0) >= ERROR_SEVERITY
          ? (STATUS[r.status]?.label ?? r.status)
          : r.wrongDirection
            ? 'Direção errada'
            : r.outlier
              ? 'Fora do ponto'
              : (STATUS[r.status]?.label ?? r.status)
      if (severity >= ERROR_SEVERITY) get(r.name).errors.push(label)
      else if (severity > 0) get(r.name).notes.push(label)
    }
    for (const r of p.defense?.players ?? []) {
      const severity = SEVERITY[r.status] ?? 0
      const label = `Defesa: ${STATUS[r.status]?.label.toLowerCase()}`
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
      tone: scoreTone(a.score),
      short: a.score != null ? pct(a.score) : '',
      facts: [
        a.score != null ? `execução ${pct(a.score)}` : '',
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

function renderPhase(
  p: PhaseReport,
  id: string,
  index: number,
  weaponOf: Map<string, string | null>,
  players: Map<string, PlayerReport>,
): string {
  const kind = KIND[p.kind] ?? { label: p.kind, plural: p.kind, icon: '' }
  const problems = problemChips(p)
  const facts: string[] = []
  if (p.attack) {
    facts.push(
      `<span class="${p.attack.roleOrder.correct ? 't-good' : 't-bad'}">${p.attack.roleOrder.correct ? '✓ ordem correta' : '✕ ordem errada'}</span>`,
    )
    facts.push(`${p.attack.enemiesHit} inimigos atingidos`)
    if (p.attack.anchorTargets) facts.push(`${esc(p.attack.anchorLabel ?? 'âncora')} pegou ${p.attack.anchorTargets}`)
    const fu = p.attack.followUp
    if (fu.kills || fu.knockdowns)
      facts.push(
        `<span class="t-good">${[fu.knockdowns ? `${fu.knockdowns} derrubado${fu.knockdowns > 1 ? 's' : ''}` : '', fu.kills ? `${fu.kills} abate${fu.kills > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ')} em 5s</span>`,
      )
    else facts.push('<span class="dim">ninguém caiu em 5 s</span>')
    if (p.attack.spread80 != null) facts.push(`80% das miras em ${p.attack.spread80.toFixed(1)} m`)
    const burned = p.attack.enemyDefenses.filter((d) => d.timing === 'burned').length
    const active = p.attack.enemyDefenses.filter((d) => d.timing === 'active').length
    if (burned)
      facts.push(
        `<span class="t-good">${burned} defesa${burned > 1 ? 's' : ''} inimiga${burned > 1 ? 's' : ''} queimada${burned > 1 ? 's' : ''} antes</span>`,
      )
    if (active) facts.push(`<span class="t-bad">caiu em ${active} defesa${active > 1 ? 's' : ''} ativa${active > 1 ? 's' : ''}</span>`)
  }
  // Roles set in the session are only hints: the report never says whose signal confirmed a phase.
  const confidence =
    p.confidence === 'confirmed' ? '<span class="conf conf-call" title="Um sinal da sessão coincidiu com a rajada">Confirmado</span>' : ''
  if (p.defense) {
    const dead = p.defense.survival.filter((x) => x.died).length
    const enemies = new Set(p.defense.enemies.map((e) => e.name)).size
    facts.push(
      `${count(enemies, 'inimigo', 'inimigos')} no engage · ${count(p.defense.ourPlayersHit, 'aliado atingido', 'aliados atingidos')}`,
    )
    if (dead) facts.push(`<span class="t-bad"><b>${count(dead, 'morto', 'mortos')}</b></span>`)
    else if (p.defense.damageTaken < LOW_IMPACT_DAMAGE) facts.push('<span class="dim">sem impacto</span>')
  }

  const names = [
    ...new Set([...(p.attack?.players ?? []), ...(p.defense?.players ?? []), ...(p.defense?.survival ?? [])].map((r) => searchKey(r.name))),
  ]
  return `<details class="phase kind-${p.kind} reveal" id="${id}" data-kind="${p.kind}"${p.defense?.survival.some((x) => x.died) ? ' data-deaths="1"' : ''} data-players="${esc(names.join('|'))}" data-sev="${problems.count}">
  <summary>
    <span class="phase-index">${String(index).padStart(2, '0')}</span>
    <span class="kind-tag kind-${p.kind}">${icon(kind.icon)}${esc(kind.label)}${p.wave && p.wave > 1 ? `<span class="wave" title="Re-drop: ${p.wave}ª onda logo depois da anterior">${p.wave}ª onda</span>` : ''}</span>
    <span class="phase-time">${clock(p.at)}${confidence}</span>
    <span class="phase-facts">${facts.join('<span class="dot-sep"></span>')}</span>
    <span class="phase-problems">${problems.html}</span>
    ${p.attack ? ring(p.attack.score, 'sm') : '<span class="ring-spacer"></span>'}
    <span class="chev" aria-hidden="true"></span>
  </summary>
  <div class="phase-body">
    ${p.attack ? renderAttack(p.attack, id, weaponOf) : ''}
    ${p.defense ? renderDefense(p.defense, id, players) : ''}
  </div>
</details>`
}

function problemChips(p: PhaseReport): { count: number; html: string } {
  const counts = new Map<string, { n: number; tone: Tone }>()
  const add = (label: string, tone: Tone) => counts.set(label, { n: (counts.get(label)?.n ?? 0) + 1, tone })
  for (const r of p.attack?.players ?? []) {
    if (['late', 'early', 'missed', 'notUsed'].includes(r.status)) add(STATUS[r.status]?.label ?? r.status, STATUS[r.status]?.tone ?? 'bad')
    if (r.outlier) add('Fora do ponto', 'warn')
    if (r.wrongDirection) add('Direção errada', 'warn')
  }
  for (const r of p.defense?.players ?? []) {
    if (['late', 'early', 'notUsed'].includes(r.status)) add(`Reação: ${STATUS[r.status]?.label.toLowerCase()}`, 'bad')
  }
  for (const g of p.defense?.groups ?? []) {
    const mine = (p.defense?.players ?? []).filter((x) => x.role === g.role)
    if (!g.ok && g.required > 1 && mine.length) {
      // nobody could react: say why instead of "separated"
      if (mine.every((x) => x.status === 'cooldown' || x.status === 'maybeCooldown'))
        add(`sem ${g.label} (${mine.length} em recarga)`, 'bad')
      else if (mine.some((x) => x.offsetMs != null)) add(`${g.label} separadas`, 'warn')
    }
  }
  const count = [...counts.values()].reduce((s, c) => s + c.n, 0)
  return {
    count,
    html: [...counts].map(([label, c]) => `<span class="badge tone-${c.tone}">${esc(label)}${c.n > 1 ? ` ×${c.n}` : ''}</span>`).join(''),
  }
}

function renderAttack(a: AttackReport, id: string, weaponOf: Map<string, string | null>): string {
  const order = a.roleOrder.actual.map((g) => `<span class="order-step">${esc(g.label)}</span>`).join('<span class="order-arrow">›</span>')
  const rows = bySeverity(a.players, attackSeverity)
    .map((r) => {
      const s = STATUS[r.status] ?? { label: r.status, tone: 'neutral' as Tone }
      const flags = `${r.outlier ? '<span class="badge tone-warn">Fora do ponto</span>' : ''}${r.wrongDirection ? '<span class="badge tone-warn">Direção errada</span>' : ''}`
      // resets used before this drop (the absent ones already mention them in the cooldown note)
      const boosts =
        r.castMs != null && r.boosts.length
          ? `<span class="badge tone-accent" title="Acelerou a recarga desde o drop anterior">↻ ${esc(boostText(r.boosts))}</span>`
          : ''
      return `<tr${rowAttrs(r.name, attackSeverity(r))}>
        <td><span class="swatch" style="--c:${esc(safeColor(r.color))}"></span><b>${esc(r.name)}</b><div class="sub" title="${esc(spellName(r.spell))}">${esc(weaponOf.get(r.name) ?? spellName(r.spell))}</div></td>
        <td class="dim">${esc(r.roleLabel)}</td>
        <td class="num mono">${r.deltaMs == null ? '—' : signed(r.deltaMs)}</td>
        <td class="num">${r.distanceToReference == null ? '—' : `${r.distanceToReference.toFixed(1)} m`}</td>
        <td class="num">${r.directionErrorDeg == null ? '—' : `${Math.round(r.directionErrorDeg)}°`}</td>
        <td class="num">${r.targetOverlap == null ? '—' : pct(r.targetOverlap)}</td>
        <td class="num">${r.damage ? r.damage.toLocaleString('pt-BR') : '—'}</td>
        <td><span class="badge tone-${s.tone}">${s.label}</span>${flags}${boosts}${r.issues.length ? `<div class="sub">${r.issues.map(esc).join(' · ')}</div>` : ''}</td>
      </tr>`
    })
    .join('')
  return `<div class="order-line"><span class="label">Ordem real</span>${order || '—'}<span class="hint">${
    a.anchorLabel === NO_ANCHOR
      ? 'ninguém da âncora da comp usou a skill: tempos medidos a partir da primeira skill do drop'
      : a.anchorMode === 'start'
        ? `âncora abre o drop (${esc(a.anchorLabel ?? '')}): o resto cai logo depois`
        : `âncora fecha o drop (${esc(a.anchorLabel ?? '')}): o resto cai antes`
  }</span></div>
  ${enemyDefenseLine(a)}
  <div class="viz">
    <figure class="panel-inset"><figcaption>Linha do tempo do drop <span class="hint">◆ cast · ● 1º efeito · linha dourada = âncora (${esc(a.anchorLabel ?? 'âncora da comp')}) · faixa = tarde demais</span></figcaption>
      <div class="chart-scroll"><div class="chart chart-timeline" data-chart="timeline" data-phase="${id}" style="--lanes:${a.players.length}" role="img" aria-label="Linha do tempo do drop"></div></div></figure>
    <figure class="panel-inset"><figcaption>Miras <span class="hint">✦ ponto do drop (${a.referenceSource === 'anchor' ? `mira da âncora (${esc(a.anchorLabel ?? '')})` : 'centro das miras'}) · tracejado = 6 m · ▲ na borda = mirou longe</span></figcaption>
      <div class="chart chart-radar" data-chart="radar" data-phase="${id}" role="img" aria-label="Mapa das miras"></div></figure>
  </div>
  <div class="table-scroll"><table class="grid-table">
    <thead><tr><th>Jogador</th><th>Função</th><th class="num" title="Tempo do 1º efeito em relação à âncora da comp">vs âncora</th><th class="num">Dist.</th><th class="num">Direção</th><th class="num">Alvos em comum</th><th class="num">Dano</th><th>Status</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>${FILTER_EMPTY}</div>`
}

/** The enemy's defensive answers around our drop: burned before it (bait worked) or up when it landed. */
function enemyDefenseLine(a: AttackReport): string {
  if (!a.enemyDefenses.length)
    return '<div class="order-line"><span class="label">Defesas inimigas</span><span class="dim">nenhuma vista perto do drop (Demon, Hallowfall, Knight, Locus…)</span></div>'
  const item = (d: AttackReport['enemyDefenses'][number]) =>
    `<span class="badge tone-${d.timing === 'burned' ? 'good' : 'bad'}" title="${esc(d.name)} (${esc(d.guild)}) · ${esc(spellName(d.spell))} · ${signed(d.offsetMs)} do drop">${esc(d.label)} · ${esc(d.name)} ${signed(d.offsetMs)}</span>`
  return `<div class="order-line"><span class="label">Defesas inimigas</span>${a.enemyDefenses.map(item).join('')}<span class="hint">verde = queimada antes (isca funcionou) · vermelho = ativa quando o drop caiu</span></div>`
}

function renderDefense(d: DefenseReport, id: string, players: Map<string, PlayerReport>): string {
  const groups = d.groups
    .filter((g) => d.players.some((p) => p.role === g.role))
    .map(
      (g) =>
        `<span class="badge tone-${g.ok ? 'good' : 'warn'}">${esc(g.label)}: ${
          g.required <= 1 ? (g.together ? 'usada' : 'não usada') : `${g.together} de ${g.required} juntas`
        }</span>`,
    )
    .join('')
  const guilds = [...new Set(d.enemies.map((e) => e.guild))].join(', ') || '?'
  if (!d.players.length) {
    return `<div class="order-line"><span class="label">Engage inimigo</span>${esc(guilds)} · ${d.damageTaken.toLocaleString('pt-BR')} de dano recebido</div>
    ${survivalTable(d)}
    ${helpTable(d, players)}
    <p class="dim">Nenhum jogador com função defensiva da comp estava na luta.</p>
    ${enemyAttackSection(d, id, players)}`
  }
  const rows = bySeverity(d.players, defenseSeverity)
    .map((r) => {
      const s = STATUS[r.status] ?? { label: r.status, tone: 'neutral' as Tone }
      return `<tr${rowAttrs(r.name, defenseSeverity(r))}><td><span class="swatch" style="--c:${esc(safeColor(r.color))}"></span><b>${esc(r.name)}</b><div class="sub">${esc(spellName(r.spell))}</div></td><td class="dim">${esc(r.roleLabel)}</td>
        <td class="num mono">${r.offsetMs == null ? '—' : signed(r.offsetMs)}</td><td><span class="badge tone-${s.tone}">${s.label}</span>${r.issues.length ? `<div class="sub">${r.issues.map(esc).join(' · ')}</div>` : ''}</td></tr>`
    })
    .join('')
  return `<div class="order-line"><span class="label">Engage inimigo</span>${esc(guilds)} · ${d.damageTaken.toLocaleString('pt-BR')} de dano recebido ${groups}</div>
  <figure class="panel-inset"><figcaption>Reações <span class="hint">0 = início do engage inimigo · ▲ skills inimigas · ● reações</span></figcaption>
    <div class="chart-scroll"><div class="chart chart-defense" data-chart="defense" data-phase="${id}" style="--lanes:${d.players.length + 1}" role="img" aria-label="Reações defensivas"></div></div></figure>
  <div class="table-scroll"><table class="grid-table">
    <thead><tr><th>Jogador</th><th>Reação</th><th class="num">Momento</th><th>Status</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>${FILTER_EMPTY}</div>
  ${survivalTable(d)}
  ${helpTable(d, players)}
  ${enemyAttackSection(d, id, players)}`
}

/** Who helped hold the engage: healing on the other allies and support skills put on them, when. */
function helpTable(d: DefenseReport, players: Map<string, PlayerReport>): string {
  const help = d.help
  if (!help?.length) return ''
  const rows = help
    .map(
      (h) => `<tr${rowAttrs(h.name, 0)}><td>${whoCell(h.name, null, players, 18)}</td>
        <td class="num">${dmg(h.healing)}</td><td class="num dim">${dmg(h.overheal)}</td>
        <td><span class="skills-inline">${h.support
          .map((x) => `${skillCell(h.name, x.spell, players, 18)} <span class="dim">em ${x.allies} · ${signed(x.offsetMs)}</span>`)
          .join('')}</span></td></tr>`,
    )
    .join('')
  return `<figure class="panel-inset"><figcaption>Quem ajudou a defender <span class="hint">cura e skills de suporte em outros aliados durante o engage · momento = primeiro uso, relativo ao engage</span></figcaption>
  <div class="table-scroll"><table class="grid-table compact sequence">
    <thead><tr><th>Jogador</th><th class="num">Cura</th><th class="num">Overheal</th><th>Skills em aliados</th></tr></thead>
    <tbody>${rows}</tbody></table>${FILTER_EMPTY}</div></figure>`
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
      ) => `<li${rowAttrs(x.name, 3)}><div class="death-head">${whoCell(x.name, null, players)}<span class="badge tone-bad">Morreu ${signed(x.offsetMs)}</span>${x.by ? `<span class="dim">por <b>${esc(x.by)}</b></span>` : ''}</div>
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
    <figure class="panel-inset"><figcaption>Onde aconteceu</figcaption>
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
  const cell = (s: SurvivalRow, kind: string) => {
    const action = s.actions.find((a) => a.kind === kind)
    if (!action) return '<td class="num dim">—</td>'
    const late = kind !== 'potion' && kind !== 'food' && offWindow.has(s.name)
    return `<td class="num"><span class="used${late ? ' off' : ''}" title="${esc(spellName(action.spell))}${late ? ' · fora da janela da função' : ''}">${late ? '!' : '✓'} ${signed(action.offsetMs)}</span></td>`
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
          `<span title="${esc(h.spells.map(spellName).join(', '))}">${esc(h.name)}${h.healing ? ` <span class="dim">${h.healing.toLocaleString('pt-BR')}</span>` : ''}${
            h.spells.length ? ` <span class="dim">${h.spells.length} skill${h.spells.length > 1 ? 's' : ''}</span>` : ''
          }</span>`,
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
    <thead><tr><th>Jogador</th><th class="num">Dano recebido</th>${SURVIVAL_COLUMNS.map((c) => `<th class="num">${c.label}</th>`).join('')}<th>Resultado</th>${
      helped ? '<th>Ajuda recebida</th>' : ''
    }</tr></thead>
    <tbody>${rows
      .map(
        (
          s,
        ) => `<tr${rowAttrs(s.name, survivalSeverity(s))}><td><b>${esc(s.name)}</b></td><td class="num">${s.damageTaken ? s.damageTaken.toLocaleString('pt-BR') : '—'}</td>
        ${SURVIVAL_COLUMNS.map((c) => cell(s, c.kind)).join('')}<td>${outcome(s)}</td>${helped ? `<td>${helpCell(s)}</td>` : ''}</tr>`,
      )
      .join('')}</tbody>
  </table>${FILTER_EMPTY}</div></figure>`
}

// --- players -------------------------------------------------------------------------------

/** "12.345 (58%)": overheal and its share of all healing done. */
const overhealShare = (m: PlayerReport['metrics']) =>
  `${Math.round(m.overhealing).toLocaleString('pt-BR')} <span class="dim">(${Math.round((m.overhealing / Math.max(1, m.healing + m.overhealing)) * 100)}%)</span>`

/** What each enemy did, most damage first. */
function enemiesTable(enemies: PlayerReport[]): string {
  if (!enemies.length) return ''
  const max = (f: (p: PlayerReport) => number) => Math.max(1, ...enemies.map(f))
  const dmgMax = max((p) => p.metrics.damageToPlayers)
  const healMax = max((p) => p.metrics.healing)
  const bar = (v: number, m: number, cls: string) =>
    `<span class="bar ${cls}" style="--w:${((v / m) * 100).toFixed(1)}%"></span><span class="bar-val">${v ? Math.round(v).toLocaleString('pt-BR') : '—'}</span>`
  const rows = [...enemies]
    .sort((a, b) => b.metrics.damageToPlayers - a.metrics.damageToPlayers)
    .map(
      (p) => `<tr>
      <td data-v="${esc(p.name)}"><span class="who">${p.weaponId ? iconImg('item', p.weaponId, 22) : ''}<span><b>${esc(p.name)}</b><span class="sub">${esc(p.weapon ?? '?')}</span></span></span></td>
      <td class="dim" data-v="${esc(p.guild)}">${esc(p.guild || '—')}</td>
      <td class="num barcell" data-v="${p.metrics.damageToPlayers}">${bar(p.metrics.damageToPlayers, dmgMax, 'b-taken')}</td>
      <td class="num barcell" data-v="${p.metrics.healing}">${bar(p.metrics.healing, healMax, 'b-heal')}</td>
      <td class="num" data-v="${p.metrics.ccTotalSeconds}">${p.metrics.ccTotalSeconds ? p.metrics.ccTotalSeconds.toFixed(1) : '—'}</td>
      <td class="num" data-v="${p.metrics.kills}">${p.metrics.kills || '—'}</td>
      <td class="num" data-v="${p.metrics.deaths}">${p.metrics.deaths || '—'}</td>
    </tr>`,
    )
    .join('')
  return `<div class="panel players reveal">
  <div class="panel-head"><h2>Inimigos <span class="dim">${enemies.length}</span></h2><p class="hint">o que cada um fez, visto pelos gravadores · clique no cabeçalho para ordenar</p></div>
  <div class="table-scroll tall"><table class="grid-table sortable compact">
    <thead><tr><th data-sort="text">Jogador</th><th data-sort="text">Guilda</th><th class="num" data-sort="num">Dano</th><th class="num" data-sort="num">Cura</th><th class="num" data-sort="num">CC (s)</th><th class="num" data-sort="num">Abates</th><th class="num" data-sort="num">Mortes</th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>
</div>`
}

function playersTable(unsorted: PlayerReport[], tally: Map<string, Tally>): string {
  if (!unsorted.length) return ''
  const errors = (p: PlayerReport) => tally.get(p.name)?.errors.length ?? 0
  const notes = (p: PlayerReport) => tally.get(p.name)?.notes.length ?? 0
  const players = [...unsorted].sort(
    (a, b) => errors(b) - errors(a) || notes(b) - notes(a) || b.metrics.damageToPlayers - a.metrics.damageToPlayers,
  )
  const problems = (p: PlayerReport) => {
    const t = tally.get(p.name)
    if (!t || (!t.errors.length && !t.notes.length)) return '<span class="dim">—</span>'
    return `${t.errors.length ? `<span class="badge tone-bad" title="${esc(t.errors.join(' · '))}">${count(t.errors.length, 'erro', 'erros')}</span>` : ''}${t.notes.length ? `<span class="badge tone-neutral" title="${esc(t.notes.join(' · '))}">${count(t.notes.length, 'aviso', 'avisos')}</span>` : ''}`
  }
  const max = (f: (p: PlayerReport) => number) => Math.max(1, ...players.map(f))
  const dmg = max((p) => p.metrics.damageToPlayers)
  const heal = max((p) => p.metrics.healing)
  const taken = max((p) => p.metrics.damageTaken)
  const bar = (v: number, m: number, cls: string) =>
    `<span class="bar ${cls}" style="--w:${((v / m) * 100).toFixed(1)}%"></span><span class="bar-val">${v ? Math.round(v).toLocaleString('pt-BR') : '—'}</span>`
  const rows = players
    .map(
      (p) => `<tr${rowAttrs(p.name, errors(p) + notes(p))}>
      <td data-v="${esc(p.name)}"><span class="who">${p.weaponId ? iconImg('item', p.weaponId, 26) : ''}<span><b>${esc(p.name)}</b>${p.hasApp ? ' <span class="badge tone-accent">app</span>' : ''}<span class="sub">${esc(p.weapon ?? '?')}</span></span></span></td>
      <td data-v="${errors(p) * 1000 + notes(p)}">${problems(p)}</td>
      <td class="dim" data-v="${esc(p.attackRole ?? p.defenseRole ?? '')}">${esc(p.attackRole ?? p.defenseRole ?? '—')}</td>
      <td class="num barcell" data-v="${p.metrics.damageToPlayers}">${bar(p.metrics.damageToPlayers, dmg, 'b-dealt')}</td>
      <td class="num barcell" data-v="${p.metrics.healing}">${bar(p.metrics.healing, heal, 'b-heal')}</td>
      <td class="num dim" data-v="${p.metrics.overhealing}">${p.metrics.overhealing ? overhealShare(p.metrics) : '—'}</td>
      <td class="num barcell" data-v="${p.metrics.damageTaken}">${bar(p.metrics.damageTaken, taken, 'b-taken')}</td>
      <td class="num" data-v="${p.metrics.ccTotalSeconds}">${p.metrics.ccTotalSeconds ? p.metrics.ccTotalSeconds.toFixed(1) : '—'}</td>
      <td class="num" data-v="${p.metrics.pierceApplications}">${p.metrics.pierceApplications || '—'}</td>
      <td class="num" data-v="${p.metrics.pushesCaused}">${p.metrics.pushesCaused || '—'}</td>
      <td class="num" data-v="${p.metrics.kills}">${p.metrics.kills || '—'}</td>
      <td class="num" data-v="${p.metrics.deaths}">${p.metrics.deaths || '—'}${p.metrics.knockedDown ? `<span class="sub-inline"> +${p.metrics.knockedDown} kd</span>` : ''}</td>
      <td class="num" data-v="${p.metrics.potions}">${p.metrics.potions || '—'}</td>
      <td class="num" data-v="${p.metrics.foods}">${p.metrics.foods || '—'}</td>
      <td class="num ${p.metrics.coverage < 0.5 ? 't-warn' : ''}" data-v="${p.metrics.coverage}">${pct(p.metrics.coverage)}</td>
    </tr>`,
    )
    .join('')
  return `<div class="panel players reveal">
  <div class="panel-head"><h2>Aliados na luta <span class="dim">${players.length}</span></h2><p class="hint">Com problemas primeiro · erros de execução e avisos (recarga, derrubado, fora da visão) · clique no cabeçalho para ordenar</p></div>
  <div class="table-scroll tall"><table class="grid-table sortable">
    <thead><tr><th data-sort="text">Jogador</th><th data-sort="num">Problemas</th><th data-sort="text">Função</th><th class="num" data-sort="num">Dano</th><th class="num" data-sort="num">Cura</th><th class="num" data-sort="num" title="cura além da vida que faltava">Overheal</th><th class="num" data-sort="num">Recebido</th>
    <th class="num" data-sort="num">CC (s)</th><th class="num" data-sort="num">Pierce</th><th class="num" data-sort="num">Puxões</th><th class="num" data-sort="num">Abates</th><th class="num" data-sort="num">Mortes</th>
    <th class="num" data-sort="num">Poções</th><th class="num" data-sort="num" title="comida usada durante a gravação (quem comeu antes não aparece)">Comida</th><th class="num" data-sort="num">Cobertura</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>${FILTER_EMPTY}</div>
</div>`
}

// --- bits ----------------------------------------------------------------------------------

function ring(score: number | null | undefined, size: 'sm' | 'lg'): string {
  if (score == null) return `<span class="ring ring-${size} tone-neutral" style="--p:0"><span>—</span></span>`
  return `<span class="ring ring-${size} tone-${scoreTone(score)}" style="--p:${Math.round(score * 100)}" role="img" aria-label="Execução ${pct(score)}"><span>${Math.round(score * 100)}<small>%</small></span></span>`
}

function scoreTone(score: number | null | undefined): Tone {
  if (score == null) return 'neutral'
  return score >= 0.8 ? 'good' : score >= 0.5 ? 'warn' : 'bad'
}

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
