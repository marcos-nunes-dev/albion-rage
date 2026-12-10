// Part of the report's browser script (client.ts): it runs inside the same scope, so it uses the page's
// helpers (L, h, img, spell, short…) and adds its own. Plain JavaScript in a string: no backticks.

/** The player's page: every skill used (weapon, situational, the rest), with what it did and how long it sat ready. */
export const PLAYER_SKILLS_JS = String.raw`
  const pbSkillsSection = {
    id: 'skills',
    render(ctx) {
      const { b, brawl, A, t, fmtPct, cmp } = ctx;
      const judged = (x) => !x.situational && (brawl || !x.held) && (ptRole(b.role) === 'Cura' ? x.healing > x.damage && x.healing > 0 : ptRole(b.role) === 'Dano' ? x.damage >= x.healing && x.damage > 0 : false);
      // what a skill (or the basic attack) did: the output, its share of the player's, and how it landed
      const effectOf = (x) => {
        const share = (v, of) => (of ? ' <span class="dim" title="' + L('do total dele') + '">' + (v / of < 0.005 ? '&lt;1%' : fmtPct(v / of)) + '</span>' : '');
        const main = [x.damage ? '<span class="t-help">' + short(x.damage) + (L(' dano') + '</span>') + share(x.damage, t.damage) : '',
          x.healing ? '<span class="t-good">' + short(x.healing) + (L(' cura') + '</span>') + share(x.healing, t.healing) : '',
          x.ccS ? dec1(x.ccS) + ' s CC' : ''].filter(Boolean).join(' · ');
        if (!main) return '<span class="dim">—</span>';
        const over = x.healing + (x.overheal || 0) ? Math.round((x.overheal || 0) / (x.healing + x.overheal) * 100) : 0;
        const detail = [x.hits ? plural(x.hits, L('acerto'), L('acertos')) : '', x.targets ? plural(x.targets, L('alvo'), L('alvos')) : '',
          x.maxHit ? L('maior ') + short(x.maxHit) : '', over ? over + '% overheal' : ''].filter(Boolean).join(' · ');
        return main + (detail ? '<span class="sub">' + detail + '</span>' : '');
      };
      const row = (x) => {
        const effect = effectOf(x);
        const rate = x.key === 'C' || x.key === '2' ? '<span class="dim">—</span>'
          : x.perMin.toLocaleString(LOCALE) + (x.peers ? ('<span class="sub" title="' + L('mediana de quem usou a mesma arma nesta luta') + '">' + L('mesma arma ')) + x.peers.median.toLocaleString(LOCALE) + '</span>' : '');
        const idle = x.held && !brawl ? ('<span class="pb-tag" title="' + L('skill de drop: guardar para o call é o certo; julgada pelos drops') + '">' + L('guardada p/ drop') + '</span>')
          : judged(x) ? (x.idleS ? '<b class="t-warn">' + secs(x.idleS) + '</b>' : '<span class="t-good">0 s</span>')
            + '<span class="sub">' + (b.activeS ? fmtPct(x.idleS / b.activeS) + L(' da luta') : '') + (A && A.idleShare && A.idleShare[x.key] != null && !x.held ? ' · ' + cmp(x.idleS / Math.max(1, b.activeS), A.idleShare[x.key], fmtPct, -1, true) : '') + '</span>'
          : '<span class="dim" title="' + (x.situational ? L('situacional: usada quando a situação pede') : L('utilidade / engage: importa o momento, não o ritmo')) + '">—</span>';
        return '<tr><td><span class="pb-key">' + h(x.key) + '</span></td>'
          + '<td><span class="who">' + (x.spell ? img('spell', x.spell, 24) : '') + '<span><b>' + h(x.spell ? spell(x.spell) : '—') + '</b><span class="sub">' + h(SLOT_NAMES[x.key] || x.key) + (x.key === 'C' ? L(' · passiva') : '') + (x.recastS ? L(' · recarga ') + x.recastS + ' s' : '') + '</span></span></span></td>'
          + '<td class="num">' + x.uses.length + '</td><td class="num">' + rate + '</td><td class="num">' + idle + '</td><td>' + effect + '</td></tr>';
      };
      const weapon = b.slots.filter((x) => !x.situational), situational = b.slots.filter((x) => x.situational);
      const sub = (label, list, r) => (list.length ? '<tr class="pb-sub"><th colspan="6">' + label + '</th></tr>' + list.map(r || row).join('') : '');
      // the basic attack and what came from no slot (weapon passives, item procs): no key, no cooldown
      const aa = b.autoAttack, other = b.other;
      const extraRow = (x) => '<tr><td><span class="pb-key">' + x.key + '</span></td><td><span class="who"><span><b>' + x.name + '</b><span class="sub">' + x.note + '</span></span></span></td>'
        + '<td class="num">' + (x.hits ? x.hits.toLocaleString(LOCALE) + '<span class="sub">' + L('acertos') + '</span>' : '<span class="dim">—</span>') + '</td>'
        + '<td class="num">' + (x.perMin ? x.perMin.toLocaleString(LOCALE) : '<span class="dim">—</span>') + '</td>'
        + '<td class="num"><span class="dim">—</span></td><td>' + effectOf(Object.assign({}, x, { hits: 0 })) + '</td></tr>';
      const extras = [aa && aa.hits ? Object.assign({ key: 'AA', name: L('Ataque básico'), note: L('auto ataque') }, aa) : null,
        other && (other.damage || other.healing) ? Object.assign({ key: '+', name: L('Outros'), note: L('passivas, procs e skills trocadas') }, other) : null].filter(Boolean);
      return pbSection('skills', 'Skills', L('Cada skill que ele usou na luta. Arma: as do Q, W, E e passiva. Situacionais: armadura, capacete, bota, poção e comida, que se usam quando a situação pede e por isso não contam como paradas. Sem skill: o ataque básico e o que não veio das skills de agora (passivas, procs de itens, skills de um loadout trocado antes).'),
        ('<div class="table-scroll"><table class="grid-table compact pb-table"><thead><tr><th>' + L('Tecla') + '</th><th>' + L('Skill') + '</th><th class="num">' + L('Usos') + '</th>')
        + ('<th class="num has-tip" data-tip="' + L('Usos por minuto de luta efetiva. Embaixo, a mediana de quem usou a mesma arma nesta luta.') + '">' + L('Por min') + '</th>')
        + ('<th class="num has-tip" data-tip="' + L('Tempo com a skill pronta e sem uso, só durante a luta efetiva e só quando havia o que fazer com ela: para quem cura, aliados apanhando forte; para quem dá dano, em contato com o inimigo (bateu ou apanhou nos últimos 3 s). Só contam trechos de 8 s ou mais. Não contam: sob CC inimigo, fora da visão dos gravadores, morto, e a skill de drop, que é para guardar para o call. Tanques e suportes não são julgados aqui.') + '">' + L('Pronta e parada') + '</th>')
        + ('<th class="has-tip" data-tip="' + L('Dano, cura e segundos de CC (nominais) que a skill fez na luta, e a parte do dano ou da cura total dele. Embaixo: acertos, alvos diferentes, o maior acerto e o overheal.') + '">' + L('O que fez') + '</th></tr></thead><tbody>')
        + sub(L('Arma'), weapon) + sub(L('Situacionais · usadas quando a situação pede'), situational) + sub(L('Sem skill'), extras, extraRow) + '</tbody></table></div>');
    },
  };
`
