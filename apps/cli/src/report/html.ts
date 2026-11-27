// Self-contained HTML preview of a BattleReport (the website will be the real UI).

import type { AttackReport, BattleReport, BattleSummary, DefenseReport, PhaseReport, PlayerReport } from '@ang/analysis'
import type { InputSource } from '../inputs'

const STATUS: Record<string, { label: string; cls: string }> = {
  ok: { label: 'No tempo', cls: 'ok' },
  late: { label: 'Atrasado', cls: 'bad' },
  early: { label: 'Fora de ordem', cls: 'warn' },
  missed: { label: 'Usou e errou', cls: 'bad' },
  notUsed: { label: 'Não usou', cls: 'bad' },
  down: { label: 'Derrubado', cls: 'muted-badge' },
  uncovered: { label: 'Sem cobertura', cls: 'muted-badge' },
  anchor: { label: 'Âncora', cls: 'anchor' },
}
const KIND: Record<string, { label: string; cls: string }> = {
  attack: { label: 'Ataque', cls: 'attack' },
  counter: { label: 'Contra-ataque', cls: 'attack' },
  trade: { label: 'Troca', cls: 'trade' },
  defense: { label: 'Defesa', cls: 'defense' },
}

export function renderReport(report: BattleReport, sources: InputSource[]): string {
  const phases = report.battles.flatMap((b) => b.engagements.flatMap((e) => e.phases))
  const scores = phases.flatMap((p) => (p.attack?.score != null ? [p.attack.score] : []))
  const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null
  const recorders = new Set(report.battles.flatMap((b) => b.recorders.map((r) => r.name)))

  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Análise da Luta</title>
<style>${CSS}</style>
</head>
<body>
<header class="wrap">
  <p class="eyebrow">${esc(report.comp)} · dados do jogo ${esc(report.gameDataVersion)}</p>
  <h1>Análise da luta</h1>
  <div class="kpis">
    ${kpi('Execução média dos drops', avg == null ? '—' : pct(avg), `${scores.length} drop(s) avaliados`)}
    ${kpi('Fases detectadas', String(phases.length), countKinds(phases))}
    ${kpi('Gravadores', String(recorders.size), [...recorders].join(', ') || '—')}
    ${kpi('Mapas', String(report.battles.length), report.battles.map((b) => b.cluster ?? '?').join(', '))}
  </div>
  ${sourcesNote(sources)}
</header>
<main class="wrap">
  ${report.battles.map(renderBattle).join('\n')}
</main>
</body>
</html>`
}

function countKinds(phases: PhaseReport[]): string {
  const counts = new Map<string, number>()
  for (const p of phases) counts.set(p.kind, (counts.get(p.kind) ?? 0) + 1)
  return [...counts].map(([k, n]) => `${n} ${KIND[k]?.label.toLowerCase()}`).join(' · ') || 'nenhuma'
}

function sourcesNote(sources: InputSource[]): string {
  const notes = sources.flatMap((s) => {
    const out: string[] = []
    const r = s.recording
    const anomalies = r ? Object.entries(r.anomalies) : []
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
  return notes.length ? `<div class="note">${notes.map((n) => `<p>${n}</p>`).join('')}</div>` : ''
}

function renderBattle(b: BattleSummary): string {
  const ours = b.players.filter((p) => p.friendly)
  return `<section>
  <h2>Mapa ${esc(b.cluster ?? '?')} <span class="muted">· ${time(b.start)}–${time(b.end)} · ${b.durationSeconds}s</span></h2>
  <p class="muted">Gravadores: ${b.recorders.map((r) => esc(r.name)).join(', ')} · ${b.stats.mergedEvents.toLocaleString('pt-BR')} eventos consolidados
  (${b.stats.corroborated.toLocaleString('pt-BR')} vistos por 2+ gravadores) · ${b.engagements.length} engajamento(s)</p>
  ${b.engagements
    .map(
      (
        e,
      ) => `<h3>Engajamento #${e.index} <span class="muted">· ${time(e.start)} · ${e.durationSeconds}s · vs ${esc(e.opponents.join(', ') || '?')}</span></h3>
      ${e.phases.length ? e.phases.map(renderPhase).join('\n') : '<p class="muted">Nenhuma rajada coordenada detectada.</p>'}`,
    )
    .join('\n')}
  ${playersTable(ours)}
</section>`
}

function renderPhase(p: PhaseReport): string {
  const kind = KIND[p.kind] ?? { label: p.kind, cls: '' }
  const score = p.attack?.score
  return `<article class="phase ${kind.cls}">
  <div class="phase-head">
    <div><span class="kind ${kind.cls}">${kind.label}</span> <b>${time(p.at)}</b>
      ${p.labelSource === 'auto' ? '<span class="muted small">classificação automática</span>' : ''}</div>
    ${score != null ? `<div class="score ${score >= 0.8 ? 'ok' : score >= 0.5 ? 'warn' : 'bad'}">${pct(score)}</div>` : ''}
  </div>
  ${p.attack ? renderAttack(p.attack) : ''}
  ${p.defense ? renderDefense(p.defense) : ''}
</article>`
}

function renderAttack(a: AttackReport): string {
  const order = a.roleOrder.actual.map((g) => `<span class="chip">${esc(g.label)}</span>`).join('<span class="arrow">→</span>')
  return `<p class="sequence">Ordem real: ${order || '—'} <span class="${a.roleOrder.correct ? 'ok-text' : 'bad-text'}">${a.roleOrder.correct ? '✓ ordem correta' : '✗ ordem errada'}</span>
  · ${a.enemiesHit} inimigos atingidos · ${a.damage.toLocaleString('pt-BR')} de dano${a.spread80 != null ? ` · 80% das miras em ${a.spread80.toFixed(1)} m` : ''}</p>
  <div class="viz">${timeline(a)}${aimMap(a)}</div>
  <table>
    <thead><tr><th>Jogador</th><th>Função</th><th>Skill</th><th class="num">Δ explosão</th><th class="num">Dist. ponto</th><th class="num">Direção</th><th class="num">Alvos em comum</th><th class="num">Dano</th><th>Status</th></tr></thead>
    <tbody>${a.players
      .map((r) => {
        const s = STATUS[r.status] ?? { label: r.status, cls: '' }
        const flags = [
          r.outlier ? '<span class="badge warn">Fora do ponto</span>' : '',
          r.wrongDirection ? '<span class="badge warn">Direção errada</span>' : '',
        ].join('')
        return `<tr>
      <td><b>${esc(r.name)}</b></td>
      <td><span class="dot" style="--c:${r.color}"></span>${esc(r.roleLabel)}</td>
      <td class="mono">${esc(r.spell ?? '—')}</td>
      <td class="num mono">${r.deltaMs == null ? '—' : signed(r.deltaMs)}</td>
      <td class="num">${r.distanceToReference == null ? '—' : `${r.distanceToReference.toFixed(1)} m`}</td>
      <td class="num">${r.directionErrorDeg == null ? '—' : `${Math.round(r.directionErrorDeg)}°`}</td>
      <td class="num">${r.targetOverlap == null ? '—' : pct(r.targetOverlap)}</td>
      <td class="num">${r.damage ? r.damage.toLocaleString('pt-BR') : '—'}</td>
      <td><span class="badge ${s.cls}">${s.label}</span>${flags}${r.issues.length ? `<div class="issue">${r.issues.map(esc).join('<br>')}</div>` : ''}</td>
    </tr>`
      })
      .join('')}</tbody>
  </table>`
}

function timeline(a: AttackReport): string {
  const lanes = a.players
  const times = lanes.flatMap((r) => [r.castMs, r.effectMs].filter((t): t is number => t != null))
  const anchorMs = lanes.find((r) => r.status === 'anchor' && r.effectMs != null)?.effectMs ?? null
  const minT = Math.min(0, ...times) - 300
  const maxT = Math.max(0, ...times, anchorMs ?? 0) + 400
  const width = 620
  const labelW = 110
  const laneH = 18
  const top = 22
  const height = top + lanes.length * laneH + 8
  const x = (t: number) => labelW + ((t - minT) / Math.max(1, maxT - minT)) * (width - labelW - 10)
  const ticks: string[] = []
  for (let t = Math.ceil(minT / 500) * 500; t <= maxT; t += 500) {
    ticks.push(
      `<line x1="${x(t)}" x2="${x(t)}" y1="${top - 4}" y2="${height - 4}" class="grid"/><text x="${x(t)}" y="${top - 8}" class="tick">${(t / 1000).toFixed(1)}s</text>`,
    )
  }
  const anchor =
    anchorMs != null
      ? `<rect x="${x(anchorMs - 500)}" y="${top - 2}" width="${x(anchorMs) - x(anchorMs - 500)}" height="${height - top - 2}" class="deadline"/><line x1="${x(anchorMs)}" x2="${x(anchorMs)}" y1="${top - 4}" y2="${height - 4}" class="anchor"/>`
      : ''
  const rows = lanes.map((r, i) => {
    const y = top + i * laneH + laneH / 2
    const cls = STATUS[r.status]?.cls ?? ''
    const cast =
      r.castMs != null
        ? `<path d="M${x(r.castMs)},${y - 5} l4,5 l-4,5 l-4,-5z" class="cast"><title>cast ${signed(r.castMs)}</title></path>`
        : ''
    const effect =
      r.effectMs != null
        ? `<circle cx="${x(r.effectMs)}" cy="${y}" r="5.5" fill="${r.color}" class="first ${cls}"><title>${esc(r.name)} · ${esc(r.spell ?? '')}</title></circle>`
        : ''
    return `<text x="${labelW - 8}" y="${y + 4}" class="lane-label" text-anchor="end">${esc(trunc(r.name, 14))}</text><line x1="${labelW}" x2="${width - 10}" y1="${y}" y2="${y}" class="lane ${r.castMs == null ? 'missing-lane' : ''}"/>${cast}${effect}`
  })
  return `<figure><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Linha do tempo">${ticks.join('')}${anchor}${rows.join('')}</svg>
  <figcaption><span>◇ cast</span><span>● 1º efeito no inimigo</span>${anchorMs != null ? '<span class="anchor-text">| explosão do prisma (faixa = últimos 500 ms)</span>' : ''}</figcaption></figure>`
}

function aimMap(a: AttackReport): string {
  const ref = a.reference
  const aims = a.players.filter((r) => r.aim)
  if (!ref || !aims.length) return '<figure class="map empty"><p class="muted">Sem posições de mira neste drop.</p></figure>'
  const size = 220
  const range = Math.max(8, ...aims.map((r) => Math.hypot((r.aim?.[0] ?? 0) - ref[0], (r.aim?.[1] ?? 0) - ref[1]))) * 1.15
  const scale = size / 2 / range
  const px = (v: number, c: number) => size / 2 + (v - c) * scale
  const dots = aims
    .map((r) => {
      const [ax, ay] = r.aim as [number, number]
      const cls = r.outlier || r.wrongDirection ? 'bad' : ''
      return `<circle cx="${px(ax, ref[0]).toFixed(1)}" cy="${(size - px(ay, ref[1])).toFixed(1)}" r="4.5" fill="${r.color}" class="aim ${cls}"><title>${esc(r.name)} · ${r.distanceToReference?.toFixed(1)} m</title></circle>`
    })
    .join('')
  return `<figure class="map"><svg viewBox="0 0 ${size} ${size}" role="img" aria-label="Mapa das miras">
    <circle cx="${size / 2}" cy="${size / 2}" r="${(6 * scale).toFixed(1)}" class="ring"/>
    <line x1="${size / 2 - 6}" x2="${size / 2 + 6}" y1="${size / 2}" y2="${size / 2}" class="cross"/><line y1="${size / 2 - 6}" y2="${size / 2 + 6}" x1="${size / 2}" x2="${size / 2}" class="cross"/>
    ${dots}</svg><figcaption><span>+ ponto do drop · círculo = 6 m</span></figcaption></figure>`
}

function renderDefense(d: DefenseReport): string {
  const groups = d.groups
    .filter((g) => d.players.some((p) => p.role === g.role))
    .map((g) => `<span class="chip ${g.ok ? '' : 'bad-chip'}">${esc(g.label)}: ${g.together}/${g.required} juntos</span>`)
    .join(' ')
  const rows = d.players
    .map((r) => {
      const s = STATUS[r.status] ?? { label: r.status, cls: '' }
      return `<tr><td><b>${esc(r.name)}</b></td><td><span class="dot" style="--c:${r.color}"></span>${esc(r.roleLabel)}</td><td class="mono">${esc(r.spell ?? '—')}</td>
          <td class="num mono">${r.offsetMs == null ? '—' : signed(r.offsetMs)}</td><td><span class="badge ${s.cls}">${s.label}</span>${r.issues.length ? `<div class="issue">${r.issues.map(esc).join('<br>')}</div>` : ''}</td></tr>`
    })
    .join('')
  return `<p class="sequence">Rajada inimiga: ${d.enemies.length} jogadores (${esc([...new Set(d.enemies.map((e) => e.guild))].join(', '))}) ·
  ${d.ourPlayersHit} aliados atingidos · ${d.damageTaken.toLocaleString('pt-BR')} de dano recebido ${groups}</p>
  ${
    d.players.length
      ? `<table><thead><tr><th>Jogador</th><th>Reação</th><th>Skill</th><th class="num">Momento</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table>`
      : '<p class="muted">Nenhum jogador com função defensiva da comp estava na luta.</p>'
  }`
}

function playersTable(players: PlayerReport[]): string {
  if (!players.length) return ''
  return `<details open><summary>Aliados (${players.length})</summary>
  <table class="metrics">
    <thead><tr><th>Jogador</th><th>Função</th><th class="num">Dano</th><th class="num">Cura</th><th class="num">Recebido</th><th class="num">CC (s)</th><th class="num">Pierce</th>
    <th class="num">Puxões</th><th class="num">K / D / KD</th><th class="num">Poções</th><th class="num">Cobertura</th></tr></thead>
    <tbody>${players
      .map(
        (
          p,
        ) => `<tr><td><b>${esc(p.name)}</b>${p.hasApp ? ' <span class="badge app">app</span>' : ''}<div class="muted small">${esc(p.weapon ?? '?')}</div></td>
      <td>${esc(p.attackRole ?? p.defenseRole ?? '—')}</td>
      <td class="num">${int(p.metrics.damageToPlayers)}</td><td class="num">${int(p.metrics.healing)}</td><td class="num">${int(p.metrics.damageTaken)}</td>
      <td class="num">${p.metrics.ccTotalSeconds ? p.metrics.ccTotalSeconds.toFixed(1) : '—'}</td><td class="num">${p.metrics.pierceApplications || '—'}</td><td class="num">${p.metrics.pushesCaused || '—'}</td>
      <td class="num">${p.metrics.kills} / ${p.metrics.deaths} / ${p.metrics.knockdowns}</td><td class="num">${p.metrics.potions || '—'}</td>
      <td class="num ${p.metrics.coverage < 0.5 ? 'warn-text' : ''}">${pct(p.metrics.coverage)}</td></tr>`,
      )
      .join('')}</tbody>
  </table>
  <p class="muted small">CC = soma nominal das durações do spells.xml (antes de diminishing returns e cleanses). Cobertura = parte da luta em que algum gravador via o jogador.</p>
</details>`
}

const kpi = (label: string, value: string, sub: string) =>
  `<div class="kpi"><span>${label}</span><b>${value}</b><small>${esc(sub)}</small></div>`
const pct = (v: number) => `${Math.round(v * 100)}%`
const int = (v: number) => (v ? Math.round(v).toLocaleString('pt-BR') : '—')
const signed = (ms: number) =>
  `${ms > 0 ? '+' : ms < 0 ? '−' : ''}${Math.abs(ms) >= 1000 ? `${(Math.abs(ms) / 1000).toFixed(2)}s` : `${Math.round(Math.abs(ms))}ms`}`
const time = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR')
const trunc = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)
const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

function esc(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c)
}

const CSS = `
:root{--bg:#f6f5f2;--panel:#fff;--text:#1d1f24;--muted:#6b6f78;--line:#e3e1dc;--grid:#ecebe7;--ok:#2f8f5b;--warn:#c27c12;--bad:#c8423b;--anchor:#3f7fd1;--band:rgba(200,66,59,.08);--attack:#3f7fd1;--defense:#c8423b;--trade:#8a6bd1}
@media (prefers-color-scheme:dark){:root{--bg:#121316;--panel:#1b1d22;--text:#e8e8ea;--muted:#9a9ea8;--line:#2b2e35;--grid:#24272d;--ok:#4cc382;--warn:#e7a43a;--bad:#ef6a62;--anchor:#6aa8f0;--band:rgba(239,106,98,.12);--attack:#6aa8f0;--defense:#ef6a62;--trade:#a98ef0}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:14px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
.wrap{max-width:1120px;margin:0 auto;padding:0 16px}header{padding-top:28px}
.eyebrow{color:var(--muted);margin:0;font-size:12px;letter-spacing:.04em;text-transform:uppercase}
h1{font-size:28px;margin:4px 0 18px}h2{font-size:20px;margin:0 0 4px}h3{font-size:16px;margin:22px 0 8px}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px}
.kpi{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:12px 14px;display:flex;flex-direction:column}
.kpi span{color:var(--muted);font-size:12px}.kpi b{font-size:24px;font-variant-numeric:tabular-nums}.kpi small{color:var(--muted)}
.note{margin-top:16px;border-left:3px solid var(--warn);background:var(--panel);padding:8px 14px;border-radius:0 8px 8px 0}.note p{margin:4px 0}
section{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:18px;margin:20px 0}
.phase{border:1px solid var(--line);border-left:4px solid var(--attack);border-radius:8px;padding:12px 14px;margin:12px 0}
.phase.defense{border-left-color:var(--defense)}.phase.trade{border-left-color:var(--trade)}
.phase-head{display:flex;justify-content:space-between;align-items:center;gap:12px}
.kind{font-weight:700;font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--attack)}.kind.defense{color:var(--defense)}.kind.trade{color:var(--trade)}
.score{font-size:22px;font-weight:700;font-variant-numeric:tabular-nums}.score.ok{color:var(--ok)}.score.warn{color:var(--warn)}.score.bad{color:var(--bad)}
.sequence{margin:8px 0}.chip{display:inline-block;padding:1px 8px;border-radius:999px;border:1px solid var(--line);font-size:12px}.bad-chip{border-color:var(--bad);color:var(--bad)}
.arrow{color:var(--muted);margin:0 4px}
.viz{display:grid;grid-template-columns:minmax(0,1fr) 240px;gap:12px;align-items:start}
figure{margin:6px 0}svg{width:100%;height:auto;display:block}
.map svg{background:var(--bg);border-radius:8px}.map.empty{display:flex;align-items:center;justify-content:center;min-height:120px}
.grid{stroke:var(--grid)}.tick{fill:var(--muted);font-size:10px;text-anchor:middle}
.lane{stroke:var(--line)}.missing-lane{stroke:var(--bad);stroke-dasharray:3 4;opacity:.6}
.lane-label{fill:var(--text);font-size:11px}.anchor{stroke:var(--anchor);stroke-width:2}.deadline{fill:var(--band)}
.first{stroke:var(--panel);stroke-width:2}.first.bad{stroke:var(--bad)}.first.warn{stroke:var(--warn)}
.cast{fill:none;stroke:var(--muted);stroke-width:1.5}.ring{fill:none;stroke:var(--line);stroke-dasharray:4 4}.cross{stroke:var(--text)}
.aim{stroke:var(--panel);stroke-width:1.5}.aim.bad{stroke:var(--bad);stroke-width:2.5}
figcaption{display:flex;flex-wrap:wrap;gap:12px;color:var(--muted);font-size:12px}.anchor-text{color:var(--anchor)}
table{width:100%;border-collapse:collapse;font-size:13px;margin-top:6px}th{text-align:left;color:var(--muted);font-weight:500;font-size:12px;border-bottom:1px solid var(--line);padding:6px 8px}
td{border-bottom:1px solid var(--line);padding:6px 8px;vertical-align:top}.num{text-align:right;font-variant-numeric:tabular-nums}
.mono{font-family:ui-monospace,Consolas,monospace;font-size:12px}.muted{color:var(--muted)}.small{font-size:12px}
.dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--c);margin-right:6px}
.badge{display:inline-block;font-size:11px;padding:1px 8px;border-radius:999px;font-weight:600;margin-right:4px}
.badge.ok{color:var(--ok);background:color-mix(in srgb,var(--ok) 14%,transparent)}.badge.bad{color:var(--bad);background:color-mix(in srgb,var(--bad) 14%,transparent)}
.badge.warn{color:var(--warn);background:color-mix(in srgb,var(--warn) 16%,transparent)}.badge.anchor{color:var(--anchor);background:color-mix(in srgb,var(--anchor) 14%,transparent)}
.badge.muted-badge{color:var(--muted);background:var(--grid)}.badge.app{color:var(--anchor);background:color-mix(in srgb,var(--anchor) 12%,transparent)}
.issue{color:var(--muted);font-size:12px;margin-top:2px}.ok-text{color:var(--ok)}.bad-text{color:var(--bad)}.warn-text{color:var(--warn)}
details{margin-top:18px}summary{cursor:pointer;font-weight:600}code{font-size:12px;background:var(--grid);padding:1px 4px;border-radius:4px}
@media (max-width:760px){.viz{grid-template-columns:1fr}table{display:block;overflow-x:auto}}
`
