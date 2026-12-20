// Part of the report's browser script (client.ts): each guild in detail: every build seen and the gear changed.
// It runs in the script's one scope, after the parts before it (client.ts lists the order). Plain JavaScript
// in a string: no backticks.

export const COMPS_JS = String.raw`
  // the role a weapon usually plays in a ZvZ: a hint for reading comps, not what the player did
  // the role a weapon usually plays in a ZvZ comes with each player (analysis/weapon-roles.ts)
  // weapon roles are compared in Portuguese (the data may come translated) and shown through L
  // a weapon nobody saw has no role (analysis weapon-roles.ts UNSEEN_WEAPON): out of every average and duel
  const UNSEEN_WEAPON = data.unseenWeapon;
  // a battle mount's rider (analysis weapon-roles.ts BATTLE_MOUNT): its own group, out of the weapon roles' duel too
  const BATTLE_MOUNT = data.battleMountRole || 'Montaria de batalha';
  const ROLE_PT = { [L('Tanque / engage')]: 'Tanque / engage', [L('Suporte')]: 'Suporte', [L('Cura')]: 'Cura', [L('Dano')]: 'Dano', [L('Arma não vista')]: UNSEEN_WEAPON, [L('Montaria de batalha')]: BATTLE_MOUNT };
  const ptRole = (v) => ROLE_PT[v] || v;
  const ROLES = data.weaponRoles.map(ptRole);
  const roleOf = (p) => (ptRole(p.weaponRole) === BATTLE_MOUNT ? BATTLE_MOUNT : p.weaponId ? ptRole(p.weaponRole || 'Dano') : UNSEEN_WEAPON);
  // what a battle mount did: each of its spells with its count, most used first (analysis world.ts battleMountWork)
  const mountWork = (bm) => bm.uses.map((u) => spell(u.spell) + ' ' + u.count + '×' + (u.mount ? ' (' + itemName(u.mount) + ')' : '')).join(' · ');
  // --- Comps: each guild in detail, every build seen (weapon to food, the skills picked) and the gear
  // changed in the map (before, during or after the fight)
  const BUILD_SLOTS = ['main', 'off', 'head', 'chest', 'shoes', 'cape'];
  const SLOT_LABEL = { main: L('Arma'), off: L('Mão secundária'), head: L('Capacete'), chest: L('Peitoral'), shoes: L('Botas'), cape: L('Capa'), bag: L('Bolsa'), mount: L('Montaria'), potion: L('Poção'), food: L('Comida') };
  const SKILL_KEYS = ['Q', 'W', 'E', 'R', 'D', 'F'];
  const ROLE_CLASS = { 'Tanque / engage': 'tank', 'Suporte': 'support', 'Cura': 'heal', 'Dano': 'dps', [BATTLE_MOUNT]: 'mount', [UNSEEN_WEAPON]: 'unseen' };
  const itemName = (id) => (id && data.itemNames && data.itemNames[id]) || id || '';
  const itemIcon = (id, size, slot) => id
    ? '<span class="bd-item" data-tip="' + h((slot ? SLOT_LABEL[slot] + ': ' : '') + itemName(id)) + '">' + img('item', id, size) + '</span>'
    : '<span class="bd-item bd-empty" style="--s:' + size + 'px" data-tip="' + h(slot ? SLOT_LABEL[slot] + ': ' + L('vazio') : '') + '"></span>';
  // a swap's moment against the fight: before it, in it, or after it
  const swapWhen = (battle, sec) => {
    const f = battle.fight || [];
    if (!f.length) return '';
    if (sec < f[0][0]) return L('antes da luta');
    if (sec > f[f.length - 1][1]) return L('depois da luta');
    return L('durante a luta');
  };
  const swapLine = (battle, x) => {
    const sec = x.offsetMs / 1000;
    const at = Math.floor(sec / 60) + ':' + String(Math.round(sec % 60)).padStart(2, '0');
    return at + ' · ' + swapWhen(battle, sec) + ' · ' + SLOT_LABEL[x.slot] + ': ' + (x.from ? itemName(x.from) : L('vazio')) + ' → ' + (x.to ? itemName(x.to) : L('vazio'));
  };
  function buildRow(battle, p) {
    const b = p.build || {};
    const seen = BUILD_SLOTS.some((k) => b[k]);
    const loadout = ((battle.gear || {})[p.name] || {}).loadout || {};
    const role = roleOf(p);
    const attrs = (p.key ? ' data-player="' + h(p.key) + '"' : '') + ' data-comp-role="' + h(roleOf(p)) + '" data-comp-name="' + h(norm(p.name)) + '" data-comp-guild="' + h((p.friendly ? 'o|' : 't|') + (p.guild || '')) + '"';
    // on a battle mount: which, and what it did (its spells with their counts), under the weapon
    const bm = p.battleMount;
    const who = '<td class="bd-who"><span class="bd-role bd-' + (ROLE_CLASS[role] || 'dps') + '" data-tip="' + h(L(role)) + '"></span><span><b>' + h(p.name) + '</b>'
      + (p.weapon ? '<span class="sub">' + h(p.weapon) + '</span>' : '')
      + (bm ? '<span class="sub bd-mount-work" data-tip="' + h(mountWork(bm)) + '">' + img('item', bm.mount, 16) + ' ' + h(itemName(bm.mount)) + ' · ' + h(mountWork(bm)) + '</span>' : '') + '</span></td>';
    if (!seen && !p.weaponId) return '<tr' + attrs + '>' + who + '<td colspan="4" class="dim">' + L('build não vista (passou longe dos gravadores)') + '</td></tr>';
    const gear = '<td><span class="bd-gear">' + BUILD_SLOTS.map((k) => itemIcon(k === 'main' ? (b.main || p.weaponId) : b[k], 34, k)).join('') + '</span></td>';
    const skills = '<td><span class="bd-skills">' + SKILL_KEYS.map((k) => (loadout[k]
      ? '<span class="bd-skill" data-tip="' + h(k + ' · ' + spell(loadout[k])) + '">' + img('spell', loadout[k], 28) + '<kbd>' + k + '</kbd></span>'
      : '<span class="bd-skill bd-empty"><kbd>' + k + '</kbd></span>')).join('') + '</span></td>';
    // potion and food come as the skills of keys 1 and 2 (their item slots arrive empty), bag and mount as items
    const consumable = (key, slot) => (loadout[key]
      ? '<span class="bd-skill" data-tip="' + h(SLOT_LABEL[slot] + ': ' + spell(loadout[key])) + '">' + img('spell', loadout[key], 28) + '</span>'
      : '<span class="bd-skill bd-empty" data-tip="' + h(SLOT_LABEL[slot] + ': ' + L('não vista')) + '"></span>');
    const consum = '<td><span class="bd-gear">' + consumable('1', 'potion') + consumable('2', 'food') + itemIcon(b.bag, 28, 'bag') + itemIcon(b.mount, 28, 'mount') + '</span></td>';
    const swaps = p.swaps || [];
    const when = [...new Set(swaps.map((x) => swapWhen(battle, x.offsetMs / 1000)).filter(Boolean))];
    const swapCell = '<td>' + (swaps.length
      ? '<span class="bd-swap' + (when.includes(L('durante a luta')) ? ' bd-swap-live' : '') + '" data-tip="' + h(swaps.map((x) => swapLine(battle, x)).join('\n')) + '">⇄ '
        + (swaps.length === 1 ? L('trocou 1 item') : L('trocou {n} itens', { n: swaps.length })) + '</span><span class="sub">' + h(when.join(', ')) + '</span>'
      : '<span class="dim">—</span>') + '</td>';
    return '<tr' + attrs + '>' + who + gear + skills + consum + swapCell + '</tr>';
  }
  const roleChip = (role, n) => '<span class="gc-count"><i class="bd-role bd-' + (ROLE_CLASS[role] || 'dps') + '"></i>' + h(L(role)) + ' <b>' + n + '</b></span>';
  // one guild: its size, its roles (a bar), the weapons by role, then every member's build
  function guildCard(battle, name, members, alliance) {
    const byRole = ROLES.concat([BATTLE_MOUNT, UNSEEN_WEAPON]).map((role) => [role, members.filter((p) => roleOf(p) === role)]).filter((r) => r[1].length);
    const healers = (byRole.find((r) => r[0] === 'Cura') || [null, []])[1].length;
    const ratio = members.length >= 5 ? '<span class="gc-ratio">' + (healers ? L('1 cura : {n}', { n: Math.round(members.length / healers) }) : L('sem cura')) + '</span>' : '';
    const weapons = byRole.map((r) => {
      const ws = new Map();
      for (const p of r[1]) {
        // a battle mount's rider: the mount is what they brought to the fight
        const mount = r[0] === BATTLE_MOUNT && p.battleMount ? p.battleMount.mount : null;
        const label = mount ? itemName(mount) : (p.weapon || L('arma não vista')).replace(/ \d\.\d$/, '');
        const w = ws.get(label) || { n: 0, id: mount || p.weaponId, who: [] };
        w.n++; w.who.push(p.name); ws.set(label, w);
      }
      // one block per role, side by side: its weapons as icons (the name on hover); a click shows only them below
      return '<button type="button" class="gc-role-btn" data-comp-role="' + h(r[0]) + '" aria-pressed="false">' + roleChip(r[0], r[1].length)
        + '<span class="gc-icons">' + [...ws].sort((a, b) => b[1].n - a[1].n || a[0].localeCompare(b[0]))
          .map((x) => '<span class="gc-weapon" data-tip="' + h(x[0] + ' · ' + x[1].who.join(', ')) + '">' + (x[1].id ? img('item', x[1].id, 28) : '<span class="bd-item bd-empty" style="--s:28px"></span>') + (x[1].n > 1 ? '<b>×' + x[1].n + '</b>' : '') + '</span>').join('')
        + '</span><span class="gc-clear" aria-label="' + L('Tirar o filtro') + '">×</span></button>';
    }).join('');
    const sorted = byRole.flatMap((r) => r[1].slice().sort((a, b) => (a.weapon || '~').localeCompare(b.weapon || '~') || a.name.localeCompare(b.name)));
    const swapped = members.filter((p) => (p.swaps || []).length).length;
    const seenBuilds = members.filter((p) => p.build && BUILD_SLOTS.some((k) => p.build[k])).length;
    const head = '<div class="gc-head"><div><h3>' + h(name) + '</h3><span class="dim">' + (alliance ? h(alliance) + ' · ' : '') + plural(members.length, L('jogador'), L('jogadores'))
      + ' · ' + L('{n} de {of} builds vistas', { n: seenBuilds, of: members.length }) + (swapped ? ' · ' + plural(swapped, L('trocou equipamento'), L('trocaram equipamento')) : '') + '</span></div>' + ratio + '</div>';
    return '<section class="guild-card" data-comp-card="' + h(name) + '">' + head + '<div class="gc-summary">' + weapons + '</div>'
      + '<div class="bd-scroll"><table class="grid-table compact build-table"><thead><tr><th>' + L('Jogador') + '</th><th>' + L('Arma · mão sec. · capacete · peitoral · botas · capa') + '</th><th>Skills</th><th>' + L('Poção · comida · bolsa · montaria') + '</th><th>' + L('Trocas') + '</th></tr></thead><tbody>'
      + sorted.map((p) => buildRow(battle, p)).join('') + '</tbody></table></div></section>';
  }
  function sideComps(battle, list, title) {
    if (!list.length) return '';
    const guilds = new Map();
    for (const p of list) { const g = p.guild || L('(sem guilda)'); guilds.set(g, (guilds.get(g) || []).concat([p])); }
    // the big ones first; guilds of one or two among many: together at the end
    const all = [...guilds].sort((a, b) => b[1].length - a[1].length);
    const big = all.filter((g) => g[1].length >= 3 || all.length <= 3), small = all.filter((g) => !big.includes(g));
    return '<div class="comp-side"><div class="comp-side-head"><h2>' + h(title) + ' <span class="dim">' + list.length + '</span></h2></div>'
      + big.map((g) => guildCard(battle, g[0], g[1], (g[1][0] || {}).alliance || '')).join('')
      + (small.length ? guildCard(battle, L('Outras guildas ({n})', { n: small.length }), small.flatMap((g) => g[1]), '') : '')
      + '</div>';
  }
  // the tab's own filter (a player's name, a guild): kept while the page lives, applied after each draw
  const compFilter = { q: '', guild: '', roles: new Map() };
  function compsView(battle, range, players) {
    const ours = players.filter((p) => p.friendly), theirs = players.filter((p) => !p.friendly);
    const guildsOf = (list, side) => [...new Set(list.map((p) => p.guild || ''))].map((g) => [side + '|' + g, g || L('(sem guilda)'), list.filter((p) => (p.guild || '') === g).length])
      .sort((a, b) => b[2] - a[2]);
    const options = (label, list) => (list.length ? '<optgroup label="' + h(label) + '">' + list.map((g) => '<option value="' + h(g[0]) + '"' + (compFilter.guild === g[0] ? ' selected' : '') + '>' + h(g[1]) + ' (' + g[2] + ')</option>').join('') + '</optgroup>' : '');
    const bar = '<div class="comp-filter">'
      + '<label class="search"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 3a7 7 0 0 1 5.6 11.2l5.1 5.1-1.4 1.4-5.1-5.1A7 7 0 1 1 10 3Zm0 2a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z"/></svg><input type="search" data-comp-q value="' + h(compFilter.q) + '" placeholder="' + L('Filtrar jogador') + '" aria-label="' + L('Filtrar jogador') + '" autocomplete="off" spellcheck="false"></label>'
      + '<select data-comp-g aria-label="' + L('Filtrar guilda') + '"><option value="">' + L('Todas as guildas') + '</option>' + options(L('Nosso lado'), guildsOf(ours, 'o')) + options(L('Outro lado'), guildsOf(theirs, 't')) + '</select>'
      + '<span class="comp-filter-count dim" aria-live="polite"></span>' + tip(L('A função de cada um vem da arma: o que ela costuma fazer numa ZvZ (tanque, suporte, cura, dano); sem o equipamento visto, a arma sai da E que ele usou, e sem nenhum dos dois fica "arma não vista", fora das contas. Quem lutou numa montaria de batalha (carruagem, juggernaut, besouro…) fica como montaria de batalha, com o que ela usou. Build não vista: o jogador passou longe dos gravadores. "1 cura : N": quantos jogadores para cada curador da guilda. Trocas: equipamento trocado no mapa, antes, durante ou depois da luta.')) + '</div>';
    // a fight analyzed before the builds were kept: only each player's weapon is known
    const old = !players.some((p) => p.build);
    const note = old ? '<p class="comp-old">' + L('Luta analisada antes das builds completas: aqui só aparece a arma de cada jogador.') + '</p>' : '';
    return '<div class="comps-view">' + bar + note + sideComps(battle, ours, L('Nosso lado')) + sideComps(battle, theirs, L('Outro lado'))
      + '<p class="comp-empty dim" hidden>' + L('Ninguém com esse filtro.') + '</p></div>';
  }
  function applyCompFilter(root) {
    const q = norm(compFilter.q), g = compFilter.guild;
    let shown = 0, total = 0;
    for (const card of root.querySelectorAll('.guild-card')) {
      let any = false;
      const role = compFilter.roles.get(card.dataset.compCard) || '';
      for (const b of card.querySelectorAll('.gc-role-btn')) b.setAttribute('aria-pressed', String(b.dataset.compRole === role));
      for (const tr of card.querySelectorAll('tr[data-comp-name]')) {
        total++;
        const ok = (!q || tr.dataset.compName.includes(q)) && (!g || tr.dataset.compGuild === g) && (!role || tr.dataset.compRole === role);
        tr.hidden = !ok;
        if (ok) { any = true; shown++; }
      }
      // narrowed to some players by name: the guild's summary (everyone's weapons) steps aside
      card.classList.toggle('filtering', !!q);
      card.hidden = !any;
    }
    for (const side of root.querySelectorAll('.comp-side')) side.hidden = !side.querySelector('.guild-card:not([hidden])');
    const count = root.querySelector('.comp-filter-count');
    if (count) count.textContent = q || g ? shown + L(' de ') + total : '';
    const empty = root.querySelector('.comp-empty');
    if (empty) empty.hidden = shown > 0;
  }
  // a role block of a guild: only its players in that guild's table; again (or its ×) shows everyone
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('.gc-role-btn');
    if (!b) return;
    const card = b.closest('.guild-card'), key = card.dataset.compCard;
    if (compFilter.roles.get(key) === b.dataset.compRole) compFilter.roles.delete(key);
    else compFilter.roles.set(key, b.dataset.compRole);
    applyCompFilter(b.closest('.comps-view'));
  });
  document.addEventListener('input', (e) => {
    const t = e.target;
    if (!t || !t.matches || !t.matches('[data-comp-q],[data-comp-g]')) return;
    if (t.matches('[data-comp-q]')) compFilter.q = t.value; else compFilter.guild = t.value;
    const root = t.closest('.comps-view');
    if (root) applyCompFilter(root);
  });

`
