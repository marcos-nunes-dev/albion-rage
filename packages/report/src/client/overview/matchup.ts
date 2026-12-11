// Part of the report's browser script (client.ts): the matchup of the stretch and the header's slim bar.
// It runs in the script's one scope, after the parts before it (client.ts lists the order). Plain JavaScript
// in a string: no backticks.

export const OVERVIEW_MATCHUP_JS = String.raw`
  // the matchup of the stretch: who was there, by alliance (same layout as the page's first draw)
  // the ones most in the fight first (damage dealt and taken against the other side, healing; html.ts alliancesOf)
  // each guild: [name, players, involvement]
  function alliancesOf(list) {
    const groups = new Map(), weight = new Map();
    for (const p of list) {
      const guilds = groups.get(p.alliance || '') || new Map();
      const name = p.guild || L('(sem guilda)');
      const m = p.m || p.metrics || {};
      const w = (m.damageToPlayers || 0) + (m.damageFromOpponents || 0) + (m.healing || 0);
      const g = guilds.get(name) || [name, 0, 0];
      g[1]++;
      g[2] += w;
      guilds.set(name, g);
      groups.set(p.alliance || '', guilds);
      weight.set(p.alliance || '', (weight.get(p.alliance || '') || 0) + w);
    }
    return [...groups].map((g) => ({ alliance: g[0], players: [...g[1].values()].reduce((a, b) => a + b[1], 0), weight: weight.get(g[0]) || 0, guilds: [...g[1].values()].sort((a, b) => b[1] - a[1]) }))
      .sort((a, b) => Number(a.alliance === '') - Number(b.alliance === '') || b.weight - a.weight || b.players - a.players);
  }
  // an alliance with less than this share of its side's fighting is a third party: not in the side's name
  // (analysis side-names.ts: the same rule and constants as the header's first draw)
  const NAME_SHARE = data.nameShare;
  const GUILDS_SHOWN = data.guildsShown;
  // a side's name (analysis side-names.ts sideNameOf): the alliances and the guilds without one that fought,
  // the one most in it first; players without a guild only when nobody else could; nothing measured, the alliances
  function sideNameOf(alliances) {
    const total = alliances.reduce((n, a) => n + a.weight, 0);
    if (!total) {
      const named = alliances.filter((a) => a.alliance);
      return named.length ? named.map((a) => a.alliance) : (alliances[0] ? alliances[0].guilds.map((g) => g[0]) : []);
    }
    const units = alliances.flatMap((a) => (a.alliance ? [{ name: a.alliance, players: a.players, weight: a.weight }] : a.guilds.map((g) => ({ name: g[0], players: g[1], weight: g[2] }))))
      .sort((a, b) => b.weight - a.weight || b.players - a.players);
    const guilded = units.filter((u) => u.name !== L('(sem guilda)'));
    return (guilded.length ? guilded : units).filter((u, i) => i === 0 || u.weight >= total * NAME_SHARE).map((u) => u.name);
  }
  // a side's name in the stretch shown: the analysis' own for the whole fight (sideNamesOf), else recounted
  // the same way from the stretch's players
  function sideWords(battle, range, list, friendly) {
    const whole = !range && battle.sideNames && list.length === battle.players.filter((p) => p.friendly === friendly).length;
    if (whole) return battle.sideNames[friendly ? 'ours' : 'theirs'].map((x) => (x === '(sem guilda)' ? L('(sem guilda)') : x));
    return sideNameOf(alliancesOf(list));
  }
  function team(battle, range, list, label, cls) {
    const friendly = cls === 'team-ours';
    const alliances = alliancesOf(list);
    const named = alliances.some((a) => a.alliance);
    const title = sideWords(battle, range, list, friendly);
    const shown = title.slice(0, 3);
    const groups = alliances.map((a) => '<span class="ally">' + (a.alliance ? '<b>' + h(a.alliance) + '</b>' : ('<b class="dim">' + L('sem aliança') + '</b>'))
      + a.guilds.slice(0, GUILDS_SHOWN).map((g) => '<span class="guild-chip">' + h(g[0]) + '<span class="guild-n">' + g[1] + '</span></span>').join('')
      + (a.guilds.length > GUILDS_SHOWN ? '<span class="guild-more">+' + (a.guilds.length - GUILDS_SHOWN) + '</span>' : '') + '</span>').join('');
    const single = alliances.length === 1 && !named && alliances[0].guilds.length <= 1;
    const sideTip = friendly
      ? (SIDE ? SIDE.label + L(': o lado deste ponto de vista (mais de um lado gravou a luta)') : L('Nós: o lado de quem gravou (a aliança, ou a guilda, da maioria dos gravadores)')) + L(', mais quem luta junto: lados que se curam e nunca se atacam. Conta todo jogador que algum gravador viu na luta.')
      : (SIDE ? L('Adversários') : L('Eles')) + L(': todos os outros jogadores que algum gravador viu na luta, de qualquer guilda.');
    return '<div class="team ' + cls + '"><span class="team-label"><i class="side-dot"></i>' + label + ' · ' + plural(list.length, L('jogador'), L('jogadores')) + tip(sideTip) + '</span>'
      + '<div class="team-name">' + (shown.length ? shown.map(h).join('<i>·</i>') : '—') + (title.length > shown.length ? '<small>+' + (title.length - shown.length) + '</small>' : '') + '</div>'
      + (single || !list.length ? '' : '<div class="team-guilds">' + groups + '</div>') + '</div>';
  }
  // the short name of a side, for the folded bar: the header's, its first two words
  function sideName(battle, range, list, friendly) {
    const names = sideWords(battle, range, list, friendly);
    if (!names.length) return '—';
    return h(names.slice(0, 2).join(' · ')) + (names.length > 2 ? ' +' + (names.length - 2) : '');
  }
  function matchupView(battle, range, players) {
    const ours = players.filter((p) => p.friendly), theirs = players.filter((p) => !p.friendly);
    const { kills, deaths, verdict } = score(battle, range, players);
    return team(battle, range, ours, h(US), 'team-ours')
      + '<div class="fh-score tone-' + verdict[1] + '"><b>' + kills + '<i>×</i>' + deaths + '</b><span>' + verdict[0] + tip(L('Abates: inimigos que morreram (não só derrubados) pelas mãos do nosso lado. Mortes: aliados que morreram. Só o que os gravadores viram; com um trecho escolhido no gráfico, só o trecho. A troca compara os dois.') + ' ' + L('Mortes por terceiros não entram: por isso pode ser menor que as mortes na luta.')) + '</span></div>'
      + team(battle, range, theirs, THEM, 'team-theirs');
  }
  // the header folded into the slim bar: who, the score, how it went
  function miniView(battle, range, players) {
    const ours = players.filter((p) => p.friendly), theirs = players.filter((p) => !p.friendly);
    const { kills, deaths, verdict } = score(battle, range, players);
    return '<span class="fm-side fm-ours"><i class="side-dot"></i><b>' + sideName(battle, range, ours, true) + '</b><small>' + ours.length + '</small></span>'
      + '<span class="fm-score tone-' + verdict[1] + '">' + kills + '<i>×</i>' + deaths + '</span>'
      + '<span class="fm-side fm-theirs"><b>' + sideName(battle, range, theirs, false) + '</b><small>' + theirs.length + '</small><i class="side-dot"></i></span>'
      + '<span class="fm-verdict tone-' + verdict[1] + '">' + verdict[0] + '</span>'
      + (battle.style ? '<span class="fm-mode">· ' + MODE_LABEL[modeOf(battle)].toLowerCase() + '</span>' : '');
  }

`
