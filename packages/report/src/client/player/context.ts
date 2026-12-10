// Part of the report's browser script (client.ts): it runs inside the same scope, so it uses the page's
// helpers (L, h, img, spell, short…) and adds its own. Plain JavaScript in a string: no backticks.

/**
 * The player's page, shared pieces: the numbers every section reads (pbContext, built once per page), the
 * section frame (pbSection), and the small helpers the sections share.
 */
export const PLAYER_CONTEXT_JS = String.raw`
  const ICON_TIMELINE = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 6h7M14 6h7M3 12h3M10 12h11M3 18h11M18 18h3"/><circle cx="12" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="16" cy="18" r="2"/></svg>';
  const SLOT_NAMES = { Q: 'Q', W: 'W', E: 'E', R: L('Peito'), D: L('Cabeça'), F: L('Bota'), 1: L('Poção'), 2: L('Comida'), C: L('Capa') };
  const spanSum = (list) => (list || []).reduce((n, x) => n + x[1] - x[0], 0);
  const secs = (v) => Math.round(v) + ' s';
  const clockAt = (sec) => Math.floor(sec / 60) + ':' + String(Math.floor(sec % 60)).padStart(2, '0');
  // older reports keep plain strings
  const noteOf = (n) => (typeof n === 'string' ? { tone: 'info', text: n } : n);
  const alliesOf = (battle) => battle.players.filter((x) => x.friendly && battle.breakdowns && battle.breakdowns[x.name]);

  /** What the sections of one player's page share: who, the numbers, the guild's averages and how to show them. */
  function pbContext(battle, p, b, allies, index) {
    const t = b.totals;
    const lens = lensOf(battle, p.name), brawl = lens === 'brawl';
    // the guild's average in this battle (or the allies'), next to each number: ▲▼ and a tone only when the gap matters
    const A = b.average;
    const scopeWord = A ? (A.scope === 'guild' ? 'guild' : L('aliados')) : '';
    const fmtNum = (v) => (Math.abs(v) >= 1000 ? short(v) : v.toLocaleString(LOCALE, { maximumFractionDigits: 1 }));
    const fmtPct = (v) => Math.round(v * 100) + '%';
    // better: 1 higher is better, -1 lower is better, 0 just context
    const cmp = (mine, avg, fmt, better, compact) => {
      if (!A || avg == null || mine == null) return '';
      const gap = avg ? (mine - avg) / Math.abs(avg) : 0;
      const tone = !better || Math.abs(gap) < 0.15 ? 'dim' : gap * better > 0 ? 't-good' : 't-warn';
      const title = ' title="' + L('média de {name} nesta batalha', { name: h(A.name) }) + '"';
      // chips and table cells: short; tiles: spelled out so the arrow cannot be read the other way
      if (compact) return '<span class="pb-cmp ' + tone + '"' + title + '>' + scopeWord + ' ' + fmt(avg) + '</span>';
      const where = Math.abs(gap) < 0.05 ? L('= na média da ') : gap > 0 ? L('▲ acima da ') : L('▼ abaixo da ');
      return '<span class="pb-cmp ' + tone + '"' + title + '>' + where + scopeWord + ' (' + fmt(avg) + ')</span>';
    };
    const tile = (value, label, sub, tone, vs, info) => '<div class="pb-tile' + (tone ? ' t-' + tone : '') + '"><span class="pb-tile-label">' + label + (info ? tip(info) : '') + '</span><b>' + value + '</b>'
      + (sub ? '<small>' + sub + '</small>' : '') + (vs || '') + '</div>';
    const minutes = Math.max(1, b.activeS / 60);
    const perMin = (v) => short(v / minutes) + '/min';
    // a section's derived data, computed once per page (pbMemo)
    return { battle, p, b, allies, index, lens, brawl, role: ptRole(b.role), A, t, minutes, fmtNum, fmtPct, cmp, tile, perMin, memo: new Map() };
  }
  const pbMemo = (ctx, key, build) => {
    if (!ctx.memo.has(key)) ctx.memo.set(key, build());
    return ctx.memo.get(key);
  };
  /** A moment's time that takes the timeline there (the page routes data-pb-at to the sections that can show it). */
  const pbAt = (sec) => '<button type="button" class="pb-at" data-pb-at="' + sec + '" title="' + L('Ver na linha do tempo') + '">' + clockAt(sec) + ' →</button>';
  /** A section of the page: its title (and what it means), what sits by the title, and its body. */
  const pbSection = (id, title, info, body, aside) => '<section class="pb-section" data-pb-section="' + id + '"><div class="pb-section-head"><h3>' + title + (info ? tip(info) : '') + '</h3>'
    + (aside || '') + '</div>' + body + '</section>';
`
