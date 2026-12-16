// The enemy engage inside a phase card: who reacted, who survived and how, who helped, their side of it.

import { type DefenseReport, NOT_GRADED, type PhaseFeats, type PlayerReport } from '@ang/analysis'
import { LOCALE } from '@ang/i18n'
import { esc } from '../format'
import { defenseStatusOf } from '../labels'
import {
  bySeverity,
  count,
  defenseSeverity,
  dmg,
  fact,
  featsFacts,
  filterEmpty,
  iconImg,
  type Layer,
  legend,
  mapKey,
  phaseStrip,
  playerPick,
  rowAttrs,
  type SurvivalRow,
  safeColor,
  skillCell,
  survivalSeverity,
  tip,
  whoCell,
} from './cells'
import type { Ctx } from './localize'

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

/** Defense statuses that expected a reaction (the others: cooldown, out of reach, down, unseen, no danger). */
const EXPECTED = new Set(['ok', 'late', 'early', 'notUsed'])

/** The top of a defense: who came, what it cost, how many of them landed damage. */
function defenseSummary(c: Ctx, d: DefenseReport, feats?: PhaseFeats): string {
  const { L, num } = c
  const guilds = [...new Set(d.enemies.map((e) => e.guild).filter(Boolean))]
  const dead = d.survival.filter((x) => x.died).length
  const a = d.enemyAttack
  return `<div class="phase-summary">
    ${fact(L('Quem atacou'), guilds.length ? guilds.map(esc).join('<br>') : '?')}
    ${fact(L('Dano recebido'), num(d.damageTaken), '', false, L('Dano que o engage causou nos nossos jogadores, do começo dele até alguns segundos depois. Abaixo de 1.000 a fase aparece como "sem impacto".'))}
    ${fact(L('Aliados atingidos'), String(d.ourPlayersHit), dead ? `<span class="t-bad">${count(c, dead, 'morto', 'mortos')}</span>` : L('ninguém morreu'), false, L('Aliados diferentes acertados pelas skills do engage.'))}
    ${a?.sequence.length ? fact(L('Inimigos com dano'), String(a.byEnemy.length), count(c, a.sequence.length, 'skill no engage', 'skills no engage'), false, L('Inimigos cujo dano em aliados chegou aos gravadores, e quantas skills inimigas caíram no engage (ataques básicos de fora).')) : ''}
  </div>
  ${phaseStrip(featsFacts(c, feats))}`
}

type ReactionRow = { name: string; spell: string | null; offsetMs: number | null; tone: string; label: string; why: string }

/** One player in a reaction card: who and with what, when, the verdict; why, small, under it. */
function reactionRow(c: Ctx, r: ReactionRow): string {
  const { signed, spellName } = c
  return `<li class="rc-row"${rowAttrs(r.name)}><div class="rc-line"><span class="rc-who"><b>${esc(r.name)}</b>${r.spell ? `<span class="rc-spell">${esc(spellName(r.spell))}</span>` : ''}</span><span class="rc-time mono">${r.offsetMs == null ? '—' : signed(r.offsetMs)}</span><span class="badge tone-${r.tone}">${r.label}</span></div>${r.why ? `<div class="rc-why">${r.why}</div>` : ''}</li>`
}

/** A card per defensive role: how many of those expected reacted in time, then each of them. */
function reactionCard(c: Ctx, title: string, color: string | null, score: string, tone: string, rows: string): string {
  return `<section class="rc-card"><header class="rc-head">${color ? `<span class="swatch" style="--c:${esc(safeColor(color))}"></span>` : ''}<span class="rc-title">${esc(title)}</span><span class="rc-score tone-${tone}">${score}</span></header><ul class="rc-list">${rows}</ul></section>`
}

