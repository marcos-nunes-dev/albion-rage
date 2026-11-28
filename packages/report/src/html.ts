// Self-contained HTML debrief of a BattleReport (the website will be the real UI).
// Charts: Apache ECharts, inlined so the file works offline. Design context: .impeccable.md.

import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import {
  type AttackReport,
  type BattleReport,
  type BattleSummary,
  boostLabel,
  type DefenseReport,
  type PhaseReport,
  type PlayerReport,
} from '@ang/analysis'
import { GOOGLE_FONTS_URL, logoSvg } from '@ang/brand'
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
  uncovered: { label: 'Sem cobertura', tone: 'neutral' },
  anchor: { label: 'Âncora', tone: 'accent' },
}

const KIND: Record<string, { label: string; plural: string; icon: string }> = {
  attack: { label: 'Ataque', plural: 'Ataques', icon: 'sword' },
  counter: { label: 'Contra-ataque', plural: 'Contra-ataques', icon: 'counter' },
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
const FILTER_EMPTY = '<p class="filter-empty" hidden>Nenhum jogador neste filtro.</p>'

const boostText = (boosts: AttackRow['boosts']) => boosts.map((b) => `${boostLabel(b.spell)} há ${Math.round(b.agoMs / 1000)}s`).join(', ')

const icon = (name: string) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] ?? ''}</svg>`

export function renderReport(report: BattleReport, sources: ReportSource[] = [], options: RenderOptions = {}): string {
  const fights = report.battles.filter((b) => b.engagements.length > 0)
  const quiet = report.battles.filter((b) => b.engagements.length === 0)
  const data = {
    /** Identifies this fight for the corrections kept in the browser. */
    callers: report.callers,
    battles: fights.map((b, bi) => ({
      id: bi,
      key: b.key,
      startT: b.startT,
      calls: b.calls.map((c) => ({ sec: (c.t - b.startT) / 1000, by: c.by, matched: c.matched })),
      durationSeconds: b.durationSeconds,
      timeline: b.damageTimeline,
      phases: phasesOf(b).map((p, pi) => ({
        id: `b${bi}p${pi}`,
        battleKey: b.key,
        t: p.t,
        kind: p.kind,
        call: p.call,
        startSec: (p.t - b.startT) / 1000,
        endSec: (p.t + p.durationMs - b.startT) / 1000,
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
  <div class="brand">${logoSvg(22)}<span>Albion <span class="brand-sub">Rage</span></span> <span class="sep">/</span> ${esc(report.comp)}</div>
  ${fights.length ? FINDER : ''}
  <button class="theme-toggle" type="button" aria-label="Alternar tema claro/escuro">Tema</button>
</header>
<main>
  ${fights.length ? fights.map((b, i) => renderBattle(b, i)).join('\n') : emptyState(report)}
  ${quiet.length ? `<p class="quiet">Sem combate entre jogadores em: ${quiet.map((b) => `mapa ${esc(b.cluster ?? '?')} (${b.durationSeconds}s)`).join(' · ')}.</p>` : ''}
  ${sourcesNote(sources)}
  <footer class="foot">Dados do jogo ${esc(report.gameDataVersion)} · CC é a duração nominal das skills (antes de diminishing returns e cleanses) · cobertura = parte da luta em que algum gravador via o jogador.</footer>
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
  const scores = phases.flatMap((p) => (p.attack?.score != null ? [p.attack.score] : []))
  const avg = scores.length ? scores.reduce((a, s) => a + s, 0) / scores.length : null
  const ours = b.players.filter((p) => p.friendly)
  const opponents = [...new Set(b.engagements.flatMap((e) => e.opponents))]
  const coverage = ours.length ? ours.reduce((s, p) => s + p.metrics.coverage, 0) / ours.length : 0
  const tally = playerTally(phases)

  return `<section class="battle reveal">
  <div class="hero">
    <div class="hero-main">
      <p class="eyebrow">Mapa ${esc(b.cluster ?? '?')} · ${date(b.start)} · ${clock(b.start)}–${clock(b.end)}</p>
      <h1>${opponents.length ? `vs ${esc(opponents.join(', '))}` : 'Luta'} <span class="dim">${duration(b.durationSeconds)}</span></h1>
      <ul class="meta">
        <li><b>${ours.length}</b> aliados</li>
        <li><b>${b.players.length - ours.length}</b> outros</li>
        <li><b>${b.recorders.length}</b> gravador${b.recorders.length === 1 ? '' : 'es'} <span class="dim">${esc(b.recorders.map((r) => r.name).join(', '))}</span></li>
        <li><b>${pct(coverage)}</b> cobertura média</li>
      </ul>
      <div class="kinds">${kindCounts(phases)}</div>
    </div>
    <div class="verdict">
      ${ring(avg, 'lg')}
      <div><p class="verdict-label">Execução dos drops</p><p class="verdict-sub">${scores.length} drop${scores.length === 1 ? '' : 's'} avaliado${scores.length === 1 ? '' : 's'}</p></div>
    </div>
  </div>

  ${offenders(tally)}
  ${callsPanel(b)}

  <div class="panel rhythm">
    <div class="panel-head"><h2>Ritmo da luta</h2><p class="hint">Dano a cada ${b.damageTimeline.bucketSeconds}s · faixas = fases · arraste ou role para dar zoom</p></div>
    ${rail(phases, b, bi)}
    <div class="chart chart-rhythm" data-chart="rhythm" data-battle="${bi}" role="img" aria-label="Dano causado e recebido ao longo da luta"></div>
  </div>

  <div class="phases">
    ${phases.map((p, pi) => renderPhase(p, `b${bi}p${pi}`, pi + 1)).join('\n')}
  </div>

  ${playersTable(ours, tally)}
