// Part of the report's browser script (client.ts): it runs inside the same scope, so it uses the page's
// helpers (L, h, img, spell, short…) and adds its own. Plain JavaScript in a string: no backticks.

/**
 * The player's page: every skill used (weapon, situational, the rest), one line each: uses, rhythm against the
 * same weapon, time ready and idle, and what it did (damage, healing, CC; how it landed in the cell's tooltip).
 * Columns nobody filled (no healing at all) stay out.
 */
export const PLAYER_SKILLS_JS = String.raw`
  const pbSkillsSection = {
    id: 'skills',
    render(ctx) {
      const { b, brawl, A, t, fmtPct, cmp } = ctx;
      const judged = (x) => !x.situational && (brawl || !x.held) && (ptRole(b.role) === 'Cura' ? x.healing > x.damage && x.healing > 0 : ptRole(b.role) === 'Dano' ? x.damage >= x.healing && x.damage > 0 : false);
      const dash = '<span class="dim">—</span>';
      // the basic attack and what came from no slot (weapon passives, item procs): no key, no cooldown
      const aa = b.autoAttack, other = b.other;
      const extras = [aa && aa.hits ? Object.assign({ key: 'AA', name: L('Ataque básico'), note: L('auto ataque'), extra: true }, aa) : null,
        other && (other.damage || other.healing) ? Object.assign({ key: '+', name: L('Outros'), note: L('passivas, procs e skills trocadas'), extra: true }, other) : null].filter(Boolean);
      const all = b.slots.concat(extras);
      const cols = { heal: all.some((x) => x.healing > 0), cc: all.some((x) => x.ccS > 0) };
      // an output with its share of the player's, and how it landed in the tooltip
      const share = (v, of) => (of ? ' <span class="dim small">' + (v / of < 0.005 ? '&lt;1%' : fmtPct(v / of)) + '</span>' : '');
      const landed = (x, over) => [x.hits ? plural(x.hits, L('acerto'), L('acertos')) : '', x.targets ? plural(x.targets, L('alvo'), L('alvos')) : '',
        x.maxHit ? L('maior ') + short(x.maxHit) : '', over ? over + '% overheal' : ''].filter(Boolean).join(' · ');
      const out = (v, of, cls, tipText) => (v ? '<td class="num"' + (tipText ? ' data-tip="' + h(tipText) + '"' : '') + '><span class="' + cls + '">' + short(v) + '</span>' + share(v, of) + '</td>' : '<td class="num">' + dash + '</td>');
      const row = (x) => {
        const over = Math.round((overhealShare(x.healing, x.overheal) || 0) * 100);
        const about = x.extra ? x.note : (SLOT_NAMES[x.key] || x.key) + (x.key === 'C' ? L(' · passiva') : '') + (x.recastS ? L(' · recarga ') + x.recastS + ' s' : '');
        const skill = '<td><span class="pb-skill" data-tip="' + h(about) + '"><span class="pb-key">' + h(x.key) + '</span>' + (x.spell ? img('spell', x.spell, 20) : '')
          + '<span class="pb-skill-name">' + h(x.extra ? x.name : x.spell ? spell(x.spell) : '—') + '</span></span></td>';
        const rate = x.extra ? (x.perMin ? x.perMin.toLocaleString(LOCALE) : dash)
          : x.key === 'C' || x.key === '2' ? dash
            : x.perMin.toLocaleString(LOCALE) + (x.peers && x.peers.n >= PB_RULES.peersMin ? ' <span class="dim small" title="' + L('mediana de quem usou a mesma arma nesta luta') + '">· ' + L('mesma arma {v}', { v: x.peers.median.toLocaleString(LOCALE) }) + '</span>' : '');
        const idle = x.extra ? dash
          : x.held && !brawl ? '<span class="pb-tag" title="' + L('skill de drop: guardar para o call é o certo; julgada pelos drops') + '">' + L('guardada p/ drop') + '</span>'
            : judged(x) ? (x.idleS ? '<b class="t-warn">' + secs(x.idleS) + '</b>' : '<span class="t-good">0 s</span>')
              + (A && A.idleShare && A.idleShare[x.key] != null && !x.held ? ' ' + cmp(x.idleS / Math.max(1, b.activeS), A.idleShare[x.key], fmtPct, -1, true, true, 'role') : '')
            : '<span class="dim" title="' + (x.situational ? L('situacional: usada quando a situação pede') : L('utilidade / engage: importa o momento, não o ritmo')) + '">—</span>';
        const how = landed(x, over);
        return '<tr>' + skill + '<td class="num">' + (x.extra ? (x.hits || 0).toLocaleString(LOCALE) : x.uses.length) + '</td><td class="num">' + rate + '</td><td class="num">' + idle + '</td>'
          + out(x.damage, t.damage, 't-help', x.healing > x.damage ? '' : how) + (cols.heal ? out(x.healing, t.healing, 't-good', x.healing > x.damage ? how : '') : '')
          + (cols.cc ? '<td class="num">' + (x.ccS ? dec1(x.ccS) + ' s' : dash) + '</td>' : '') + '</tr>';
      };
      const width = 5 + (cols.heal ? 1 : 0) + (cols.cc ? 1 : 0);
      const group = (label, list) => (list.length ? '<tr class="pb-sub"><th colspan="' + width + '">' + label + '</th></tr>' + list.map(row).join('') : '');
      const th = (label, tipText, cls) => '<th class="' + (cls || 'num') + (tipText ? ' has-tip" data-tip="' + h(tipText) : '') + '">' + label + '</th>';
      return pbSection('skills', 'Skills', L('Cada skill que ele usou na luta. Arma: as do Q, W, E e passiva. Situacionais: armadura, capacete, bota, poção e comida, que se usam quando a situação pede e por isso não contam como paradas. Sem skill: o ataque básico e o que não veio das skills de agora (passivas, procs de itens, skills de um loadout trocado antes).'),
        '<div class="table-scroll"><table class="grid-table pb-table"><thead><tr>' + th(L('Skill'), '', 'pb-th-skill')
        + th(L('Usos')) + th(L('Por min'), L('Usos por minuto de luta efetiva. Ao lado, a mediana de quem usou a mesma arma nesta luta.'))
        + th(L('Pronta e parada'), L('Tempo com a skill pronta e sem uso, só durante a luta efetiva e só quando havia o que fazer com ela: para quem cura, aliados apanhando forte; para quem dá dano, em contato com o inimigo (bateu ou apanhou nos últimos 3 s). Só contam trechos de 8 s ou mais. Não contam: sob CC inimigo, montado ou na montaria de batalha, fora da visão dos gravadores, morto, e a skill de drop, que é para guardar para o call. Tanques e suportes não são julgados aqui.'))
        + th(L('Dano'), L('Dano em jogadores inimigos e a parte do total dele. Passe o mouse para ver acertos, alvos e o maior acerto.'))
        + (cols.heal ? th(L('Cura'), L('Cura efetiva e a parte do total dele. Passe o mouse para ver acertos, alvos e o overheal.')) : '')
        + (cols.cc ? th('CC', L('Segundos de CC (nominais) que a skill aplicou nos inimigos.')) : '')
        + '</tr></thead><tbody>'
        + group(L('Arma'), b.slots.filter((x) => !x.situational)) + group(L('Situacionais'), b.slots.filter((x) => x.situational)) + group(L('Sem skill'), extras)
        + '</tbody></table></div>');
    },
  };
`
