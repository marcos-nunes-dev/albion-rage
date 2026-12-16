// Our drop inside a phase card: its facts, its charts' frames and its tables.

import { type AttackReport, type PlayerReport, syncedSubgroup } from '@ang/analysis'
import { LOCALE } from '@ang/i18n'
import { esc } from '../format'
import { statusOf, type Tone } from '../labels'
import {
  type AttackRow,
  boostText,
  count,
  dmg,
  effectLabel,
  fact,
  filterEmpty,
  icon,
  legend,
  mapKey,
  playerPick,
  rowAttrs,
  skillCell,
  tip,
  whoCell,
} from './cells'
import type { Ctx } from './localize'

/**
 * A CC that opened the drop alone, well before its bulk (evaluate.ts earlyOpen): said in one line, since every
 * player's timing in the drop counts from the bulk, not from that first CC. `name` marks the player's name up.
 */
export function earlyOpenLine(c: Ctx, o: NonNullable<AttackReport['earlyOpen']>, name: (s: string) => string = (s) => s): string {
  const { L, lang, spellName } = c
  return L('{tank} abriu com {spell} {s} s antes do grosso do drop: o tempo de cada um conta a partir do grosso.', {
    tank: name(o.name),
    spell: spellName(o.spell),
    s: (o.leadMs / 1000).toLocaleString(LOCALE[lang], { maximumFractionDigits: 1 }),
  })
}

/** A drop of this many of ours mixes the whole zerg: the group that landed together tells the count. */
const BIG_DROP_USERS = 12

/**
 * The group that landed together inside a big drop (same spot, same second), and its weapons: as the analysis
 * recorded it (styles.ts readDrops); a report from before that, worked out the same way here. None in a burst
 * that was no drop, nor in a fight read without a count.
 */
function groupFact(c: Ctx, a: AttackReport, players: Map<string, PlayerReport>, brawl: boolean): string {
  const { L } = c
  const uses = a.sequence ?? []
  if (brawl || a.burst || new Set(uses.map((u) => u.name)).size < BIG_DROP_USERS) return ''
  const firsts = new Map<string, { name: string; at: [number, number]; t: number }>()
  for (const u of uses)
    if (u.at && u.effectMs != null && !firsts.has(u.name)) firsts.set(u.name, { name: u.name, at: u.at as [number, number], t: u.effectMs })
  const group = a.synced ? new Set(a.synced) : syncedSubgroup([...firsts.values()])
  const weapons = new Map<string, number>()
  for (const n of group) {
    const w = (players.get(n)?.weapon ?? '').replace(/ \d\.\d$/, '')
    if (w) weapons.set(w, (weapons.get(w) ?? 0) + 1)
  }
  const top = [...weapons]
    .sort((x, y) => y[1] - x[1])
    .slice(0, 3)
    .map(([w, n]) => (n > 1 ? `${esc(w)} ×${n}` : esc(w)))
    .join(' · ')
  return fact(
    L('Grupo junto'),
    group.size >= 4 ? count(c, group.size, 'jogador', 'jogadores') : `<span class="dim">${L('ninguém junto')}</span>`,
    group.size >= 4 ? top : '',
    false,
    L(
      'Num drop do zerg inteiro, o grupo que soltou junto: as áreas a até 10 m umas das outras, no mesmo segundo. É a marca de quem dropou na contagem; o resto bateu em volta.',
    ),
  )
}

