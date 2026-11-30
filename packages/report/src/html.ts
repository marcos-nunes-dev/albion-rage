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
  WEAPON_ROLES,
} from '@ang/analysis'
import { GOOGLE_FONTS_URL, logoSvg } from '@ang/brand'
import { CLIENT_JS } from './client'
import { clock, date, duration, esc, json, pct, signed } from './format'
import { DEFENSE_LABELS, defenseStatusOf, ERROR_SEVERITY, KIND, STATUS, statusOf, type Tone } from './labels'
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
const attackSeverity = (r: AttackRow) => statusOf(r.status).severity + (r.outlier ? 2 : 0) + (r.wrongDirection ? 2 : 0)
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
      sides: b.sides ?? null,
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
      })),
    })),
  }

  // the order of the weapon roles (analysis/weapon-roles.ts), for the page script
  // ...and the status labels and tones (labels.ts), so the charts say what the tables say
  Object.assign(data, { weaponRoles: WEAPON_ROLES, status: STATUS, defenseLabels: DEFENSE_LABELS })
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
  const tab = (id: string) => `b${bi}-${id}`
  const drops = phases.filter((p) => p.attack).length
  const deaths = phases.filter((p) => p.defense?.survival.some((s) => s.died)).length

  // The numbers (cards, us × them, players, comps) are drawn by the page script from the data, for
  // the whole fight or the stretch picked on the fight chart: [data-view] marks where each goes.
  return `<section class="battle reveal" data-battle="${bi}">
  ${fightHead(b, bi)}

  <div class="panel rhythm">
    <div class="panel-head"><h2>Ritmo da luta</h2><p class="hint">arraste as pontas da barra de baixo para ver só um trecho: tudo abaixo passa a mostrar só ele · clique numa fase para o detalhe</p></div>
    <div class="chart chart-rhythm" data-chart="rhythm" data-battle="${bi}" role="img" aria-label="Dano causado e recebido ao longo da luta"></div>
  </div>
  <div class="range-bar" data-range-bar hidden><span data-range-text></span><button type="button" class="chip-btn" data-range-clear>ver a luta inteira</button></div>

  <nav class="tabs" role="tablist" aria-label="Seções do relatório">
    <button type="button" role="tab" class="tab" aria-selected="true" aria-controls="${tab('overview')}">Visão geral</button>
    <button type="button" role="tab" class="tab" aria-selected="false" aria-controls="${tab('phases')}">Drops e defesas <span class="tab-count" data-count="phases">${phases.length}</span></button>
    <button type="button" role="tab" class="tab" aria-selected="false" aria-controls="${tab('players')}">Jogadores <span class="tab-count" data-count="players">${b.players.length}</span></button>
    <button type="button" role="tab" class="tab" aria-selected="false" aria-controls="${tab('comps')}">Comps</button>
  </nav>

  <div class="tab-panel" id="${tab('overview')}" role="tabpanel">
    <div data-view="versus"></div>
  </div>

  <div class="tab-panel" id="${tab('phases')}" role="tabpanel" hidden>
    <div class="phase-filters" role="group" aria-label="Filtrar fases">
      <button type="button" class="chip-btn" aria-pressed="true" data-kinds="">Todas <span>${phases.length}</span></button>
      <button type="button" class="chip-btn" aria-pressed="false" data-kinds="attack counter trade">Nossos drops <span>${drops}</span></button>
      <button type="button" class="chip-btn" aria-pressed="false" data-kinds="defense trade">Defesas <span>${phases.filter((p) => p.defense).length}</span></button>
      <button type="button" class="chip-btn" aria-pressed="false" data-kinds="deaths">Com mortes nossas <span>${deaths}</span></button>
    </div>
    <p class="filter-empty" data-range-empty hidden>Nenhuma fase neste trecho.</p>
    <div class="phases">
      ${phases.map((p, pi) => renderPhase(p, `b${bi}p${pi}`, pi + 1, weaponOf, players, (p.t - b.startT) / 1000)).join('\n')}
    </div>
  </div>

  <div class="tab-panel" id="${tab('players')}" role="tabpanel" hidden>
    <div data-view="players"></div>
  </div>

  <div class="tab-panel" id="${tab('comps')}" role="tabpanel" hidden>
    <div data-view="comps"></div>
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

/** Who fought whom, where and when; the key numbers (drawn by the page for the stretch shown) below. */
function fightHead(b: BattleSummary, bi: number): string {
  const ours = b.players.filter((p) => p.friendly)
  const theirs = b.players.filter((p) => !p.friendly)
  return `<header class="fight-head">
    <div class="matchup-band">
      <p class="eyebrow">${b.clusterName ? esc(b.clusterName) : `Mapa ${esc(b.cluster ?? '?')}`} · ${date(b.start)} · ${clock(b.start)}–${clock(b.end)} · ${duration(b.durationSeconds)}</p>
      <div class="matchup" data-view="matchup" style="--cols:minmax(0,${Math.max(1, alliancesOf(ours).length)}fr) auto minmax(0,${Math.max(1, alliancesOf(theirs).length)}fr)">
        ${team(ours, 'Nós', 'team-ours')}
        <div class="vs-badge" aria-label="contra"><span>VS</span></div>
        ${team(theirs, 'Eles', 'team-theirs')}
      </div>
      <div class="kpis" data-view="kpis" data-battle="${bi}"></div>
    </div>
  </header>`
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
        statusOf(r.status).severity >= ERROR_SEVERITY
          ? statusOf(r.status).label
          : r.wrongDirection
            ? 'Direção errada'
            : r.outlier
              ? 'Fora do ponto'
              : statusOf(r.status).label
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
  startSec: number,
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
  return `<details class="phase kind-${p.kind} reveal" id="${id}" data-kind="${p.kind}" data-start="${startSec.toFixed(1)}" data-end="${(startSec + p.durationMs / 1000).toFixed(1)}"${p.defense?.survival.some((x) => x.died) ? ' data-deaths="1"' : ''} data-players="${esc(names.join('|'))}" data-sev="${problems.count}">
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
    ${p.attack ? renderAttack(p.attack, id, weaponOf, players) : ''}
    ${p.defense ? renderDefense(p.defense, id, players) : ''}
  </div>