</section>`
}

/** Calls and defense marks with nothing after them: a feint, a cancel, or out of view. Never an accusation. */
function callsPanel(b: BattleSummary): string {
  if (!b.calls.length) return ''
  const attack = b.calls.filter((c) => c.kind !== 'defense')
  const defense = b.calls.filter((c) => c.kind === 'defense')
  const parts = [
    attack.length
      ? `${attack.length} call${attack.length === 1 ? '' : 's'} de drop · ${attack.filter((c) => c.matched).length} viraram drop`
      : '',
    defense.length
      ? `${defense.length} marca${defense.length === 1 ? '' : 's'} de defesa · ${defense.filter((c) => c.matched).length} com engage inimigo`
      : '',
  ].filter(Boolean)
  const head = parts.join(' · ')
  const loose = b.calls.filter((c) => !c.matched)
  if (!loose.length) return `<div class="callout good calls-note">${icon('call')} ${head}.</div>`
  const items = loose
    .map((c) => {
      const how = c.source === 'key' ? 'tecla' : 'skill'
      const what =
        c.kind === 'defense'
          ? `${esc(c.by)} marcou defesa (${how}) e nenhum engage inimigo foi visto`
          : `${esc(c.by)} chamou (${how}) e nenhum drop veio depois`
      const why = c.alliesInView
        ? c.kind === 'defense'
          ? `${c.alliesInView} aliados à vista: engage fora da tela ou marca por engano?`
          : `${c.alliesInView} aliados à vista: finta, cancelamento ou drop que não saiu?`
        : 'nenhum aliado à vista dos gravadores'
      return `<li><span class="mono">${clock(c.at)}</span> ${what} · ${why}</li>`
    })
    .join('')
  return `<div class="callout warn calls-note"><p>${icon('call')} ${head}. Para conferir:</p><ul>${items}</ul></div>`
}

function kindCounts(phases: PhaseReport[]): string {
  const counts = new Map<string, number>()
  for (const p of phases) counts.set(p.kind, (counts.get(p.kind) ?? 0) + 1)
  return ['attack', 'counter', 'defense', 'trade']
    .filter((k) => counts.has(k))
    .map((k) => {
      const n = counts.get(k) ?? 0
      return `<span class="kind-chip kind-${k}">${icon(KIND[k]?.icon ?? '')}${n} ${esc(n === 1 ? KIND[k]?.label : KIND[k]?.plural)}</span>`
    })
    .join('')
}

interface Tally {
  /** Execution errors (late, did not use, off target…). */
  errors: string[]
  /** Worth knowing, not a fault: skill on cooldown, knocked down, out of view. */
  notes: string[]
}

/** Problems of each player across all phases of the fight. */
function playerTally(phases: PhaseReport[]): Map<string, Tally> {
  const tally = new Map<string, Tally>()
  const get = (name: string) => {
    const t = tally.get(name) ?? { errors: [], notes: [] }
    tally.set(name, t)
    return t
  }
  const add = (name: string, status: string, label: string) => {
    const severity = SEVERITY[status] ?? 0
    if (severity >= ERROR_SEVERITY) get(name).errors.push(label)
    else if (severity > 0) get(name).notes.push(label)
  }
  for (const p of phases) {
    for (const r of p.attack?.players ?? []) {
      add(r.name, r.status, STATUS[r.status]?.label ?? r.status)
      if (r.outlier) get(r.name).errors.push('Fora do ponto')
      if (r.wrongDirection) get(r.name).errors.push('Direção errada')
    }
    for (const r of p.defense?.players ?? []) add(r.name, r.status, `Defesa: ${STATUS[r.status]?.label.toLowerCase()}`)
  }
  return tally
}

const tallyText = (items: string[]) => {
  const counts = new Map<string, number>()
  for (const p of items) counts.set(p, (counts.get(p) ?? 0) + 1)
  return [...counts].map(([k, n]) => `${esc(k)}${n > 1 ? ` ×${n}` : ''}`).join(' · ')
}

/** Who to talk to first: every player with execution errors, most first; a click filters the report by them. */
function offenders(tally: Map<string, Tally>): string {
  const list = [...tally].filter(([, t]) => t.errors.length).sort((a, b) => b[1].errors.length - a[1].errors.length)
  if (!list.length) return '<div class="callout good">Nenhum problema de execução detectado nas fases avaliadas.</div>'
  return `<div class="panel offenders">
    <div class="panel-head"><h2>Para conversar primeiro</h2><p class="hint">${list.length} jogador${list.length === 1 ? '' : 'es'} com problemas · clique para ver só o jogador</p></div>
    <ol class="offender-list">${list
      .map(
        ([name, t]) =>
          `<li${rowAttrs(name, t.errors.length)}><button type="button" class="off-btn" data-name="${esc(name)}"><span class="off-count">${t.errors.length}</span><span class="off-name">${esc(name)}</span><span class="off-why">${tallyText(t.errors)}</span></button></li>`,
      )
      .join('')}</ol>
  </div>`
}

/** Phase markers above the rhythm chart; markers that would overlap go to the next row. */
function rail(phases: PhaseReport[], b: BattleSummary, bi: number): string {
  const MIN_GAP = 8
  const lastLeftOfRow: number[] = []
  const items = phases.map((p, pi) => {
    const left = ((p.t - b.startT) / Math.max(1, b.endT - b.startT)) * 100
    let row = lastLeftOfRow.findIndex((last) => left - last >= MIN_GAP)
    if (row < 0) row = lastLeftOfRow.length
    lastLeftOfRow[row] = left
    return railItem(p, `b${bi}p${pi}`, left, row)
  })
  return `<div class="phase-rail" style="--rows:${Math.max(1, lastLeftOfRow.length)}">${items.join('')}</div>`
}

function railItem(p: PhaseReport, id: string, left: number, row: number): string {
  const score = p.attack?.score
  const tone = p.kind === 'defense' ? defenseTone(p.defense) : scoreTone(score)
  const label = score != null ? pct(score) : (KIND[p.kind]?.label ?? '')
  return `<a class="rail-item tone-${tone}" href="#${id}" style="--x:${left.toFixed(2)}%;--row:${row}" title="${esc(KIND[p.kind]?.label)} ${clock(p.at)}">${icon(KIND[p.kind]?.icon ?? '')}<span>${label}</span></a>`
}

// --- phases --------------------------------------------------------------------------------

function renderPhase(p: PhaseReport, id: string, index: number): string {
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
    else facts.push('<span class="dim">nenhum derrubado em 5s</span>')
    if (p.attack.spread80 != null) facts.push(`80% das miras em ${p.attack.spread80.toFixed(1)} m`)
    if (p.attack.reactionMs != null) facts.push(`reação ${(p.attack.reactionMs / 1000).toFixed(1)}s após a call`)
    const burned = p.attack.enemyDefenses.filter((d) => d.timing === 'burned').length
    const active = p.attack.enemyDefenses.filter((d) => d.timing === 'active').length
    if (burned)
      facts.push(
        `<span class="t-good">${burned} defesa${burned > 1 ? 's' : ''} inimiga${burned > 1 ? 's' : ''} queimada${burned > 1 ? 's' : ''} antes</span>`,
      )
    if (active) facts.push(`<span class="t-bad">caiu em ${active} defesa${active > 1 ? 's' : ''} ativa${active > 1 ? 's' : ''}</span>`)
  }
  const confidence = p.call
    ? `<span class="conf conf-call" title="${esc(p.call.by)} ${p.call.kind === 'defense' ? 'marcou a defesa' : 'chamou'} ${p.call.source === 'key' ? 'pela tecla' : 'pela skill'} ${signed(p.call.offsetMs)} do início">${icon('call')}${p.call.kind === 'defense' ? 'Marcada' : 'Call'}</span>`
    : p.attack
      ? '<span class="conf conf-auto" title="Detectado sem call do caller">Auto</span>'
      : ''
  if (p.defense) facts.push(`${p.defense.enemies.length} inimigos no engage · ${p.defense.ourPlayersHit} aliados atingidos`)

  const names = [
    ...new Set([...(p.attack?.players ?? []), ...(p.defense?.players ?? []), ...(p.defense?.survival ?? [])].map((r) => searchKey(r.name))),
  ]
  return `<details class="phase kind-${p.kind} reveal" id="${id}"${problems.count > 0 ? ' open' : ''} data-players="${esc(names.join('|'))}" data-sev="${problems.count}">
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
    ${p.attack ? renderAttack(p.attack, id) : ''}
    ${p.defense ? renderDefense(p.defense, id) : ''}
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
    if (!g.ok && g.required > 1 && (p.defense?.players ?? []).some((x) => x.role === g.role)) add(`${g.label} separadas`, 'warn')
  }
  const count = [...counts.values()].reduce((s, c) => s + c.n, 0)
  return {
    count,
    html: [...counts].map(([label, c]) => `<span class="badge tone-${c.tone}">${c.n} ${esc(label.toLowerCase())}</span>`).join(''),
  }
}