export function renderAttack(c: Ctx, a: AttackReport, id: string, players: Map<string, PlayerReport>, brawl = false): string {
  const { L } = c
  const fu = a.followUp
  const uses = a.sequence ?? []
  const lanes = new Set(uses.map((x) => x.name)).size
  const picks = [...uses.map((x) => x.name), ...(a.setup ?? []).map((x) => x.name)]
  const setupOnly = new Set((a.setup ?? []).map((x) => x.name).filter((n) => !uses.some((u) => u.name === n))).size
  return `<div class="phase-summary">
    ${fact(L('Inimigos atingidos'), String(a.enemiesHit), '', false, L('Inimigos diferentes acertados pelas skills de drop, contados uma vez cada.'))}
    ${fact(L('Dano'), dmg(c, a.damage), a.spread80 != null ? L('80% das miras em {m} m', { m: a.spread80.toFixed(1) }) : '', false, L('Dano das skills de drop nos inimigos. "80% das miras em X m": o raio em volta do centro do drop onde caíram 80% das nossas skills; quanto menor, mais junto o drop.'))}
    ${groupFact(c, a, players, brawl)}
    ${fact(L('Em 5 s'), fu.kills || fu.knockdowns ? [fu.kills ? count(c, fu.kills, 'abate', 'abates') : '', fu.knockdowns ? count(c, fu.knockdowns, 'derrubado', 'derrubados') : ''].filter(Boolean).join(' · ') : `<span class="dim">${L('ninguém caiu')}</span>`, '', false, L('Inimigos que caíram (derrubados ou mortos) nos 5 s depois do drop: o que o drop converteu.'))}
    ${enemyDefenseFact(c, a)}
  </div>
  <div class="viz">
    <figure class="panel-inset"><figcaption>${L('O drop, skill a skill')} ${playerPick(c, id, picks)} ${legend(
      c,
      [
        ['<span class="legend-icon"></span>', L('skill de drop (E) de um jogador, maior, no momento em que caiu (nº = ordem no drop)')],
        [
          '<span class="legend-icon small"></span>',
          L('as outras skills que ele usou em volta do drop (Q, W, armadura, capacete, bota, poção), com a tecla'),
        ],
        ['<span class="legend-icon setup"></span>', L('setup: CC ou purge que ele pôs nos inimigos (colorido, com o efeito embaixo)')],
        ['<span class="legend-icon faded"></span>', L('não acertou ninguém (ou acertou fora da visão de quem gravava)')],
        ['◇┄', L('cast: de quando ele começou até a skill cair')],
        ['<span class="t-good">■</span>', L('defesa inimiga queimada antes do drop')],
        ['<span class="t-bad">■</span>', L('defesa inimiga ativa quando o drop caiu')],
        ['<span class="t-good">✕</span>', L('inimigo que caiu depois do drop')],
        mapKey(c),
      ],
      L(
        '0 = primeira skill do drop (clique numa skill para medir a partir dela). Uma linha por jogador, na ordem em que usou. Nomes apagados: sem função de drop (cura, suporte). Roda do mouse = zoom no tempo.',
      ),
    )} <span class="zero-tip">${icon('alert')}${L('1ª skill errada? Clique na skill certa no gráfico para mudar o 0.')}</span></figcaption>
      <div class="chart-scroll"><div class="chart chart-timeline" data-chart="timeline" data-phase="${id}" style="--lanes:${lanes + setupOnly + 1}" role="img" aria-label="${L('O drop, skill a skill')}"></div></div></figure>
    <figure class="panel-inset"><figcaption>${L('Miras e inimigos')} ${playerPick(c, id, picks)} ${legend(
      c,
      [
        [
          '<span class="legend-num">1</span>',
          L('nossa skill (nº = ordem no drop), na cor da função: no centro do círculo, ou no começo do cone/linha (onde o jogador estava)'),
        ],
        [
          '<span class="legend-area"></span>',
          L('área da skill como o jogo desenha (círculo, cone ou linha; cone e linha saem de quem usou) · tracejada = não acertou ninguém'),
        ],
        [
          '<span class="t-accent">✦</span>',
          L(
            'centro do drop: onde as áreas das nossas skills se concentraram (o ponto do meio de todas) · círculo vermelho tracejado = 6 m',
          ),
        ],
        ['▲', L('na borda: mirou mais longe (a distância vem escrita)')],
        ['<span class="t-taken">●</span>', L('inimigo atingido pelo drop')],
        ['<span class="t-taken">○</span>', L('inimigo ali, não atingido')],
        ['<span class="t-good">✕</span>', L('inimigo que caiu depois do drop')],
      ],
      L(
        'Inimigos onde estavam quando o drop caiu (os apagados: posição aproximada). Roda do mouse = zoom · arraste = mover · ⤢ = tela cheia.',
      ),
    )}</figcaption>
      <div class="chart chart-radar" data-chart="radar" data-phase="${id}" role="img" aria-label="${L('Mapa das miras')}"></div></figure>
  </div>
  ${attackTables(c, a, players)}`
}

/** Why a player did not drop, as one verdict: could they have, or not (cooldown, too far, unseen…)? */
function dropVerdict(c: Ctx, r: AttackRow): { label: string; tone: Tone; order: number } {
  const { L } = c
  // the analysis decided (in reach, or hitting the drop's targets): the status' own label, never a second reading
  // of the distance here. An older report's "did not use" with no distance keeps a label of its own.
  if (r.status === 'notUsed')
    return r.distance == null && !r.near
      ? { label: L('Não usou (distância não medida)'), tone: 'warn', order: 1 }
      : { label: L(statusOf('notUsed').label), tone: statusOf('notUsed').tone, order: 0 }
  if (r.status === 'unplaced') return { label: L(statusOf('unplaced').label), tone: statusOf('unplaced').tone, order: 1 }
  if (r.status === 'far') return { label: L(statusOf('far').label), tone: statusOf('far').tone, order: 2 }
  if (r.status === 'cooldown' || r.status === 'maybeCooldown') return { label: L(statusOf(r.status).label), tone: 'neutral', order: 3 }
  return { label: L(statusOf(r.status).label), tone: 'neutral', order: 4 }
}