</details>`
}

function problemChips(p: PhaseReport): { count: number; html: string } {
  const counts = new Map<string, { n: number; tone: Tone }>()
  const add = (label: string, tone: Tone) => counts.set(label, { n: (counts.get(label)?.n ?? 0) + 1, tone })
  for (const r of p.attack?.players ?? []) {
    if (['late', 'early', 'missed', 'notUsed'].includes(r.status)) add(statusOf(r.status).label, statusOf(r.status).tone)
    if (r.outlier) add('Fora do ponto', 'warn')
    if (r.wrongDirection) add('Direção errada', 'warn')
  }
  for (const r of p.defense?.players ?? []) {
    if (['late', 'early', 'notUsed'].includes(r.status)) add(`Reação: ${defenseStatusOf(r.status).label.toLowerCase()}`, 'bad')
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

function renderAttack(a: AttackReport, id: string, weaponOf: Map<string, string | null>, players: Map<string, PlayerReport>): string {
  const order = a.roleOrder.actual.map((g) => `<span class="order-step">${esc(g.label)}</span>`).join('<span class="order-arrow">›</span>')
  const rows = bySeverity(a.players, attackSeverity)
    .map((r) => {
      const s = statusOf(r.status)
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
  </table>${FILTER_EMPTY}</div>
  ${ourAttackSection(a, players)}`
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

