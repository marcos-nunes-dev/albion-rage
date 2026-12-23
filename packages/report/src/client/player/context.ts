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
  // the page's icons (24×24 paths), drawn by the timeline, its legend and the players' list alike
  const PB_HORSE = 'M2 21h12v-2c0-2.4-.8-4.4-2.3-6l.8-2.7-1.5-1-.5-3.3-1.9 1.7C6.7 8.2 5.1 9.8 4.1 11.8l1 1.8 2.5-.8.8 1.4L4 18.5z';
  const PB_ICONS = {
    swap: 'M8 3 3 8l5 5V9.5h11v-3H8zM16 11v3.5H5v3h11V21l5-5z',
    mount: PB_HORSE + 'M19.5 3 23 7.5h-2.3V12h-2.4V7.5H16z',
    dismount: PB_HORSE + 'M18.3 12h2.4v4.5H23L19.5 21 16 16.5h2.3z',
    trash: 'M9 2.5h6l1 2h4.5v2.2h-17V4.5H8zM5.2 8h13.6l-1.1 13.5H6.3zm4 2.5v8.5h1.8v-8.5zm3.8 0v8.5h1.8v-8.5z',
    bag: 'M9 2h6l-1.6 3.2h-2.8zM12 6.5c-4.4 0-7.5 4.3-7.5 8.6C4.5 19 7.3 22 12 22s7.5-3 7.5-6.9c0-4.3-3.1-8.6-7.5-8.6z',
  };
  const pbSvg = (path, size, cls) => '<svg class="' + (cls || '') + '" viewBox="0 0 24 24" width="' + size + '" height="' + size + '" aria-hidden="true"><path d="' + path + '"/></svg>';
  // older reports keep plain strings
  const noteOf = (n) => (typeof n === 'string' ? { tone: 'info', text: n } : n);
  const alliesOf = (battle) => battle.players.filter((x) => x.friendly && battle.breakdowns && battle.breakdowns[x.name]);

  /** Fighting time a player needs for rates per minute and comparisons (breakdown.ts MIN_ACTIVE_S). */
  const MIN_ACTIVE_S = data.minActiveS;
  /** An enemy engage that hits this many of ours needs healing and support; near the action: this close (breakdown.ts). */
  const ENGAGE_NEEDS = data.engageNeedsHeal;
  const NEAR_S = data.nearS;
  /** The rules the page's texts state (analysis breakdown/notes.ts and spans.ts), interpolated, never written in. */
  const PB_RULES = { killAssistS: data.killAssistS, killsMin: data.killsMin, dropOutputMin: data.dropOutputMin, setupMin: data.setupMin,
    overhealHigh: data.overhealHigh, awayNoteS: data.awayNoteS, awayNoteShare: data.awayNoteShare, fightHits: data.fightHits, fightGapS: data.fightGapS };
  /** A place in a ranking ("2º" / "#2"). */
  const pbPlace = (place, of) => L('{p}º', { p: place }) + '<span>' + L(' de ') + of + '</span>';
  /** Seen in less of the fight than this, a player's numbers are partial: compared, never toned good or bad (presence.ts SEEN_PARTIAL). */
  const PB_PARTIAL = SEEN.partial;

  /** What the sections of one player's page share: who, the numbers, the guild's averages and how to show them. */
  function pbContext(battle, p, b, allies, index) {
    const t = b.totals;
    const lens = lensOf(battle, p.name), brawl = lens === 'brawl';
    // the guild's average in this battle (or the allies'), next to each number: ▲▼ and a tone only when the gap matters
    const A = b.average;
    // who the number after the label is (never the player's): the whole guild (taken, potions, deaths, CC) or the
    // player's role in it, as the analysis averaged them (breakdown/peers.ts averages: same)
    const group = { Dano: 'DPS', Cura: L('curadores'), 'Tanque / engage': L('tanques'), Suporte: L('suportes') }[ptRole(b.role)];
    const avgWord = A ? (A.scope === 'guild' ? L('média da guilda') : L('média dos aliados')) : '';
    const roleWord = !A || !group ? avgWord : A.scope === 'guild' ? L('média dos {g} da guilda', { g: group }) : L('média dos {g} aliados', { g: group });
    // the same role's median of ours, the reference the analysis tones a tile and writes its note by (peers.ts compare)
    const peerWord = group ? L('mediana dos {g} aliados', { g: group }) : '';
    const fmtNum = (v) => (Math.abs(v) >= 1000 ? short(v) : v.toLocaleString(LOCALE, { maximumFractionDigits: 1 }));
    const fmtPct = (v) => Math.round(v * 100) + '%';
    // better: 1 higher is better, -1 lower is better, 0 just context
    // seen in under this share of the fight: the numbers are partial (the page says so)
    const partial = b.seenShare != null && b.seenShare < PB_PARTIAL;
    // showMine: the tile shows the player's number in another unit (33/46 against a %), so the line says it in the
    // reference's unit first ("72% · média dos DPS da guilda 65%"); otherwise the player's number is the one right above.
    // ref: 'guild' the whole guild's average, 'role' the role's (tiles, by default), 'peer' the role's median (the
    // tile's tone is then the analysis' own, by the same number: the line only states it)
    const cmp = (mine, avg, fmt, better, compact, showMine, ref) => {
      if (!A || avg == null || mine == null || brief) return '';
      const kind = ref || (compact ? 'guild' : 'role');
      const word = kind === 'peer' ? peerWord : kind === 'role' ? roleWord : avgWord;
      const gap = avg ? (mine - avg) / Math.abs(avg) : 0;
      // a player seen in little of the fight has partial numbers: compared, never judged
      const tone = !better || kind === 'peer' || Math.abs(gap) < 0.15 || partial ? 'dim' : gap * better > 0 ? 't-good' : 't-warn';
      const title = kind === 'peer' ? '' : ' title="' + L('média de {name} nesta batalha', { name: h(A.name) }) + '"';
      const avgText = word + ' ' + fmt(avg);
      // chips and table cells: short; tiles: spelled out so the arrow cannot be read the other way
      if (compact) return '<span class="pb-cmp ' + tone + '"' + title + '>' + (showMine ? fmt(mine) + ' · ' : '') + avgText + '</span>';
      const arrow = Math.abs(gap) < 0.05 ? '=' : gap > 0 ? '▲' : '▼';
      const where = showMine ? fmt(mine) + ' · ' + avgText
        : Math.abs(gap) < 0.05 ? L('na {avg}', { avg: avgText }) : gap > 0 ? L('acima da {avg}', { avg: avgText }) : L('abaixo da {avg}', { avg: avgText });
      return '<span class="pb-cmp ' + tone + '"' + title + '>' + arrow + ' ' + where + '</span>';
    };
    // each tile's tone is the analysis' own (breakdown tones: a player seen in part of the fight has only what was
    // judged in sight toned); a report from before every tone was written (no tones.rank) tones nothing for them
    const legacyTones = !(b.tones && 'rank' in b.tones);
    const tile = (value, label, sub, tone, vs, info) => '<div class="pb-tile' + (tone && !(legacyTones && partial) ? ' t-' + tone : '') + '"><span class="pb-tile-label">' + label + (info ? tip(info) : '') + '</span><b>' + value + '</b>'
      + (sub ? '<small>' + sub + '</small>' : '') + (vs || '') + '</div>';
    // under a minute of fighting (analysis breakdown.ts MIN_ACTIVE_S) a rate per minute says little: none
    const brief = b.activeS < MIN_ACTIVE_S;
    const minutes = Math.max(1 / 60, b.activeS / 60);
    const perMin = (v) => (brief ? '' : short(v / minutes) + '/min');
    // damage per minute without the time an enemy's damage cut took (analysis breakdown/types.ts damageSeconds)
    const damageMinutes = Math.max(1 / 60, (b.activeS - (b.damageCut ? b.damageCut.lostS : 0)) / 60);
    const perMinDamage = (v) => (brief ? '' : short(v / damageMinutes) + '/min');
    // a section's derived data, computed once per page (pbMemo)
    return { battle, p, b, allies, index, lens, brawl, partial, role: ptRole(b.role), A, t, minutes, damageMinutes, brief, fmtNum, fmtPct, cmp, tile, perMin, perMinDamage, memo: new Map() };
  }
  const pbMemo = (ctx, key, build) => {
    if (!ctx.memo.has(key)) ctx.memo.set(key, build());
    return ctx.memo.get(key);
  };
  /** A chart's legend as the report's other charts have it: a "Legenda" chip that opens on hover ([symbol html, text]). */
  const pbLegend = (items) => '<span class="legend" tabindex="0"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20Zm0 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm-1 6h2v7h-2Zm0-3h2v2h-2Z"/></svg>' + L('Legenda')
    + '<span class="legend-pop" role="tooltip"><span class="legend-list">' + items.map((x) => '<span class="legend-item"><span class="legend-sym">' + x[0] + '</span><span>' + x[1] + '</span></span>').join('') + '</span></span></span>';
  /** A moment's time that takes the timeline there (the page routes data-pb-at to the sections that can show it). */
  const pbAt = (sec) => '<button type="button" class="pb-at" data-pb-at="' + sec + '" title="' + L('Ver na linha do tempo') + '">' + clockAt(sec) + ' →</button>';
  /** A section of the page: its title (and what it means), what sits by the title, and its body. */
  const pbSection = (id, title, info, body, aside) => '<section class="pb-section" data-pb-section="' + id + '"><div class="pb-section-head"><h3>' + title + (info ? tip(info) : '') + '</h3>'
    + (aside || '') + '</div>' + body + '</section>';
`