function renderAttack(a: AttackReport, id: string): string {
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
        <td><span class="swatch" style="--c:${r.color}"></span><b>${esc(r.name)}</b><div class="sub">${esc(r.spell ?? '—')}</div></td>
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
    a.anchorMode === 'start'
      ? `âncora abre o drop (${esc(a.anchorLabel ?? '')}): o resto cai logo depois`
      : `âncora fecha o drop (${esc(a.anchorLabel ?? '')}): o resto cai antes`
  }</span></div>
  ${enemyDefenseLine(a)}
  <div class="viz">
    <figure class="panel-inset"><figcaption>Timeline do drop <span class="hint">◆ cast · ● 1º efeito · linha dourada = âncora (${esc(a.anchorLabel ?? 'âncora da comp')}) · faixa = tarde demais</span></figcaption>
      <div class="chart-scroll"><div class="chart chart-timeline" data-chart="timeline" data-phase="${id}" style="--lanes:${a.players.length}" role="img" aria-label="Linha do tempo do drop"></div></div></figure>
    <figure class="panel-inset"><figcaption>Miras <span class="hint">✦ ponto do drop (${a.referenceSource === 'anchor' ? `mira da âncora (${esc(a.anchorLabel ?? '')})` : 'centro das miras'}) · tracejado = 6 m · ▲ na borda = mirou longe</span></figcaption>
      <div class="chart chart-radar" data-chart="radar" data-phase="${id}" role="img" aria-label="Mapa das miras"></div></figure>
  </div>
  <div class="table-scroll"><table class="grid-table">
    <thead><tr><th>Jogador</th><th>Função</th><th class="num">Δ âncora</th><th class="num">Dist.</th><th class="num">Direção</th><th class="num">Alvos em comum</th><th class="num">Dano</th><th>Status</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>${FILTER_EMPTY}</div>`
}

/** The enemy's defensive answers around our drop: burned before it (bait worked) or up when it landed. */
function enemyDefenseLine(a: AttackReport): string {
  if (!a.enemyDefenses.length) return ''
  const item = (d: AttackReport['enemyDefenses'][number]) =>
    `<span class="badge tone-${d.timing === 'burned' ? 'good' : 'bad'}" title="${esc(d.name)} (${esc(d.guild)}) · ${esc(d.spell)} · ${signed(d.offsetMs)} do drop">${esc(d.label)} · ${esc(d.name)} ${signed(d.offsetMs)}</span>`
  return `<div class="order-line"><span class="label">Defesas inimigas</span>${a.enemyDefenses.map(item).join('')}<span class="hint">verde = queimada antes (isca funcionou) · vermelho = ativa quando o drop caiu</span></div>`
}

function renderDefense(d: DefenseReport, id: string): string {
  const groups = d.groups
    .filter((g) => d.players.some((p) => p.role === g.role))
    .map((g) => `<span class="badge tone-${g.ok ? 'good' : 'warn'}">${esc(g.label)}: ${g.together}/${g.required} juntos</span>`)
    .join('')
  const guilds = [...new Set(d.enemies.map((e) => e.guild))].join(', ') || '?'
  if (!d.players.length) {
    return `<div class="order-line"><span class="label">Engage inimigo</span>${esc(guilds)} · ${d.damageTaken.toLocaleString('pt-BR')} de dano recebido</div>
    ${survivalTable(d)}
    <p class="dim">Nenhum jogador com função defensiva da comp estava na luta.</p>`
  }
  const rows = bySeverity(d.players, defenseSeverity)
    .map((r) => {
      const s = STATUS[r.status] ?? { label: r.status, tone: 'neutral' as Tone }
      return `<tr${rowAttrs(r.name, defenseSeverity(r))}><td><span class="swatch" style="--c:${r.color}"></span><b>${esc(r.name)}</b><div class="sub">${esc(r.spell ?? '—')}</div></td><td class="dim">${esc(r.roleLabel)}</td>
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
  ${survivalTable(d)}`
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
  const cell = (s: SurvivalRow, kind: string) => {
    const action = s.actions.find((a) => a.kind === kind)
    if (!action) return '<td class="num dim">—</td>'
    return `<td class="num"><span class="used" title="${esc(action.spell)}">✓ ${signed(action.offsetMs)}</span></td>`
  }
  const outcome = (s: SurvivalRow) =>
    s.died
      ? '<span class="badge tone-bad">Morreu</span>'
      : s.knockedDown
        ? '<span class="badge tone-warn">Derrubado</span>'
        : '<span class="badge tone-good">Sobreviveu</span>'
  return `<figure class="panel-inset survival"><figcaption>Sobrevivência no engage <span class="hint">${rows.filter((s) => s.hit).length} atingidos · ${used} tomaram poção · momento relativo ao engage</span></figcaption>
  <div class="table-scroll"><table class="grid-table compact">
    <thead><tr><th>Jogador</th><th class="num">Dano recebido</th>${SURVIVAL_COLUMNS.map((c) => `<th class="num">${c.label}</th>`).join('')}<th>Resultado</th></tr></thead>
    <tbody>${rows
      .map(
        (
          s,
        ) => `<tr${rowAttrs(s.name, survivalSeverity(s))}><td><b>${esc(s.name)}</b></td><td class="num">${s.damageTaken ? s.damageTaken.toLocaleString('pt-BR') : '—'}</td>
        ${SURVIVAL_COLUMNS.map((c) => cell(s, c.kind)).join('')}<td>${outcome(s)}</td></tr>`,
      )
      .join('')}</tbody>
  </table>${FILTER_EMPTY}</div></figure>`
}

// --- players -------------------------------------------------------------------------------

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
    return `${t.errors.length ? `<span class="badge tone-bad" title="${esc(t.errors.join(' · '))}">${t.errors.length}</span>` : ''}${t.notes.length ? `<span class="badge tone-neutral" title="${esc(t.notes.join(' · '))}">${t.notes.length}</span>` : ''}`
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
      <td data-v="${esc(p.name)}"><b>${esc(p.name)}</b>${p.isCaller ? ' <span class="badge tone-accent">caller</span>' : ''}${p.hasApp ? ' <span class="badge tone-accent">app</span>' : ''}<div class="sub">${esc(p.weapon ?? '?')}</div></td>
      <td data-v="${errors(p) * 1000 + notes(p)}">${problems(p)}</td>
      <td class="dim" data-v="${esc(p.attackRole ?? p.defenseRole ?? '')}">${esc(p.attackRole ?? p.defenseRole ?? '—')}</td>
      <td class="num barcell" data-v="${p.metrics.damageToPlayers}">${bar(p.metrics.damageToPlayers, dmg, 'b-dealt')}</td>
      <td class="num barcell" data-v="${p.metrics.healing}">${bar(p.metrics.healing, heal, 'b-heal')}</td>
      <td class="num barcell" data-v="${p.metrics.damageTaken}">${bar(p.metrics.damageTaken, taken, 'b-taken')}</td>
      <td class="num" data-v="${p.metrics.ccTotalSeconds}">${p.metrics.ccTotalSeconds ? p.metrics.ccTotalSeconds.toFixed(1) : '—'}</td>
      <td class="num" data-v="${p.metrics.pierceApplications}">${p.metrics.pierceApplications || '—'}</td>
      <td class="num" data-v="${p.metrics.pushesCaused}">${p.metrics.pushesCaused || '—'}</td>
      <td class="num" data-v="${p.metrics.kills}">${p.metrics.kills || '—'}</td>
      <td class="num" data-v="${p.metrics.deaths}">${p.metrics.deaths || '—'}${p.metrics.knockedDown ? `<span class="sub-inline"> +${p.metrics.knockedDown} kd</span>` : ''}</td>
      <td class="num ${p.metrics.coverage < 0.5 ? 't-warn' : ''}" data-v="${p.metrics.coverage}">${pct(p.metrics.coverage)}</td>
    </tr>`,
    )
    .join('')
  return `<div class="panel players reveal">
  <div class="panel-head"><h2>Aliados na luta <span class="dim">${players.length}</span></h2><p class="hint">Com problemas primeiro · <span class="t-bad">■</span> erros <span class="dim">○</span> avisos · clique no cabeçalho para ordenar</p></div>
  <div class="table-scroll tall"><table class="grid-table sortable">
    <thead><tr><th data-sort="text">Jogador</th><th data-sort="num">Problemas</th><th data-sort="text">Função</th><th class="num" data-sort="num">Dano</th><th class="num" data-sort="num">Cura</th><th class="num" data-sort="num">Recebido</th>
    <th class="num" data-sort="num">CC (s)</th><th class="num" data-sort="num">Pierce</th><th class="num" data-sort="num">Puxões</th><th class="num" data-sort="num">Abates</th><th class="num" data-sort="num">Mortes</th><th class="num" data-sort="num">Cobertura</th></tr></thead>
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

function defenseTone(d: DefenseReport | null): Tone {
  if (!d?.players.length) return 'neutral'
  return d.players.every((p) => p.status === 'ok') && d.groups.every((g) => g.ok || g.required <= 1) ? 'good' : 'bad'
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

const pct = (v: number) => `${Math.round(v * 100)}%`
const signed = (ms: number) =>
  `${ms > 0 ? '+' : ms < 0 ? '−' : ''}${Math.abs(ms) >= 1000 ? `${(Math.abs(ms) / 1000).toFixed(2)}s` : `${Math.round(Math.abs(ms))}ms`}`
const clock = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR')
const date = (iso: string) => new Date(iso).toLocaleDateString('pt-BR')
const duration = (s: number) => `${Math.floor(s / 60)}m${String(s % 60).padStart(2, '0')}s`
const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

function esc(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c)
}

/** JSON safe to inline in a <script> element. */
function json(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c')
}

// --- client --------------------------------------------------------------------------------

const CLIENT_JS = String.raw`
(() => {
  const data = JSON.parse(document.getElementById('report-data').textContent);
  const phases = new Map();
  for (const b of data.battles) for (const p of b.phases) phases.set(p.id, p);
  const root = document.documentElement;
  const css = (name) => getComputedStyle(root).getPropertyValue(name).trim();
  const STATUS = { ok: 'No tempo', late: 'Atrasado', early: 'Fora de ordem', missed: 'Usou e errou', notUsed: 'Não usou', cooldown: 'Em recarga', maybeCooldown: 'Talvez em recarga', down: 'Derrubado', uncovered: 'Sem cobertura', anchor: 'Âncora' };
  const MUTED = new Set(['uncovered', 'down', 'cooldown', 'maybeCooldown']);
  const BAD = new Set(['late', 'missed', 'notUsed']);
  const fmtMs = (ms) => (ms > 0 ? '+' : ms < 0 ? '−' : '') + (Math.abs(ms) >= 1000 ? (Math.abs(ms) / 1000).toFixed(2) + 's' : Math.round(Math.abs(ms)) + 'ms');
  const charts = [];

  // Search + "only problems" filter, shared by tables and charts.
  const norm = (v) => String(v || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
  const filter = { q: '', problems: false };
  const nameMatches = (key) => !filter.q || key.includes(filter.q);
  const keep = (r) => r.status === 'anchor' || (nameMatches(r.key) && (!filter.problems || r.severity > 0));
  const NO_MATCH = 'Nenhum jogador neste filtro.';
  const LIMIT = 6;

  function theme() {
    return {
      text: css('--text'), text2: css('--text-2'), text3: css('--text-3'), line: css('--line'), grid: css('--grid'),
      surface: css('--surface'), inset: css('--bg-2'), accent: css('--accent'), bad: css('--bad'),
      dealt: css('--series-1'), taken: css('--series-2'), font: css('--font-body'), display: css('--font-display'),
    };
  }

  function base(t) {
    return {
      backgroundColor: 'transparent',
      textStyle: { fontFamily: t.font, color: t.text2 },
      animationDuration: 500, animationEasing: 'quarticOut',
      tooltip: { backgroundColor: t.surface, borderColor: t.line, textStyle: { color: t.text, fontFamily: t.font, fontSize: 12 }, extraCssText: 'box-shadow:none;border-radius:6px' },
    };
  }

  const axis = (t, extra) => Object.assign({
    axisLine: { lineStyle: { color: t.line } }, axisTick: { show: false },
    axisLabel: { color: t.text3, fontFamily: t.font, fontSize: 11 }, splitLine: { lineStyle: { color: t.grid } },
  }, extra);

  function rhythm(el, battle, t) {
    const n = battle.timeline.dealt.length, step = battle.timeline.bucketSeconds;
    const x = Array.from({ length: n }, (_, i) => i * step);
    const near = (sec) => Math.max(0, Math.min(n - 1, Math.round(sec / step))) * step;
    const bands = battle.phases.map((p) => [
      { xAxis: String(near(p.startSec - 2)), itemStyle: { color: p.kind === 'defense' ? 'rgba(236,131,90,0.12)' : 'rgba(224,184,90,0.12)' } },
      { xAxis: String(near(p.endSec + 2)) },
    ]);
    return Object.assign(base(t), {
      grid: { left: 56, right: 18, top: 36, bottom: 56 },
      legend: { top: 0, left: 0, textStyle: { color: t.text2, fontFamily: t.font }, itemWidth: 16, itemHeight: 3, icon: 'rect' },
      tooltip: Object.assign(base(t).tooltip, { trigger: 'axis', axisPointer: { type: 'line', lineStyle: { color: t.text3 } }, valueFormatter: (v) => Math.round(v).toLocaleString('pt-BR') }),
      xAxis: axis(t, { type: 'category', data: x.map(String), boundaryGap: false, splitLine: { show: false },
        axisLabel: { color: t.text3, fontSize: 11, formatter: (v) => { const s = Number(v); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); } } }),
      yAxis: axis(t, { type: 'value', axisLabel: { color: t.text3, fontSize: 11, formatter: (v) => v >= 1000 ? (v / 1000).toFixed(0) + 'k' : v } }),
      dataZoom: [{ type: 'inside' }, { type: 'slider', height: 14, bottom: 8, borderColor: 'transparent', backgroundColor: 'transparent', fillerColor: 'rgba(128,140,160,0.14)',
        handleSize: '90%', handleStyle: { color: t.text3, borderColor: 'transparent' }, moveHandleSize: 0, showDetail: false,
        dataBackground: { lineStyle: { color: t.line, width: 1 }, areaStyle: { color: t.grid, opacity: 0.6 } },
        selectedDataBackground: { lineStyle: { color: t.text3, width: 1 }, areaStyle: { color: t.line, opacity: 0.6 } } }],
      series: [
        { name: 'Dano causado', type: 'line', data: battle.timeline.dealt, showSymbol: false, lineStyle: { width: 2, color: t.dealt }, itemStyle: { color: t.dealt }, areaStyle: { color: t.dealt, opacity: 0.12 },
          markArea: { silent: true, label: { show: false }, data: bands } },
        { name: 'Dano recebido', type: 'line', data: battle.timeline.taken, showSymbol: false, lineStyle: { width: 2, color: t.taken }, itemStyle: { color: t.taken },
          markLine: { silent: true, symbol: 'none', label: { show: false },
            data: battle.calls.map((c) => ({ xAxis: String(near(c.sec)), lineStyle: { color: c.matched ? t.accent : t.text3, type: c.matched ? 'solid' : 'dashed', width: 1 } })) } },
      ],
    });
  }

  // Lanes (one per player, top to bottom) with points at ms offsets; used by drop and defense charts.
  function lanesChart(t, lanes, points, opts) {
    const names = lanes.map((l) => l.name);
    const statusOf = Object.fromEntries(lanes.map((l) => [l.name, l.status]));
    const xs = points.map((p) => p.x).concat(opts.marks.map((m) => m.x)).concat(opts.bands.flatMap((b) => [b[0], b[1]]));
    const min = Math.floor((Math.min(-500, ...xs) - 250) / 500) * 500, max = Math.ceil((Math.max(500, ...xs) + 250) / 500) * 500;
    return Object.assign(base(t), {
      grid: { left: 140, right: 22, top: 26, bottom: 26 },
      tooltip: Object.assign(base(t).tooltip, { trigger: 'item', formatter: (p) => p.data.tip }),
      xAxis: axis(t, { type: 'value', min, max, interval: 500, axisLabel: { color: t.text3, fontSize: 11, formatter: (v) => (v / 1000).toFixed(1) + 's' } }),
      yAxis: axis(t, { type: 'category', data: names, inverse: true, axisLine: { show: false }, splitLine: { show: true, lineStyle: { color: t.grid } },
        axisLabel: { fontSize: 12, color: t.text2, formatter: (v) => BAD.has(statusOf[v]) ? '{bad|' + v + '}' : MUTED.has(statusOf[v]) ? '{muted|' + v + '}' : v,
          rich: { bad: { color: t.bad, fontWeight: 600, fontSize: 12, fontFamily: t.font }, muted: { color: t.text3, fontSize: 12, fontFamily: t.font } } } }),
      series: [
        { type: 'scatter', name: 'cast', symbol: 'diamond', symbolSize: 11, z: 3,
          data: points.filter((p) => p.kind === 'cast').map((p) => ({ value: [p.x, p.lane], tip: p.tip, itemStyle: { color: t.inset, borderColor: t.text2, borderWidth: 1.5 } })) },
        { type: 'scatter', name: 'efeito', symbolSize: 13, z: 4,
          data: points.filter((p) => p.kind !== 'cast').map((p) => ({ value: [p.x, p.lane], tip: p.tip, symbol: p.kind === 'enemy' ? 'triangle' : 'circle',
            itemStyle: { color: p.color, borderColor: p.bad ? t.bad : t.inset, borderWidth: p.bad ? 2.5 : 2 } })),
          markLine: { silent: true, symbol: 'none', label: { color: t.accent, fontFamily: t.display, fontSize: 11, fontWeight: 600, formatter: (p) => p.name, position: 'start' }, lineStyle: { color: t.accent, width: 2, type: 'solid' },
            data: opts.marks.map((m) => ({ xAxis: m.x, name: m.label })) },
          markArea: { silent: true, itemStyle: { color: opts.bandColor }, label: { color: t.text3, fontSize: 10, position: 'insideBottom' },
            data: opts.bands.map((b) => [{ xAxis: b[0], name: b[2] || '' }, { xAxis: b[1] }]) } },
      ],
    });
  }

  function timeline(el, phase, t) {
    const a = phase.attack;
    const anchor = a.anchorT != null;
    const ref = anchor ? a.anchorT - phase.t : 0;
    const rows = a.players.filter(keep);
    if (!rows.some((r) => r.status !== 'anchor')) return NO_MATCH;
    el.style.setProperty('--lanes', rows.length);
    const lanes = rows.map((r) => ({ name: r.name, status: r.status }));
    const points = [];
    for (const r of rows) {
      const detail = '<b>' + r.name + '</b> · ' + r.roleLabel + '<br>' + (r.spell || '—') + '<br>' + STATUS[r.status] + (r.deltaMs != null ? ' · ' + fmtMs(r.deltaMs) + ' da âncora' : '')
        + (r.castMs != null && r.boostText ? '<br>↻ ' + r.boostText : '')
        + (r.issues.length ? '<br><span style="opacity:.75">' + r.issues.join('<br>') + '</span>' : '');
      if (r.castMs != null) points.push({ lane: r.name, x: r.castMs - ref, kind: 'cast', tip: 'Cast · ' + detail });
      if (r.effectMs != null) points.push({ lane: r.name, x: r.effectMs - ref, kind: 'effect', color: r.color, bad: BAD.has(r.status), tip: detail });
    }
    const marks = anchor ? [{ x: 0, label: a.anchorLabel || 'Âncora' }] : [];
    if (phase.call) marks.push({ x: phase.call.offsetMs - ref, label: 'Call' });
    return lanesChart(t, lanes, points, { marks, bands: anchor ? a.bands : [], bandColor: 'rgba(255,90,60,0.13)' });
  }

  function defense(el, phase, t) {
    const d = phase.defense;
    const rows = d.players.filter(keep);
    if (!rows.length && d.players.length) return NO_MATCH;
    el.style.setProperty('--lanes', rows.length + 1);
    const lanes = [{ name: 'Inimigos', status: '' }].concat(rows.map((r) => ({ name: r.name, status: r.status })));
    const points = d.enemies.map((e) => ({ lane: 'Inimigos', x: e.offsetMs, kind: 'enemy', color: t.taken, tip: '<b>' + e.name + '</b> · ' + e.guild + '<br>' + e.spell + ' · ' + fmtMs(e.offsetMs) }));
    for (const r of rows) {
      if (r.offsetMs != null) points.push({ lane: r.name, x: r.offsetMs, kind: 'effect', color: r.color, bad: BAD.has(r.status), tip: '<b>' + r.name + '</b> · ' + r.roleLabel + '<br>' + (r.spell || '—') + ' · ' + fmtMs(r.offsetMs) + '<br>' + STATUS[r.status] });
    }
    return lanesChart(t, lanes, points, { marks: [{ x: 0, label: 'Engage' }], bands: [], bandColor: 'transparent' });
  }

  function radar(el, phase, t) {
    const a = phase.attack;
    if (!a.reference) return 'Sem posições de mira neste drop.';
    const center = a.reference;
    const R = LIMIT * 2.5; // display radius (m); farther points are pinned to the edge
    const pts = a.players.filter((r) => r.aim && keep(r)).map((r) => {
      const dx = r.aim[0] - center[0], dy = r.aim[1] - center[1];
      const d = Math.hypot(dx, dy);
      const pinned = d > R;
      const k = pinned ? (R * 0.94) / d : 1;
      const bad = r.outlier || r.wrongDirection;
      const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      return {
        value: [dx * k, dy * k],
        symbol: pinned ? 'triangle' : 'circle', symbolRotate: pinned ? angle - 90 : 0, symbolSize: pinned ? 14 : 12,
        tip: '<b>' + r.name + '</b> · ' + r.roleLabel + '<br>' + d.toFixed(1) + ' m do ponto' + (r.wrongDirection ? '<br>direção errada (' + Math.round(r.directionErrorDeg) + '°)' : ''),
        itemStyle: { color: r.color, borderColor: bad ? t.bad : t.inset, borderWidth: bad ? 2.5 : 1.5 },
        label: { show: bad, formatter: r.name + (pinned ? ' · ' + Math.round(d) + ' m' : ''), color: t.text, fontSize: 11, fontFamily: t.font,
          position: dx * k > R * 0.3 ? 'left' : 'right' },
      };
    });
    // Many far points: name only the pinned ones, or the board gets unreadable.
    const crowded = pts.filter((p) => p.label.show).length > 4;
    if (crowded) for (const p of pts) p.label.show = p.label.show && p.symbol === 'triangle';
    const far = R * 1.06;
    const circle = (r, c) => Array.from({ length: 73 }, (_, i) => [c[0] + r * Math.cos((i / 72) * 2 * Math.PI), c[1] + r * Math.sin((i / 72) * 2 * Math.PI)]);
    const ringLine = (r, kind, c) => ({ type: 'line', data: circle(r, c || [0, 0]), showSymbol: false, silent: true, z: 1,
      lineStyle: { color: kind === 'limit' ? t.bad : t.line, width: 1, type: kind === 'limit' ? 'dashed' : 'solid', opacity: kind === 'limit' ? 0.8 : kind === 'inner' ? 0.6 : 1 } });
    const cross = [[[-R, 0], [R, 0]], [[0, -R], [0, R]]].map((d) => ({ type: 'line', data: d, showSymbol: false, silent: true, lineStyle: { color: t.grid, width: 1 } }));
    const STAR = 'path://M0,-6L1.5,-1.5L6,0L1.5,1.5L0,6L-1.5,1.5L-6,0L-1.5,-1.5Z';
    return Object.assign(base(t), {
      grid: { left: 6, right: 6, top: 6, bottom: 6 },
      tooltip: Object.assign(base(t).tooltip, { trigger: 'item', formatter: (p) => p.data && p.data.tip }),
      xAxis: { type: 'value', min: -far, max: far, show: false }, yAxis: { type: 'value', min: -far, max: far, show: false },
      series: [...cross, ringLine(R, 'edge'), ringLine(LIMIT / 2, 'inner'), ringLine(LIMIT, 'limit'),
        { type: 'scatter', data: [{ value: [0, 0], tip: 'Ponto do drop', itemStyle: { color: t.accent } }], symbol: STAR, symbolSize: 18, z: 3 },
        { type: 'scatter', data: pts, z: 4 }],
    });
  }

  const BUILDERS = { rhythm, timeline, defense, radar };

  function render() {
    for (const c of charts.splice(0)) c.dispose();
    const t = theme();
    for (const el of document.querySelectorAll('[data-chart]')) {
      const details = el.closest('details');
      if (details && !details.open) continue;
      const kind = el.dataset.chart;
      const source = kind === 'rhythm' ? data.battles[Number(el.dataset.battle)] : phases.get(el.dataset.phase);
      if (!source) continue;
      const option = BUILDERS[kind](el, source, t);
      if (typeof option === 'string') { el.style.setProperty('--lanes', 0); el.innerHTML = '<p class="chart-empty">' + option + '</p>'; continue; }
      el.textContent = '';
      const chart = echarts.init(el, null, { renderer: 'svg' });
      chart.setOption(option);
      charts.push(chart);
    }
  }

  let frame = 0;
  const scheduleRender = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(render); };

  // Charts inside collapsed phases are drawn when opened.
  for (const d of document.querySelectorAll('details.phase')) d.addEventListener('toggle', () => { if (d.open) scheduleRender(); });
  window.addEventListener('resize', () => charts.forEach((c) => c.resize()));

  const saved = (() => { try { return localStorage.getItem('ang-theme'); } catch { return null; } })();
  if (saved) root.dataset.theme = saved;
  document.querySelector('.theme-toggle')?.addEventListener('click', () => {
    root.dataset.theme = root.dataset.theme === 'light' ? 'dark' : 'light';
    try { localStorage.setItem('ang-theme', root.dataset.theme); } catch {}
    render();
  });

  // Sortable tables.
  for (const table of document.querySelectorAll('table.sortable')) {
    table.querySelectorAll('th').forEach((th, col) => th.addEventListener('click', () => {
      const tbody = table.tBodies[0];
      const dir = th.dataset.dir === 'desc' ? 'asc' : 'desc';
      table.querySelectorAll('th').forEach((h) => delete h.dataset.dir);
      th.dataset.dir = dir;
      const num = th.dataset.sort === 'num';
      const rows = [...tbody.rows].sort((a, b) => {
        const va = a.cells[col].dataset.v ?? a.cells[col].textContent, vb = b.cells[col].dataset.v ?? b.cells[col].textContent;
        const cmp = num ? Number(va) - Number(vb) : String(va).localeCompare(String(vb), 'pt-BR');
        return dir === 'asc' ? cmp : -cmp;
      });
      tbody.append(...rows);
    }));
  }

  const search = document.querySelector('.finder input[type=search]');
  const onlyProblems = document.querySelector('.finder .only-problems');
  const count = document.querySelector('.finder-count');
  function applyFilter() {
    filter.q = norm(search ? search.value : '');
    filter.problems = !!(onlyProblems && onlyProblems.checked);
    const active = !!filter.q || filter.problems;
    for (const row of document.querySelectorAll('[data-player]')) {
      const show = nameMatches(row.dataset.player) && (!filter.problems || Number(row.dataset.sev) > 0);
      row.classList.toggle('is-hidden', !show);
    }
    for (const empty of document.querySelectorAll('.filter-empty')) {
      const rows = [...empty.parentElement.querySelectorAll('tr[data-player]')];
      empty.hidden = !rows.length || rows.some((r) => !r.classList.contains('is-hidden'));
    }
    for (const d of document.querySelectorAll('details.phase')) {
      const names = d.dataset.players ? d.dataset.players.split('|') : [];
      const hit = !filter.q || names.some(nameMatches);
      d.classList.toggle('phase-miss', !(hit && (!filter.problems || Number(d.dataset.sev) > 0)));
      if (filter.q && hit) d.open = true;
    }
    const allies = [...document.querySelectorAll('.players tr[data-player]')];
    if (count) count.textContent = active ? allies.filter((r) => !r.classList.contains('is-hidden')).length + ' de ' + allies.length : '';
    scheduleRender();
  }
  search?.addEventListener('input', applyFilter);
  onlyProblems?.addEventListener('change', applyFilter);
  search?.addEventListener('keydown', (e) => { if (e.key === 'Escape') { search.value = ''; applyFilter(); search.blur(); } });
  document.addEventListener('keydown', (e) => {
    if (e.key !== '/' || !search || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) return;
    e.preventDefault();
    search.focus();
  });
  for (const b of document.querySelectorAll('.off-btn')) b.addEventListener('click', () => {
    if (!search) return;
    search.value = search.value === b.dataset.name ? '' : b.dataset.name;
    applyFilter();
    document.querySelector('.phases')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  render();
})();
`

const CSS = `
:root{
  --font-display:'Saira','Bahnschrift','Segoe UI',sans-serif;
  --font-body:'Figtree','Segoe UI',system-ui,sans-serif;
  --bg:#0e1015;--bg-2:#13161c;--surface:#181b22;--surface-2:#1f232b;
  --line:#2c3039;--grid:#22262e;
  --text:#f3f4f6;--text-2:#b0b3ba;--text-3:#7d818b;
  --accent:#ff2b5e;
  --good:#2ee6d6;--warn:#f6c46a;--bad:#ff5a3c;--neutral:#7d818b;
  --series-1:#3ea6ff;--series-2:#ff7a45;
  --radius:12px;--cut:10px;
  color-scheme:dark;
}
:root[data-theme="light"]{
  --bg:#f4f5f8;--bg-2:#eceef2;--surface:#ffffff;--surface-2:#f0f1f5;
  --line:#d6d9e0;--grid:#e6e8ee;
  --text:#14161c;--text-2:#3d414b;--text-3:#646874;
  --accent:#d90036;
  --good:#00897e;--warn:#9a6400;--bad:#c8361c;--neutral:#646874;
  --series-1:#1f6fc4;--series-2:#d25a1c;
  color-scheme:light;
}
*{box-sizing:border-box}
html{background:var(--bg)}
body{margin:0;color:var(--text);font:15px/1.5 var(--font-body);font-variant-numeric:tabular-nums;
  background:radial-gradient(1200px 500px at 85% -10%,color-mix(in oklch,var(--accent) 7%,transparent),transparent 60%),var(--bg)}
h1,h2,.eyebrow,.kind-tag,.kind-chip,.phase-index,.phase-time,.ring,.label,.order-step,.off-count,.brand,th{font-family:var(--font-display)}
a{color:inherit}
code{font-size:13px;background:var(--surface-2);padding:1px 5px;border-radius:4px}
.ico{width:15px;height:15px;fill:currentColor;flex:none}
.dim{color:var(--text-3)}.mono{font-family:ui-monospace,"Cascadia Mono",Consolas,monospace;font-size:13px}
.t-good{color:var(--good)}.t-bad{color:var(--bad)}.t-warn{color:var(--warn)}

.topbar{position:sticky;top:0;z-index:5;display:flex;justify-content:space-between;align-items:center;padding:12px clamp(16px,4vw,48px);
  background:color-mix(in oklch,var(--bg) 86%,transparent);backdrop-filter:blur(8px);border-bottom:1px solid var(--grid)}
.brand{display:flex;align-items:center;gap:10px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;font-size:13px}
.brand svg{display:block}
.brand .sep{color:var(--text-3)}.brand-sub{color:var(--accent)}
.theme-toggle{font:600 12px var(--font-display);letter-spacing:.1em;text-transform:uppercase;color:var(--text-2);background:transparent;border:1px solid var(--line);
  padding:6px 12px;border-radius:6px;cursor:pointer}
.theme-toggle:hover{color:var(--text);border-color:var(--text-3)}
.finder{display:flex;align-items:center;gap:16px;flex:1;justify-content:flex-end;margin-right:16px;min-width:0}
.search{position:relative;flex:0 1 300px;min-width:160px}
.search .ico{position:absolute;left:10px;top:50%;transform:translateY(-50%);color:var(--text-3);pointer-events:none}
.search input{width:100%;font:500 14px var(--font-body);color:var(--text);background:var(--surface);border:1px solid var(--line);border-radius:6px;padding:6px 30px 6px 32px}
.search input::placeholder{color:var(--text-3)}
.search input:focus{outline:none;border-color:var(--accent);box-shadow:0 0 0 3px color-mix(in oklch,var(--accent) 22%,transparent)}
.search input::-webkit-search-cancel-button{display:none}
.search kbd{position:absolute;right:8px;top:50%;transform:translateY(-50%);font:600 11px var(--font-display);color:var(--text-3);border:1px solid var(--line);border-radius:4px;padding:0 5px;pointer-events:none}
.search input:focus~kbd,.search input:not(:placeholder-shown)~kbd{display:none}
.toggle{display:inline-flex;align-items:center;gap:8px;font-size:13px;color:var(--text-2);cursor:pointer;white-space:nowrap;user-select:none}
.toggle input{appearance:none;flex:none;width:30px;height:16px;margin:0;border-radius:999px;background:var(--line);position:relative;cursor:pointer;transition:background .2s}
.toggle input::after{content:"";position:absolute;top:2px;left:2px;width:12px;height:12px;border-radius:50%;background:var(--text);transition:transform .25s cubic-bezier(.22,1,.36,1)}
.toggle input:checked{background:var(--accent)}.toggle input:checked::after{transform:translateX(14px);background:var(--bg)}
.toggle input:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.finder-count{font:600 12px var(--font-display);letter-spacing:.06em;color:var(--accent);white-space:nowrap;min-width:56px;text-align:right}
.is-hidden{display:none!important}
.conf{display:inline-flex;align-items:center;gap:4px;margin-left:10px;padding:1px 8px;border-radius:4px;font:600 11px var(--font-display);letter-spacing:.08em;text-transform:uppercase;vertical-align:middle}
.conf .ico{width:12px;height:12px}
.conf-call{color:var(--accent);background:color-mix(in oklch,var(--accent) 16%,transparent)}
.conf-auto{color:var(--text-3);border:1px dashed var(--line)}
.phase-time .badge{margin-left:8px;vertical-align:middle}
.calls-note ul{margin:6px 0 2px;padding-left:20px}.calls-note li{margin:3px 0}.calls-note .ico{vertical-align:-2px;color:var(--accent)}
.filter-empty{margin:0;padding:16px 10px;color:var(--text-3);font-size:14px}
.theme-toggle:focus-visible,.phase>summary:focus-visible,.rail-item:focus-visible,.sortable th:focus-visible{outline:2px solid var(--accent);outline-offset:2px}

main{max-width:1240px;margin:0 auto;padding:clamp(20px,4vw,40px) clamp(16px,4vw,48px) 64px}
.battle+.battle{margin-top:64px}

.hero{display:grid;grid-template-columns:1fr auto;gap:32px;align-items:end;padding-bottom:28px;border-bottom:1px solid var(--grid);margin-bottom:28px}
.eyebrow{margin:0 0 6px;color:var(--accent);font-size:12px;font-weight:600;letter-spacing:.16em;text-transform:uppercase}
h1{margin:0;font-size:clamp(28px,4.2vw,46px);line-height:1.05;font-weight:700;letter-spacing:-.01em}
h1 .dim{font-weight:500;font-size:.55em;letter-spacing:.02em;margin-left:6px}
.meta{list-style:none;display:flex;flex-wrap:wrap;gap:6px 22px;padding:0;margin:16px 0 0;color:var(--text-2);font-size:14px}
.meta b{color:var(--text);font-family:var(--font-display);font-size:16px}
.kinds{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px}
.kind-chip{display:inline-flex;align-items:center;gap:6px;padding:5px 12px 5px 10px;font-size:12px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;
  background:var(--surface);color:var(--text-2);clip-path:polygon(0 0,calc(100% - 8px) 0,100% 8px,100% 100%,0 100%)}
.verdict{display:flex;align-items:center;gap:16px;padding:16px 22px 16px 16px;background:var(--surface);
  clip-path:polygon(0 0,calc(100% - var(--cut)) 0,100% var(--cut),100% 100%,var(--cut) 100%,0 calc(100% - var(--cut)))}
.verdict-label{margin:0;font:600 13px var(--font-display);letter-spacing:.12em;text-transform:uppercase}.verdict-sub{margin:2px 0 0;color:var(--text-3);font-size:13px}

.ring{--size:44px;--c:var(--neutral);position:relative;display:inline-grid;place-items:center;width:var(--size);height:var(--size);border-radius:50%;flex:none;
  background:conic-gradient(var(--c) calc(var(--p)*1%),var(--grid) 0)}
.ring::before{content:"";position:absolute;inset:4px;border-radius:50%;background:var(--surface)}
.ring>span{position:relative;font-weight:700;font-size:14px;color:var(--text)}.ring small{font-size:.6em;color:var(--text-3)}
.ring-lg{--size:84px}.ring-lg::before{inset:7px}.ring-lg>span{font-size:26px}
.ring.tone-good{--c:var(--good)}.ring.tone-warn{--c:var(--warn)}.ring.tone-bad{--c:var(--bad)}
.ring-spacer{width:44px}

.panel{background:var(--surface);border-radius:var(--radius);padding:20px 22px;margin-bottom:22px}
.panel-head{display:flex;justify-content:space-between;align-items:baseline;gap:16px;flex-wrap:wrap;margin-bottom:12px}
h2{margin:0;font-size:15px;font-weight:700;letter-spacing:.12em;text-transform:uppercase}
.hint{margin:0;color:var(--text-3);font-size:13px;font-family:var(--font-body);font-weight:400;letter-spacing:0;text-transform:none}

.offender-list{list-style:none;margin:0;padding:0 4px 0 0;display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:0 28px;max-height:290px;overflow-y:auto;overscroll-behavior:contain}
.off-btn{all:unset;box-sizing:border-box;width:100%;display:grid;grid-template-columns:auto auto 1fr;align-items:baseline;gap:10px;padding:9px 4px;border-bottom:1px solid var(--grid);cursor:pointer}
.off-btn:hover .off-name{color:var(--accent)}.off-btn:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
.off-count{display:inline-grid;place-items:center;min-width:26px;height:22px;padding:0 6px;font-size:13px;font-weight:700;color:var(--bad);background:color-mix(in oklch,var(--bad) 16%,transparent);border-radius:4px}
.off-name{font-weight:600}.off-why{color:var(--text-3);font-size:13px;text-align:right}

.phase-rail{position:relative;height:calc(var(--rows)*30px);margin:0 18px 4px 56px;border-bottom:1px dashed var(--grid)}
.rail-item{position:absolute;left:var(--x);top:calc(var(--row)*30px);transform:translateX(-50%);display:inline-flex;align-items:center;gap:4px;padding:3px 8px;font:600 11px var(--font-display);
  text-decoration:none;color:var(--text);background:var(--surface-2);border-radius:4px;white-space:nowrap;border-bottom:2px solid var(--neutral)}
.rail-item .ico{width:12px;height:12px}
.rail-item.tone-good{border-color:var(--good)}.rail-item.tone-warn{border-color:var(--warn)}.rail-item.tone-bad{border-color:var(--bad)}
.rail-item:hover{background:var(--line)}
.chart-rhythm{height:250px}

.phases{display:flex;flex-direction:column;gap:10px;margin-bottom:28px}
.phase{background:var(--surface);border-radius:var(--radius);scroll-margin-top:80px;transition:opacity .2s}
.phase.phase-miss{opacity:.38}.phase.phase-miss:hover{opacity:.7}
.phase>summary{list-style:none;display:grid;grid-template-columns:auto auto auto 1fr auto auto auto;align-items:center;gap:14px;padding:14px 18px;cursor:pointer;border-radius:var(--radius)}
.phase>summary::-webkit-details-marker{display:none}
.phase>summary:hover{background:color-mix(in oklch,var(--surface-2) 50%,transparent)}
.phase[open]>summary{border-bottom:1px solid var(--grid);border-radius:var(--radius) var(--radius) 0 0}
.phase-index{color:var(--text-3);font-size:13px;font-weight:600}
.wave{margin-left:6px;padding:1px 7px;border-radius:999px;background:color-mix(in oklch,var(--accent) 18%,transparent);color:var(--accent);font-size:10px;letter-spacing:.08em}
.kind-tag{display:inline-flex;align-items:center;gap:7px;padding:5px 12px 5px 10px;font-size:12px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;
  background:var(--surface-2);clip-path:polygon(0 0,calc(100% - 8px) 0,100% 8px,100% 100%,0 100%)}
.kind-tag.kind-attack,.kind-tag.kind-counter,.kind-chip.kind-attack,.kind-chip.kind-counter{color:var(--accent)}
.kind-tag.kind-defense,.kind-chip.kind-defense{color:#ec835a}.kind-tag.kind-trade,.kind-chip.kind-trade{color:var(--text)}
:root[data-theme="light"] .kind-tag.kind-defense,:root[data-theme="light"] .kind-chip.kind-defense{color:#b5501f}
.phase-time{font-size:15px;font-weight:600}
.phase-facts{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;color:var(--text-2);font-size:14px;min-width:0}
.dot-sep{width:3px;height:3px;border-radius:50%;background:var(--text-3)}
.phase-problems{display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-end}
.chev{width:9px;height:9px;border-right:2px solid var(--text-3);border-bottom:2px solid var(--text-3);transform:rotate(45deg);transition:transform .25s cubic-bezier(.22,1,.36,1);margin:0 4px}
.phase[open] .chev{transform:rotate(225deg)}
.phase-body{padding:18px 18px 20px}

.badge{display:inline-flex;align-items:center;gap:6px;padding:2px 9px;border-radius:999px;font-size:12px;font-weight:600;white-space:nowrap;
  color:var(--tone);background:color-mix(in oklch,var(--tone) 15%,transparent);margin:0 4px 2px 0}
.badge::before{content:"";width:7px;height:7px;background:currentColor;flex:none}
.badge.tone-good{--tone:var(--good)}.badge.tone-good::before{border-radius:50%}
.badge.tone-warn{--tone:var(--warn)}.badge.tone-warn::before{clip-path:polygon(50% 0,100% 100%,0 100%)}
.badge.tone-bad{--tone:var(--bad)}.badge.tone-bad::before{clip-path:polygon(15% 0,50% 35%,85% 0,100% 15%,65% 50%,100% 85%,85% 100%,50% 65%,15% 100%,0 85%,35% 50%,0 15%)}
.badge.tone-neutral{--tone:var(--neutral)}.badge.tone-neutral::before{border-radius:50%;background:transparent;border:1.5px solid currentColor;width:5px;height:5px}
.badge.tone-accent{--tone:var(--accent)}.badge.tone-accent::before{clip-path:polygon(50% 0,100% 50%,50% 100%,0 50%)}

.order-line{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:16px;color:var(--text-2);font-size:14px}
.label{font-size:11px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--text-3);margin-right:4px}
.order-step{font-size:13px;font-weight:600;color:var(--text);padding:2px 10px;background:var(--surface-2);border-radius:4px}
.order-arrow{color:var(--text-3)}

.viz{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:16px;margin-bottom:4px}
.panel-inset{margin:0 0 14px;background:var(--bg-2);border-radius:8px;padding:12px 12px 4px}
.panel-inset figcaption{font:600 12px var(--font-display);letter-spacing:.1em;text-transform:uppercase;color:var(--text-2);display:flex;gap:10px;flex-wrap:wrap;align-items:baseline}
.chart-timeline,.chart-defense{height:calc(var(--lanes)*24px + 56px);min-height:110px}
.chart-scroll{max-height:560px;overflow-y:auto;overscroll-behavior:contain}
.chart-radar{aspect-ratio:1;max-height:300px;width:100%;margin:0 auto}
.chart-empty{color:var(--text-3);font-size:14px;padding:40px 0;text-align:center;margin:0}

.table-scroll{overflow:auto;max-height:480px;overscroll-behavior:contain}.table-scroll.tall{max-height:640px}
.grid-table thead th{position:sticky;top:0;z-index:1;background:var(--surface)}
.panel-inset .grid-table thead th{background:var(--bg-2)}
.grid-table{width:100%;border-collapse:collapse;font-size:14px}
.grid-table th{text-align:left;font-size:11px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:var(--text-3);padding:8px 10px;border-bottom:1px solid var(--line);white-space:nowrap}
.grid-table td{padding:9px 10px;border-bottom:1px solid var(--grid);vertical-align:top}
.grid-table tbody tr:hover td{background:color-mix(in oklch,var(--surface-2) 60%,transparent)}
.grid-table .num{text-align:right;white-space:nowrap}
.sortable th{cursor:pointer;user-select:none}.sortable th:hover{color:var(--text)}
.sortable th[data-dir]{color:var(--accent)}.sortable th[data-dir="desc"]::after{content:" ▾"}.sortable th[data-dir="asc"]::after{content:" ▴"}
.sub{color:var(--text-3);font-size:12px;margin-top:2px}.sub-inline{color:var(--text-3);font-size:12px}
.swatch{display:inline-block;width:9px;height:9px;margin-right:8px;background:var(--c);clip-path:polygon(50% 0,100% 50%,50% 100%,0 50%)}
.barcell{position:relative;min-width:88px}
.players td:first-child{min-width:170px;white-space:nowrap}.players td:nth-child(2){white-space:nowrap}.players td:first-child .sub{max-width:200px;overflow:hidden;text-overflow:ellipsis}
.bar{position:absolute;left:10px;right:10px;bottom:5px;height:3px;border-radius:2px;background:var(--grid)}
.bar::after{content:"";position:absolute;inset:0 auto 0 0;width:var(--w);border-radius:2px;background:var(--bar)}
.b-dealt{--bar:var(--series-1)}.b-heal{--bar:var(--good)}.b-taken{--bar:var(--series-2)}
.bar-val{position:relative}
.grid-table.compact td{padding:6px 10px}
.survival{margin-top:18px}
.used{color:var(--good);font-weight:600}

.callout{border-radius:8px;padding:12px 16px;margin:0 0 22px;font-size:14px;background:color-mix(in oklch,var(--tone) 12%,var(--surface));color:var(--text)}
.callout p{margin:4px 0}.callout.good{--tone:var(--good)}.callout.warn{--tone:var(--warn)}
.quiet{color:var(--text-3);font-size:13px}
.foot{margin-top:40px;color:var(--text-3);font-size:12px;border-top:1px solid var(--grid);padding-top:14px}
.empty{padding:80px 0}.empty p{color:var(--text-2);max-width:640px}

@media (prefers-reduced-motion:no-preference){
  .reveal{animation:rise .6s cubic-bezier(.22,1,.36,1) both}
  .phases .reveal:nth-child(2){animation-delay:.04s}.phases .reveal:nth-child(3){animation-delay:.08s}.phases .reveal:nth-child(4){animation-delay:.12s}
  .phases .reveal:nth-child(5){animation-delay:.16s}.phases .reveal:nth-child(n+6){animation-delay:.2s}
  @keyframes rise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
}
@media (max-width:860px){
  .hero{grid-template-columns:1fr}.viz{grid-template-columns:1fr}
  .phase>summary{grid-template-columns:auto 1fr auto;grid-template-areas:"tag time ring" "facts facts facts" "problems problems problems"}
  .phase-index,.chev{display:none}.kind-tag{grid-area:tag}.phase-time{grid-area:time}.phase-facts{grid-area:facts}.phase-problems{grid-area:problems;justify-content:flex-start}
  .phase>summary>.ring,.ring-spacer{grid-area:ring}
  .phase-rail{margin-left:8px}.off-why{text-align:left}
  .topbar{flex-wrap:wrap;row-gap:10px}.finder{order:3;flex-basis:100%;margin:0;justify-content:flex-start;flex-wrap:wrap}.search{flex:1 1 220px}
}
`
