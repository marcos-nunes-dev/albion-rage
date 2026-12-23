// Part of the report's browser script (client.ts): control, and the Brawl tab of each group.
// It runs in the script's one scope, after the parts before it (client.ts lists the order). Plain JavaScript
// in a string: no backticks.

export const BRAWL_VIEW_JS = String.raw`
  function controlOf(battle, range, members, allyIdx) {
    const B = battle.style.brawl, sl = B.sliceSeconds, S = battle.series;
    const inR = (slice) => inRange(range, slice * sl, slice * sl + sl);
    const foe = (i) => (B.foes || [])[i] || '?';
    const add = (m, name, v) => m.set(name, (m.get(name) || 0) + v);
    const pair = () => ({ ours: new Map(), theirs: new Map() });
    // CC per kind: who of ours put it on them, who of theirs put it on us, who of ours sat under it
    const cc = new Map();
    const ccOf = (k) => { let v = cc.get(k); if (!v) { v = { ours: new Map(), theirs: new Map(), onUs: new Map() }; cc.set(k, v); } return v; };
    for (const r of B.ccDealt || []) if (allyIdx.has(r[1]) && inR(r[0])) add(ccOf(r[2]).ours, allyIdx.get(r[1]), r[3]);
    for (const r of B.ccTaken || []) if (allyIdx.has(r[1]) && inR(r[0])) add(ccOf(r[2]).onUs, allyIdx.get(r[1]), r[3]);
    for (const r of B.ccByFoe || []) if (inR(r[0])) add(ccOf(r[2]).theirs, foe(r[1]), r[3]);
    const defensives = pair(), purges = pair(), cleanses = pair(), potions = pair(), pierce = pair();
    for (const r of B.defensives || []) {
      if (!inR(r[0])) continue;
      if (r[1] === 0) { if (allyIdx.has(r[2])) add(defensives.ours, allyIdx.get(r[2]), r[3]); }
      else add(defensives.theirs, foe(r[2]), r[3]);
    }
    // the effective ones (they took something off) when the report has them, else every use
    for (const r of B.cleansDone || B.cleans || []) {
      if (!inR(r[0])) continue;
      const target = r[3] === 0 ? purges : cleanses;
      if (r[1] === 0) { if (allyIdx.has(r[2])) add(target.ours, allyIdx.get(r[2]), r[4]); }
      else add(target.theirs, foe(r[2]), r[4]);
    }
    // a report from before the per-player purges and cleanses: the side totals, without names
    if (!B.cleans && S && S.sides) [['ours', L('nosso lado')], ['theirs', L('lado deles')]].forEach((x) => {
      for (const row of S.sides[x[0]] || []) if (inR(row[0])) { add(purges[x[0]], x[1], row[1] || 0); add(cleanses[x[0]], x[1], row[2] || 0); }
    });
    if (S) for (const p of battle.players) {
      if (p.friendly && !members.has(p.name)) continue;
      const side = p.friendly ? 'ours' : 'theirs';
      for (const r of S.players[p.name] || []) {
        if (!inR(r[0])) continue;
        if (r[6]) add(potions[side], p.name, r[6]);
        if (r[10]) add(pierce[side], p.name, r[10]);
      }
    }
    return { cc, defensives, purges, cleanses, potions, pierce };
  }
  function controlPanel(battle, range, x, group, titled) {
    // the whole side when there are no groups: healers and supports get CC'd too (a silenced healer heals nobody)
    const B = x.B;
    const members = titled ? group : new Set(battle.players.filter((p) => p.friendly).map((p) => p.name));
    const allyIdx = new Map();
    B.allies.forEach((n, i) => { if (members.has(n)) allyIdx.set(i, n); });
    const c = controlOf(battle, range, members, allyIdx);
    const secsTxt = (v) => (v ? v.toLocaleString(LOCALE, { maximumFractionDigits: 1 }) + ' s' : '0');
    const sumOf = (m) => [...m.values()].reduce((n, v) => n + v, 0);
    const merge = (maps) => { const out = new Map(); for (const m of maps) for (const e of m) out.set(e[0], (out.get(e[0]) || 0) + e[1]); return out; };
    const kinds = [...c.cc.keys()].sort((a, b) => (sumOf(c.cc.get(b).ours) + sumOf(c.cc.get(b).onUs)) - (sumOf(c.cc.get(a).ours) + sumOf(c.cc.get(a).onUs)));
    const allCc = { ours: merge(kinds.map((k) => c.cc.get(k).ours)), theirs: merge(kinds.map((k) => c.cc.get(k).theirs)), onUs: merge(kinds.map((k) => c.cc.get(k).onUs)) };
    // a row: [label, what it counts, ours, theirs, which is better, format, a CC kind (indented), who of ours, who of theirs, who of ours took it]
    const ccRow = (label, desc, v, kind) => [label, desc, sumOf(v.ours), sumOf(v.onUs), 'more', secsTxt, kind, v.ours, v.theirs, v.onUs];
    const ccTotalTip = titled
      ? L('Segundos de controle (pela duração nominal das skills que acertaram) que o grupo pôs neles, contra o que eles puseram no grupo. Quem fica preso não bate nem cura.')
      : L('Segundos de controle (pela duração nominal das skills que acertaram) que nós pusemos neles, contra o que eles puseram em nós. Quem fica preso não bate nem cura.');
    const rows = [ccRow(L('CC total'), ccTotalTip, allCc, false)]
      .concat(kinds.map((k) => { const name = B.ccTypes[k]; return ccRow(CC_LABEL[name] || name, CC_TIP[name] || '', c.cc.get(k), true); }))
      .concat([
        [L('Defensivas usadas'), L('Skills de armadura e de capacete usadas (escudos, imunidades, reflexos, cleanses próprios). Mais defensivas deles = mais burst absorvido.'), sumOf(c.defensives.ours), sumOf(c.defensives.theirs), 'none', num, false, c.defensives.ours, c.defensives.theirs],
        ['Purges', L('Inimigos que perderam um buff, escudo ou velocidade: só os purges que tiraram algo (as defensivas deles desligadas na hora).'), sumOf(c.purges.ours), sumOf(c.purges.theirs), 'more', num, false, c.purges.ours, c.purges.theirs],
        ['Cleanses', L('Aliados que tiveram CC ou debuff tirado: só as limpezas que tiraram algo.'), sumOf(c.cleanses.ours), sumOf(c.cleanses.theirs), 'more', num, false, c.cleanses.ours, c.cleanses.theirs],
        [L('Poções'), L('Poções bebidas.'), sumOf(c.potions.ours), sumOf(c.potions.theirs), 'none', num, false, c.potions.ours, c.potions.theirs],
        ['Pierce', L('Acertos com skills que tiram resistência: o dano entra mais no alvo.'), sumOf(c.pierce.ours), sumOf(c.pierce.theirs), 'more', num, false, c.pierce.ours, c.pierce.theirs],
      ])
      // a kind of CC nobody used on either side is noise
      .filter((r) => !(r[6] && !r[2] && !r[3]));
    const body = rows.map((r) => {
      const sumv = Math.max(1, r[2] + r[3]);
      const win = r[4] === 'none' || r[2] === r[3] ? 'none' : (r[2] > r[3]) === (r[4] === 'more') ? 'ours' : 'theirs';
      const bars = r[2] + r[3] === 0 ? '<span class="vb vb-zero"></span>'
        : '<span class="vb vb-ours" style="--w:' + (r[2] / sumv * 100).toFixed(1) + '%"></span><span class="vb vb-theirs" style="--w:' + (r[3] / sumv * 100).toFixed(1) + '%"></span>';
      // the hover card: what it counts, then who did it on each side (and, for CC, who of ours sat under it)
      const card = cardBtn(richCard(r[0], r[1],
        cardList(battle, titled ? L('Do grupo') : h(US), 'ours', r[7], r[5])
        + cardList(battle, THEM + (r[9] && titled ? L(' (em todo o nosso lado)') : ''), 'theirs', r[8], r[5])
        + (r[9] ? cardList(battle, L('Quem ') + (titled ? L('do grupo') : L('de nós')) + L(' mais ficou preso'), 'neutral', r[9], r[5], 5) : ''),
        '<span class="tc-vs"><i class="tc-dot tc-ours"></i>' + r[5](r[2]) + ' <em>×</em> <i class="tc-dot tc-theirs"></i>' + r[5](r[3]) + '</span>'));
      return '<tr class="win-' + win + (r[6] ? ' cc-kind' : '') + '"><th scope="row"><span class="with-card">' + h(r[0]) + card + '</span></th>'
        + '<td class="num v-ours">' + r[5](r[2]) + '</td><td class="vs-bar">' + bars + '</td><td class="num v-theirs">' + r[5](r[3]) + '</td></tr>';
    }).join('');
    const perHead = members.size ? sumOf(allCc.onUs) / members.size : 0;
    const read = [];
    // the kinds where one side clearly controlled the other (1.5× and 10 s or more), the biggest gaps first
    const gaps = kinds.map((k) => ({ k, mine: sumOf(c.cc.get(k).ours), theirs: sumOf(c.cc.get(k).onUs) }))
      .filter((g) => Math.max(g.mine, g.theirs) >= 10 && (g.theirs > g.mine * 1.5 || g.mine > g.theirs * 1.5))
      .sort((a, b) => Math.abs(b.theirs - b.mine) - Math.abs(a.theirs - a.mine)).slice(0, 2);
    for (const g of gaps) {
      const label = (CC_LABEL[B.ccTypes[g.k]] || B.ccTypes[g.k]).toLowerCase();
      read.push(g.theirs > g.mine ? L('eles nos deram mais ') + label + ': ' + secsTxt(g.theirs) + L(' contra ') + secsTxt(g.mine) : L('demos mais ') + label + ': ' + secsTxt(g.mine) + L(' contra ') + secsTxt(g.theirs));
    }
    if (sumOf(c.defensives.theirs) > sumOf(c.defensives.ours) * 1.5 && sumOf(c.defensives.theirs) >= 5) read.push(L('eles usaram bem mais defensivas'));
    if (sumOf(c.purges.theirs) > sumOf(c.purges.ours) * 1.5 && sumOf(c.purges.theirs) >= 3) read.push(L('eles tiraram mais buffs nossos do que nós os deles'));
    return ('<div class="panel"><div class="panel-head"><h2>' + L('Controle e defesas')) + tip(L('O que mais pesa num brawl além do dano: quem prendeu quem (CC por tipo, em segundos nominais), quem se defendeu (armadura e capacete, cleanses, poções) e quem desligou as defesas do outro (purges). "') + (titled ? L('Nós') : US) + L('" é ') + (titled ? L('o grupo') : L('o nosso lado')) + '; "' + THEM + L('", o lado todo deles. O ícone de pessoas ao lado de cada linha mostra quem fez, dos dois lados, e quanto. Só conta o que caiu nas janelas de luta.')) + '</h2>'
      + ('<p class="hint">' + L('cada um de nós ficou em média ')) + secsTxt(perHead) + L(' sob CC deles') + (read.length ? ' · <b>' + h(read.join(' · ')) + '</b>' : '') + (L(' · o ícone de pessoas em cada linha mostra quem fez') + '</p></div>')
      + '<table class="versus-table control-table"><thead><tr><th></th><th class="num">' + (titled ? L('Nós') : h(US)) + '</th><th></th><th class="num">' + THEM + '</th></tr></thead><tbody>' + body + '</tbody></table></div>';
  }
  function brawlView(battle, range) {
    if (!battle.style) return ('<div class="panel"><p class="dim">' + L('Relatório antigo, sem a leitura de brawl. Ele é refeito sozinho em alguns minutos.') + '</p></div>');
    const mode = modeOf(battle);
    const groups = new Map();
    // a mixed fight: the groups of ours read by the brawl (healers and supports are read by the count); else our
    // whole side, healers and supports too: the same players as the overview's "Dano × cura deles" (pressureIn)
    for (const p of battle.players) {
      if (!p.friendly) continue;
      if (mode === 'mixed' && (fixedRole(battle, p.name) || lensOf(battle, p.name) !== 'brawl')) continue;
      const g = mode === 'mixed' ? groupOf(battle, p) : L('Nosso lado');
      groups.set(g, (groups.get(g) || new Set()).add(p.name));
    }
    if (!groups.size) return ('<div class="panel"><p class="dim">' + L('Ninguém marcado como brawl. Diga quem jogava sem contagem na aba Configuração.') + '</p></div>');
    const lone = battle.recorderCount < 2
      ? ('<p class="hint brawl-warn">' + L('Só um gravador nesta luta: golpes em inimigos fora da tela dele não entram, então o foco e a presença de quem joga na frente ficam subestimados.') + '</p>') : '';
    return lone + [...groups].map((g) => brawlGroup(battle, range, g[0], g[1], groups.size > 1)).join('');
  }
  function brawlGroup(battle, range, name, members, titled) {
    const x = brawlOf(battle, range, members), B = x.B;
    const pctTxt = (v) => Math.round(v * 100) + '%';
    const times = (v) => v.toLocaleString(LOCALE, { maximumFractionDigits: 1 }) + '×';
    // the group's pressure: the same windows the overview's "Dano × cura deles" sums (pressureIn)
    const totalHeal = x.windows.reduce((n, w) => n + w.heal, 0), totalDmg = x.windows.reduce((n, w) => n + w.dmg, 0);
    const ratio = totalHeal ? totalDmg / totalHeal : null;
    const head = titled ? '<h3 class="brawl-group">' + h(name) + ' <span class="dim">' + plural(members.size, L('jogador'), L('jogadores')) + '</span></h3>' : '';
    // a tiny window (a pick, a poke: under 5k between damage, healing and damage taken) says nothing about
    // damage against healing: it leaves the table and is mentioned under it
    const TINY = 5000;
    const small = x.windows.filter((w) => w.dmg + w.heal + w.hurt < TINY);
    const winRows = x.windows.filter((w) => w.dmg + w.heal + w.hurt >= TINY).map((w) => {
      const r = w.heal ? w.dmg / w.heal : null;
      const card = cardBtn(richCard(L('Janela ') + timeOf(battle, w.from) + '–' + timeOf(battle, w.to), L('Quem mais bateu do nosso lado e quem mais curou do lado deles nesta janela.'),
        cardList(battle, L('Nosso dano'), 'ours', w.dealers, short) + cardList(battle, L('Cura deles'), 'theirs', w.healers, short),
        r == null ? '' : '<span class="tc-vs ' + (r >= 1 ? 't-good' : 't-warn') + '">' + times(r) + '</span>'));
      return '<tr><td><span class="with-card"><span class="mono">' + h(timeOf(battle, w.from)) + '–' + h(timeOf(battle, w.to)) + ' <span class="dim">(' + lengthOf(w.to - w.from) + ')</span></span>' + card + '</span></td>'
        + (!w.dmg && !w.heal
          // we took damage and saw none of ours nor their healing: the group fought out of the recorders' view
          ? '<td class="num dim" colspan="2">' + L('nada visto: fora da visão da gravação') + '</td>'
          : '<td class="num">' + short(w.dmg) + '</td><td class="num">' + short(w.heal) + '</td>')
        + '<td class="num ' + (r == null ? (w.dmg ? 't-good' : 'dim') : r >= 1 ? 't-good' : 't-warn') + '">' + (r == null ? (w.dmg ? L('sem cura deles') : '—') : times(r)) + '</td>'
        + '<td class="num">' + short(w.hurt) + '</td></tr>';
    }).join('');
    const pressure = ('<div class="panel"><div class="panel-head"><h2>' + L('Dano × cura deles')) + tip(BRAWL_TIPS.pressure) + '</h2>'
      + (ratio != null ? '<p class="hint">' + L('nas janelas de luta: {ratio} · {dmg} de dano contra {heal} de cura vista nos alvos do grupo', { ratio: '<b class="' + (ratio >= 1 ? 't-good' : 't-warn') + '">' + times(ratio) + '</b>', dmg: short(totalDmg), heal: short(totalHeal) }) + '</p>' : '') + '</div>'
      + ('<div class="table-scroll"><table class="grid-table compact"><thead><tr><th>' + L('Janela de luta') + '</th><th class="num">' + L('Nosso dano') + '</th><th class="num">' + L('Cura nos alvos') + '</th><th class="num">' + L('Dano ÷ cura') + '</th><th class="num">' + L('Dano recebido') + '</th></tr></thead><tbody>')
      + (winRows || ('<tr><td colspan="5" class="dim">' + L('Nenhuma janela de luta com troca de verdade neste trecho.') + '</td></tr>')) + '</tbody></table></div>'
      + (small.length ? '<p class="hint brawl-small">' + plural(small.length, L('trecho pequeno'), L('trechos pequenos')) + L(' fora da tabela (') + small.map((w) => h(timeOf(battle, w.from)) + ', ' + short(w.dmg + w.heal + w.hurt)).join(' · ') + (L(' somando dano e cura): um pick ou uma troca rápida, sem luta de verdade entre os grupos.') + '</p>') : '') + '</div>';
    const armorTotal = Math.max(1, x.armor.cloth + x.armor.leather + x.armor.plate + x.armor.other);
    const armorBar = '<div class="armor-bar">' + ['cloth', 'leather', 'plate', 'other'].filter((k) => x.armor[k]).map((k) => '<span class="armor-' + k + '" style="--w:' + (x.armor[k] / armorTotal * 100).toFixed(1) + '%" title="' + ARMOR_LABEL[k] + ': ' + short(x.armor[k]) + '"></span>').join('') + '</div>'
      + '<div class="armor-legend">' + ['cloth', 'leather', 'plate'].map((k) => '<span><i class="armor-' + k + '"></i>' + ARMOR_LABEL[k] + ' <b>' + pctTxt(x.armor[k] / armorTotal) + '</b></span>').join('') + '</div>';
    const nearOf = new Map();
    for (const n of x.near) { const v = nearOf.get(n[0]) || { saved: 0, died: 0 }; n[3] ? v.died++ : v.saved++; nearOf.set(n[0], v); }
    const top = [...x.target].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([t, d]) => {
      const tg = B.targets[t] || {}, nv = nearOf.get(t);
      const card = cardBtn(richCard(tg.name || '?', L('Quem do nosso lado bateu nele, e quanto. ') + (tg.died ? L('Morreu.') : nv && nv.saved ? L('Chegou abaixo de {low} e foi curado de volta ', { low: Math.round(data.lowHp * 100) + '%' }) + plural(nv.saved, L('vez'), L('vezes')) + '.' : L('Sobreviveu.')),
        cardList(battle, L('Quem bateu'), 'ours', x.pairs.get(t) || new Map(), short), ARMOR_DOT(tg.armor) + L(' · cura recebida ') + short(x.healed.get(t) || 0)));
      return '<tr><td><span class="with-card">' + personCell(battle, tg.name || '?', h(tg.guild || '') + (tg.healer ? (' · <span class="t-good">' + L('curador') + '</span>') : '')) + card + '</span></td>'
        + '<td>' + ARMOR_DOT(tg.armor) + '</td><td class="num">' + short(d) + ' <span class="dim">' + pctTxt(d / Math.max(1, x.total)) + '</span></td>'
        + '<td class="num">' + short(x.healed.get(t) || 0) + '</td>'
        + '<td>' + (tg.died ? '<span class="t-good">' + L('morreu') + '</span>' : nv && nv.saved ? '<span class="t-warn">' + plural(nv.saved, L('quase-abate'), L('quase-abates')) + '</span>' : '<span class="dim">—</span>') + '</td></tr>';
    }).join('');
    // the group's players who hit someone (the focus is theirs)
    const hitters = x.ally && x.ally.size ? x.ally.size : members.size;
    const focus = '<div class="panel"><div class="panel-head"><h2>' + L('Foco') + tip(BRAWL_TIPS.focus) + '</h2></div>'
      + '<div class="brawl-kpis">'
      + ('<div class="kpi"><span class="kpi-label">' + L('Alvos ao mesmo tempo') + '</span><b>') + (x.focus ? x.focus.targets.toLocaleString(LOCALE, { maximumFractionDigits: 1 }) : '—') + ('</b><span class="kpi-sub">' + L('inimigos dividindo o dano, por trecho de {s} s', { s: B.sliceSeconds }))
        // the number means little without the group's size: 9 targets for 56 is a focus, for 10 a spread
        + (x.focus && x.focus.targets
          ? '<br>' + (hitters / x.focus.targets < 1.5
            // about one target each: the damage is spread, the healing wins
            ? '<span class="t-warn">' + L('quase um alvo por jogador: dano espalhado') + '</span>'
            : L('1 alvo para cada {n} do grupo que bateu', { n: Math.round(hitters / x.focus.targets) }))
          : '') + '</span></div>'
      + ('<div class="kpi"><span class="kpi-label">' + L('No alvo principal') + '</span><b>') + (x.focus ? pctTxt(x.focus.top) : '—') + ('</b><span class="kpi-sub">' + L('do dano de cada trecho no inimigo mais batido') + '</span></div>')
      + ('<div class="kpi kpi-wide"><span class="kpi-label">' + L('Dano por armadura')) + tip(BRAWL_TIPS.armor) + '</span>' + armorBar + '</div></div>'
      + ('<h3 class="brawl-sub">' + L('Alvos mais batidos')) + tip(BRAWL_TIPS.targets) + '</h3>'
      + ('<div class="table-scroll"><table class="grid-table compact"><thead><tr><th>' + L('Inimigo') + '</th><th>' + L('Armadura') + '</th><th class="num">' + L('Nosso dano') + '</th><th class="num">' + L('Cura recebida') + '</th><th>' + L('Resultado') + '</th></tr></thead><tbody>')
      + (top || ('<tr><td colspan="5" class="dim">' + L('Nenhum dano do grupo neste trecho.') + '</td></tr>')) + '</tbody></table></div></div>';
    const healers = B.targets.map((tg, t) => ({ tg, t })).filter((o) => o.tg.healer).map((o) => ({ name: o.tg.name, guild: o.tg.guild, heal: x.healerHeal.get(o.tg.name) || 0, dmg: x.target.get(o.t) || 0, died: o.tg.died }))
      .sort((a, b) => b.heal - a.heal);
    // the pressure on their healers at a glance: how many fell and how much of the group's damage went into them
    const onHealers = healers.reduce((n, o) => n + o.dmg, 0), healersDied = healers.filter((o) => o.died).length;
    const healersPanel = healers.length ? ('<div class="panel"><div class="panel-head"><h2>' + L('Curadores deles')) + tip(BRAWL_TIPS.healers) + '</h2>'
      + '<p class="hint">' + L('{n} curadores à vista · {d} morreram · {p} do dano do grupo foi neles', { n: healers.length, d: '<b class="' + (healersDied ? 't-good' : '') + '">' + healersDied + '</b>', p: '<b>' + pctTxt(onHealers / Math.max(1, x.total)) + '</b>' }) + '</p></div>'
      + ('<div class="table-scroll"><table class="grid-table compact"><thead><tr><th>' + L('Curador') + '</th><th class="num">' + L('Cura vista') + '</th><th class="num">' + L('Dano do grupo nele') + '</th><th>' + L('Resultado') + '</th></tr></thead><tbody>')
      + healers.map((o) => {
        const t = B.targets.findIndex((tg) => tg.name === o.name);
        const card = cardBtn(richCard(o.name, L('Quem do nosso lado pressionou este curador. Quanto mais dano nele, menos ele cura os outros.'),
          cardList(battle, L('Quem bateu nele'), 'ours', x.pairs.get(t) || new Map(), short), L('cura vista ') + short(o.heal)));
        return '<tr><td><span class="with-card">' + personCell(battle, o.name, h(o.guild)) + card + '</span></td><td class="num">' + short(o.heal) + '</td><td class="num">' + short(o.dmg) + '</td><td>' + (o.died ? '<span class="t-good">' + L('morreu') + '</span>' : '<span class="dim">' + L('sobreviveu') + '</span>') + '</td></tr>';
      }).join('')
      + '</tbody></table></div></div>' : '';
    const died = x.near.filter((n) => n[3]).length;
    const nearRows = x.near.slice().sort((a, b) => a[1] - b[1]).slice(0, 15).map((n) => {
      const tg = B.targets[n[0]] || {};
      return '<tr><td class="mono">' + h(timeOf(battle, n[1])) + '</td><td>' + personCell(battle, tg.name || '?', ARMOR_DOT(tg.armor)) + '</td><td class="num">' + n[2] + '%</td>'
        + '<td>' + (n[3] ? '<span class="t-good">' + L('morreu') + '</span>' : ('<span class="t-warn">' + L('curado de volta') + '</span>')) + '</td>'
        + '<td><span class="who-chips">' + chipsOf(battle, n.slice(4).map((a) => B.allies[a] || '?')) + '</span></td></tr>';
    }).join('');
    const nearPanel = ('<div class="panel"><div class="panel-head"><h2>' + L('Quase-abates')) + tip(BRAWL_TIPS.near) + '</h2><p class="hint">' + plural(x.near.length, L('inimigo levado'), L('inimigos levados')) + L(' abaixo de {low} · ', { low: Math.round(data.lowHp * 100) + '%' }) + died + L(' morreram · ') + (x.near.length - died) + (L(' curados de volta') + '</p></div>')
      + (nearRows ? ('<div class="table-scroll"><table class="grid-table compact"><thead><tr><th>' + L('Quando') + '</th><th>' + L('Inimigo') + '</th><th class="num">' + L('Menor vida') + '</th><th>' + L('Resultado') + '</th><th>' + L('Quem bateu ({s} s antes)', { s: data.whoS }) + '</th></tr></thead><tbody>') + nearRows + '</tbody></table></div>' : ('<p class="dim">' + L('Nenhum inimigo levado abaixo de {low} neste trecho.', { low: Math.round(data.lowHp * 100) + '%' }) + '</p>')) + '</div>';
    // presence is the damage dealers': healers and supports are in the group's numbers, not in this list
    const people = battle.players.filter((p) => members.has(p.name) && !fixedRole(battle, p.name)).map((p) => {
      const pr = presenceOf(battle, range, p.name), a = x.ally.get(p.name), bd = battle.breakdowns && battle.breakdowns[p.name];
      const away = bd ? (bd.away || []).reduce((n, s) => n + s[1] - s[0], 0) : null;
      // their hits were out of the recorders' view (breakdown.hitsUnseen): not judged here, listed last
      // away: the player's page rule (analysis breakdown/notes.ts tones.away); older reports without tones, the same rule
      const awayWarn = bd && bd.tones ? bd.tones.away === 'warn' : away != null && away >= data.awayNoteS && away >= ((bd.activeS || 0) + away) * data.awayNoteShare;
      // the whole fight: the player's page tone (analysis breakdown/notes.ts tones.presence); a stretch has none
      const prTone = !range && bd && bd.tones ? bd.tones.presence : null;
      return { p, pr, a, away, awayWarn, prTone, unseen: !!(bd && bd.hitsUnseen) };
    }).sort((u, v) => (u.unseen - v.unseen) || ((v.a && v.a.damage) || 0) - ((u.a && u.a.damage) || 0));
    const presRows = people.map((o) => '<tr><td><span class="with-card">' + who(o.p, 20) + cardBtn(richCard(o.p.name, L('Onde foi o dano dele nos inimigos, e quanto em cada um.'),
        cardList(battle, L('Alvos'), 'theirs', x.byAlly.get(o.p.name) || new Map(), short, 8),
        o.a && o.a.damage ? Math.round(o.a.cloth / o.a.damage * 100) + L('% em pano · ') + plural(o.a.targets.size, L('alvo'), L('alvos')) : ''), L('Ver onde foi o dano de ') + o.p.name) + '</span></td>'
      + (o.unseen
        ? '<td class="num dim has-tip" data-v="-1" colspan="2" data-tip="' + L('Usou skills de dano, mas quase nenhum acerto dele chegou à gravação: os alvos estavam longe dela. Não dá para julgar a presença dele.') + '">' + L('acertos fora da visão') + '</td>'
        : (o.pr ? '<td class="num barcell' + (o.prTone ? ' t-' + o.prTone : '') + '" data-v="' + o.pr.share + '"><span class="bar b-dealt" style="--w:' + (o.pr.share * 100).toFixed(1) + '%"></span><span class="bar-val">' + pctTxt(o.pr.share) + '</span></td>' : '<td class="num dim">—</td>')
          + '<td class="num">' + (o.pr ? short(o.pr.perMin) + '/min' : '—') + '</td>')
      + '<td class="num">' + (o.a ? o.a.targets.size : '—') + '</td>'
      + '<td class="num">' + (o.a && o.a.damage ? pctTxt(o.a.cloth / o.a.damage) : '—') + '</td>'
      + '<td class="num' + (o.awayWarn ? ' t-warn' : '') + '">' + (o.away == null ? '—' : Math.round(o.away) + ' s') + '</td></tr>').join('');
    // the colour is the player's page tone: against our damage dealers' median when the fight had one (breakdown presence)
    const presMedian = ((Object.values(battle.breakdowns || {}).find((bd) => bd.presence && bd.presence.median != null) || {}).presence || {}).median;
    const presence = ('<div class="panel"><div class="panel-head"><h2>' + L('Presença')) + tip(BRAWL_TIPS.presence) + '</h2></div>'
      + ('<div class="table-scroll"><table class="grid-table compact sticky-first"><thead><tr><th>' + L('Jogador') + '</th><th class="num has-tip" data-tip="' + L('Dos trechos de {s} s de luta em que ele estava vivo e à vista, em quantos deu dano em alguém.', { s: battle.series ? battle.series.sliceSeconds : B.sliceSeconds }) + (presMedian != null ? ' ' + L('Verde ou amarelo (luta inteira): comparado com a mediana dos aliados, sem cura e suporte ({p}).', { p: pctTxt(presMedian) }) : '') + '">' + L('Batendo') + '</th><th class="num has-tip" data-tip="' + L('Dano por minuto nos trechos de luta em que estava à vista.') + '">' + L('Dano/min') + '</th><th class="num has-tip" data-tip="' + L('Inimigos diferentes em que deu dano.') + '">' + L('Alvos') + '</th><th class="num has-tip" data-tip="' + L('Parte do dano dele que foi em inimigos de pano.') + '">' + L('Em pano') + '</th><th class="num has-tip" data-tip="' + L('Tempo vivo, à vista e a pé durante a luta (montado não conta), mas a mais de {near} s de qualquer ação própria (a luta inteira). Amarelo: {s} s ou mais e {p} do tempo na luta, como na página do jogador.', { near: data.nearS, s: data.awayNoteS, p: Math.round(data.awayNoteShare * 100) + '%' }) + '">' + L('Afastado') + '</th></tr></thead><tbody>')
      + presRows + '</tbody></table></div></div>';
    const control = B.ccTypes ? controlPanel(battle, range, x, members, titled) : '';
    return '<section class="brawl">' + head + pressure + control + focus + healersPanel + nearPanel + presence + '</section>';
  }

`
