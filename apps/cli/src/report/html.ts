// Self-contained HTML report: one timeline per drop + per-player summary.

import {
  type CaptureStats,
  type CompConfig,
  type Drop,
  type DropAnalysis,
  type DropStatus,
  fmtMs,
  type MissingPlayer,
  type Participant,
  type PlayerDropSummary,
  type Session,
} from '@ang/analysis'

export interface ReportInput {
  file: string
  stats: CaptureStats
  session: Session
  analysis: DropAnalysis
  config: CompConfig
}

const STATUS: Record<DropStatus, { label: string; cls: string }> = {
  ok: { label: 'No tempo', cls: 'ok' },
  late: { label: 'Atrasado', cls: 'bad' },
  early: { label: 'Fora de ordem', cls: 'warn' },
  missing: { label: 'Não dropou', cls: 'bad' },
  anchor: { label: 'Âncora', cls: 'anchor' },
}

export function renderReport({ file, stats, session, analysis, config }: ReportInput): string {
  const { drops, summary } = analysis
  const duration = stats.lastTs && stats.firstTs ? (stats.lastTs - stats.firstTs) / 1000 : 0
  const friendly = [...session.players.values()].filter((p) => p.friendly)
  const scores = drops.map((d) => d.score).filter((s) => s != null)
  const avgScore = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null

  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Análise de Drops</title>
<style>${CSS}</style>
</head>
<body>
<header class="wrap">
  <p class="eyebrow">Análise de drops · ${esc(file)}</p>
  <h1>${drops.length} drop${drops.length === 1 ? '' : 's'} detectado${drops.length === 1 ? '' : 's'}</h1>
  <div class="kpis">
    ${kpi('Execução média', avgScore != null ? pct(avgScore) : '—', 'jogadores no tempo e na ordem')}
    ${kpi('Duração da captura', `${Math.floor(duration / 60)}m ${Math.round(duration % 60)}s`, `${stats.datagrams.toLocaleString('pt-BR')} datagramas`)}
    ${kpi('Jogadores aliados vistos', friendly.length, `${friendly.filter((p) => p.role).length} com função na comp`)}
    ${kpi('Eventos de dano', session.hits.length.toLocaleString('pt-BR'), `${analysis.dropHitCount} com skill de drop`)}
  </div>
  ${qualityNote(stats, session)}
</header>
<main class="wrap">
  ${drops.length ? drops.map((d) => renderDrop(d, config)).join('\n') : emptyState(session)}
  ${summary.length ? renderSummary(summary) : ''}
  ${renderRoster(session)}
</main>
</body>
</html>`
}

function renderDrop(drop: Drop, config: CompConfig): string {
  const time = new Date(drop.start).toLocaleTimeString('pt-BR')
  const sequence = drop.roleOrder.actual
    .map((g) => `<span class="chip" style="--c:${g.role.color}">${esc(g.role.label)}</span>`)
    .join('<span class="arrow">→</span>')

  return `<section class="drop">
  <div class="drop-head">
    <div>
      <h2>Drop #${drop.number} <span class="muted">· ${time}</span></h2>
      <p class="muted">${drop.participants.length} jogadores · ${drop.enemiesHit} inimigos atingidos · ${Math.round(drop.totalDamage).toLocaleString('pt-BR')} de dano
      ${drop.anchor == null ? ' · <b class="warn-text">sem explosão de prisma detectada — tempos relativos ao 1º hit</b>' : ''}</p>
    </div>
    <div class="score ${drop.score == null ? '' : drop.score >= 0.8 ? 'ok' : drop.score >= 0.5 ? 'warn' : 'bad'}">${drop.score == null ? '—' : pct(drop.score)}</div>
  </div>
  <p class="sequence">Ordem real: ${sequence} <span class="${drop.roleOrder.correct ? 'ok-text' : 'bad-text'}">${drop.roleOrder.correct ? '✓ ordem correta' : '✗ ordem errada'}</span></p>
  ${timeline(drop, config)}
  <table>
    <thead><tr><th>Jogador</th><th>Função</th><th>Arma</th><th>Skill</th><th class="num">Δ explosão</th><th class="num">Alvos</th><th class="num">Dano</th><th class="num">Reflect</th><th>Status</th></tr></thead>
    <tbody>
      ${drop.participants.map((e) => participantRow(e)).join('')}
      ${drop.missing.map((m) => missingRow(m)).join('')}
    </tbody>
  </table>
</section>`
}

function participantRow(e: Participant): string {
  const s = STATUS[e.status]
  return `<tr>
    <td><b>${esc(e.player.name)}</b></td>
    <td><span class="dot" style="--c:${e.role.color}"></span>${esc(e.role.label)}</td>
    <td class="muted">${esc(e.player.weapon?.name ?? '?')}</td>
    <td class="mono">${esc(e.firstSpell)}</td>
    <td class="num mono">${e.delta == null ? '—' : signed(e.delta)}</td>
    <td class="num">${e.targets.size}</td>
    <td class="num">${Math.round(e.damage).toLocaleString('pt-BR')}</td>
    <td class="num ${e.reflected > 0 ? 'bad-text' : 'muted'}">${e.reflected > 0 ? Math.round(e.reflected).toLocaleString('pt-BR') : '—'}</td>
    <td><span class="badge ${s.cls}">${s.label}</span>${e.issues.length ? `<div class="issue">${e.issues.map(esc).join('<br>')}</div>` : ''}</td>
  </tr>`
}

function missingRow(m: MissingPlayer): string {
  return `<tr class="missing">
    <td><b>${esc(m.player.name)}</b></td>
    <td><span class="dot" style="--c:${m.role.color}"></span>${esc(m.role.label)}</td>
    <td class="muted">${esc(m.player.weapon?.name ?? '?')}</td>
    <td class="muted">—</td><td class="num muted">—</td><td class="num muted">0</td><td class="num muted">0</td><td class="num muted">—</td>
    <td><span class="badge bad">Não dropou</span><div class="issue">${esc(m.issues[0])}</div></td>
  </tr>`
}

function timeline(drop: Drop, config: CompConfig): string {
  const ref = drop.reference
  const deadline = config.deadlineBeforeAnchorMs ?? 500
  const lanes: (Participant | MissingPlayer)[] = [...drop.participants, ...drop.missing]
  const hitTimes = drop.participants.flatMap((e) => e.dropHits.map((h) => h.ts))
  const castTimes = drop.casts.map((c) => c.ts)
  const minT = Math.min(ref - 2500, ...hitTimes, ...castTimes) - 250
  const maxT = Math.max(ref + 1000, ...hitTimes.filter((t) => t < ref + 4000)) + 250

  const width = 960
  const labelW = 150
  const laneH = 22
  const top = 28
  const height = top + lanes.length * laneH + 12
  const x = (t: number) => labelW + ((t - minT) / (maxT - minT)) * (width - labelW - 16)

  const ticks: string[] = []
  const step = maxT - minT > 6000 ? 1000 : 500
  for (let t = Math.ceil((minT - ref) / step) * step; t <= maxT - ref; t += step) {
    ticks.push(`<line x1="${x(ref + t)}" x2="${x(ref + t)}" y1="${top - 6}" y2="${height - 8}" class="grid"/>
      <text x="${x(ref + t)}" y="${top - 12}" class="tick">${t === 0 ? '0' : `${t > 0 ? '+' : ''}${(t / 1000).toFixed(1)}s`}</text>`)
  }

  const markers: string[] = []
  if (drop.anchor != null) {
    markers.push(`<rect x="${x(ref - deadline)}" y="${top - 4}" width="${x(ref) - x(ref - deadline)}" height="${height - top - 4}" class="deadline"/>
      <line x1="${x(ref)}" x2="${x(ref)}" y1="${top - 6}" y2="${height - 8}" class="anchor"/>`)
  }

  const rows = lanes.map((e, i) => {
    const y = top + i * laneH + laneH / 2
    const color = e.role.color
    const label = `<text x="${labelW - 10}" y="${y + 4}" class="lane-label" text-anchor="end">${esc(trunc(e.player.name, 18))}</text>`
    if (e.status === 'missing') {
      return `${label}<line x1="${labelW}" x2="${width - 16}" y1="${y}" y2="${y}" class="lane missing-lane"/>`
    }
    const casts = drop.casts
      .filter((c) => c.casterPlayer === e.player)
      .map(
        (c) =>
          `<path d="M${x(c.ts)},${y - 6} l4,6 l-4,6 l-4,-6z" class="cast"><title>${esc(c.name)} ${esc(c.spellInfo?.name ?? '')} ${signed(c.ts - ref)}</title></path>`,
      )
      .join('')
    const hits = (e as Participant).dropHits
      .map(
        (h) =>
          `<circle cx="${x(h.ts)}" cy="${y}" r="3" fill="${color}" opacity="0.45"><title>${esc(h.spellInfo.name)} ${signed(h.ts - ref)} · ${Math.round(-h.change)} dano</title></circle>`,
      )
      .join('')
    const p = e as Participant
    const first = `<circle cx="${x(p.firstHit)}" cy="${y}" r="6.5" fill="${color}" class="first ${STATUS[p.status].cls}"><title>${esc(p.player.name)} · ${esc(p.firstSpell)} · ${signed(p.firstHit - ref)}</title></circle>`
    return `${label}<line x1="${labelW}" x2="${width - 16}" y1="${y}" y2="${y}" class="lane"/>${casts}${hits}${first}`
  })

  return `<figure class="timeline">
    <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Linha do tempo do drop ${drop.number}">
      ${ticks.join('')}${markers.join('')}${rows.join('')}
    </svg>
    <figcaption>
      <span><i class="legend-dot"></i> 1º hit da skill de drop</span>
      <span><i class="legend-dot small"></i> hits seguintes</span>
      ${drop.casts.length ? '<span><i class="legend-cast"></i> cast (evento de rede)</span>' : ''}
      ${drop.anchor != null ? `<span><i class="legend-line"></i> explosão do prisma</span><span><i class="legend-band"></i> últimos ${deadline}ms (tarde demais)</span>` : ''}
    </figcaption>
  </figure>`
}

function renderSummary(summary: PlayerDropSummary[]): string {
  return `<section>
  <h2>Resumo por jogador</h2>
  <table>
    <thead><tr><th>Jogador</th><th>Função</th><th class="num">Drops</th><th class="num">No tempo</th><th class="num">Atrasado</th><th class="num">Fora de ordem</th><th class="num">Não dropou</th><th class="num">Δ mediano</th><th class="num">Dano</th><th class="num">Reflect</th></tr></thead>
    <tbody>${summary
      .map(
        (s) => `<tr>
      <td><b>${esc(s.player.name)}</b></td>
      <td>${s.player.role ? `<span class="dot" style="--c:${s.player.role.color}"></span>${esc(s.player.role.label)}` : '—'}</td>
      <td class="num">${s.drops}</td>
      <td class="num ok-text">${s.ok || '—'}</td>
      <td class="num ${s.late ? 'bad-text' : 'muted'}">${s.late || '—'}</td>
      <td class="num ${s.early ? 'warn-text' : 'muted'}">${s.early || '—'}</td>
      <td class="num ${s.missing ? 'bad-text' : 'muted'}">${s.missing || '—'}</td>
      <td class="num mono">${s.medianDelta == null ? '—' : signed(s.medianDelta)}</td>
      <td class="num">${Math.round(s.damage).toLocaleString('pt-BR')}</td>
      <td class="num">${s.reflected ? Math.round(s.reflected).toLocaleString('pt-BR') : '—'}</td>
    </tr>`,
      )
      .join('')}</tbody>
  </table>
</section>`
}

function renderRoster(session: Session): string {
  const players = [...session.players.values()].filter((p) => p.friendly).sort((a, b) => a.name.localeCompare(b.name))
  if (!players.length) return ''
  return `<details>
  <summary>Aliados identificados (${players.length})</summary>
  <table>
    <thead><tr><th>Jogador</th><th>Guilda</th><th>Arma</th><th>Função</th></tr></thead>
    <tbody>${players
      .map(
        (p) =>
          `<tr><td>${esc(p.name)}</td><td class="muted">${esc(p.guild)}</td><td class="muted">${esc(p.weapon?.name ?? '?')}</td><td>${p.role ? esc(p.role.label) : '<span class="muted">fora da comp</span>'}</td></tr>`,
      )
      .join('')}</tbody>
  </table>
</details>`
}

function qualityNote(stats: CaptureStats, session: Session): string {
  const notes: string[] = []
  if (!session.local)
    notes.push(
      'O login/troca de mapa não foi capturado, então o lado aliado vem de <code>configs/comps/kite-sliced.json</code> (guilds/alliances) e da party.',
    )
  if (stats.decodeErrors) notes.push(`${stats.decodeErrors} mensagens não puderam ser decodificadas.`)
  if (stats.encryptedMessages || stats.encryptedPackets)
    notes.push(`${stats.encryptedMessages + stats.encryptedPackets} mensagens criptografadas ignoradas (normal: login/chaves).`)
  return notes.length ? `<div class="note">${notes.map((n) => `<p>${n}</p>`).join('')}</div>` : ''
}

function emptyState(session: Session): string {
  return `<section class="empty"><h2>Nenhum drop detectado</h2>
  <p class="muted">Foram lidos ${session.hits.length} eventos de dano e ${session.players.size} jogadores. Confira se a guilda/aliança em <code>configs/comps/kite-sliced.json</code> está correta e se a captura cobre uma luta.</p></section>`
}

const kpi = (label: string, value: string | number, sub: string) =>
  `<div class="kpi"><span>${label}</span><b>${value}</b><small>${sub}</small></div>`
const pct = (v: number) => `${Math.round(v * 100)}%`
const signed = (ms: number) => `${ms > 0 ? '+' : ms < 0 ? '−' : ''}${fmtMs(Math.abs(ms))}`
const trunc = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

function esc(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c)
}

const CSS = `
:root{--bg:#f6f5f2;--panel:#fff;--text:#1d1f24;--muted:#6b6f78;--line:#e3e1dc;--grid:#ecebe7;--ok:#2f8f5b;--warn:#c27c12;--bad:#c8423b;--anchor:#3f7fd1;--band:rgba(200,66,59,.08)}
@media (prefers-color-scheme:dark){:root{--bg:#121316;--panel:#1b1d22;--text:#e8e8ea;--muted:#9a9ea8;--line:#2b2e35;--grid:#24272d;--ok:#4cc382;--warn:#e7a43a;--bad:#ef6a62;--anchor:#6aa8f0;--band:rgba(239,106,98,.12)}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:14px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
.wrap{max-width:1080px;margin:0 auto;padding:0 16px}header{padding-top:32px}
.eyebrow{color:var(--muted);margin:0;font-size:12px;letter-spacing:.04em;text-transform:uppercase}
h1{font-size:28px;margin:4px 0 20px}h2{font-size:18px;margin:0 0 4px}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}
.kpi{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:12px 14px;display:flex;flex-direction:column}
.kpi span{color:var(--muted);font-size:12px}.kpi b{font-size:24px;font-variant-numeric:tabular-nums}.kpi small{color:var(--muted)}
.note{margin-top:16px;border-left:3px solid var(--warn);background:var(--panel);padding:8px 14px;border-radius:0 8px 8px 0}.note p{margin:4px 0}
section{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:18px;margin:20px 0}
.drop-head{display:flex;justify-content:space-between;gap:12px;align-items:flex-start}.drop-head p{margin:0}
.score{font-size:26px;font-weight:700;font-variant-numeric:tabular-nums;padding:2px 12px;border-radius:8px;border:1px solid var(--line)}
.score.ok{color:var(--ok)}.score.warn{color:var(--warn)}.score.bad{color:var(--bad)}
.sequence{margin:12px 0 4px}.chip{display:inline-block;padding:1px 8px;border-radius:999px;border:1px solid var(--c);color:var(--text);font-size:12px}
.arrow{color:var(--muted);margin:0 4px}
.timeline{margin:8px 0 12px;overflow-x:auto}.timeline svg{width:100%;min-width:640px;height:auto;display:block}
.grid{stroke:var(--grid)}.tick{fill:var(--muted);font-size:10px;text-anchor:middle}
.lane{stroke:var(--line)}.missing-lane{stroke:var(--bad);stroke-dasharray:3 4;opacity:.6}
.lane-label{fill:var(--text);font-size:12px}.anchor{stroke:var(--anchor);stroke-width:2}.deadline{fill:var(--band)}
.first{stroke:var(--panel);stroke-width:2}.first.bad{stroke:var(--bad)}.first.warn{stroke:var(--warn)}
.cast{fill:none;stroke:var(--muted);stroke-width:1.5}
figcaption{display:flex;flex-wrap:wrap;gap:14px;color:var(--muted);font-size:12px;margin-top:6px}
.legend-dot{display:inline-block;width:11px;height:11px;border-radius:50%;background:var(--muted);vertical-align:-1px}.legend-dot.small{width:6px;height:6px;opacity:.6}
.legend-line{display:inline-block;width:2px;height:12px;background:var(--anchor);vertical-align:-2px}.legend-band{display:inline-block;width:14px;height:10px;background:var(--band);border:1px solid var(--bad);vertical-align:-1px}
.legend-cast{display:inline-block;width:8px;height:8px;border:1.5px solid var(--muted);transform:rotate(45deg)}
table{width:100%;border-collapse:collapse;font-size:13px}th{text-align:left;color:var(--muted);font-weight:500;font-size:12px;border-bottom:1px solid var(--line);padding:6px 8px}
td{border-bottom:1px solid var(--line);padding:6px 8px;vertical-align:top}.num{text-align:right;font-variant-numeric:tabular-nums}
.mono{font-family:ui-monospace,Consolas,monospace;font-size:12px}.muted{color:var(--muted)}tr.missing td{opacity:.85}
.dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--c);margin-right:6px}
.badge{display:inline-block;font-size:11px;padding:1px 8px;border-radius:999px;font-weight:600}
.badge.ok{color:var(--ok);background:color-mix(in srgb,var(--ok) 14%,transparent)}.badge.bad{color:var(--bad);background:color-mix(in srgb,var(--bad) 14%,transparent)}
.badge.warn{color:var(--warn);background:color-mix(in srgb,var(--warn) 16%,transparent)}.badge.anchor{color:var(--anchor);background:color-mix(in srgb,var(--anchor) 14%,transparent)}
.issue{color:var(--muted);font-size:12px;margin-top:2px}.ok-text{color:var(--ok)}.bad-text{color:var(--bad)}.warn-text{color:var(--warn)}
details{margin:20px 0 40px}summary{cursor:pointer;color:var(--muted)}code{font-size:12px;background:var(--grid);padding:1px 4px;border-radius:4px}
.empty{text-align:center;padding:40px}
@media (max-width:640px){.drop-head{flex-direction:column}table{display:block;overflow-x:auto}}
`
