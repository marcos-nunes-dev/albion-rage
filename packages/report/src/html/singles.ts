// The events tab: each death and kill, inside a drop or out of every one.

import { type BattleSummary, ccWord, FALL_BEFORE_MS, type PhaseReport, type PlayerReport, type SingleFall } from '@ang/analysis'
import { esc } from '../format'
import { KIND } from '../labels'
import { count, dmg, fact, filterEmpty, phasesOf, rowAttrs, searchKey, skillCell, tip, whoCell } from './cells'
import type { Ctx } from './localize'

/** A fall's story starts this long before it (analysis singles.ts): the texts say it. */
const FALL_BEFORE_S = FALL_BEFORE_MS / 1000

/**
 * The events tab's content (inline, or fetched when opened: renderReportPanel). `lazyBodies`: each card comes
 * closed and empty, its body fetched when it opens (eventPiece): a big fight's tab was 2.1 MB.
 */
export function eventsPanel(c: Ctx, b: BattleSummary, bi: number, lazyBodies = false): string {
  const { L } = c
  const phases = phasesOf(b)
  const players = new Map(b.players.map((p) => [p.name, p]))
  const singles = b.singles ?? []
  const tab = (id: string) => `b${bi}-${id}`
  // falls nobody recorded (a big fight, few recording): known only from the game's death notice
  const unseen = singles.filter(unseenFall).length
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
      <label class="ev-search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/></svg><input type="search" placeholder="${L('Buscar nome nos eventos')}" aria-label="${L('Buscar nome nos eventos')}" autocomplete="off" spellcheck="false"></label>
    </div>
    <p class="dim ev-none" hidden>${L('Nenhum evento com esse nome.')}</p>
    <div class="phases events">${singles.map((s, i) => renderSingle(c, s, `${tab('ev')}-${s.id}`, i + 1, players, 0, phases, bi, lazyBodies)).join('\n')}</div>`
        : `<p class="dim">${L('Nenhuma morte ou abate nesta luta.')}</p>`
    }`
}

/** Seconds before the fall, as "-3.2 s" ("0 s" at the fall). */
const beforeFall = ({ lang }: Ctx, ms: number) =>
  Math.abs(ms) < 50 ? '0 s' : `${lang === 'en' ? (ms / 1000).toFixed(1) : (ms / 1000).toFixed(1).replace('.', ',')} s`

function renderSingle(
  c: Ctx,
  s: SingleFall,
  id: string,
  index: number,
  players: Map<string, PlayerReport>,
  startSec: number,
  phases: PhaseReport[],
  bi: number,
  lazyBody = false,
): string {
  const { L, clock } = c
  // where it happened: a phase (its card has the full analysis) or outside every phase
  const ph = s.phase != null ? phases[s.phase] : undefined
  const ctx = ph
    ? `<button type="button" class="ev-ctx ctx-${ph.kind}" data-open-phase="b${bi}p${s.phase}" data-tip="${L('Aconteceu durante esta fase: o card dela tem a análise completa (quem dropou, quem defendeu, quem caiu). Clique para abrir.')}">${esc(L(KIND[ph.kind]?.label ?? ph.kind))} ${String((s.phase as number) + 1).padStart(2, '0')} →</button>`
    : `<span class="ev-ctx ctx-out" data-tip="${L('Fora de qualquer drop ou engage: um pick, alguém pego sozinho, uma troca entre os drops.')}">${L('fora de drop')}</span>`
  const verb = L(s.ours ? (s.type === 'death' ? 'morreu' : 'foi derrubado') : s.type === 'death' ? 'abatido' : 'derrubado')
  const tone = s.ours ? 't-bad' : 't-good'
  const facts = [
    `<span class="${tone}"><b>${esc(s.victim)}</b> ${verb}</span>`,
    s.by ? L('por <b>{name}</b>', { name: esc(s.by) }) : '',
    s.attackers.length ? count(c, s.attackers.length, 'atacante', 'atacantes') : '',
  ].filter(Boolean)
  const names = [...new Set([s.victim, ...(s.by ? [s.by] : []), ...s.attackers.map((a) => a.name), ...s.help.map((h) => h.name)])].map(
    searchKey,
  )
  return `<details class="phase kind-single reveal" id="${id}" data-kind="single" data-ctx="${ph ? ph.kind : 'out'}" data-ours="${s.ours ? 1 : 0}" data-sec="${(startSec + s.offsetMs / 1000).toFixed(1)}" data-start="${(startSec + s.offsetMs / 1000 - 15).toFixed(1)}" data-end="${(startSec + s.offsetMs / 1000).toFixed(1)}" data-players="${esc(names.join('|'))}">
  <summary>
    <span class="phase-index">${String(index).padStart(2, '0')}</span>
    <span class="kind-tag kind-${s.ours ? 'defense' : 'attack'}">${L(s.ours ? (s.type === 'death' ? 'Morte' : 'Derrubado') : s.type === 'death' ? 'Abate' : 'Derrubada')}</span>
    <span class="phase-time">${clock(s.at)}${ctx}</span>
    <span class="phase-facts">${facts.join('<span class="dot-sep"></span>')}${unseenFall(s) ? `<span class="dot-sep"></span><span class="dim">${L('fora da visão')}</span>` : ''}</span>
    <span class="ring-spacer"></span>
    <span class="chev" aria-hidden="true"></span>
  </summary>
  ${lazyBody ? `<div class="phase-body" data-lazy-body data-event="${index - 1}"><p class="dim lazy-loading">${L('Carregando…')}</p></div>` : `<div class="phase-body">${singleBody(c, s, players)}</div>`}
</details>`
}