/** Our side of the drop, like the enemy's: the order our skills landed, and who did not drop and why. */
function ourAttackSection(a: AttackReport, players: Map<string, PlayerReport>): string {
  const sequence = a.sequence ?? []
  const absent = a.players.filter((r) => r.castMs == null && r.status !== 'anchor')
  if (!sequence.length && !absent.length) return ''
  const seqRows = sequence
    .map(
      (
        e,
        i,
      ) => `<tr${e.role ? '' : ' class="outside"'}><td class="num dim">${i + 1}</td><td class="num mono">${e.deltaMs == null ? '—' : signed(e.deltaMs)}</td>
        <td>${whoCell(e.name, null, players, 18)}</td><td>${skillCell(e.name, e.spell, players, 18)}</td>
        <td class="dim">${e.roleLabel ? esc(e.roleLabel) : 'fora da comp'}</td>
        <td class="num">${e.effectMs == null ? '<span class="dim" title="nenhum acerto visto">errou</span>' : dmg(e.damage)}</td><td class="num">${e.enemies || '—'}</td></tr>`,
    )
    .join('')
  const absentRows = absent
    .map((r) => ({ r, v: dropVerdict(r) }))
    .sort((x, y) => x.v.order - y.v.order)
    .map(({ r, v }) => {
      const reach = r.reach ? `<span title="${esc(reachText(r.reach))}">≈ ${r.reach.total} m</span>` : '—'
      return `<tr${rowAttrs(r.name, v.order === 0 ? ERROR_SEVERITY : 1)}><td>${whoCell(r.name, null, players, 18)}</td>
        <td>${r.cooldown ? (COOLDOWN_STATE[r.cooldown.state] ?? '?') : '—'}</td>
        <td class="num">${r.distance == null ? '<span class="dim">não vista</span>' : `${r.distance} m`}</td><td class="num">${reach}</td>
        <td><span class="badge tone-${v.tone}">${esc(v.label)}</span></td></tr>`
    })
    .join('')
  const couldHave = absent.filter((r) => dropVerdict(r).order === 0).length
  return `<details class="enemy-attack our-attack"><summary>Nosso ataque <span class="hint">${count(sequence.length, 'skill', 'skills')} em ordem · ${count(absent.length, 'jogador não dropou', 'jogadores não droparam')}${couldHave ? ` · <b class="t-bad">${couldHave} dava${couldHave > 1 ? 'm' : ''} para dropar</b>` : ''}</span></summary>
  <div class="enemy-attack-grid">
    <figure class="panel-inset"><figcaption>Ordem em que as skills caíram <span class="hint">0 = âncora (${esc(a.anchorLabel ?? 'início do drop')}) · aliados fora da comp aparecem esmaecidos</span></figcaption>
      <div class="table-scroll"><table class="grid-table compact sequence">
        <thead><tr><th class="num">#</th><th class="num">vs âncora</th><th>Jogador</th><th>Skill</th><th>Função</th><th class="num">Dano</th><th class="num">Inimigos</th></tr></thead>
        <tbody>${seqRows}</tbody></table></div></figure>
    ${
      absentRows
        ? `<figure class="panel-inset"><figcaption>Quem não dropou <span class="hint">distância de onde estava quando o drop abriu · alcance = skill + área + a pé até o fim da janela + bota (se pronta); passe o mouse para ver a conta</span></figcaption>
      <div class="table-scroll"><table class="grid-table compact sequence">
        <thead><tr><th>Jogador</th><th>Skill</th><th class="num">Distância</th><th class="num">Alcance</th><th>Veredito</th></tr></thead>
        <tbody>${absentRows}</tbody></table></div></figure>`
        : ''
    }
  </div>
</details>`
}

/** The enemy's defensive answers around our drop: burned before it (bait worked) or up when it landed. */
function enemyDefenseLine(a: AttackReport): string {
  if (!a.enemyDefenses.length)
    return '<div class="order-line"><span class="label">Defesas inimigas</span><span class="dim">nenhuma vista perto do drop (Demon, Hallowfall, Knight, Locus…)</span></div>'
  const item = (d: AttackReport['enemyDefenses'][number]) =>
    `<span class="badge tone-${d.timing === 'burned' ? 'good' : 'bad'}" title="${esc(d.name)} (${esc(d.guild)}) · ${esc(spellName(d.spell))} · ${signed(d.offsetMs)} do drop">${esc(d.label)} · ${esc(d.name)} ${signed(d.offsetMs)}</span>`
  return `<div class="order-line"><span class="label">Defesas inimigas</span>${a.enemyDefenses.map(item).join('')}<span class="hint">verde = queimada antes (isca funcionou) · vermelho = ativa quando o drop caiu</span></div>`
}

