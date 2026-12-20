// Part of the report's browser script (client.ts): the players' tables.
// It runs in the script's one scope, after the parts before it (client.ts lists the order). Plain JavaScript
// in a string: no backticks.

export const PLAYERS_TABLE_JS = String.raw`
  const barCell = (v, max, cls) => '<td class="num barcell" data-v="' + v + '"><span class="bar ' + cls + '" style="--w:' + (v / Math.max(1, max) * 100).toFixed(1) + '%"></span><span class="bar-val">' + (v ? num(v) : '—') + '</span></td>';
  const numCell = (v, text) => '<td class="num" data-v="' + v + '">' + (v ? (text || num(v)) : '—') + '</td>';
  // an "i" with the rules behind a number, shown in the hover box (see the tip box at the end)
  const tip = (text) => '<span class="tip" tabindex="0" role="note" aria-label="' + h(text) + '" data-tip="' + h(text) + '">i</span>';
  // badge: a small mark right after the name (the players' list: who looted)
  const who = (p, size, badge) => '<span class="who">' + (p.weaponId ? img('item', p.weaponId, size) : '') + '<span><b title="' + h(p.name) + '">' + h(p.name) + '</b>' + (badge || '')
    + '<span class="sub">' + h(p.weapon || L('arma não vista')) + '</span></span></span>';

  // the allies' average in the stretch shown, under the table (not sorted with the rows)
  function averageRow(list, feats) {
    if (list.length < 2) return '';
    const featAvg = (what) => list.reduce((n, p) => n + ((feats[what] && feats[what].ours.get(p.name)) || 0), 0) / list.length;
    const avg = (key) => list.reduce((n, p) => n + (p.m[key] || 0), 0) / list.length;
    const one = (v, digits) => (v ? v.toLocaleString(LOCALE, { maximumFractionDigits: digits == null ? 0 : digits }) : '—');
    const cell = (v, digits) => '<td class="num">' + one(v, digits) + '</td>';
    return ('<tfoot><tr class="avg-row"><td colspan="2">' + L('Média dos ')) + list.length + L(' aliados') + tip(L('Média simples entre todos os aliados da tabela, inclusive quem jogou pouco ou foi pouco visto. Serve de régua para ler cada linha.')) + '</td>'
      + cell(Math.round(avg('damageToPlayers'))) + cell(Math.round(avg('healing'))) + cell(Math.round(avg('overhealing'))) + cell(Math.round(avg('damageFromOpponents')))
      + cell(avg('ccTotalSeconds'), 1) + cell(avg('ccReceivedSeconds'), 1)
      + (feats.silenced ? cell(featAvg('silenced'), 1) : '') + (feats.reflected ? cell(Math.round(featAvg('reflected'))) : '')
      + cell(avg('pierceApplications'), 1) + cell(avg('pushesCaused'), 1)
      + cell(avg('kills'), 1) + cell(avg('deaths'), 1) + cell(avg('potions'), 1) + cell(avg('foods'), 1)
      + '<td class="num">' + Math.round(avg('coverage') * 100) + '%</td></tr></tfoot>';
  }
  // per enemy, who hit them in the stretch: name -> damage (series.takenFrom; older reports have none)
  function takenFromIn(battle, range) {
    const s = battle.series, out = new Map();
    if (!s || !s.takenFrom) return null;
    const names = s.takenFrom.names;
    for (const victim in s.takenFrom.rows) {
      const by = new Map();
      for (const r of s.takenFrom.rows[victim]) {
        const at = r[0] * s.sliceSeconds;
        if (!inRange(range, at, at + s.sliceSeconds)) continue;
        const name = names[r[1]] || '?';
        by.set(name, (by.get(name) || 0) + r[2]);
      }
      out.set(victim, by);
    }
    return out;
  }
  // an enemy's damage taken; on hover, who hit them and each one's share of it
  function takenCell(battle, p, takers, max) {
    const v = p.m.damageTaken;
    if (!takers || !v) return barCell(v, max, 'b-taken');
    const by = new Map(takers.get(p.name) || []);
    const fromPlayers = [...by.values()].reduce((n, d) => n + d, 0);
    if (v - fromPlayers >= 1) by.set(L('sem jogador (mobs)'), v - fromPlayers);
    const card = richCard(p.name, L('Quem bateu nele e quanto do dano que ele recebeu veio de cada um.'), cardList(battle, L('Quem bateu'), 'ours', by, short, 12));
    return barCell(v, max, 'b-taken').replace('<td class="num barcell"', '<td class="num barcell has-card" tabindex="0" data-tip-html="' + h(card) + '"');
  }
  function playersView(battle, range, players) {
    const ours = players.filter((p) => p.friendly).sort((a, b) => b.m.damageToPlayers - a.m.damageToPlayers);
    const theirs = players.filter((p) => !p.friendly).sort((a, b) => b.m.damageToPlayers - a.m.damageToPlayers);
    const max = (list, key) => Math.max(1, ...list.map((p) => p.m[key] || 0));
    const share = (m) => (m.overhealing ? num(m.overhealing) + ' <span class="dim">(' + pctOf(overhealShare(m.healing, m.overhealing) || 0) + ')</span>' : '—');
    // a mixed fight: each player's lens next to the role; hits out of the recorders' view instead of a 0
    const mixed = battle.style && battle.style.detected === 'mixed';
    // silences that took and the Demon Armor's reflect, per player in the stretch (the overview's: sideFeats); an older
    // report has neither column
    const feats = sideFeats(battle, range);
    const featCells = (p, side) =>
      (feats.silenced ? numCell(feats.silenced[side].get(p.name) || 0) : '')
      + (feats.reflected ? (() => { const v = Math.round(feats.reflected[side].get(p.name) || 0); return '<td class="num" data-v="' + v + '">' + (v ? short(v) : '—') + '</td>'; })() : '');
    const LENS_TAG = { count: L('contagem'), brawl: L('brawl') };
    const oursRows = ours.map((p) => {
      const m = p.m;
      const bd = battle.breakdowns && battle.breakdowns[p.name];
      const lens = mixed && !fixedRole(battle, p.name) ? lensOf(battle, p.name) : null;
      return '<tr data-player="' + h(p.key) + '">'
        + '<td data-v="' + h(p.name) + '"><span class="who-row">' + who(p, 20, pbLootBadge(battle, p.name)) + breakdownButton(battle, p) + '</span></td>'
        + '<td class="dim" data-v="' + h(p.role || '') + '">' + h(p.role || '—') + (LENS_TAG[lens] ? ' <span class="lens-tag lens-' + lens + '">' + LENS_TAG[lens] + '</span>' : '') + '</td>'
        + (bd && bd.hitsUnseen
          ? '<td class="num dim has-tip" data-v="' + m.damageToPlayers + '" data-tip="' + L('Usou skills de dano, mas quase nenhum acerto dele chegou à gravação: os alvos estavam longe dela. O dano dele não aparece.') + '">' + L('fora da visão') + '</td>'
          : barCell(m.damageToPlayers, max(ours, 'damageToPlayers'), 'b-dealt'))
        + barCell(m.healing, max(ours, 'healing'), 'b-heal')
        + '<td class="num dim" data-v="' + m.overhealing + '">' + share(m) + '</td>'
        + barCell(m.damageFromOpponents || 0, max(ours, 'damageFromOpponents'), 'b-taken')
        + numCell(m.ccTotalSeconds, dec1(m.ccTotalSeconds)) + numCell(m.ccReceivedSeconds || 0, dec1((m.ccReceivedSeconds || 0)))
        + featCells(p, 'ours')
        + numCell(m.pierceApplications) + numCell(m.pushesCaused) + numCell(m.kills) + numCell(m.deaths) + numCell(m.potions) + numCell(m.foods)
        // barely seen: said in words too (underlined, with why), never by the color alone
        + (m.coverage < SEEN.partial
          ? '<td class="num t-warn has-tip" data-tip="' + h(L('Pouco visto: os números dele estão incompletos.')) + '" data-v="' + m.coverage + '">' + pctOf(m.coverage) + '</td></tr>'
          : '<td class="num" data-v="' + m.coverage + '">' + pctOf(m.coverage) + '</td></tr>');
    }).join('');
    const takers = takenFromIn(battle, range);
    const theirRows = theirs.map((p) => {
      const m = p.m;
      return '<tr><td data-v="' + h(p.name) + '">' + who(p, 20) + '</td><td class="dim" data-v="' + h(p.guild) + '">' + h(p.guild || '—') + '</td>'
        + barCell(m.damageToPlayers, max(theirs, 'damageToPlayers'), 'b-dealt') + barCell(m.healing, max(theirs, 'healing'), 'b-heal')
        + takenCell(battle, p, takers, max(theirs, 'damageTaken'))
        + numCell(m.ccTotalSeconds, dec1(m.ccTotalSeconds)) + numCell(m.ccReceivedSeconds || 0, dec1((m.ccReceivedSeconds || 0))) + featCells(p, 'theirs') + numCell(m.kills) + numCell(m.deaths) + '</tr>';
    }).join('');
    const th = (label, sort, cls, info) => '<th' + (cls || info ? ' class="' + [cls, info ? 'has-tip' : ''].filter(Boolean).join(' ') + '"' : '') + ' data-sort="' + sort + '"' + (info ? ' data-tip="' + h(info) + '"' : '') + '>' + label + '</th>';
    const T = {
      role: L('A função de drop do jogador, pela arma que usou. "—" = cura ou suporte (sem drop). Montaria de batalha: lutou na montaria (carruagem, juggernaut…), com as skills dela.'),
      damage: L('Dano em jogadores do outro lado durante a luta. Dano em mobs e reflexo de dano não contam.'),
      healing: L('Cura efetiva: só a vida que faltava, em qualquer aliado (inclusive em si). O que passou da vida cheia é overheal.'),
      taken: L('Dano que o jogador recebeu de jogadores do outro lado (mobs não contam; o reflexo das armaduras deles conta).'),
      takenEnemy: L('Todo o dano que o inimigo recebeu na luta, de todas as fontes (inclui reflexo, mobs e terceiros), visto pelos gravadores. Passe o mouse no número para ver quem bateu nele e quanto veio de cada um.'),
      pierce: L('Quantas vezes acertou um inimigo com uma skill que tira resistência (pierce).'),
      pulls: L('Inimigos que ele puxou ou empurrou (deslocamento forçado causado por skills dele).'),
      kills: L('Inimigos que morreram com ele como matador, segundo o jogo. Derrubar sem finalizar não conta.'),
      deaths: L('Vezes que morreu (não só derrubado).'),
      potions: L('Poções bebidas na luta, vistas pelos gravadores.'),
      coverage: L('Parte da luta em que o jogador estava vivo e algum gravador recebia o que ele fazia (quem grava a luta inteira: 100%). Diz o que ele fez, não onde estava. Abaixo de {p} fica amarelo: o que ele fez fora da vista não aparece nos números, e as comparações dele não são julgadas.', { p: pctOf(SEEN.partial) }),
      guild: L('Guilda do jogador no jogo.'),
      silenced: L('Inimigos que ele silenciou: cada um conta uma vez por uso, só quando o silêncio pegou.'),
      reflected: L('Dano que a Armadura Demoníaca dele devolveu em quem bateu (nele ou nos aliados na aura). Com outro Demon canalizando junto, dividido igual.'),
    };
    const featHeads = (feats.silenced ? th(L('Silêncios'), 'num', 'num', T.silenced) : '') + (feats.reflected ? th(L('Refletido'), 'num', 'num', T.reflected) : '');
    return ('<div class="panel players"><div class="panel-head"><h2>' + L('Aliados ') + '<span class="dim">') + ours.length + ('</span></h2></div>')
      + '<div class="table-scroll tall"><table class="grid-table compact sticky-first"><thead><tr>' + th(L('Jogador'), 'text') + th(L('Função'), 'text', '', T.role)
      + th(L('Dano'), 'num', 'num', T.damage) + th(L('Cura'), 'num', 'num', T.healing) + th('Overheal', 'num', 'num', L('Cura além da vida que faltava (a vida já estava cheia). Entre parênteses: a parte da cura total que foi overheal.')) + th(L('Recebido'), 'num', 'num', T.taken) + th(L('CC causado'), 'num', 'num', L('Segundos de controle (stun, silêncio, root, slow…) aplicados no outro lado, pela duração nominal das skills: antes de redução por resistência e de cleanses.')) + th(L('CC recebido'), 'num', 'num', L('Segundos de controle que o outro lado aplicou neste jogador, pela duração nominal das skills.'))
      + featHeads + th('Pierce', 'num', 'num', T.pierce) + th(L('Puxões'), 'num', 'num', T.pulls) + th(L('Abates'), 'num', 'num', T.kills) + th(L('Mortes'), 'num', 'num', T.deaths) + th(L('Poções'), 'num', 'num', T.potions)
      + th(L('Comida'), 'num', 'num', L('Comida usada durante a luta. Quem comeu antes de a luta começar não aparece aqui.')) + th(L('Cobertura'), 'num', 'num', T.coverage) + '</tr></thead><tbody>' + oursRows + '</tbody>' + averageRow(ours, feats) + '</table>'
      + ('<p class="filter-empty" hidden>' + L('Nenhum jogador neste filtro.') + '</p></div></div>')
      + ('<div class="panel players"><div class="panel-head"><h2>' + L('Inimigos ') + '<span class="dim">') + theirs.length + '</span>' + tip(L('Os inimigos costumam ser menos vistos que os aliados: os gravadores estão do nosso lado. Os números deles são o que deu para ver, não o total.')) + ('</h2><p class="hint">' + L('o que cada um fez, visto pelos gravadores · clique no cabeçalho para ordenar (3 cliques: volta ao original)') + '</p></div>')
      + '<div class="table-scroll tall"><table class="grid-table compact sticky-first"><thead><tr>' + th(L('Jogador'), 'text') + th(L('Guilda'), 'text', '', T.guild) + th(L('Dano'), 'num', 'num', T.damage)
      + th(L('Cura'), 'num', 'num', T.healing) + th(L('Recebido (todas as fontes)'), 'num', 'num', T.takenEnemy) + th(L('CC causado'), 'num', 'num', L('Segundos de controle aplicados em nós, pela duração nominal das skills.')) + th(L('CC recebido'), 'num', 'num', L('Segundos de controle que nós aplicamos neste jogador, pela duração nominal das skills.')) + featHeads + th(L('Abates'), 'num', 'num', T.kills) + th(L('Mortes'), 'num', 'num', T.deaths) + '</tr></thead><tbody>' + theirRows + '</tbody></table></div></div>';
  }

  // --- one player's page (client/player: its sections, its timeline, its loot)
`