const COOLDOWN_STATE: Record<string, string> = { ready: 'pronta', cooldown: 'em recarga', maybe: 'talvez', unknown: '?' }

/** How far a player could have come: "skill 15 m + área 5 m + 17 m a pé em 3 s + Botas 7 m". */
function reachText(c: Ctx, r: NonNullable<AttackRow['reach']>): string {
  const { L, spellName } = c
  const parts = [L('skill {m} m', { m: r.skill })]
  if (r.area) parts.push(L('área {m} m', { m: r.area }))
  parts.push(L('{m} m a pé em {s} s', { m: r.walk, s: Math.round(r.seconds) }))
  if (r.bootsSpell)
    parts.push(
      r.boots
        ? `${spellName(r.bootsSpell)} ${r.boots} m`
        : `${spellName(r.bootsSpell)} ${r.bootsState === 'cooldown' ? L('em recarga') : '0 m'}`,
    )
  return parts.join(' + ')
}

/** Meters from a point to the drop's center, as a cell. */
const distFrom = (p: [number, number] | null, center: [number, number] | null) =>
  p && center ? `${Math.hypot(p[0] - center[0], p[1] - center[1]).toFixed(1)} m` : '—'

/** Our side of the drop: every skill in the order it landed, and who did not drop and why. */
function attackTables(c: Ctx, a: AttackReport, players: Map<string, PlayerReport>): string {
  const { L, signed, spellName } = c
  const sequence = a.sequence ?? []
  const absent = a.players.filter((r) => r.castMs == null && r.status !== 'anchor')
  const setup = a.setup ?? []
  const setupOf = (name: string) => setup.filter((x) => x.name === name)
  if (!sequence.length && !absent.length) return ''
  const ref = Math.min(...sequence.map((e) => e.effectMs ?? e.castMs))
  const row = new Map(a.players.map((r) => [r.name, r]))
  // one table, in time order (Marcos, 2026-12-16: the setup was a second table): the drop's skills numbered as on the
  // chart, and the setup (CC or purge with another skill, from 3 s before to 2 s after) marked as such, its effect by
  // the skill
  const seqRows = sequence.map((e, i) => {
    const r = row.get(e.name)
    const boost = r?.boosts.length
      ? ` <span class="boost" title="${L('Acelerou a recarga desde o drop anterior: {x}', { x: esc(boostText(c, r.boosts)) })}">↻</span>`
      : ''
    const victims = e.victims?.length ? ` title="${esc(e.victims.join(', '))}"` : ''
    const at = e.effectMs ?? e.castMs
    return {
      at,
      html: `<tr${rowAttrs(e.name)}${e.role ? '' : ' class="outside"'}><td class="num dim">${i + 1}</td><td class="num mono" data-ms="${at}">${signed(at - ref)}</td>
        <td>${whoCell(c, e.name, null, players, 18)}${boost}</td><td>${skillCell(c, e.name, e.spell, players, 18)}</td>
        <td class="dim">${e.roleLabel ? esc(e.roleLabel) : e.job ? esc(e.job) : L('sem função de drop')}</td>
        <td class="num"${victims}>${e.effectMs == null && !e.enemies ? `<span class="dim">${L('errou')}</span>` : e.enemies || '—'}</td><td class="num">${dmg(c, e.damage)}</td>
        <td class="num">${distFrom(e.at ?? e.aim ?? null, a.reference)}</td></tr>`,
    }
  })
  const setupSeq = setup.map((x) => ({
    at: x.castMs,
    html: `<tr${rowAttrs(x.name)} class="setup-row"><td class="num"><span class="setup-tag" data-tip="${esc(L('Setup: CC ou purge nos inimigos de 3 s antes do drop até 2 s depois dele, com uma skill que não é a de drop.'))}">${L('setup')}</span></td><td class="num mono" data-ms="${x.castMs}">${signed(x.castMs - ref)}</td>
        <td>${whoCell(c, x.name, null, players, 18)}</td><td><span class="setup-skill">${skillCell(c, x.name, x.spell, players, 18)}<span class="setup-effect">${esc(effectLabel(c, x.effect))}</span></span></td>
        <td class="dim">${x.role ? esc(x.role) : x.job ? esc(x.job) : L('sem função de drop')}</td>
        <td class="num" title="${esc(x.enemies.join(', '))}">${x.enemies.length}</td><td class="num dim">—</td><td class="num dim">—</td></tr>`,
  }))
  const tableRows = [...seqRows, ...setupSeq]
    .sort((x, y) => x.at - y.at)
    .map((x) => x.html)
    .join('')
  const absentRows = absent
    .map((r) => ({ r, v: dropVerdict(c, r) }))
    .sort((x, y) => x.v.order - y.v.order)
    .map(({ r, v }) => {
      const reach = r.reach ? `<span title="${esc(reachText(c, r.reach))}">≈ ${r.reach.total.toFixed(1)} m</span>` : '—'
      return `<tr${rowAttrs(r.name)}><td>${whoCell(c, r.name, null, players, 18)}</td><td class="dim">${esc(r.roleLabel)}</td>
        <td>${r.cooldown ? L(COOLDOWN_STATE[r.cooldown.state] ?? '?') : '—'}</td>
        <td class="num">${r.distance != null ? `${r.distance.toFixed(1)} m` : r.near ? `<span class="dim" title="${esc(L('acertou {name}, alvo do drop, durante o drop', { name: r.near }))}">${L('perto')}</span>` : `<span class="dim">${L('não vista')}</span>`}</td><td class="num">${reach}</td>
        <td><span class="badge tone-${v.tone}" title="${esc(r.issues.join(' · '))}">${esc(v.label)}</span>${
          setupOf(r.name).length
            ? `<div class="sub">${L('fez setup:')} ${setupOf(r.name)
                .map((x) => `${esc(spellName(x.spell))} (${esc(effectLabel(c, x.effect))})`)
                .join(', ')}</div>`
            : ''
        }</td></tr>`
    })
    .join('')
  return `<div class="attack-tables">
    <figure class="panel-inset"><figcaption>${L('Ordem em que as skills caíram')}${tip(L('momento a partir da primeira skill do drop (ou da clicada no gráfico) · inimigos: passe o mouse para ver quem · dist. = do meio da área da skill ao centro do drop · aliados sem função de drop (cura, suporte) esmaecidos · "setup": CC ou purge com outra skill, de 3 s antes do drop até 2 s depois (o stun, o silêncio, o puxão, os buffs tirados), com o efeito ao lado da skill'))}</figcaption>
      <div class="table-scroll"><table class="grid-table compact sequence">
        <thead><tr><th class="num">#</th><th class="num">${L('Momento')}</th><th>${L('Jogador')}</th><th>Skill</th><th>${L('Função')}</th><th class="num">${L('Inimigos')}</th><th class="num">${L('Dano')}</th><th class="num">${L('Dist.')}</th></tr></thead>
        <tbody>${tableRows}</tbody></table>${filterEmpty(c)}</div></figure>
    ${
      absentRows
        ? `<figure class="panel-inset"><figcaption>${L('Quem não dropou')}${tip(L('distância de onde estava quando o drop abriu · alcance = skill + área + a pé + bota (se pronta); passe o mouse para ver a conta'))}</figcaption>
      <div class="table-scroll"><table class="grid-table compact sequence">
        <thead><tr><th>${L('Jogador')}</th><th>${L('Função')}</th><th>Skill</th><th class="num">${L('Distância')}</th><th class="num">${L('Alcance')}</th><th>${L('Veredito')}</th></tr></thead>
        <tbody>${absentRows}</tbody></table>${filterEmpty(c)}</div></figure>`
        : ''
    }
  </div>`
}

