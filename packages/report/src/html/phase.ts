// The drops and defenses tab: one card per phase (renderAttack / renderDefense inside).

import { type BattleSummary, dropsOf, type PhaseReport, type PlayerReport } from '@ang/analysis'
import { esc } from '../format'
import { KIND } from '../labels'
import { earlyOpenLine, renderAttack } from './attack'
import { count, icon, LOW_IMPACT_DAMAGE, phasesOf, searchKey, tip } from './cells'
import { renderDefense } from './defense'
import type { Ctx } from './localize'

/** The drops and defenses tab's content (inline, or fetched when opened: renderReportPanel). */
export function phasesPanel(c: Ctx, b: BattleSummary, bi: number): string {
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
