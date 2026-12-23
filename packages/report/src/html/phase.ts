// The drops and defenses tab: one card per phase (renderAttack / renderDefense inside).

import { type BattleSummary, dropsOf, noDataIn, type PhaseReport, type PlayerReport } from '@ang/analysis'
import { esc, json } from '../format'
import { KIND } from '../labels'
import { earlyOpenLine, renderAttack } from './attack'
import { count, featsPanel, icon, LOW_IMPACT_DAMAGE, phasesOf, searchKey, tip } from './cells'
import { renderDefense } from './defense'
import type { Ctx } from './localize'
import { heavyPhase } from './payload'

/**
 * The drops and defenses tab's content: inline, or fetched when opened (renderReportPanel). `lazyBodies`: each
 * card comes closed and empty, its body fetched when it opens (phasePiece): a big fight's tab was 14 MB.
 */
export function phasesPanel(c: Ctx, b: BattleSummary, bi: number, lazyBodies = false): string {
  const { L } = c
  const phases = phasesOf(b)
  const players = new Map(b.players.map((p) => [p.name, p]))
  const { drops } = dropsOf(b)
  const deaths = phases.filter((p) => p.defense?.survival.some((s) => s.died)).length
  // an alliance fight's fronts (each guild of ours dropping on its own): a chip each, its drops only (the defenses
  // are the whole side's, never split)
  const fronts = [...new Set(phases.flatMap((p) => (p.front ? [p.front] : [])))]
  const frontChips =
    fronts.length > 1
      ? `<div class="phase-filters front-filters" role="group" aria-label="${L('Drops por guilda')}">
      <span class="front-label">${L('Drops de')}</span>
      <button type="button" class="chip-btn" aria-pressed="true" data-front="">${L('Todas as guildas')}</button>
      ${fronts.map((f) => `<button type="button" class="chip-btn" aria-pressed="false" data-front="${esc(f)}">${esc(f)} <span>${phases.filter((p) => p.front === f).length}</span></button>`).join('')}
      ${tip(L('Numa aliança, cada guilda que dropou com o próprio caller tem os drops dela separados: duas guildas caindo juntas são dois drops, cada um contado da própria primeira skill. Só o drop do nosso grupo de call é julgado; o das outras guildas aparece sem julgar ninguém. As defesas são do lado todo.'))}
    </div>`
      : ''
  return `${frontChips}    <div class="phase-filters" role="group" aria-label="${L('Filtrar fases')}">
      <button type="button" class="chip-btn" aria-pressed="true" data-kinds="">${L('Todas')} <span>${phases.length}</span></button>
      <button type="button" class="chip-btn" aria-pressed="false" data-kinds="attack counter trade">${L('Nossos drops')} <span>${drops}</span></button>
      <button type="button" class="chip-btn" aria-pressed="false" data-kinds="defense trade">${L('Defesas')} <span>${phases.filter((p) => p.defense).length}</span></button>
      <button type="button" class="chip-btn" aria-pressed="false" data-kinds="deaths">${L('Com mortes nossas')} <span>${deaths}</span></button>
      ${tip(
        L(
          'Uma fase por drop ou engage, achada por uma rajada de dano de vários jogadores juntos. "Confirmado": um sinal da sessão (a tecla ou a skill de quem chama) coincidiu com a rajada; sem ele, a fase foi achada só pelo dano. Contra-drop: nosso drop logo depois do deles. Troca: os dois no mesmo instante. Um núcleo de E sincronizadas (4+ em 2 s) abre fase própria.',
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
      ${phases.map((p, pi) => renderPhase(c, p, `b${bi}p${pi}`, pi + 1, players, (p.t - b.startT) / 1000, lazyBodies, b.style?.detected === 'brawl')).join('\n')}
    </div>`
}

const KIND_TIPS: Record<string, string> = {
  attack: 'Ataque: nosso drop, sem um drop deles logo antes.',
  counter: 'Contra-drop: nosso drop logo depois de um drop deles, respondendo.',
  trade: 'Troca: nós e eles dropamos quase no mesmo instante.',
  defense: 'Defesa: eles dropam em nós.',
}