/** The enemy's defensive answers around our drop: burned before it (bait worked) or up when it landed. */
function enemyDefenseFact(c: Ctx, a: AttackReport): string {
  const { L, signed } = c
  const burned = a.enemyDefenses.filter((d) => d.timing === 'burned')
  const active = a.enemyDefenses.filter((d) => d.timing === 'active')
  const list = (xs: AttackReport['enemyDefenses']) => xs.map((d) => `${L(d.label)} · ${d.name} ${signed(d.offsetMs)}`).join('\n')
  const info = L(
    'Defesas inimigas (escudos, imunidades, cleanses de área) em volta do nosso drop. Queimada antes: usada antes de o drop cair, ou seja, a isca funcionou. Ativa no drop: estava de pé quando o drop caiu e segurou parte dele.',
  )
  if (!a.enemyDefenses.length) return fact(L('Defesas inimigas'), `<span class="dim">${L('nenhuma vista')}</span>`, '', false, info)
  return fact(
    L('Defesas inimigas'),
    [
      burned.length
        ? `<span class="t-good" title="${esc(list(burned))}">${L(burned.length > 1 ? '{n} queimadas antes' : '{n} queimada antes', { n: burned.length })}</span>`
        : '',
      active.length
        ? `<span class="t-bad" title="${esc(list(active))}">${L(active.length > 1 ? '{n} ativas no drop' : '{n} ativa no drop', { n: active.length })}</span>`
        : '',
    ]
      .filter(Boolean)
      .join('<br>'),
    L('passe o mouse para ver quais'),
    false,
    info,
  )
}
