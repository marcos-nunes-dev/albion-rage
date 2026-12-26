// Part of the report's browser script (client.ts): it runs inside the same scope, so it uses the page's
// helpers (L, h, img, spell, short…) and adds its own. Plain JavaScript in a string: no backticks.

/** The player's page, first block: what to work on / strengths / context as tabs, the numbers beside them. */
export const PLAYER_SUMMARY_JS = String.raw`
  const pbSummarySection = {
    id: 'summary',
    render(ctx) {
      const { battle, p, b, lens, brawl, A, t, minutes, damageMinutes, fmtNum, fmtPct, cmp, tile, perMin, perMinDamage } = ctx;
      const damageTip = L('Dano em jogadores inimigos na batalha; por minuto, dividido só pelo tempo em que ele estava na luta.')
        + (b.damageCut ? ' ' + L('Esteve {s} s sob redução de dano do inimigo: o dano por minuto conta {lost} s a menos.', { s: b.damageCut.s, lost: b.damageCut.lostS }) : '');
      const overPct = Math.round((overhealShare(t.healing, t.overheal) || 0) * 100);
      const d = b.drops, he = b.healedEngages, st = b.stops, r = b.rank;
      // each judged number's tone is the notes' own (analysis breakdown/notes.ts tones): the page has no cuts of its own
      const T = b.tones || {};
      // the drops their CC opened, beside the graded ones (2026-12-24: the CC who opened 28 drops read just "0/6")
      const dropsSub = [d && d.opened ? L('abriu {n}', { n: d.opened }) : '', d && d.excused ? (d.excused === 1 ? L('mais 1 não conta') : L('outros {n} não contam', { n: d.excused })) : ''].filter(Boolean).join(' · ') || L('só os avaliáveis');
      // the share done right is the analysis' (breakdown/types.ts dropShare, sent ready): the drops they opened count as right
      const dropsTile = d && (d.graded || d.opened) ? tile((d.good + (d.opened || 0)) + '<span>/' + (d.graded + (d.opened || 0)) + '</span>', L('Drops certos'), dropsSub,
        T.drops || null, cmp(d.share, A && A.dropsGood, fmtPct, 1, false, true),
        L('Drops nossos em que ele usou a skill de drop na hora, acertou alguém e caiu no ponto do drop. Os drops que o CC dele abriu contam como certos (abrir é ser o CC que puxou o drop).') + ' ' + L('Não entram na conta: {list}.', { list: excusedLabels() })) : null;
      const rankTile = r ? tile(pbPlace(r.place, r.of), (r.metric === 'healing' ? L('Cura') : r.metric === 'damage' ? L('Dano') : 'CC') + L(' por minuto'), (r.weapon ? L('com a mesma arma') : L('na mesma função')), T.rank || null, null,
        L('Posição entre os aliados da mesma função, pelo ritmo por minuto de luta efetiva. Só entra quem lutou {s} s ou mais, para comparar tempos parecidos.', { s: MIN_ACTIVE_S })) : null;
      const out = b.dropOutput, su = b.setup, se = b.supportedEngages, kl = b.kills, fr = b.frontRank;
      const R = PB_RULES;
      const outTile = out && out.drops >= R.dropOutputMin
        ? (ptRole(b.role) === 'Dano'
          ? tile(short(out.damage), L('Dano por drop'), out.targets.toLocaleString(LOCALE) + L(' inimigos/drop'), T.output || null, (out.peer != null ? cmp(out.damage, out.peer, fmtNum, 1, false, false, 'peer') : cmp(out.damage, A && A.dropDamage, fmtNum, 1)),
            L('Média do dano da skill de drop dele nos drops em que a usou. Mostrado a partir de {n} drops.', { n: R.dropOutputMin })
              + (out.debuffed ? ' ' + L('Fora da conta: {n} drop(s) em que estava sob redução de dano do inimigo.', { n: out.debuffed }) : ''))
          : tile(out.targets.toLocaleString(LOCALE), L('Inimigos por drop'), L('pegos pela skill de drop'), T.output || null, (out.peer != null ? cmp(out.targets, out.peer, fmtNum, 1, false, false, 'peer') : cmp(out.targets, A && A.dropTargets, fmtNum, 1)),
            L('Média de inimigos pegos pela skill de drop dele nos drops em que a usou. Mostrado a partir de {n} drops.', { n: R.dropOutputMin })))
        : null;
      const killTile = kl && kl.of >= R.killsMin ? tile(kl.took + '<span>/' + kl.of + '</span>', L('Abates com participação'), L('acertou a vítima nos {s} s antes ou deu o golpe final', { s: R.killAssistS }),
        T.kills || null, (kl.peer != null ? cmp(kl.took / kl.of, kl.peer, fmtPct, 1, false, true, 'peer') : cmp(kl.took / kl.of, A && A.killShare, fmtPct, ptRole(b.role) === 'Dano' ? 1 : 0, false, true)),
        L('Dos abates nossos enquanto ele estava na luta (vivo e à vista), em quantos ele participou: deu dano na vítima nos {s} s antes da morte, deu o golpe final ou matou. Mostrado a partir de {n} abates.', { s: R.killAssistS, n: R.killsMin })) : null;
      const stopTile = st && (st.did || st.could) ? tile(st.did + '', L('Engages parados'), st.could ? st.could + L(' com CC pronto sem usar') : L('com CC'), T.stops || null, null,
        L('Engages inimigos em que ele pôs CC (stun, silêncio, root) em quem estava entrando, a tempo de atrapalhar. "Com CC pronto sem usar": tinha a skill pronta, estava no alcance e não usou.')) : null;
      const frontTile = fr ? tile(pbPlace(fr.place, fr.of), L('Linha de frente'), short(fr.perMin) + L(' de dano recebido/min'), null, null,
        L('Posição entre os tanques pelo dano recebido por minuto de luta efetiva: quem segura a frente apanha mais. Só entra quem lutou {s} s ou mais.', { s: MIN_ACTIVE_S })) : null;
      const setupTile = su && su.drops >= R.setupMin ? tile(su.drops + '', L('Drops preparados'), [su.cc && su.cc + ' CC', su.purges && su.purges + ' purge'].filter(Boolean).join(' · '), 'good', null,
        L('Drops em que ele pôs CC ou tirou buffs dos inimigos em volta, logo antes ou logo depois do drop, com skills que não são a de drop. Mostrado a partir de {n}.', { n: R.setupMin })) : null;
      const supportTile = se && se.of ? tile(se.helped + '<span>/' + se.of + '</span>', L('Engages com suporte'), L('que pegaram {n}+ aliados', { n: ENGAGE_NEEDS }), T.supportedEngages || null,
        cmp(se.helped / se.of, A && A.supportedShare, fmtPct, 1, false, true),
        L('Engages inimigos que acertaram {n} ou mais aliados enquanto ele estava na luta, e em quantos ele ajudou (escudo, cleanse, cura, buff) algum aliado atingido.', { n: ENGAGE_NEEDS })) : null;
      const ccTile = tile(dec1(t.ccS) + '<span> s</span>', L('CC aplicado'), (ctx.brief ? L('nominal') : (t.ccS / minutes).toLocaleString(LOCALE, { maximumFractionDigits: 1 }) + L(' s/min · nominal')), null,
        cmp(t.ccS / minutes, A && A.ccPerMin, (v) => v.toLocaleString(LOCALE, { maximumFractionDigits: 1 }) + ' s/min', 1),
        L('Segundos de controle que ele aplicou nos inimigos na batalha, pela duração nominal das skills (antes de resistência e cleanses).'));
      // on a battle mount (a Tower Chariot, a Juggernaut): which, and what it did, from the analysis (world.ts battleMountWork)
      const bm = p.battleMount;
      const mountTile = bm ? tile(String(bm.uses.reduce((n, u) => n + u.count, 0)), h((data.itemNames && data.itemNames[bm.mount]) || bm.mount),
        h(mountWork(bm)), null, null,
        L('Skills da montaria de batalha que ele usou na luta, com quantas vezes cada uma. Na montaria, as skills são as dela, não as da arma: nesse tempo ele não conta como montado nem é cobrado pela skill de drop.')) : null;
      // "Presença" as the analysis wrote it (breakdown presence, its tone and, in a big fight, our side's median)
      const pres = brawl && battle.style ? b.presence || null : null;
      const mine = brawl && battle.style ? brawlOf(battle, null, new Set([p.name])).ally.get(p.name) : null;
      const presMed = pres ? pres.median : null;
      const presenceTile = pres ? tile(Math.round(pres.share * 100) + '<span>%</span>', L('Presença'), L('dos trechos de luta batendo em alguém') + (presMed != null ? ' · ' + L('mediana dos aliados, sem cura e suporte: {p}', { p: Math.round(presMed * 100) + '%' }) : ''), T.presence || null, null,
        L('Dos trechos de {s} s de luta em que ele estava vivo e à vista, em quantos deu dano em algum inimigo. Num brawl, o DPS precisa estar batendo quase o tempo todo.', { s: battle.series.sliceSeconds })) : null;
      const clothTile = mine && mine.damage ? tile(Math.round(mine.cloth / mine.damage * 100) + '<span>%</span>', L('Dano em pano'), L('em ') + plural(mine.targets.size, L('alvo'), L('alvos')), null, null,
        L('Parte do dano dele que foi em inimigos de pano (curadores, magos), que caem mais rápido que os de couro e placa. E em quantos inimigos diferentes ele espalhou o dano.')) : null;
      const tiles = brawl
        ? (ptRole(b.role) === 'Cura' || ptRole(b.role) === 'Suporte' || ptRole(b.role) === 'Montaria de batalha' ? null : [ptRole(b.role) === 'Dano' ? tile(short(t.damage), L('Dano'), perMinDamage(t.damage), null, cmp(t.damage / damageMinutes, A && A.damagePerMin, (v) => short(v) + '/min', 1), damageTip) : stopTile, presenceTile, clothTile, killTile].filter(Boolean))
        : null;
      const countTiles = (ptRole(b.role) === 'Cura'
        ? [tile(short(t.healing), L('Cura efetiva'), perMin(t.healing) + (overPct ? ' · ' + overPct + '% overheal' : ''), T.overheal || null,
            cmp(t.healing / minutes, A && A.healingPerMin, (v) => short(v) + '/min', 1),
            L('Só a vida que faltava, na batalha. Overheal: cura que caiu em quem já estava de vida cheia (amarelo quando passa de {p}, acima de quem usa a mesma arma, com aliados morrendo enquanto ela sobrava).', { p: Math.round(R.overhealHigh * 100) + '%' })),
          he && he.of ? tile(he.healed + '<span>/' + he.of + '</span>', L('Engages com cura'), L('que pegaram {n}+ aliados', { n: ENGAGE_NEEDS }), T.healedEngages || null,
            cmp(he.healed / he.of, A && A.healedShare, fmtPct, 1, false, true),
            L('Engages inimigos que acertaram {n} ou mais aliados enquanto ele estava na luta, e em quantos ele curou algum aliado atingido logo em seguida.', { n: ENGAGE_NEEDS })) : null, rankTile]
        : ptRole(b.role) === 'Dano'
          ? [tile(short(t.damage), L('Dano'), perMinDamage(t.damage), null, cmp(t.damage / damageMinutes, A && A.damagePerMin, (v) => short(v) + '/min', 1), damageTip), dropsTile, outTile, killTile]
          : ptRole(b.role) === 'Suporte'
            ? [supportTile, dropsTile, setupTile || ccTile, stopTile]
            : ptRole(b.role) === 'Montaria de batalha'
              ? [mountTile, dropsTile, stopTile, ccTile]
              : [dropsTile, outTile, stopTile, frontTile || ccTile]).filter(Boolean);
      // the mount's card first for whoever fought on one (the job's own tiles after it)
      // a brawl has no drops to judge: a support's and a battle mount rider's cards without the drops one
      const roleTiles = tiles || (brawl && ptRole(b.role) === 'Suporte' ? [supportTile, stopTile, ccTile].filter(Boolean)
        : brawl && ptRole(b.role) === 'Montaria de batalha' ? [mountTile, stopTile, ccTile].filter(Boolean) : countTiles);
      const shownTiles = mountTile && !roleTiles.includes(mountTile) ? [mountTile].concat(roleTiles).slice(0, 4) : roleTiles;
      const controlled = spanSum(b.controlled);
      const fe = b.feats || null;
      const facts = [
        // how much of the fight a recorder saw them: below it, everything here is partial
        // below the partial bar it says so in words, not only by its colour
        b.seenShare != null && b.seenShare < SEEN.well ? [L('Visto'), Math.round(b.seenShare * 100) + '%', b.seenShare < PB_PARTIAL ? 'warn' : null, b.seenShare < PB_PARTIAL ? '<span class="pb-cmp dim">' + L('números parciais') + '</span>' : '', L('Parte da luta (vivo) em que algum gravador via o jogador. O que ele fez fora dessa parte não aparece: dano, cura e acertos podem estar abaixo do real, e abaixo de {p} as comparações não são julgadas.', { p: Math.round(PB_PARTIAL * 100) + '%' })] : null,
        [L('Na luta'), secs(b.activeS), null, '', L('Só o tempo de luta efetiva: segundos com {hits}+ acertos entre os dois lados (pausas de até {gap} s seguem valendo), enquanto ele estava vivo, à vista de um gravador e perto da própria ação ({near} s). Todos os números desta janela usam só esse tempo.', { hits: R.fightHits, gap: R.fightGapS, near: NEAR_S })],
        [L('Dano recebido'), perMin(t.taken), null, cmp(t.taken / minutes, A && A.takenPerMin, (v) => short(v) + '/min', 0, true), L('Dano recebido do outro lado por minuto de luta efetiva (mobs não contam; o reflexo das armaduras deles conta).')],
        [L('Poções'), String(t.potions), null, cmp(t.potions, A && A.potions, fmtNum, 0, true), L('Poções bebidas na luta.')],
        [L('Mortes'), String(t.deaths), t.deaths ? 'bad' : null, cmp(t.deaths, A && A.deaths, fmtNum, -1, true), L('Vezes que morreu (não só derrubado).')],
        controlled >= R.ccCardMinS ? [L('Sob CC'), secs(controlled), null, cmp(controlled / minutes, A && A.controlledPerMinRole, (v) => v.toLocaleString(LOCALE, { maximumFractionDigits: 1 }) + ' s/min', 0, true, true, 'role'), L('Tempo em que o CC inimigo o impedia de usar skill (stun, silêncio ou transformação; root e lentidão não contam) durante a luta, até uma limpeza tirar ou ele usar uma skill dele (o CC já tinha acabado). Esse tempo não conta como skill parada.') + ' ' + L('Comparado por minuto de luta com a média da mesma função.')] : null,
        // the silences that took and the Demon Armor's reflect, as the overview and each drop count them (analysis side-feats.ts)
        fe && fe.silenced ? [L('Silenciou'), String(fe.silenced), null, (fe.silencedEnemies ? '<span class="pb-cmp dim">' + (fe.silencedEnemies === 1 ? L('1 inimigo') : L('{n} inimigos diferentes', { n: fe.silencedEnemies })) + '</span>' : ''), L('Inimigos que ele silenciou na luta: cada um conta uma vez por uso, só quando o silêncio pegou.')] : null,
        fe && fe.reflected ? [L('Demoníaca devolveu'), short(fe.reflected), null, fe.reflectedShared ? '<span class="pb-cmp dim">' + L('{p} com outro Demon junto', { p: Math.round(fe.reflectedShared / fe.reflected * 100) + '%' }) + '</span>' : '', L('Dano que a Armadura Demoníaca dele devolveu em quem bateu (nele ou nos aliados na aura). Com outro Demon do lado canalizando ao mesmo tempo, o dano foi dividido igual (sem a posição dos dois, não dá para saber se as auras se cobriam).')] : null,
        T.away === 'warn' ? [L('Afastado'), secs(spanSum(b.away)), 'warn', '', L('Tempo vivo, à vista e a pé durante a luta (montado não conta), mas a mais de {near} s de qualquer ação própria (sem usar skill, bater, apanhar ou curar). Mostrado a partir de {s} s e {p} do tempo na luta.', { near: NEAR_S, s: R.awayNoteS, p: Math.round(R.awayNoteShare * 100) + '%' })] : null,
      // one cell each, in a panel of its own (Marcos, 2026-12-16: as chips in a row they read as clutter)
      ].filter(Boolean).map((f) => '<div class="pb-stat' + (f[2] ? ' t-' + f[2] : '') + '"><dt>' + f[0] + (f[4] ? tip(f[4]) : '') + '</dt><dd><b>' + f[1] + '</b>' + (f[3] || '') + '</dd></div>').join('');
      const versus = A ? ('<p class="pb-versus dim small">' + L('Comparado com a média ')) + (A.scope === 'guild' ? (L('da guilda ') + '<b>') + h(A.name) + '</b>' : (L('dos ') + '<b>' + L('aliados') + '</b>' + L(' (a guilda tinha poucos jogadores aqui)')))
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
        + '<section class="pb-summary"><div class="pb-tiles">' + shownTiles.join('') + '</div><div class="pb-stats"><h3 class="pb-stats-title">' + L('Na luta') + '</h3><dl class="pb-stat-grid">' + facts + '</dl></div>' + versus + '</section></div>';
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
