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
const FILTER_EMPTY = '<p class="filter-empty" hidden>Nenhum jogador neste filtro.</p>'

/** Display names (PT-BR) of the spells of the report being rendered (set by renderReport). */
let spellNames: Record<string, string> = {}
const spellName = (id: string | null | undefined) => (id ? (spellNames[id] ?? id) : '—')

const boostText = (boosts: AttackRow['boosts']) =>
  boosts.map((b) => `${boostLabel(b.spell, spellName)} há ${Math.round(b.agoMs / 1000)}s`).join(', ')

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
      // weapon icon + keyed loadout of each player, for the chart tooltips
      gear: Object.fromEntries(b.players.map((p) => [p.name, { guild: p.guild, weapon: p.weaponId ?? null, loadout: p.loadout ?? {} }])),
      phases: phasesOf(b).map((p, pi) => ({
        id: `b${bi}p${pi}`,
        battleKey: b.key,
        t: p.t,
        kind: p.kind,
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
  const drops = phases.flatMap((p) => (p.attack ? [p.attack] : []))
  const good = drops.reduce((n, a) => n + a.good, 0)
  const graded = drops.reduce((n, a) => n + a.graded, 0)
  const excused = drops.reduce((n, a) => n + a.excused, 0)
  // one number that explains itself: right executions out of all graded ones (not an average of averages)
  const avg = graded ? good / graded : null
  const weaponOf = new Map(b.players.map((p) => [p.name, p.weapon]))
  const players = new Map(b.players.map((p) => [p.name, p]))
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
        <li><b>${b.players.length - ours.length}</b> inimigos</li>
        <li><b>${b.recorders.length}</b> gravador${b.recorders.length === 1 ? '' : 'es'} <span class="dim">${esc(b.recorders.map((r) => r.name).join(', '))}</span></li>
        <li><b>${pct(coverage)}</b> cobertura média</li>
      </ul>
      <div class="kinds">${kindCounts(phases)}</div>
    </div>
    <div class="verdict">
      ${ring(avg, 'lg')}
      <div><p class="verdict-label">Execução dos drops</p><p class="verdict-sub" title="Certo = no tempo, na ordem e no ponto. Em recarga, derrubado ou fora da visão não conta contra ninguém.">${good} de ${graded} execuções certas em ${drops.length} drop${drops.length === 1 ? '' : 's'}${excused ? ` · ${excused} dispensada${excused === 1 ? '' : 's'} (recarga, derrubado, fora da visão)` : ''}</p></div>
    </div>
  </div>

  ${fightSummary(phases, ours)}
  ${lessons(phases)}
  ${offenders(tally)}

  <div class="panel rhythm">
    <div class="panel-head"><h2>Ritmo da luta</h2><p class="hint">Dano a cada ${b.damageTimeline.bucketSeconds}s · faixas = fases · arraste ou role para dar zoom</p></div>
    ${rail(phases, b, bi)}
    <div class="chart chart-rhythm" data-chart="rhythm" data-battle="${bi}" role="img" aria-label="Dano causado e recebido ao longo da luta"></div>
  </div>

  <div class="phases">
    ${phases.map((p, pi) => renderPhase(p, `b${bi}p${pi}`, pi + 1, weaponOf, players)).join('\n')}
  </div>

  ${playersTable(ours, tally)}
</section>`
}

/** The verdict a caller reads first: did the drops convert, what did it cost, which phases a session signal confirmed. */
function fightSummary(phases: PhaseReport[], ours: PlayerReport[]): string {
  const drops = phases.filter((p) => p.attack)
  if (!drops.length && !phases.some((p) => p.defense)) return ''
  const kills = drops.reduce((n, p) => n + (p.attack?.followUp.kills ?? 0), 0)
  const downs = drops.reduce((n, p) => n + (p.attack?.followUp.knockdowns ?? 0), 0)
  const damage = drops.reduce((n, p) => n + (p.attack?.damage ?? 0), 0)
  const converted = drops.filter((p) => (p.attack?.followUp.kills ?? 0) + (p.attack?.followUp.knockdowns ?? 0) > 0).length
  const ourDeaths = ours.reduce((n, p) => n + p.metrics.deaths, 0)
  const ourDowns = ours.filter((p) => p.metrics.knockedDown > 0)
  const verdict: { text: string; tone: Tone } = !drops.length
    ? { text: 'só defendemos', tone: 'neutral' }
    : converted === 0
      ? { text: 'os drops não converteram', tone: 'bad' }
      : {
          text: `${converted} de ${drops.length} drops converteram`,
          tone: converted < drops.length / 3 ? 'bad' : converted < drops.length / 2 ? 'warn' : 'good',
        }
  const k = (n: number) => (n >= 1000 ? `${Math.round(n / 1000)} k` : String(Math.round(n)))
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
  return `<div class="summary-strip tone-${verdict.tone}">
    <div class="summary-verdict"><span class="label">Resumo da luta</span><b>${esc(verdict.text)}</b></div>
    <ul class="summary-facts">
      <li><b>${plural(drops.length, 'drop', 'drops')}</b> · ${plural(downs, 'derrubado', 'derrubados')} · ${plural(kills, 'abate', 'abates')} em 5 s · ${k(damage)} de dano</li>
      <li>Nossas perdas: <b>${plural(ourDeaths, 'morte', 'mortes')}</b> · ${plural(ourDowns.length, 'derrubado', 'derrubados')}${
        ourDowns.length
          ? ` <span class="dim">(${esc(
              ourDowns
                .map((p) => p.name)
                .slice(0, 4)
                .join(', '),
            )}${ourDowns.length > 4 ? '…' : ''})</span>`
          : ''
      }</li>
    </ul>
  </div>`
}

/** "What to drill next": a few rules over the report, worst first. Each line says who and when. */
function lessons(phases: PhaseReport[]): string {
  const out: string[] = []
  // a group that ran late against its own usual timing (blamed on it, not on whoever followed)
  for (const p of phases) {
    const late = (p.attack?.players ?? []).flatMap((r) => r.issues.filter((i) => / atrasou ~/.test(i)))
    if (late[0])
      out.push(
        `${esc(late[0].replace(/ em relação.*/, ''))} no drop das ${clock(p.at)}: o resto do drop caiu no tempo de sempre (não culpe quem veio depois).`,
      )
  }
  // skill ready and not used, repeatedly
  const notUsed = new Map<string, number>()
  for (const p of phases)
    for (const r of p.attack?.players ?? []) if (r.status === 'notUsed') notUsed.set(r.name, (notUsed.get(r.name) ?? 0) + 1)
  const repeat = [...notUsed].filter(([, n]) => n >= 2).sort((x, y) => y[1] - x[1])
  if (repeat.length) out.push(`Não usaram a skill pronta em 2 ou mais drops: ${esc(repeat.map(([n, c]) => `${n} (${c}×)`).join(', '))}.`)
  // a group landing after the next one (pierce after the bomb: the bomb hit full armor); a group
  // already blamed as late against its usual timing is not repeated
  for (const p of phases) {
    const groups = new Map<string, { role: string; after: string; names: string[] }>()
    for (const r of p.attack?.players ?? []) {
      if (r.issues.some((i) => / atrasou ~/.test(i))) continue
      const after = r.issues.map((i) => i.match(/ depois do grupo (.+)$/)?.[1]).find((x) => x != null)
      if (!after) continue
      const key = `${r.roleLabel}|${after}`
      groups.set(key, { role: r.roleLabel, after, names: [...(groups.get(key)?.names ?? []), r.name] })
    }
    for (const g of groups.values())
      out.push(`${esc(g.role)} caiu depois de ${esc(g.after)} no drop das ${clock(p.at)}: ${esc(g.names.join(', '))}.`)
  }
  // used and hit nobody
  const missed = phases.flatMap((p) => (p.attack?.players ?? []).filter((r) => r.status === 'missed').map((r) => r.name))
  if (missed.length) out.push(`Skill usada sem acertar ninguém: ${esc([...new Set(missed)].join(', '))} (mira ou alcance).`)
  // drops into enemy defenses that were up
  const intoDefense = phases.filter((p) => p.attack?.enemyDefenses.some((d) => d.timing === 'active'))
  if (intoDefense.length) {
    const names = [
      ...new Set(intoDefense.flatMap((p) => (p.attack?.enemyDefenses ?? []).filter((d) => d.timing === 'active').map((d) => d.label))),
    ]
    out.push(
      `${intoDefense.length === 1 ? '1 drop caiu' : `${intoDefense.length} drops caíram`} em defesa inimiga ativa (${esc(names.join(', '))}): espere a isca queimar.`,
    )
  }
  // our defense missing because it had been spent
  for (const p of phases) {
    const d = p.defense
    if (!d) continue
    for (const g of d.groups) {
      const mine = d.players.filter((x) => x.role === g.role)
      if (mine.length && mine.every((x) => x.status === 'cooldown' || x.status === 'maybeCooldown')) {
        // where they went: the last enemy engage before this one where they reacted
        const spent = phases.filter((q) => q.t < p.t && q.defense?.players.some((x) => x.role === g.role && x.offsetMs != null)).at(-1)
        const where = spent?.defense ? ` no engage de ${spent.defense.enemies.length} inimigos às ${clock(spent.at)}` : ' antes'
        out.push(
          `${esc(g.label)} indisponível às ${clock(p.at)}: ${mine.length === 1 ? 'estava' : `as ${mine.length} estavam`} em recarga, gastas${where}. Guarde uma para o engage seguinte.`,
        )
      }
    }
  }
  // nothing converted
  const drops = phases.filter((p) => p.attack)
  const converted = drops.filter((p) => (p.attack?.followUp.kills ?? 0) + (p.attack?.followUp.knockdowns ?? 0) > 0).length
  if (drops.length && converted < drops.length / 2)
    // the fight's main lesson goes first
    out.unshift(
      `${converted === 0 ? 'Nenhum drop' : `Só ${converted} de ${drops.length} drops`} derrubou alguém em 5 s: confira o ponto (miras), se o pierce caiu antes do dano e se havia defesa inimiga ativa.`,
    )
  if (!out.length) return ''
  return `<div class="panel lessons"><div class="panel-head"><h2>O que treinar</h2><p class="hint">gerado a partir desta luta</p></div><ul>${out
    .slice(0, 5)
    .map((x) => `<li>${x}</li>`)
    .join('')}</ul></div>`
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

/** Severity by the label a tally line carries (worst first when counts tie). */
const LABEL_SEVERITY = new Map(Object.entries(STATUS).map(([k, v]) => [v.label, SEVERITY[k] ?? 0]))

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

const tallyText = (items: string[]) => {
  const counts = new Map<string, number>()
  for (const p of items) counts.set(p, (counts.get(p) ?? 0) + 1)
  return [...counts].map(([k, n]) => `${esc(k)}${n > 1 ? ` ×${n}` : ''}`).join(' · ')
}

/** Who to talk to first: every player with execution errors, most first; a click filters the report by them. */
function offenders(tally: Map<string, Tally>): string {
  const worst = (t: Tally) => Math.max(0, ...t.errors.map((e) => LABEL_SEVERITY.get(e) ?? 2))
  const list = [...tally]
    .filter(([, t]) => t.errors.length)
    .sort((a, b) => b[1].errors.length - a[1].errors.length || worst(b[1]) - worst(a[1]))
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
    else facts.push('<span class="dim">nenhum derrubado em 5s</span>')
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
    p.confidence === 'confirmed'
      ? '<span class="conf conf-call" title="Um sinal da sessão coincidiu com a rajada">Confirmado</span>'
      : p.attack
        ? '<span class="conf conf-auto" title="Detectado pela rajada do grupo">Auto</span>'
        : ''
  if (p.defense)
    facts.push(`${new Set(p.defense.enemies.map((e) => e.name)).size} inimigos no engage · ${p.defense.ourPlayersHit} aliados atingidos`)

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
    ${p.attack ? renderAttack(p.attack, id, weaponOf) : ''}
    ${p.defense ? renderDefense(p.defense, id, players) : ''}
  </div>
</details>`
}

/** "atrasado" → "atrasados" for counts above one (first word only: "fora de ordem" stays). */
const PLURAL: Record<string, string> = { atrasado: 'atrasados', 'não usou': 'não usaram', 'usou e errou': 'usaram e erraram' }
const plural = (label: string, n: number) => (n > 1 ? (PLURAL[label] ?? label) : label)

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
    html: [...counts]
      .map(([label, c]) => `<span class="badge tone-${c.tone}">${c.n} ${esc(plural(label.toLowerCase(), c.n))}</span>`)
      .join(''),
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
    .map((g) => `<span class="badge tone-${g.ok ? 'good' : 'warn'}">${esc(g.label)}: ${g.together}/${g.required} juntos</span>`)
    .join('')
  const guilds = [...new Set(d.enemies.map((e) => e.guild))].join(', ') || '?'
  if (!d.players.length) {
    return `<div class="order-line"><span class="label">Engage inimigo</span>${esc(guilds)} · ${d.damageTaken.toLocaleString('pt-BR')} de dano recebido</div>
    ${survivalTable(d)}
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
  ${enemyAttackSection(d, id, players)}`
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

function whoCell(name: string, guild: string | null, players: Map<string, PlayerReport>): string {
  const p = players.get(name)
  return `<span class="who">${p?.weaponId ? iconImg('item', p.weaponId, 26) : ''}<span><b>${esc(name)}</b>${guild ? `<span class="sub">${esc(guild)}</span>` : ''}</span></span>`
}

function skillCell(name: string, spell: string, players: Map<string, PlayerReport>): string {
  if (!spell) return '—'
  const key = keyOf(players.get(name), spell)
  return `<span class="skill">${iconImg('spell', spell, 22)}${key ? `<kbd>${esc(key)}</kbd>` : ''}<span>${esc(spellName(spell))}</span></span>`
}

const dmg = (v: number) => (v ? v.toLocaleString('pt-BR') : '—')

/** The enemy's side of the engage: order their skills landed, who dealt the damage, what killed, where. */
function enemyAttackSection(d: DefenseReport, id: string, players: Map<string, PlayerReport>): string {
  const a = d.enemyAttack
  if (!a || (!a.sequence.length && !a.deaths.length)) return ''
  const sequence = a.sequence
    .map(
      (e, i) => `<tr><td class="num dim">${i + 1}</td><td class="num mono">${signed(e.offsetMs)}</td>
        <td>${whoCell(e.name, e.guild, players)}</td><td>${skillCell(e.name, e.spell, players)}</td>
        <td class="num">${dmg(e.damage)}</td><td class="num">${e.allies || '—'}</td></tr>`,
    )
    .join('')
  const byEnemy = a.byEnemy
    .slice(0, 12)
    .map(
      (e) => `<tr><td>${whoCell(e.name, e.guild, players)}</td><td class="num">${dmg(e.damage)}</td><td class="num">${e.kills || '—'}</td>
        <td>${e.spells.map((s) => `<div class="skill-line">${skillCell(e.name, s.spell, players)} <span class="dim">${dmg(s.damage)}</span></div>`).join('')}</td></tr>`,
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
    <figure class="panel-inset"><figcaption>Ordem em que as skills caíram <span class="hint">0 = início do engage${unseen ? ` · dano — = cast visto, acerto fora da visão do gravador` : ''}</span></figcaption>
      <div class="table-scroll"><table class="grid-table compact">
        <thead><tr><th class="num">#</th><th class="num">Momento</th><th>Inimigo</th><th>Skill</th><th class="num">Dano</th><th class="num">Aliados</th></tr></thead>
        <tbody>${sequence}</tbody></table></div></figure>
    <figure class="panel-inset"><figcaption>Onde aconteceu <span class="hint">✕ vermelho = morreu · ✕ amarelo = derrubado · ● verde = sobreviveu · ▲ inimigo · números = skills inimigas na ordem · tracejado = skill que acertou o morto · seta = puxão · grade de 5 m</span></figcaption>
      <div class="chart chart-enemy-map" data-chart="enemyMap" data-phase="${id}" role="img" aria-label="Mapa do ataque inimigo"></div></figure>
  </div>
  ${
    byEnemy
      ? `<figure class="panel-inset"><figcaption>Quem causou o dano <span class="hint">dano em aliados visto pelos gravadores</span></figcaption>
    <div class="table-scroll"><table class="grid-table compact">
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
      <td data-v="${esc(p.name)}"><b>${esc(p.name)}</b>${p.hasApp ? ' <span class="badge tone-accent">app</span>' : ''}<div class="sub">${esc(p.weapon ?? '?')}</div></td>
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