/** Our reaction to the engage, role by role (the defensive roles, then who stopped the engage). */
function reactions(c: Ctx, d: DefenseReport): string {
  const { L } = c
  // the roles in the comp's order; a role missing from it still gets its card
  const order = [...d.groups.map((g) => g.role), ...d.players.map((p) => p.role)]
  const roles = [...new Set(order)].filter((role) => d.players.some((p) => p.role === role))
  const cards = roles.map((role) => {
    const mine = d.players.filter((p) => p.role === role)
    const label = d.groups.find((g) => g.role === role)?.label ?? mine[0]?.roleLabel ?? role
    // only who was expected to react counts: on cooldown, out of reach, down, unseen or no danger is not a miss
    // a cast cut by their CC is out of the grade (NOT_GRADED), as in the drops: neither used nor expected
    const used = mine.filter((p) => p.offsetMs != null && !NOT_GRADED.has(p.status)).length
    const of = mine.filter((p) => (p.offsetMs != null && !NOT_GRADED.has(p.status)) || EXPECTED.has(p.status)).length
    const calm = mine.some((p) => p.status === 'calm')
    const score = of ? L('{a} de {b}', { a: used, b: of }) : calm ? L('não precisou') : L('ninguém em condição')
    const tone = !of ? 'neutral' : used === of ? 'good' : used ? 'warn' : 'bad'
    const rows = bySeverity(mine, defenseSeverity)
      .map((r) => {
        const s = defenseStatusOf(r.status)
        return reactionRow(c, {
          name: r.name,
          spell: r.spell,
          offsetMs: r.offsetMs,
          tone: s.tone,
          label: L(s.label),
          why: r.issues.map(esc).join(' · '),
        })
      })
      .join('')
    return reactionCard(c, label, mine[0]?.color ?? null, score, tone, rows)
  })
  // the front line against the engage: who put CC on the enemies opening it, and who could have (a CC
  // skill ready, an engager within reach)
  const did = d.stoppers?.did ?? []
  const could = d.stoppers?.could ?? []
  if (did.length || could.length)
    cards.push(
      reactionCard(
        c,
        L('Estopar o engage'),
        null,
        // what the rows say, no score: who stopped it, who could have
        [did.length ? count(c, did.length, 'estopou', 'estoparam') : '', could.length ? count(c, could.length, 'podia', 'podiam') : '']
          .filter(Boolean)
          .join(' · '),
        did.length ? 'good' : 'warn',
        [
          ...did.map((x) =>
            reactionRow(c, {
              name: x.name,
              spell: x.spell,
              offsetMs: x.offsetMs,
              tone: 'good',
              label: L('Estopou'),
              why: L('CC em {x}', { x: x.enemies.map(esc).join(', ') }),
            }),
          ),
          ...could.map((x) =>
            reactionRow(c, {
              name: x.name,
              spell: x.spell,
              offsetMs: null,
              tone: 'warn',
              label: L('Podia estopar'),
              why: L('skill pronta, a {d} m de quem abriu o engage (alcance ≈ {r} m)', { d: x.distance.toFixed(1), r: x.reach.toFixed(1) }),
            }),
          ),
        ].join(''),
      ),
    )
  if (!cards.length) return `<p class="dim">${L('Nenhum jogador com função defensiva estava na luta.')}</p>`
  return `<figure class="panel-inset"><figcaption>${L('Reagiram (função defensiva)')}${tip(L('Para cada função defensiva (quem abre a proteção, quem limpa…), quantos dos jogadores dela usaram a skill de defesa a tempo neste engage.'))}</figcaption>
  <div class="rc-grid">${cards.join('')}${filterEmpty(c)}</div></figure>`
}

export function renderDefense(c: Ctx, d: DefenseReport, id: string, players: Map<string, PlayerReport>, feats?: PhaseFeats): string {
  const { L } = c
  const summary = defenseSummary(c, d, feats)
  const table = reactions(c, d)
  const attack = enemyAttackSection(c, d, id, players)
  // the timeline first (both sides, numbered like the order table and the map), then their attack, then ours
  return `<div class="def">${summary}
  ${defenseChart(c, d, id)}
  ${attack ? `<h4 class="def-part">${L('O ataque deles')}</h4>${attack}<h4 class="def-part">${L('Nossa reação')}</h4>` : ''}
  ${table}
  ${survivalTable(c, d)}
  ${helpTable(c, d, players)}</div>`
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
  // the same damage the order lists skill by skill, summed per enemy (with basic attacks), and their kills
  const totals = a.byEnemy
    .map(
      (e) =>
        `<li>${whoCell(c, e.name, null, players, 18)}<span class="num">${dmg(c, e.damage)}</span>${e.kills ? `<span class="t-bad">${count(c, e.kills, 'abate', 'abates')}</span>` : ''}</li>`,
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
  // always shown (it used to sit closed under 'Ataque inimigo'): the order and the map, the total per enemy under the order, then what killed
  return `<div class="enemy-attack-grid">
    <figure class="panel-inset"><figcaption>${L('Ordem em que as skills caíram')}${tip(L('0 = início do engage') + (unseen ? L(' · dano — = nenhum acerto visto (errou, ou acertou fora da visão de quem gravava)') : '') + L(' · ataques básicos ficam de fora'))}</figcaption>
      <div class="table-scroll"><table class="grid-table compact sequence">
        <thead><tr><th class="num">#</th><th class="num">${L('Momento')}</th><th>${L('Inimigo')}</th><th>Skill</th><th class="num">${L('Dano')}</th><th class="num">${L('Aliados')}</th></tr></thead>
        <tbody>${sequence}</tbody></table></div>
      ${totals ? `<div class="enemy-totals"><span class="ps-label">${L('Total por inimigo')}${tip(L('todo o dano de cada inimigo em aliados no engage, ataques básicos incluídos, visto pelos gravadores'))}</span><ul>${totals}</ul></div>` : ''}</figure>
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
  ${deaths ? `<figure class="panel-inset deaths-panel"><figcaption>${L('O que matou cada aliado')} <span class="hint">${L('dano recebido nos 6s antes da morte')}</span></figcaption><div class="table-scroll short"><ul class="deaths">${deaths}</ul></div></figure>` : ''}`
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