/**
 * One event's card body as a lazy events tab fetches it when the card opens (`event`: its index in the
 * fight's events). Null: no such event.
 */
export function eventPiece(c: Ctx, b: BattleSummary, event: number): string | null {
  const s = (b.singles ?? [])[event]
  if (!s) return null
  return `<div data-event-body="${event}">${singleBody(c, s, new Map(b.players.map((p) => [p.name, p])))}</div>`
}

/** A fall out of every recorder's view (a big fight, one recorder): only who fell and who killed are known. */
const unseenFall = (s: SingleFall) => !s.attackers.length && !s.sequence.length && !s.help.length && !s.own.length

/** What an event's card shows when opened: who hit, in what order, who helped, what the player used. */
function singleBody(c: Ctx, s: SingleFall, players: Map<string, PlayerReport>): string {
  const { L } = c
  const top = s.attackers[0]
  const helped = s.help.reduce((n, x) => n + x.healing, 0)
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
            : // the CC's word as the verdicts say it (analysis control.ts ccWord: a Time Freeze is "congelado")
              `<span class="t-warn">${esc(L(l.cc ? ccWord(l.spell, l.cc) : 'CC'))}</span>`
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
    : `<span class="dim">${L('nenhuma skill vista nos {s} s antes', { s: FALL_BEFORE_S })}</span>`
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
  // a fall out of every recorder's view: one line instead of four empty tables
  const body = unseenFall(s)
    ? `${summaryUnseen(c, s, players)}<p class="hint">${L('Caiu fora da visão de quem gravava: o jogo avisou a morte e quem matou, mas nenhum golpe, cura ou skill dos {s} s antes chegou à gravação.', { s: FALL_BEFORE_S })}</p>`
    : null
  return `
    ${
      body ??
      `${summary}
    <figure class="panel-inset"><figcaption>${L('Quem deu dano')}${tip(L(s.ours ? 'nos {s} s antes da queda · % = parte do dano que ele recebeu' : 'nos {s} s antes da queda · % = parte do dano que o inimigo recebeu', { s: FALL_BEFORE_S }))}</figcaption>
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
      <figure class="panel-inset"><figcaption>${L(s.ours ? 'O que ele usou' : 'O que o inimigo usou')} <span class="hint">${L('as próprias skills nos {s} s antes', { s: FALL_BEFORE_S })}</span></figcaption>
        <p>${own}</p></figure>
    </div>`
    }
  `
}

/** An unseen fall's summary: who fell and who killed, nothing else is known. */
function summaryUnseen(c: Ctx, s: SingleFall, players: Map<string, PlayerReport>): string {
  const { L } = c
  return `<div class="phase-summary">
    ${fact(L(s.ours ? 'Quem caiu' : 'Inimigo'), whoCell(c, s.victim, s.victimGuild, players, 22))}
    ${fact(L(s.ours ? 'Matou' : 'Golpe final'), s.by ? whoCell(c, s.by, s.byGuild, players, 22) : `<span class="dim">${L('não visto')}</span>`)}
  </div>`
}
