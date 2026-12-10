// Part of the report's browser script (client.ts): it runs inside the same scope, so it uses the page's
// helpers (L, h, img, spell, short…) and adds its own. Plain JavaScript in a string: no backticks.

/** The player's page, first block: what to work on / strengths / context as tabs, the numbers beside them. */
export const PLAYER_SUMMARY_JS = String.raw`
  const pbSummarySection = {
    id: 'summary',
    render(ctx) {
      const { battle, p, b, lens, brawl, A, t, minutes, fmtNum, fmtPct, cmp, tile, perMin } = ctx;
      const overPct = Math.round((overhealShare(t.healing, t.overheal) || 0) * 100);
      const d = b.drops, he = b.healedEngages, st = b.stops, r = b.rank;
      // each judged number's tone is the notes' own (analysis breakdown.ts tones); older reports: the old rules
      const T = b.tones || null;
      const dropsTile = d && d.graded ? tile(d.good + '<span>/' + d.graded + '</span>', L('Drops certos'), d.excused ? d.excused + L(' não contam (recarga, longe…)') : L('só os avaliáveis'),
        T ? T.drops || null : d.good / d.graded < 0.5 ? 'warn' : d.good / d.graded >= 0.7 ? 'good' : null, cmp(d.good / d.graded, A && A.dropsGood, fmtPct, 1),
        L('Drops nossos em que ele usou a skill de drop na hora, acertou alguém e caiu no ponto do drop (o mesmo acerto do anel da visão geral). Não entram os drops em que não dava: skill em recarga, longe demais, derrubado ou fora da visão dos gravadores.')) : null;
      const rankTile = r ? tile(r.place + ('º<span>' + L(' de ')) + r.of + '</span>', (r.metric === 'healing' ? L('Cura') : r.metric === 'damage' ? L('Dano') : 'CC') + L(' por minuto'), (r.weapon ? L('com a mesma arma') : L('na mesma função')), r.place <= Math.ceil(r.of / 3) ? 'good' : null, null,
        L('Posição entre os aliados da mesma função, pelo ritmo por minuto de luta efetiva. Só entra quem lutou {s} s ou mais, para comparar tempos parecidos.', { s: MIN_ACTIVE_S })) : null;
      const out = b.dropOutput, su = b.setup, se = b.supportedEngages, kl = b.kills, fr = b.frontRank;
      const vsTone = (mine, peer) => (!peer ? null : mine >= peer * 1.2 ? 'good' : mine < peer * 0.4 ? 'warn' : null);
      const outTile = out && out.drops >= 2
        ? (ptRole(b.role) === 'Dano'
          ? tile(short(out.damage), L('Dano por drop'), out.targets.toLocaleString(LOCALE) + L(' inimigos/drop'), vsTone(out.damage, out.peer), cmp(out.damage, A && A.dropDamage, fmtNum, 1),
            L('Média do dano da skill de drop dele nos drops em que a usou. Mostrado a partir de 2 drops.'))
          : tile(out.targets.toLocaleString(LOCALE), L('Inimigos por drop'), L('pegos pela skill de drop'), vsTone(out.targets, out.peer), cmp(out.targets, A && A.dropTargets, fmtNum, 1),
            L('Média de inimigos pegos pela skill de drop dele nos drops em que a usou. Mostrado a partir de 2 drops.')))
        : null;
      const killTile = kl && kl.of >= 3 ? tile(kl.took + '<span>/' + kl.of + '</span>', L('Abates com participação'), L('acertou a vítima nos 10 s antes'),
        T ? T.kills || null : ptRole(b.role) === 'Dano' ? (kl.took / kl.of >= 0.4 ? 'good' : kl.took / kl.of < 0.15 ? 'warn' : null) : null, cmp(kl.took / kl.of, A && A.killShare, fmtPct, ptRole(b.role) === 'Dano' ? 1 : 0),
        L('Dos inimigos que morreram enquanto ele estava na luta, em quantos ele deu dano nos 10 s antes da morte. Não precisa ser o golpe final. Mostrado a partir de 3 abates.')) : null;
      const stopTile = st && (st.did || st.could) ? tile(st.did + '', L('Engages parados'), st.could ? st.could + L(' com CC pronto sem usar') : L('com CC'), st.could > st.did ? 'warn' : st.did ? 'good' : null, null,
        L('Engages inimigos em que ele pôs CC (stun, silêncio, root) em quem estava entrando, a tempo de atrapalhar. "Com CC pronto sem usar": tinha a skill pronta, estava no alcance e não usou.')) : null;
      const frontTile = fr ? tile(fr.place + ('º<span>' + L(' de ')) + fr.of + '</span>', L('Linha de frente'), short(fr.perMin) + L(' de dano recebido/min'), null, null,
        L('Posição entre os tanques pelo dano recebido por minuto de luta efetiva: quem segura a frente apanha mais. Só entra quem lutou {s} s ou mais.', { s: MIN_ACTIVE_S })) : null;
      const setupTile = su && su.drops >= 2 ? tile(su.drops + '', L('Drops preparados'), [su.cc && su.cc + ' CC', su.purges && su.purges + ' purge'].filter(Boolean).join(' · '), 'good', null,
        L('Drops em que ele pôs CC ou tirou buffs dos inimigos de 3 s antes até 2 s depois do drop, com skills que não são a de drop. Mostrado a partir de 2.')) : null;
      const supportTile = se && se.of ? tile(se.helped + '<span>/' + se.of + '</span>', L('Engages com suporte'), L('que pegaram {n}+ aliados', { n: ENGAGE_NEEDS }), se.helped / se.of >= 0.7 ? 'good' : 'warn',
        cmp(se.helped / se.of, A && A.supportedShare, fmtPct, 1),
        L('Engages inimigos que acertaram {n} ou mais aliados enquanto ele estava na luta, e em quantos ele ajudou (escudo, cleanse, cura, buff) algum aliado atingido.', { n: ENGAGE_NEEDS })) : null;
      const ccTile = tile(dec1(t.ccS) + '<span> s</span>', L('CC aplicado'), (ctx.brief ? L('nominal') : (t.ccS / minutes).toLocaleString(LOCALE, { maximumFractionDigits: 1 }) + L(' s/min · nominal')), null,
        cmp(t.ccS / minutes, A && A.ccPerMin, (v) => v.toLocaleString(LOCALE, { maximumFractionDigits: 1 }) + ' s/min', 1),
        L('Segundos de controle que ele aplicou nos inimigos durante a luta efetiva, pela duração nominal das skills (antes de resistência e cleanses).'));
      const pres = brawl && battle.style ? presenceOf(battle, null, p.name) : null;
      const mine = brawl && battle.style ? brawlOf(battle, null, new Set([p.name])).ally.get(p.name) : null;
      // a big fight seen by few recorders: much of everyone's hitting is out of view, so against the side's median
      const presMed = pres ? presenceMedian(battle) : null;
      const presTone = !pres ? null : presMed != null
        ? (pres.share >= presMed * 1.5 && pres.share > 0 ? 'good' : pres.share < presMed * 0.5 ? 'warn' : null)
        : pres.share >= 0.6 ? 'good' : pres.share < 0.35 ? 'warn' : null;
      const presenceTile = pres ? tile(Math.round(pres.share * 100) + '<span>%</span>', L('Presença'), L('dos trechos de luta batendo em alguém') + (presMed != null ? ' · ' + L('mediana do lado {p}', { p: Math.round(presMed * 100) + '%' }) : ''), presTone, null,
        L('Dos trechos de 5 s de luta em que ele estava vivo e à vista, em quantos deu dano em algum inimigo. Num brawl, o DPS precisa estar batendo quase o tempo todo.')) : null;
      const clothTile = mine && mine.damage ? tile(Math.round(mine.cloth / mine.damage * 100) + '<span>%</span>', L('Dano em pano'), L('em ') + plural(mine.targets.size, L('alvo'), L('alvos')), null, null,
        L('Parte do dano dele que foi em inimigos de pano (curadores, magos), que caem mais rápido que os de couro e placa. E em quantos inimigos diferentes ele espalhou o dano.')) : null;
      const tiles = brawl
        ? (ptRole(b.role) === 'Cura' || ptRole(b.role) === 'Suporte' ? null : [ptRole(b.role) === 'Dano' ? tile(short(t.damage), L('Dano'), perMin(t.damage), null, cmp(t.damage / minutes, A && A.damagePerMin, (v) => short(v) + '/min', 1), L('Dano em jogadores inimigos durante a luta efetiva; por minuto, dividido só pelo tempo em que ele estava na luta.')) : stopTile, presenceTile, clothTile, killTile].filter(Boolean))
        : null;
      const countTiles = (ptRole(b.role) === 'Cura'
        ? [tile(short(t.healing), L('Cura efetiva'), perMin(t.healing) + (overPct ? ' · ' + overPct + '% overheal' : ''), T ? T.overheal || null : overPct >= 40 ? 'warn' : null,
            cmp(t.healing / minutes, A && A.healingPerMin, (v) => short(v) + '/min', 1),
            L('Só a vida que faltava, durante a luta efetiva. Overheal: cura que caiu em quem já estava de vida cheia (amarelo quando passa de 70%, acima de quem usa a mesma arma, com aliados morrendo enquanto ela sobrava).')),
          he && he.of ? tile(he.healed + '<span>/' + he.of + '</span>', L('Engages com cura'), L('que pegaram {n}+ aliados', { n: ENGAGE_NEEDS }), he.healed / he.of >= 0.8 ? 'good' : 'warn',
            cmp(he.healed / he.of, A && A.healedShare, fmtPct, 1),
            L('Engages inimigos que acertaram {n} ou mais aliados enquanto ele estava na luta, e em quantos ele curou algum aliado atingido logo em seguida.', { n: ENGAGE_NEEDS })) : null, rankTile]
        : ptRole(b.role) === 'Dano'
          ? [tile(short(t.damage), L('Dano'), perMin(t.damage), null, cmp(t.damage / minutes, A && A.damagePerMin, (v) => short(v) + '/min', 1),
            L('Dano em jogadores inimigos durante a luta efetiva; por minuto, dividido só pelo tempo em que ele estava na luta.')), dropsTile, outTile, killTile]
          : ptRole(b.role) === 'Suporte'
            ? [supportTile, dropsTile, setupTile || ccTile, stopTile]
            : [dropsTile, outTile, stopTile, frontTile || ccTile]).filter(Boolean);
      const shownTiles = tiles || (brawl && ptRole(b.role) === 'Suporte' ? [supportTile, stopTile, ccTile].filter(Boolean) : countTiles);
      const controlled = spanSum(b.controlled);
      const facts = [
        // how much of the fight a recorder saw them: below it, everything here is partial
        b.seenShare != null && b.seenShare < SEEN.well ? [L('Visto'), Math.round(b.seenShare * 100) + '%', b.seenShare < PB_PARTIAL ? 'warn' : null, '', L('Parte da luta (vivo) em que algum gravador via o jogador. O que ele fez fora dessa parte não aparece: dano, cura e acertos podem estar abaixo do real, e abaixo de {p} as comparações não são julgadas.', { p: Math.round(PB_PARTIAL * 100) + '%' })] : null,
        [L('Na luta'), secs(b.activeS), null, '', L('Só o tempo de luta efetiva: segundos com 3+ acertos entre os dois lados (pausas de até 6 s seguem valendo), enquanto ele estava vivo, à vista de um gravador e perto da própria ação ({near} s). Todos os números desta janela usam só esse tempo.', { near: NEAR_S })],
        [L('Dano recebido'), perMin(t.taken), null, cmp(t.taken / minutes, A && A.takenPerMin, (v) => short(v) + '/min', 0, true), L('Dano recebido do outro lado por minuto de luta efetiva (mobs não contam; o reflexo das armaduras deles conta).')],
        [L('Poções'), String(t.potions), null, cmp(t.potions, A && A.potions, fmtNum, 0, true), L('Poções bebidas na luta.')],
        [L('Mortes'), String(t.deaths), t.deaths ? 'bad' : null, cmp(t.deaths, A && A.deaths, fmtNum, -1, true), L('Vezes que morreu (não só derrubado).')],
        controlled >= 3 ? [L('Sob CC'), secs(controlled), null, cmp(controlled, A && A.controlledS, (v) => Math.round(v) + ' s', 0, true), L('Tempo sob controle inimigo (stun, silêncio, root…) durante a luta. Esse tempo não conta como skill parada.')] : null,
        (T ? T.away : spanSum(b.away) >= 15) ? [L('Afastado'), secs(spanSum(b.away)), 'warn', '', L('Tempo vivo e à vista durante a luta, mas a mais de {near} s de qualquer ação própria (sem usar skill, bater, apanhar ou curar). Mostrado a partir de 20 s e 15% do tempo na luta.', { near: NEAR_S })] : null,
      ].filter(Boolean).map((f) => '<span class="pb-fact' + (f[2] ? ' t-' + f[2] : '') + '"><span>' + f[0] + (f[4] ? tip(f[4]) : '') + '</span><b>' + f[1] + '</b>' + (f[3] || '') + '</span>').join('');
      const versus = A ? ('<p class="pb-versus dim small">' + L('Comparado com a média ')) + (A.scope === 'guild' ? (L('da guild ') + '<b>') + h(A.name) + '</b>' : (L('dos ') + '<b>' + L('aliados') + '</b>' + L(' (a guild tinha poucos jogadores aqui)')))
        + L(' nesta batalha: ') + A.players + L(' jogadores') + (A.sameRole > 1 && A.sameRole !== A.players ? L('; nos números da função, os ') + A.sameRole + L(' da mesma função') : '') + '.</p>' : '';

      const notes = (b.notes || []).map(noteOf).filter((n) => (brawl ? n.topic !== 'drop' : n.topic !== 'brawl'));
      const item = (n) => '<li class="pb-note t-' + n.tone + '"><span class="pb-dot"></span><span>' + h(n.text) + '</span>'
        + (n.at != null ? pbAt(n.at) : '') + '</li>';
      const GROUP_TIPS = {
        [L('Pontos de atenção')]: L('O que mais custou nesta luta, do mais grave ao menos: drops que dava para dar, mortes com defensivas prontas, vida baixa com poção pronta, skills paradas quando importava. Clique no horário para ver o momento.'),
        [L('Pontos fortes')]: L('O que ele fez acima da média da mesma função ou da mesma arma nesta luta.'),
        [L('Contexto')]: L('Fatos que explicam os números sem serem erro: quanto tempo ficou fora de vista, sob CC, morto, e de onde vêm as recargas.'),
      };
      const attention = notes.filter((n) => n.tone === 'bad' || n.tone === 'warn');
      const strong = notes.filter((n) => n.tone === 'good');
      const context = notes.filter((n) => n.tone === 'info');
      // the three groups as tabs: the first one with something in it is open (what to work on first)
      const groups = [['attention', L('Pontos de atenção'), attention, L('Nada a apontar.'), 'bad'], ['strong', L('Pontos fortes'), strong, L('Nada que se destaque.'), 'good'], ['context', L('Contexto'), context, '—', 'info']];
      const open = (groups.find((g) => g[2].length) || groups[0])[0];
      const insights = '<div class="pb-itabs" role="tablist">' + groups.map((g) => '<button type="button" role="tab" class="pb-itab t-' + g[4] + '" data-pb-tab="' + g[0] + '" aria-selected="' + (g[0] === open) + '">'
          + g[1] + ' <span class="pb-count">' + g[2].length + '</span></button>').join('') + '</div>'
        + groups.map((g) => '<div class="pb-ipanel" role="tabpanel" data-pb-panel="' + g[0] + '"' + (g[0] === open ? '' : ' hidden') + '>'
          + '<p class="pb-ipanel-tip dim small">' + GROUP_TIPS[g[1]] + '</p>'
          + (g[2].length ? '<ul>' + g[2].map(item).join('') + '</ul>' : '<p class="dim small">' + g[3] + '</p>') + '</div>').join('');

      return '<div class="pb-split" data-pb-section="summary"><section class="pb-insights">' + insights + '</section>'
        + '<section class="pb-summary"><div class="pb-tiles">' + shownTiles.join('') + '</div><div class="pb-facts">' + facts + '</div>' + versus + '</section></div>';
    },
    // a tab picks its panel
    click(e, root) {
      const tab = e.target.closest('[data-pb-tab]');
      if (!tab) return false;
      for (const x of root.querySelectorAll('[data-pb-tab]')) x.setAttribute('aria-selected', String(x === tab));
      for (const panel of root.querySelectorAll('[data-pb-panel]')) panel.hidden = panel.dataset.pbPanel !== tab.dataset.pbTab;
      return true;
    },
  };
`
