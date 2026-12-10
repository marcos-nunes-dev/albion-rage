// Part of the report's browser script (client.ts): it runs inside the same scope, so it uses the page's
// helpers (L, h, img, spell, short…) and adds its own. Plain JavaScript in a string: no backticks.

/**
 * The player's page: what the player took from the ground. One pick is one grab of one item: the grabs from
 * the same body in a few seconds are one loot (pbLootGroups), shown on the timeline (its tooltip, pbLootTip)
 * and listed in this section. Recorded from app 0.9.8 on: older reports have no loot (the section stays out).
 */
export const PLAYER_LOOT_JS = String.raw`
  /** Grabs this close together from the same body are one loot. */
  const PB_LOOT_GAP_S = 6;

  /** [{ at, from, mob, items: [{ item, quantity }], silver }], in time order; computed once per page. */
  const pbLootGroups = (ctx) => pbMemo(ctx, 'loot', () => {
    const groups = [];
    for (const l of ctx.b.loot || []) {
      const last = groups[groups.length - 1];
      const g = last && last.from === l.from && l.at - last.until <= PB_LOOT_GAP_S
        ? last
        : groups[groups.push({ at: l.at, until: l.at, from: l.from, mob: l.from.charAt(0) === '@', items: new Map(), silver: 0 }) - 1];
      g.until = l.at;
      if (l.silver) g.silver += l.quantity;
      else if (l.item) g.items.set(l.item, (g.items.get(l.item) || 0) + l.quantity);
    }
    return groups.map((g) => Object.assign(g, { items: [...g.items].map(([item, quantity]) => ({ item, quantity })) }));
  });

  // whose it was: a player (with their guild when the battle knows them), a mob, or nobody (silver on the ground)
  const pbLootFrom = (g, battle) => {
    if (!g.from) return L('do chão');
    if (g.mob) return L('um mob');
    const owner = battle && battle.players.find((x) => x.name === g.from);
    return L('corpo de {name}', { name: '<b>' + h(g.from) + '</b>' }) + (owner && owner.guild ? ' <span class="dim">' + h(owner.guild) + '</span>' : '');
  };
  // broken gear (T7_TRASH…) has no picture in the game's renders: its own icon
  const pbItemIcon = (item, size) => (/_TRASH$/.test(item) ? '<span class="pb-trash" style="width:' + size + 'px;height:' + size + 'px">' + pbSvg(PB_ICONS.trash, Math.round(size * 0.7)) + '</span>' : img('item', item, size));
  const pbLootItem = (x, size) => '<span class="pb-loot-item" title="' + h(itemName(x.item)) + '">' + pbItemIcon(x.item, size) + '<span>' + h(itemName(x.item)) + '</span>'
    + (x.quantity > 1 ? '<b>×' + x.quantity.toLocaleString(LOCALE) + '</b>' : '') + '</span>';
  const pbSilver = (v) => '<span class="pb-loot-item pb-loot-silver">' + short(v) + ' ' + L('prata') + '</span>';

  // the timeline's tooltip
  const pbLootTip = (g) => '<b>' + L('Loot') + '</b> · ' + clockAt(g.at) + '<br>' + pbLootFrom(g)
    + '<div class="pb-loot-tip">' + g.items.map((x) => pbLootItem(x, 22)).join('') + (g.silver ? pbSilver(g.silver) : '') + '</div>';

  /**
   * The players' list: a small bag by the name of whoever took items from the ground; faded when they died after
   * it (what they took was likely lost), bright when they lived. Silver alone does not count (it is picked up
   * walking over it).
   */
  function pbLootBadge(battle, name) {
    const b = battle.breakdowns && battle.breakdowns[name];
    const picks = ((b && b.loot) || []).filter((l) => !l.silver && l.item);
    if (!picks.length) return '';
    const items = picks.reduce((n, l) => n + l.quantity, 0);
    const died = (b.dead || []).some((s) => s[0] >= picks[0].at);
    const text = died
      ? L('Looteou {items} e morreu depois', { items: plural(items, L('item'), L('itens')) })
      : L('Looteou {items} e sobreviveu', { items: plural(items, L('item'), L('itens')) });
    return '<span class="pb-loot-badge' + (died ? ' died' : '') + '" data-tip="' + h(text) + '" aria-label="' + h(text) + '">' + pbSvg(PB_ICONS.bag, 13) + '</span>';
  }

  // one finished trade: with whom (unknown when the recorder opened it)
  const pbTradeLine = (x) => '<b>' + L('Troca concluída') + '</b> · ' + clockAt(x.at) + '<br>'
    + (x.partner ? L('com {name}', { name: '<b>' + h(x.partner) + '</b>' }) : L('com outro jogador (quem abriu a troca foi ele)'));

  /** The recorder's trades with other players: the game tells only the two in a trade, so only for who recorded. */
  const pbTradeSection = {
    id: 'trades',
    render(ctx) {
      const list = ctx.b.trades || [];
      if (!list.length) return '';
      return pbSection('trades', L('Trocas'), L('Trocas concluídas com outros jogadores (a janela de troca). O jogo só avisa os dois que estão na troca, então aparecem só para quem gravou a batalha. O que foi trocado não é registrado.'),
        '<ul class="pb-loot">' + list.map((x) => '<li class="pb-loot-row">' + pbAt(x.at) + '<span class="pb-loot-from">' + (x.partner ? L('com {name}', { name: '<b>' + h(x.partner) + '</b>' }) : L('com outro jogador')) + '</span><span class="pb-loot-items dim small">' + L('troca concluída') + '</span></li>').join('') + '</ul>',
        '<span class="pb-meta">' + plural(list.length, L('troca'), L('trocas')) + '</span>');
    },
  };

  const pbLootSection = {
    id: 'loot',
    render(ctx) {
      // before app 0.9.8 nothing was recorded: no section rather than a misleading "took nothing"
      if (!ctx.b.loot) return '';
      const groups = pbLootGroups(ctx);
      const items = groups.reduce((n, g) => n + g.items.reduce((m, x) => m + x.quantity, 0), 0);
      const silver = groups.reduce((n, g) => n + g.silver, 0);
      const bodies = new Set(groups.filter((g) => g.from && !g.mob).map((g) => g.from)).size;
      const summary = groups.length
        ? '<span class="pb-meta">' + [items ? plural(items, L('item'), L('itens')) : '', silver ? short(silver) + ' ' + L('prata') : '', bodies ? plural(bodies, L('corpo'), L('corpos')) : ''].filter(Boolean).join(' · ') + '</span>'
        : '';
      // one row per pick with items; the silver picked up alone (the many small drops) in one line
      const row = (at, from, body) => '<li class="pb-loot-row">' + at + '<span class="pb-loot-from">' + from + '</span><span class="pb-loot-items">' + body + '</span></li>';
      const picks = groups.filter((g) => g.items.length);
      const loose = groups.filter((g) => !g.items.length && g.silver);
      const rows = picks.map((g) => row(pbAt(g.at), pbLootFrom(g, ctx.battle), g.items.map((x) => pbLootItem(x, 28)).join('') + (g.silver ? pbSilver(g.silver) : ''))).join('')
        + (loose.length ? row('<span class="pb-at pb-at-static">' + plural(loose.length, L('pega'), L('pegas')) + '</span>', L('só prata'), pbSilver(loose.reduce((n, g) => n + g.silver, 0))) : '');
      return pbSection('loot', L('Loot'), L('O que ele pegou do chão na batalha: itens e prata de corpos de jogadores e de mobs, na ordem em que pegou. Pegas do mesmo corpo em poucos segundos aparecem juntas. Gravado a partir do app 0.9.8.'),
        groups.length ? '<ul class="pb-loot">' + rows + '</ul>' : '<p class="dim small">' + L('Não pegou nada do chão nesta batalha.') + '</p>', summary);
    },
  };
`