/** The engage ally by ally (client.ts defense()): lanes = enemies + each ally hit + defenders not hit. */
function defenseChart(d: DefenseReport, id: string): string {
  const hit = d.survival.filter((s) => s.hit || s.fall)
  const lanes = 1 + hit.length + d.players.filter((p) => !hit.some((s) => s.name === p.name)).length
  return `<figure class="panel-inset"><figcaption>O engage, aliado a aliado <span class="hint">0 = início do engage · ▲ skill inimiga (nº = ordem, como na tabela e no mapa) · <span class="t-good">■</span> o que o aliado usou em si · <span class="t-help">●</span> ajuda de outro aliado · ◆ reação da função · ✕ caiu</span></figcaption>
    <div class="chart-scroll"><div class="chart chart-defense" data-chart="defense" data-phase="${id}" style="--lanes:${lanes}" role="img" aria-label="O engage inimigo, aliado a aliado"></div></div></figure>`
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
    ${defenseChart(d, id)}
    ${enemyAttackSection(d, id, players)}`
  }
  const rows = bySeverity(d.players, defenseSeverity)
    .map((r) => {
      const s = defenseStatusOf(r.status)
      return `<tr${rowAttrs(r.name, defenseSeverity(r))}><td><span class="swatch" style="--c:${esc(safeColor(r.color))}"></span><b>${esc(r.name)}</b><div class="sub">${esc(spellName(r.spell))}</div></td><td class="dim">${esc(r.roleLabel)}</td>
        <td class="num mono">${r.offsetMs == null ? '—' : signed(r.offsetMs)}</td><td><span class="badge tone-${s.tone}">${s.label}</span>${r.issues.length ? `<div class="sub">${r.issues.map(esc).join(' · ')}</div>` : ''}</td></tr>`
    })
    .join('')
  return `<div class="order-line"><span class="label">Engage inimigo</span>${esc(guilds)} · ${d.damageTaken.toLocaleString('pt-BR')} de dano recebido ${groups}</div>
  ${defenseChart(d, id)}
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
  // what they used, by name and icon, and when (every use of that kind in the engage)
  const cell = (s: SurvivalRow, kind: string) => {
    const actions = s.actions.filter((a) => a.kind === kind)
    if (!actions.length) return '<td class="dim">—</td>'
    const late = kind !== 'potion' && kind !== 'food' && offWindow.has(s.name)
    return `<td>${actions
      .map(
        (a) =>
          `<span class="used${late ? ' off' : ''}" title="${esc(spellName(a.spell))} · ${signed(a.offsetMs)}${late ? ' · fora da janela da função' : ''}">${iconImg('spell', a.spell, 18)}<span class="used-name">${esc(spellName(a.spell))}</span> <span class="dim mono">${signed(a.offsetMs)}</span></span>`,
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
          `<span title="${esc(h.spells.map(spellName).join(', '))}">${esc(h.name)}${h.healing ? ` <span class="dim">${h.healing.toLocaleString('pt-BR')}</span>` : ''}${
            h.spells.length
              ? ` <span class="help-skills">${h.spells.map((x) => `<span title="${esc(spellName(x))}">${iconImg('spell', x, 16)}</span>`).join('')}</span>`
              : ''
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
    <thead><tr><th>Jogador</th><th class="num">Dano recebido</th>${SURVIVAL_COLUMNS.map((c) => `<th>${c.label}</th>`).join('')}<th>Resultado</th>${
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

export { STATUS, statusOf } from './labels'
