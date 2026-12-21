// Part of the report's browser script (client.ts): the Configuração tab, the mixed fight alert, the mode bar and the dropdowns.
// It runs in the script's one scope, after the parts before it (client.ts lists the order). Plain JavaScript
// in a string: no backticks.

export const CONFIG_JS = String.raw`
  // a big fight reads each weapon group as one: say so where the player's own numbers would read otherwise
  function groupWhy(battle, p, style) {
    const groups = battle.style && battle.style.groups;
    const w = (p.weapon || '').replace(/ \d\.\d$/, '');
    if (!groups || !groups[w]) return '';
    // read against the group (its own drops outweighed it): say that instead
    return ' · ' + (groups[w] === style ? L('lido pelo grupo {w}', { w: h(w) }) : L('pelos próprios drops (o grupo {w} jogou diferente)', { w: h(w) }));
  }

  // the setup of a mixed fight: who played which style, in which group (by guild, or player by player)
  function configView(battle) {
    if (!battle.style) return '';
    const s = settingsOf(battle);
    const ours = battle.players.filter((p) => p.friendly);
    const byGuild = new Map();
    for (const p of ours) byGuild.set(p.guild || L('Sem guilda'), (byGuild.get(p.guild || L('Sem guilda')) || []).concat([p]));
    const opt = (v, cur, label) => '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + label + '</option>';
    const groups = [...new Set(ours.map((p) => groupOf(battle, p)))];
    const rows = [...byGuild].sort((a, b) => b[1].length - a[1].length).map((entry) => {
      const g = entry[0], list = entry[1];
      const lenses = new Set(list.filter((p) => !fixedRole(battle, p.name)).map((p) => lensOf(battle, p.name)));
      const gs = lenses.size === 1 ? [...lenses][0] : '';
      const head = '<tr class="cfg-guild"><th scope="row">' + h(g) + ' <span class="dim">' + list.length + '</span></th>'
        + '<td>' + (lenses.size ? '<select data-cfg-guild="' + h(g) + '" aria-label="' + L('Estilo de toda a guilda {guild}', { guild: h(g) }) + '">' + (gs ? '' : opt('', '', L('Vários'))) + opt('count', gs, L('Com contagem')) + opt('brawl', gs, 'Brawl') + '</select>' : '') + '</td>'
        + '<td><input data-cfg-guild-group="' + h(g) + '" list="cfg-groups-' + battle.id + '" placeholder="' + L('Grupo de toda a guilda') + '" aria-label="' + L('Grupo de toda a guilda {guild}', { guild: h(g) }) + '"></td><td></td></tr>';
      const body = list.map((p) => {
        const st = battle.style.players[p.name], own = s.players[p.name] || {};
        return '<tr data-cfg-player="' + h(p.key) + '"><td>' + who(p, 20) + '</td>'
          + '<td>' + (fixedRole(battle, p.name) ? '<span class="dim">' + STYLE_LABEL[baseStyle(battle, p.name)] + (L(' (nas duas leituras)') + '</span>')
            : '<select data-cfg-style="' + h(p.name) + '" aria-label="' + L('Estilo de {name}', { name: h(p.name) }) + '">' + opt('count', lensOf(battle, p.name), L('Com contagem')) + opt('brawl', lensOf(battle, p.name), 'Brawl') + '</select>') + '</td>'
          + '<td><input data-cfg-group="' + h(p.name) + '" list="cfg-groups-' + battle.id + '" value="' + h(own.group || '') + '" placeholder="' + h(p.guild || L('Sem guilda')) + '" aria-label="' + L('Grupo de {name}', { name: h(p.name) }) + '"></td>'
          + '<td class="dim small">' + (st && !fixedRole(battle, p.name) ? STYLE_LABEL[st.style] + (st.synced ? ' · ' + plural(st.synced, L('drop junto'), L('drops juntos')) : '') + ' · ' + Math.round(st.inDrops * 100) + L('% do dano em drops') + groupWhy(battle, p, st.style) : '') + '</td></tr>';
      }).join('');
      return head + body;
    }).join('');
    return ('<div class="panel config-panel"><div class="panel-head"><h2>' + L('Quem jogava em cada estilo')) + tip(L('Numa luta mista, cada grupo é lido pela sua lente: quem jogava com contagem pelos drops, quem brawlava pela pressão, pelo foco e pela presença. Vem preenchido pelo que a análise deduziu; mude a guilda inteira ou jogador a jogador, e dê nome aos grupos (front A, bomb…) para ver cada um na aba Brawl. Fica salvo neste navegador; o link leva a configuração para quem você mandar.')) + '</h2>'
      + ('<div class="cfg-actions"><button type="button" class="chip-btn" data-cfg-reset>' + L('Voltar ao detectado') + '</button><button type="button" class="chip-btn" data-cfg-link>' + L('Copiar link com esta configuração') + '</button></div></div>')
      + '<datalist id="cfg-groups-' + battle.id + '">' + groups.map((g) => '<option value="' + h(g) + '">').join('') + '</datalist>'
      + ('<div class="table-scroll tall"><table class="grid-table compact config-table sticky-first"><thead><tr><th>' + L('Jogador') + '</th><th>' + L('Estilo') + '</th><th>' + L('Grupo') + '</th><th>' + L('O que a análise viu') + '</th></tr></thead><tbody>') + rows + '</tbody></table></div></div>';
  }

  // A mixed fight needs its setup checked before the numbers mean anything: the big notice at the top
  // says which guilds played which way, why the setup matters, and opens it.
  function mixedAlert(battle) {
    const s = settingsOf(battle);
    // the guilds the analysis could read on their own (enough damage seen), and the ones it could not
    // a big fight is read by weapon group (a perma group inside a brawl guild), else by guild
    const byWeapon = !!battle.style.groups;
    let read = battle.style.groups || battle.style.guilds;
    if (!read) {
      // a report from before the per-guild reading: each guild by most of its players
      const tally = {};
      for (const p of battle.players) {
        if (!p.friendly || fixedRole(battle, p.name)) continue;
        const g = p.guild || '', v = tally[g] || (tally[g] = { count: 0, brawl: 0 });
        v[baseStyle(battle, p.name) === 'count' ? 'count' : 'brawl']++;
      }
      read = {};
      for (const g of Object.keys(tally)) read[g] = tally[g].count > tally[g].brawl ? 'count' : 'brawl';
    }
    const named = (style) => Object.keys(read).filter((g) => read[g] === style).map((g) => '<b>' + h(g || L('sem guilda')) + '</b>');
    const counted = named('count'), unread = named(null);
    // a big fight's weapon groups: the brawl ones are most of the zerg, a handful named is enough
    const allBrawl = named('brawl');
    // cut only when it saves two names or more: "and 1 more weapon" takes the room of the name itself
    const brawled = byWeapon && allBrawl.length > 5 ? allBrawl.slice(0, 4).concat([L('mais {n} armas', { n: allBrawl.length - 4 })]) : allBrawl;
    const changed = Object.keys(s.players).length;
    if (s.checked) {
      return ('<div class="mx-slim"><span class="mx-icon" aria-hidden="true">!</span><span><b>' + L('Luta mista') + '</b>' + L(' · configuração conferida')) + (changed ? ' (' + plural(changed, L('jogador ajustado'), L('jogadores ajustados')) + ')' : '') + '</span>'
        + ('<button type="button" class="chip-btn" data-mx-open>' + L('Rever a Configuração') + '</button></div>');
    }
    return ('<div class="mx-box"><div class="mx-head"><span class="mx-icon" aria-hidden="true">!</span><div><h2>' + L('Luta mista: confira a Configuração antes de ler os números') + '</h2>')
      + ('<p>' + L('Os grupos do nosso lado jogaram de jeitos diferentes')) + (counted.length || brawled.length ? ': ' + [counted.length ? counted.join(', ') + L(' com contagem (dropando no call)') : '', brawled.length ? brawled.join(', ') + L(' sem contagem (brawl)') : ''].filter(Boolean).join('; ') : '') + L('. Cada grupo precisa ser lido pela sua lente, e é a aba Configuração que diz qual é a de cada um.')
      + (unread.length ? ' ' + unread.join(', ') + (unread.length === 1 ? L(' foi pouco vista') : L(' foram pouco vistas')) + L(' para a análise ler sozinha: confira essas com atenção.') : '') + '</p></div></div>'
      + ('<div class="mx-why"><div><b>' + L('Por que configurar') + '</b><ul>')
      + ('<li>' + L('Quem brawlava e ficar marcado como "com contagem" é cobrado pelos drops que nunca fez: aparece como "não usou" e derruba a nota dos drops.') + '</li>')
      + ('<li>' + L('Quem dropava e ficar como brawl some das tabelas de drop, e o dano dele entra no foco e na presença do brawl.') + '</li>')
      + ('<li>' + (byWeapon
        ? L('Luta grande: a análise separou por arma, pelo grupo que soltou junto (mesmo ponto, mesmo segundo). Quem jogava diferente do grupo da própria arma só fica certo se você marcar.')
        : L('A análise separa por guilda. Um bomb squad dentro de uma guilda de brawl, ou um front com gente de várias guildas, só fica certo se você marcar os jogadores e os grupos.')) + '</li>')
      + ('</ul></div><div><b>' + L('O que fazer') + '</b><ol>')
      + ('<li>' + (byWeapon ? L('Abra a Configuração e confira quem ficou com contagem e quem ficou no brawl.') : L('Abra a Configuração e confira o estilo de cada guilda.')) + '</li>')
      + ('<li>' + (byWeapon ? L('Mude, jogador a jogador, quem jogava diferente do grupo da própria arma.') : L('Mude, jogador a jogador, quem jogava diferente da própria guilda.')) + '</li>')
      + ('<li>' + L('Dê nome aos grupos (front A, bomb…): a aba Brawl mostra cada um separado.') + '</li>')
      + ('<li>' + L('Copie o link com a configuração e mande para a guilda: quem abrir vê a luta já configurada.') + '</li>')
      + '</ol></div></div>'
      + ('<div class="mx-actions"><button type="button" class="btn-cfg" data-mx-open>' + L('Abrir a Configuração') + '</button><button type="button" class="chip-btn" data-mx-done>' + L('Já conferi') + '</button>')
      + (changed ? ('<span class="dim small">' + L('você já ajustou ')) + plural(changed, L('jogador'), L('jogadores')) + '</span>' : '') + '</div></div>';
  }

  // the switch above the tabs
  function modeBar(battle) {
    const st = battle.style, mode = modeOf(battle);
    const why = (st.weak ? L('Dedução fraca (') : L('Detectado: ') + MODE_LABEL[st.detected] + ' (') + st.reasons.join('; ') + '). ';
    return ('<span class="mode-label">' + L('Estilo da luta')) + tip(why + L('Com contagem: julga cada drop nosso e cada defesa. Sem contagem: julga o brawl (dano contra a cura deles, foco, presença) e as defesas. Misto: as duas, com a aba Configuração para dizer quem jogava em cada estilo. Trocar aqui só muda o que você vê.')) + '</span>'
      + ('<div class="mode-seg" role="group" aria-label="' + L('Estilo da luta') + '">') + ['count', 'brawl', 'mixed'].map((m) => '<button type="button" class="chip-btn" data-mode="' + m + '" aria-pressed="' + (m === mode) + '">' + MODE_LABEL[m] + (m === st.detected && !st.weak ? ' <span class="mode-detected" title="' + (st.close ? L('detectado, no limite') : L('detectado')) + '">' + (st.close ? L('detectado, no limite') : L('detectado')) + '</span>' : '') + '</button>').join('') + '</div>';
  }
  function applyMode(section, switched) {
    const battle = data.battles[Number(section.dataset.battle)];
    if (!battle || !battle.style) return;
    if (switched) {
      // the fight chart marks the phases of the mode: drawn again, from the whole fight
      for (const entry of [...fixed]) if (section.contains(entry[0])) { entry[1].dispose(); fixed.delete(entry[0]); }
      ranges.delete(battle.id);
      scheduleRender();
    }
    const mode = modeOf(battle);
    section.dataset.fightMode = mode;
    const bar = section.querySelector('[data-mode-bar]');
    if (bar) { bar.hidden = false; bar.innerHTML = modeBar(battle); }
    const alert = section.querySelector('[data-mixed-alert]');
    if (alert) { alert.hidden = false; alert.innerHTML = mixedAlert(battle); }
    for (const t of section.querySelectorAll('[data-mode-tab]')) t.hidden = !t.dataset.modeTab.split(' ').includes(mode);
    // a tab named otherwise without a count (tabs.ts brawlLabel)
    for (const label of section.querySelectorAll('[data-brawl-label]')) label.textContent = mode === 'brawl' ? label.dataset.brawlLabel : label.dataset.label;
    // without a count there were no drops of ours to judge: only their engages stay
    for (const d of section.querySelectorAll('details.phase')) d.classList.toggle('mode-hidden', mode === 'brawl' && (d.dataset.kind === 'attack' || d.dataset.kind === 'counter'));
    // a trade keeps their engage's side; our drop's verdicts in it leave too (no drop is judged without a count)
    for (const t of section.querySelectorAll('details.phase[data-kind="trade"] .attack-tables')) t.classList.toggle('mode-hidden', mode === 'brawl');
    for (const c of section.querySelectorAll('.phase-filters [data-kinds="attack counter trade"]')) {
      c.hidden = mode === 'brawl';
      if (c.hidden && c.getAttribute('aria-pressed') === 'true') {
        const all = c.parentElement.querySelector('[data-kinds=""]');
        if (all) all.click();
      }
    }
    // mixed: who brawled leaves the drop tables (they were never in the count)
    const brawlers = new Set(battle.players.filter((p) => p.friendly && lensOf(battle, p.name) === 'brawl').map((p) => p.key));
    for (const tr of section.querySelectorAll('.attack-tables tr[data-player]')) tr.classList.toggle('mode-hidden', mode === 'mixed' && brawlers.has(tr.dataset.player));
    // with a count the events open on the falls outside every phase, when there are any (the phases tell the
    // rest); without one, on all
    const evGroup = section.querySelector('.ev-filters');
    const outside = section.querySelectorAll('details.kind-single[data-ctx="out"]').length;
    if (evGroup && !evGroup.dataset.touched) filterEvents(evGroup, mode === 'count' && outside ? 'out' : '');
    const current = section.querySelector('.tab[aria-selected="true"]');
    if (current && current.hidden) showTab(document.getElementById(section.querySelector('.tab').getAttribute('aria-controls')));
    applyRange(section, ranges.get(battle.id) || null);
  }
  // the matchup's dropdowns: open one (closing the other), pick, close on a click outside or Esc
  const closeDropdowns = (except) => {
    for (const dd of document.querySelectorAll('.dd.open')) {
      if (dd === except) continue;
      dd.classList.remove('open');
      dd.querySelector('.dd-btn').setAttribute('aria-expanded', 'false');
      dd.querySelector('.dd-menu').hidden = true;
    }
  };
  document.addEventListener('click', (e) => {
    const t = e.target.closest ? e.target : null;
    const toggle = t && t.closest('.dd-btn');
    if (toggle) {
      const dd = toggle.closest('.dd');
      closeDropdowns(dd);
      const open = !dd.classList.contains('open');
      dd.classList.toggle('open', open);
      toggle.setAttribute('aria-expanded', String(open));
      dd.querySelector('.dd-menu').hidden = !open;
      if (open) (dd.querySelector('.dd-item[aria-selected="true"]') || dd.querySelector('.dd-item')).focus();
      return;
    }
    const choice = t && t.closest('.dd-item');
    if (!choice) return closeDropdowns(null);
    const at = choice.closest('section.battle');
    const battle = at && data.battles[Number(at.dataset.battle)];
    if (!battle) return;
    focusPick.set(battle.id, Object.assign({}, pickOf(battle), { [choice.dataset.pickSide]: choice.dataset.pickValue }));
    const range = ranges.get(battle.id) || null;
    for (const el of at.querySelectorAll('[data-view="versus"]')) drawView(el, battle, range, playersIn(battle, range));
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.querySelector('.dd.open')) {
      const btn = document.querySelector('.dd.open .dd-btn');
      closeDropdowns(null);
      if (btn) btn.focus();
    }
  });
  document.addEventListener('click', (e) => {
    const btn = e.target.closest && e.target.closest('[data-mode], [data-cfg-reset], [data-cfg-link], [data-mx-open], [data-mx-done]');
    const section = btn && btn.closest('section.battle');
    if (!section) return;
    const battle = data.battles[Number(section.dataset.battle)];
    if (!battle || !battle.style) return;
    const s = settingsOf(battle);
    if (btn.hasAttribute('data-mx-open')) {
      // the setup lives in the mixed reading
      if (modeOf(battle) !== 'mixed') { s.mode = 'mixed'; saveSettings(battle); applyMode(section, true); }
      const tab = section.querySelector('.tab[aria-controls$="-config"]');
      if (tab) { showTab(document.getElementById(tab.getAttribute('aria-controls'))); tab.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
      return;
    }
    if (btn.hasAttribute('data-mx-done')) { s.checked = true; saveSettings(battle); applyMode(section); return; }
    if (btn.dataset.mode) {
      if (s.mode === btn.dataset.mode || (!s.mode && battle.style.detected === btn.dataset.mode)) return;
      s.mode = btn.dataset.mode;
      saveSettings(battle);
      return applyMode(section, true);
    }
    else if (btn.hasAttribute('data-cfg-reset')) s.players = {};
    else {
      const url = new URL(location.href);
      url.searchParams.set('modo', MODE_PARAM[modeOf(battle)]);
      url.searchParams.set('cfg' + battle.id, JSON.stringify(s.players));
      const done = () => { btn.textContent = L('Link copiado'); setTimeout(() => { btn.textContent = L('Copiar link com esta configuração'); }, 1800); };
      if (navigator.clipboard) navigator.clipboard.writeText(url.toString()).then(done, () => {});
      return;
    }
    saveSettings(battle);
    applyMode(section);
  });
  document.addEventListener('change', (e) => {
    const el = e.target;
    const section = el.closest && el.closest('section.battle');
    if (!section || !el.closest('.config-panel')) return;
    const battle = data.battles[Number(section.dataset.battle)];
    if (!battle || !battle.style) return;
    const s = settingsOf(battle);
    const set = (name, key, value) => {
      const o = Object.assign({}, s.players[name]);
      if (value) o[key] = value; else delete o[key];
      if (Object.keys(o).length) s.players[name] = o; else delete s.players[name];
    };
    const guildOf = (p) => p.guild || L('Sem guilda');
    if (el.hasAttribute('data-cfg-guild-group')) { for (const p of battle.players) if (p.friendly && guildOf(p) === el.dataset.cfgGuildGroup) set(p.name, 'group', el.value.trim()); }
    else if (el.hasAttribute('data-cfg-guild')) { if (el.value) for (const p of battle.players) if (p.friendly && guildOf(p) === el.dataset.cfgGuild && !fixedRole(battle, p.name)) set(p.name, 'style', el.value); }
    else if (el.hasAttribute('data-cfg-style')) set(el.dataset.cfgStyle, 'style', el.value);
    else if (el.hasAttribute('data-cfg-group')) set(el.dataset.cfgGroup, 'group', el.value.trim());
    else return;
    saveSettings(battle);
    // a name typed in a box: the table stays as it is (focus, scroll); the rest follows the new groups
    keepSetup = el.tagName === 'INPUT';
    applyMode(section);
    keepSetup = false;
  });

`