function renderPhase(
  c: Ctx,
  p: PhaseReport,
  id: string,
  index: number,
  players: Map<string, PlayerReport>,
  startSec: number,
  lazyBody: boolean,
  brawl: boolean,
): string {
  const { L, clock } = c
  const known = KIND[p.kind] ?? { label: p.kind, plural: p.kind, icon: '' }
  // a drop spent on nothing is no "Ataque": said as what it was (analysis phases.ts emptyDrops)
  const kind = p.attack?.empty ? { ...known, label: 'Drop no vazio' } : known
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
  return `<details class="phase kind-${p.kind} reveal" id="${id}" data-kind="${p.kind}"${p.front ? ` data-front="${esc(p.front)}"` : ''} data-start="${startSec.toFixed(1)}" data-end="${(startSec + p.durationMs / 1000).toFixed(1)}"${p.defense?.survival.some((x) => x.died) ? ' data-deaths="1"' : ''} data-players="${esc(names.join('|'))}">
  <summary>
    <span class="phase-index">${String(index).padStart(2, '0')}</span>
    <span class="kind-tag kind-${p.kind}" data-tip="${esc(L(p.attack?.empty ? 'Drop no vazio: nosso drop num ponto sem nenhum inimigo.' : (KIND_TIPS[p.kind] ?? '')))}">${icon(kind.icon)}${esc(L(kind.label))}${p.wave && p.wave > 1 ? `<span class="wave" title="${L('Re-drop: {n}ª onda logo depois da anterior', { n: p.wave })}">${L('{n}ª onda', { n: p.wave })}</span>` : ''}</span>
    <span class="phase-time">${clock(p.at)}${confidence}${p.front ? `<span class="front-tag" data-tip="${esc(L('Drop desta guilda (cada guilda da aliança que dropa com o próprio caller tem o seu).'))}">${esc(p.front)}</span>` : ''}</span>
    <span class="phase-facts">${facts.join('<span class="dot-sep"></span>')}</span>
    <span class="ring-spacer"></span>
    <span class="chev" aria-hidden="true"></span>
  </summary>
  ${lazyBody ? `<div class="phase-body" data-lazy-body><p class="dim lazy-loading">${L('Carregando…')}</p></div>` : `<div class="phase-body">${phaseBody(c, p, id, players, brawl)}</div>`}
</details>`
}

/** A judged drop's players with no data (analysis totals.ts noDataIn), with the nudge to record more: never hidden. */
function noDataLine(c: Ctx, p: PhaseReport, brawl: boolean): string {
  const a = p.attack
  const n = a && !a.burst && !a.otherGroup && !brawl ? noDataIn(a.players) : 0
  if (!n) return ''
  return `<p class="hint t-warn">${c.L('{n} dos nossos sem dado neste drop (posição ou acerto não vistos na hora): fora do julgamento. O jogo só manda a posição de quem grava: mais gente gravando completa o quadro.', { n })}</p>`
}

/** What a phase's card shows when opened: our drop, their engage. */
/** `brawl`: the fight was read without a count (no drop group to show). */
function phaseBody(c: Ctx, p: PhaseReport, id: string, players: Map<string, PlayerReport>, brawl = false): string {
  const { L } = c
  return `
    ${p.attack && p.defense ? `<h3 class="phase-part">${L('Nosso drop')}</h3>` : ''}
    ${p.attack?.otherGroup ? `<p class="hint">${L('Drop de outro grupo do nosso lado (outra guilda, outro caller): aparece aqui, mas ninguém é julgado nele.')}</p>` : ''}
    ${
      p.attack?.empty
        ? `<p class="hint">${L('Drop no vazio: {who} soltaram a skill de drop no mesmo ponto e não pegaram nenhum inimigo. Ninguém é julgado nele.', { who: esc((p.attack.synced ?? []).join(', ')) })}</p>`
        : p.attack?.burst
          ? `<p class="hint">${L('Rajada sem drop: não caiu junto nem teve call. Aparece o dano; ninguém é julgado nela.')}</p>`
          : ''
    }
    ${p.attack?.earlyOpen ? `<p class="hint">${earlyOpenLine(c, p.attack.earlyOpen, (x) => `<b>${esc(x)}</b>`)}</p>` : ''}
    ${noDataLine(c, p, brawl)}
    ${p.attack ? renderAttack(c, p.attack, id, players, brawl) : ''}
    ${p.attack && p.defense ? `<h3 class="phase-part">${L('Engage inimigo')}</h3>` : ''}
    ${p.defense ? renderDefense(c, p.defense, id, players) : ''}
    ${featsPanel(c, p.feats, players)}
  `
}

/**
 * One phase's card body as a lazy drops tab fetches it when the card opens: its HTML, and the details its
 * charts read (heavyPhase), merged by the page script into the phase it already has. Null: no such phase.
 */
export function phasePiece(c: Ctx, b: BattleSummary, bi: number, pi: number): string | null {
  const p = phasesOf(b)[pi]
  if (!p) return null
  const id = `b${bi}p${pi}`
  const players = new Map(b.players.map((x) => [x.name, x]))
  return `<div data-phase-body="${id}">${phaseBody(c, p, id, players, b.style?.detected === 'brawl')}<script type="application/json" data-phase-data>${json({ [id]: heavyPhase(c, b, bi, pi) })}</script></div>`
}
