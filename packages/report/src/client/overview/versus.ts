// Part of the report's browser script (client.ts): the fight by alliance and guild, the focus picker, cleanses, the overview.
// It runs in the script's one scope, after the parts before it (client.ts lists the order). Plain JavaScript
// in a string: no backticks.

export const OVERVIEW_VERSUS_JS = String.raw`
  // --- the fight by alliance and guild -------------------------------------------------------------
  // A fight of alliance × alliance × guild read as one "Nós" against one "Eles" hides who fought whom.
  // Groups: each alliance (a guild with no alliance alone), on each side. The comparison can be narrowed
  // to our guild or our whole side, against everyone or one group of theirs; its headers name them.
  const NO_GUILD = L('(sem guilda)');
  // a name used as a header (some places put the side's label in the page as it is)
  const label = (s) => String(s || '').replace(/[<>&"']/g, '');
  function groupsOf(battle) {
    // a guild's alliance as any of its players showed it (one seen without the tag is still in it)
    const allianceOf = new Map();
    for (const p of battle.players) if (p.alliance) allianceOf.set((p.friendly ? 'o|' : 't|') + (p.guild || NO_GUILD), p.alliance);
    const groups = new Map();
    for (const p of battle.players) {
      const guild = p.guild || NO_GUILD;
      const alliance = allianceOf.get((p.friendly ? 'o|' : 't|') + guild) || '';
      const key = (p.friendly ? 'o|' : 't|') + (alliance ? 'a:' + alliance : 'g:' + guild);
      const g = groups.get(key) || { key, friendly: p.friendly, alliance, guilds: new Map(), players: 0, windows: [] };
      g.guilds.set(guild, (g.guilds.get(guild) || 0) + 1);
      g.players++;
      g.fell = (g.fell || 0) + (p.metrics.kills || 0) + (p.metrics.deaths || 0);
      groups.set(key, g);
    }
    for (const g of groups.values()) {
      g.main = [...g.guilds].sort((a, b) => b[1] - a[1])[0][0];
      g.name = label(g.alliance || g.main);
      for (const e of battle.engagements || []) if (e.opponents.some((o) => g.guilds.has(o || NO_GUILD))) g.windows.push([e.startSec, e.endSec]);
      // a real opponent: in an engagement with us, and a real group or someone killed or died
      g.fought = !g.friendly && g.windows.length > 0 && (g.players >= REAL_GROUP || g.fell > 0);
    }
    return [...groups.values()].sort((a, b) => b.players - a.players);
  }
  // our guild: the recorders' (the one most of them play in), else our biggest
  function myGuild(battle) {
    const count = new Map();
    for (const g of battle.recorderGuilds) count.set(g || NO_GUILD, (count.get(g || NO_GUILD) || 0) + 1);
    if (!count.size) for (const p of battle.players) if (p.friendly) count.set(p.guild || NO_GUILD, (count.get(p.guild || NO_GUILD) || 0) + 1);
    return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  }
  // per battle: who "Nós" is ('side' = our whole side, 'guild' = our guild) and the group of theirs picked
  const focusPick = new Map();
  const pickOf = (battle) => focusPick.get(battle.id) || { ours: 'side', theirs: '' };

  // The matchup the panels below compare, centered: who "Nós" is and who against, one select each,
  // pinned under the tabs while the comparison scrolls. A side with one choice shows its name.
  function focusBar(battle, ourGroups, mine, theirGroups, us, them) {
    const pick = pickOf(battle);
    const ourGuilds = ourGroups.reduce((n, g) => n + g.guilds.size, 0);
    // nothing to choose on either side: the panels' own titles say who
    const targets = targetsOf(battle, theirGroups);
    if (ourGuilds < 2 && targets.length < 2) return '';
    const players = (n) => plural(n, L('jogador'), L('jogadores'));
    const guildsOf = (n) => plural(n, L('guilda'), L('guildas'));
    // a choice: its name and a line under it; the one picked marked
    const item = (side, value, name, sub, indent) => '<button type="button" class="dd-item' + (indent ? ' dd-sub' : '') + '" role="option" data-pick-side="' + side + '" data-pick-value="' + h(value) + '" aria-selected="' + (pick[side] === value) + '"><b>' + h(name) + '</b><small>' + sub + '</small></button>';
    const dropdown = (side, current, items) => '<div class="dd" data-dd="' + side + '">'
      + '<button type="button" class="dd-btn" aria-haspopup="listbox" aria-expanded="false"><span class="dd-main"><b>' + h(current.name) + '</b><small>' + current.sub + '</small></span>'
      + '<svg class="dd-chev" width="12" height="8" viewBox="0 0 12 8" aria-hidden="true"><path d="M1 1l5 5 5-5" stroke="currentColor" stroke-width="2" fill="none"/></svg></button>'
      + '<div class="dd-menu" role="listbox" hidden>' + items + '</div></div>';
    const fixed = (text) => '<span class="pick-fixed">' + h(text) + '</span>';

    const ourChoices = [
      { value: 'side', name: ourSideName(ourGroups), sub: guildsOf(ourGuilds) + ' · ' + players(ourGroups.reduce((n, g) => n + g.players, 0)) },
      { value: 'guild', name: label(mine), sub: players(ourGroups.reduce((n, g) => n + (g.guilds.get(mine) || 0), 0)) },
    ];
    const oursPick = ourGuilds > 1
      ? dropdown('ours', ourChoices.find((c) => c.value === pick.ours) || ourChoices[0], ourChoices.map((c) => item('ours', c.value, c.name, c.sub, false)).join(''))
      : fixed(us);

    // everyone; then each group, and under one of several guilds, its guilds
    const all = { value: '', name: L('Todos'), sub: players(theirGroups.reduce((n, g) => n + g.players, 0)) };
    let theirItems = item('theirs', all.value, all.name, all.sub, false);
    let current = all;
    for (const g of theirGroups) {
      const sub = (g.alliance ? L('aliança') + ' · ' + guildsOf(g.guilds.size) + ' · ' : '') + players(g.players);
      const guilds = targets.filter((x) => x.parent === g.key);
      if (pick.theirs === g.key) current = { name: g.name, sub };
      if (!guilds.length) {
        theirItems += item('theirs', g.key, g.name, sub, false);
        continue;
      }
      theirItems += '<div class="dd-group"><span>' + h(g.name) + '</span><small>' + sub + '</small></div>';
      // one group only: "Todos" is already the whole of it
      if (theirGroups.length > 1) theirItems += item('theirs', g.key, L('{name} inteira', { name: g.name }), players(g.players), true);
      for (const x of guilds) {
        if (pick.theirs === x.key) current = { name: x.name, sub: L('guilda de {group}', { group: g.name }) + ' · ' + players(x.players) };
        theirItems += item('theirs', x.key, x.name, players(x.players), true);
      }
    }
    const theirsPick = targets.length > 1 ? dropdown('theirs', current, theirItems) : fixed(them);
    return '<div class="focus-bar"><div class="focus-inner">'
      + '<div class="focus-side focus-ours"><span class="focus-label">' + h(L('Nós')) + '</span>' + oursPick + '</div>'
      + '<span class="focus-vs" aria-hidden="true">×</span>'
      + '<div class="focus-side focus-theirs"><span class="focus-label">' + h(L('Contra')) + '</span>' + theirsPick + '</div>'
      + tip(L('Escolha quem é "nós" e contra quem: os painéis abaixo comparam só esses dois. Contra um grupo do outro lado (aliança, ou guilda sem aliança): só os jogadores dele, os abates e mortes entre os dois, o nosso dano nele (exato, por jogador atingido) e os nossos números enquanto lutávamos com ele. Purges e limpezas, contados só por lado, ficam de fora.'))
      + '</div></div>';
  }
  // What "Contra" can pick: each group we fought, and inside one of several guilds, each of its guilds
  // (an alliance fights as one, but a caller wants to know how it went against each guild of it).
  function targetsOf(battle, theirGroups) {
    const out = [];
    for (const g of theirGroups) {
      out.push(g);
      if (g.guilds.size < 2) continue;
      for (const [guild, n] of [...g.guilds].sort((a, b) => b[1] - a[1])) {
        const windows = [];
        for (const e of battle.engagements || []) if (e.opponents.some((o) => (o || NO_GUILD) === guild)) windows.push([e.startSec, e.endSec]);
        // a guild not named in any engagement: the group's moments
        out.push({ key: g.key + '>' + guild, name: label(guild), guilds: new Map([[guild, n]]), players: n, windows: windows.length ? windows : g.windows, parent: g.key });
      }
    }
    return out;
  }
  // our side's name: its alliance (one alliance), else "Nosso lado"
  const ourSideName = (ourGroups) => (ourGroups.length === 1 ? ourGroups[0].name : L('Nosso lado'));

  // the comparison narrowed: our guild or side, against everyone or one group
  function focus(battle, range, players, ourGuild, group) {
    const inOurs = (guild) => !ourGuild || (guild || NO_GUILD) === ourGuild;
    const inTheirs = (guild) => !group || group.guilds.has(guild || NO_GUILD);
    const wins = group
      ? group.windows.map((w) => (range ? [Math.max(w[0], range[0]), Math.min(w[1], range[1])] : w)).filter((w) => w[1] >= w[0])
      : null;
    const inWins = (a, b) => !wins || wins.some((w) => b >= w[0] && a <= w[1]);
    // our deaths by them (one whose killer was not seen: when we were fighting them); their deaths by us
    const falls = battle.falls.filter((f) => (f.ours
      ? inOurs(f.victimGuild) && (f.by ? inTheirs(f.byGuild) : inWins(f.sec, f.sec))
      : inTheirs(f.victimGuild) && inOurs(f.byGuild)));
    // the per-player side rows (purges, cleanses, silences, reflect: sideRows) read only who is in the comparison,
    // and against one group only while we fought it
    const view = Object.assign({}, battle, { falls, score: null, sidesUnknown: true, narrow: { inOurs, inTheirs, wins } });
    const theirs = players.filter((p) => !p.friendly && inTheirs(p.guild));
    let ours = players.filter((p) => p.friendly && inOurs(p.guild));
    const s = battle.series;
    if (group && s && wins.length) {
      // our damage on them, exactly: who hit each of their players, in the windows
      const onThem = new Map();
      if (s.takenFrom) for (const victim of theirs) for (const r of s.takenFrom.rows[victim.name] || []) {
        const at = r[0] * s.sliceSeconds;
        if (!inWins(at, at + s.sliceSeconds)) continue;
        const who = s.takenFrom.names[r[1]];
        onThem.set(who, (onThem.get(who) || 0) + r[2]);
      }
      // the rest of our numbers: while we were fighting them
      const slices = new Set();
      for (const w of wins) for (let i = Math.floor(w[0] / s.sliceSeconds); i <= Math.floor(w[1] / s.sliceSeconds); i++) slices.add(i);
      ours = [];
      for (const p of battle.players) {
        if (!p.friendly || !inOurs(p.guild)) continue;
        const { m, active, seen } = metricsIn(battle, p.name, slices);
        if (s.takenFrom) m.damageToPlayers = onThem.get(p.name) || 0;
        m.kills = falls.filter((f) => !f.ours && f.type === 'death' && f.by === p.name).length;
        m.deaths = falls.filter((f) => f.ours && f.type === 'death' && f.victim === p.name).length;
        if (active || seen) ours.push(Object.assign({}, p, { m }));
      }
    }
    return { battle: view, players: ours.concat(theirs) };
  }

  // Who was in the fight: each side's groups (alliance → its guilds), players and kills / deaths, and who
  // killed whom between the groups. A group's line picks it in "Contra".
  function groupsPanel(battle, range, players, groups) {
    // a line's numbers: players, kills / deaths, damage dealt and taken, healing (what the recorders saw)
    const KEYS = ['players', 'kills', 'deaths', 'damage', 'taken', 'healing', 'cc', 'ccIn', 'potions'];
    const zero = () => Object.fromEntries(KEYS.map((k) => [k, 0]));
    const add = (into, x) => {
      for (const k of KEYS) into[k] += x[k] || 0;
      return into;
    };
    // kills and deaths between the two sides only, from the falls (the score's): a third party's kills
    // on another enemy group made the other side's lines add up to more than the score
    const killsBy = new Map(), deathsOf = new Map();
    for (const f of battle.falls) {
      if (f.type !== 'death' || (range && (f.sec < range[0] || f.sec > range[1]))) continue;
      if (f.by) killsBy.set(f.by, (killsBy.get(f.by) || 0) + 1);
      deathsOf.set(f.victim, (deathsOf.get(f.victim) || 0) + 1);
    }
    const seen = new Map();
    for (const p of players) {
      const k = (p.friendly ? 'o|' : 't|') + (p.guild || NO_GUILD);
      seen.set(k, add(seen.get(k) || zero(), {
          players: 1,
          kills: killsBy.get(p.name) || 0,
          deaths: deathsOf.get(p.name) || 0,
          damage: p.m.damageToPlayers,
          // from the other side's players, like the Dano column (mobs left out: a fight next to a boss
          // showed 297k taken when the enemy dealt 45k)
          taken: p.m.damageFromOpponents,
          healing: p.m.healing,
          cc: p.m.ccTotalSeconds,
          ccIn: p.m.ccReceivedSeconds,
          potions: p.m.potions,
        }));
    }
    const lines = groups.map((g) => {
      const guilds = [...g.guilds.keys()].map((name) => Object.assign({ name }, seen.get((g.friendly ? 'o|' : 't|') + name) || zero()))
        .filter((x) => x.players).sort((a, b) => b.players - a.players);
      return Object.assign({ guildLines: guilds }, g, guilds.reduce(add, zero()));
    }).filter((g) => g.players);
    const ours = lines.filter((g) => g.friendly);
    // of theirs, who we fought or a real group; the handful passing by, in one line
    const theirs = lines.filter((g) => !g.friendly && (g.fought || g.players >= REAL_GROUP));
    const passing = lines.filter((g) => !g.friendly && !g.fought && g.players < REAL_GROUP);
    // two groups only (us and them, one guild or alliance each): Nós × Eles says it all
    if (ours.length + theirs.length < 3 && lines.every((g) => g.guildLines.length < 2)) return '';
    const kd = (x) => '<span class="kd"><b class="t-good">' + x.kills + '</b> / <b class="t-bad">' + x.deaths + '</b></span>';
    const cells = (x, dim) => '<span class="num' + (dim ? ' dim' : '') + '">' + x.players + '</span>' + kd(x)
      + ['damage', 'taken', 'healing'].map((k) => '<span class="num' + (dim ? ' dim' : '') + '">' + (x[k] ? short(x[k]) : '—') + '</span>').join('')
      + ['cc', 'ccIn'].map((k) => '<span class="num' + (dim ? ' dim' : '') + '">' + (x[k] >= 0.5 ? Math.round(x[k]) + ' s' : '—') + '</span>').join('')
      + '<span class="num' + (dim ? ' dim' : '') + '">' + (x.potions || '—') + '</span>';
    const block = (g) => {
      const shown = g.guildLines.slice(0, 4), rest = g.guildLines.slice(4);
      const restLine = rest.length
        ? [Object.assign({ name: (rest.length === 1 ? L('+{n} guilda', { n: rest.length }) : L('+{n} guildas', { n: rest.length })), title: rest.map((x) => x.name).join(', ') }, rest.reduce(add, zero()))]
        : [];
      // the header's columns: name, players, kills / deaths, damage, damage taken, healing, CC, CC taken, potions
      const head = '<div class="grp-head grp-cols"><span class="grp-title"><span class="g-dot"></span><b class="grp-name">' + h(g.name) + '</b>'
        + (g.alliance ? '<span class="dim">' + L('aliança') + '</span>' : '') + '</span>' + cells(g, false) + '</div>';
      const guildRows = g.alliance || g.guildLines.length > 1
        ? '<ul class="grp-guilds">' + shown.concat(restLine).map((x) => '<li class="grp-cols"' + (x.title ? ' title="' + h(x.title) + '"' : '') + '><span>' + h(x.name) + '</span>' + cells(x, true) + '</li>').join('') + '</ul>'
        : '';
      return '<div class="grp ' + (g.friendly ? 'grp-ours' : 'grp-theirs') + '">' + head + guildRows + '</div>';
    };
    return '<div class="panel groups-panel"><div class="panel-head"><h2>' + L('Quem estava na luta') + tip(L('Cada lado por aliança (e as guildas dela), com o que os gravadores viram de cada uma. Para comparar só contra uma delas, use o filtro abaixo.')) + '</h2></div>'
      + '<div class="grp-list">'
      + '<div class="grp-cols grp-header"><span>' + L('Aliança / guilda') + '</span><span class="num">' + L('Jogadores') + '</span><span class="num">' + L('Abates / mortes') + tip(L('Abates: jogadores do outro lado que o grupo matou. Mortes: jogadores do grupo que morreram. Só o que os gravadores viram.')) + '</span>'
      + '<span class="num">' + L('Dano') + tip(L('Dano causado em jogadores do outro lado (mobs e reflexo não contam).')) + '</span>'
      + '<span class="num">' + L('Recebido') + tip(L('Dano que o grupo recebeu de jogadores do outro lado (mobs não contam; o reflexo das armaduras deles conta).')) + '</span>'
      + '<span class="num">' + L('Cura') + tip(L('Cura efetiva feita pelo grupo (sem o que passou da vida cheia).')) + '</span>'
      + '<span class="num">' + L('CC') + tip(L('Segundos de controle (stun, root, silence…) que o grupo aplicou no outro lado, pela duração nominal das skills.')) + '</span>'
      + '<span class="num">' + L('CC recebido') + tip(L('Segundos de controle que o grupo sofreu.')) + '</span>'
      + '<span class="num">' + L('Poções') + tip(L('Poções bebidas pelo grupo, vistas pelos gravadores.')) + '</span></div>'
      + '<p class="grp-side">' + h(L('Nosso lado')) + '</p>' + ours.map(block).join('')
      + '<p class="grp-side">' + h(L('Outro lado')) + '</p>' + theirs.map(block).join('')
      + (passing.length
        ? '<div class="grp grp-passing" title="' + h(passing.map((g) => g.name).join(', ')) + '"><div class="grp-head grp-cols"><span class="grp-title"><span class="g-dot"></span><span>' + (passing.length === 1 ? L('{n} grupo pequeno de passagem', { n: passing.length }) : L('{n} grupos pequenos de passagem', { n: passing.length })) + '</span></span>'
          + cells(passing.reduce(add, zero()), false) + '</div></div>'
        : '')
      + '</div></div>';
  }

  // the overview's comparison: who "Nós" and "Eles" are, then the panels, named after them
  function versusAll(battle, range, players) {
    const groups = groupsOf(battle);
    const ourGroups = groups.filter((g) => g.friendly);
    const theirGroups = groups.filter((g) => g.fought);
    const mine = myGuild(battle);
    const pick = pickOf(battle);
    const ourGuild = pick.ours === 'guild' && mine ? mine : null;
    const group = targetsOf(battle, theirGroups).find((g) => g.key === pick.theirs) || null;
    const v = ourGuild || group ? focus(battle, range, players, ourGuild, group) : { battle, players };
    // the headers say who: our guild or side, their group (or their side when it is one alliance)
    const usBefore = US, themBefore = THEM;
    const enemyGroups = groups.filter((g) => !g.friendly);
    US = ourGuild ? label(ourGuild) : SIDE ? US : ourSideName(ourGroups);
    // their side named when it is one group we fought (passers-by aside)
    THEM = group ? group.name : theirGroups.length === 1 ? theirGroups[0].name : enemyGroups.length === 1 ? enemyGroups[0].name : THEM;
    try {
      // who was in the fight first, then who "Nós" and "Eles" are, then the comparison of the two
      return groupsPanel(battle, range, players, groups)
        + focusBar(battle, ourGroups, mine, theirGroups, US, THEM)
        + versusView(v.battle, range, v.players) + roleDuel(v.battle, range, v.players);
    } finally {
      US = usBefore;
      THEM = themBefore;
    }
  }

  function sum1(m) { return [...m.values()].reduce((n, v) => n + v, 0); }
  /**
   * The Brawl data's per-player side rows ([slice, side, ally or foe, ...]) summed per player and side, in the range
   * and the comparison (focus: our guild, their group and while we fought it). The value is the row's last column;
   * pick(r) keeps some rows; unnamed(who) names a negative index (a Demon not seen), else it is left out.
   */
  function sideRows(battle, rows, range, pick, unnamed) {
    const B = battle.style.brawl;
    const sl = B.sliceSeconds;
    const n = battle.narrow;
    const guildOf = new Map(battle.players.map((p) => [(p.friendly ? 'o|' : 't|') + p.name, p.guild]));
    const out = { ours: new Map(), theirs: new Map() };
    for (const r of rows) {
      if (pick && !pick(r)) continue;
      const a = r[0] * sl, b = a + sl;
      if (!inRange(range, a, b)) continue;
      if (n && n.wins && !n.wins.some((w) => b >= w[0] && a <= w[1])) continue;
      const ours = r[1] === 0;
      const name = r[2] < 0 ? (unnamed ? unnamed(r[2]) : null) : (ours ? B.allies : B.foes || [])[r[2]];
      if (!name) continue;
      // a named player out of the guild or group compared is left out; the unnamed rows only when no guild narrows the side
      if (n) {
        const keep = ours ? n.inOurs : n.inTheirs;
        const guild = r[2] < 0 ? null : guildOf.get((ours ? 'o|' : 't|') + name);
        if (!keep(r[2] < 0 ? undefined : guild)) continue;
      }
      const m = out[ours ? 'ours' : 'theirs'];
      m.set(name, (m.get(name) || 0) + r[r.length - 1]);
    }
    return out;
  }
  /** Effective purges and cleanses per player and side, in the range (null: a report from before they were kept). */
  function cleansDone(battle, range) {
    const B = battle.style && battle.style.brawl;
    if (!B || !B.cleansDone) return null;
    return { purge: sideRows(battle, B.cleansDone, range, (r) => r[3] === 0), cleanse: sideRows(battle, B.cleansDone, range, (r) => r[3] === 1) };
  }
  const DEMON_UNSEEN = L('Demon não visto');
  const DEMONS = new Set([DEMON_UNSEEN]);
  /** Enemies silenced and the Demon Armors' reflect per player and side (null each: a report from before they were kept). */
  function sideFeats(battle, range) {
    const B = battle.style && battle.style.brawl;
    if (!B) return { silenced: null, reflected: null };
    const demons = (who) => (who === -2 ? DEMON_UNSEEN : null);
    return {
      // none in the whole fight (no silence, no Demon Armor): no line, no column
      silenced: B.silenced && B.silenced.length ? sideRows(battle, B.silenced, range) : null,
      reflected: B.reflected && B.reflected.length ? sideRows(battle, B.reflected, range, null, demons) : null,
    };
  }
  /** Who silenced the enemies or whose Demon Armor sent damage back, on each side. */
  function featCard(battle, done, what) {
    const silence = what === 'silenced';
    return cardBtn(richCard(silence ? L('Silêncios') : L('Dano refletido'),
      silence ? L('Inimigos que cada jogador silenciou (Orbe Arcano, Urro de Batalha, Choque Mágico…): cada inimigo conta um por uso, só quando o silêncio pegou de fato.')
        : L('Dano que a Armadura Demoníaca devolveu nos inimigos, creditado a quem usou a Demoníaca. Com dois ou mais canalizando ao mesmo tempo, o dano é dividido igual entre eles.'),
      cardList(battle, US, 'ours', done[what].ours, silence ? num : short, 8, DEMONS) + cardList(battle, THEM, 'theirs', done[what].theirs, silence ? num : short, 8, DEMONS)), L('Ver quem fez'));
  }

  /** Who made a side's effective purges or cleanses, on each side ('purge' | 'cleanse'). */
  function cleansCard(battle, done, what) {
    const purge = what === 'purge';
    return cardBtn(richCard(purge ? L('Purges efetivos') : L('Limpezas efetivas'),
      purge ? L('Inimigos que perderam um buff, escudo ou velocidade por cada jogador. Purge que não achou nada para tirar não conta.')
        : L('Aliados (ou ele mesmo) que tiveram CC ou debuff tirado por cada jogador. Limpeza usada sem nada para tirar não conta.'),
      cardList(battle, US, 'ours', done[what].ours, num, 8) + cardList(battle, THEM, 'theirs', done[what].theirs, num, 8)), L('Ver quem fez'));
  }
  /** The role duel's whole-side lines (purges, cleanses): the same card, or none in an older report. */
  function sideCardBtn(battle, range, metric) {
    if (metric.key === 'silenced' || metric.key === 'reflected') {
      const feats = sideFeats(battle, range);
      return feats[metric.key] ? featCard(battle, feats, metric.key) : '';
    }
    const done = cleansDone(battle, range);
    if (!done) return '';
    return metric.key === 'purges' ? cleansCard(battle, done, 'purge') : metric.key === 'cleanses' ? cleansCard(battle, done, 'cleanse') : '';
  }

  function versusView(battle, range, players) {
    const ours = players.filter((p) => p.friendly), theirs = players.filter((p) => !p.friendly);
    const { kills, deaths } = score(battle, range, players);
    const sd = sides(battle, range);
    const rows = [
      [L('Abates'), L('inimigos que morreram pelas mãos do lado (derrubados não contam)'), kills, deaths, 'more', num],
      [L('Dano causado'), L('dano em jogadores do outro lado; mobs e reflexo de dano não contam'), sum(ours, 'damageToPlayers'), sum(theirs, 'damageToPlayers'), 'more', short],
      [L('Cura'), L('cura efetiva (sem o que passou da vida cheia)'), sum(ours, 'healing'), sum(theirs, 'healing'), 'more', short],
      ['Overheal', L('cura além da vida que faltava'), sum(ours, 'overhealing'), sum(theirs, 'overhealing'), 'less', short],
      [L('CC aplicado'), L('segundos de controle nas skills (nominal)'), sum(ours, 'ccTotalSeconds'), sum(theirs, 'ccTotalSeconds'), 'more', (v) => Math.round(v) + ' s'],
      [L('Poções'), L('poções bebidas na luta, vistas pelos gravadores'), sum(ours, 'potions'), sum(theirs, 'potions'), 'more', num],
    ];
    // purges and cleanses that served (the game took something off), and who did them on each side
    const done = cleansDone(battle, range);
    if (done) {
      rows.push(
        ['Purges', L('purges que tiraram algo de fato (buff, escudo, cura ou velocidade) de um inimigo; cada inimigo purgado conta um'), sum1(done.purge.ours), sum1(done.purge.theirs), 'more', num,
          cleansCard(battle, done, 'purge')],
        ['Cleanses', L('limpezas que tiraram algo de fato (CC ou debuff) de um aliado; cada aliado limpo conta um'), sum1(done.cleanse.ours), sum1(done.cleanse.theirs), 'more', num,
          cleansCard(battle, done, 'cleanse')],
      );
    } else if (sd) rows.push(
      ['Purges', L('buffs tirados do outro lado'), sd.ours.purges, sd.theirs.purges, 'more', num],
      ['Cleanses', L('efeitos negativos (CC, slow, debuffs) tirados dos próprios aliados'), sd.ours.cleanses, sd.theirs.cleanses, 'more', num],
    );
    // silences that took and the Demon Armors' reflect, and who (older reports: not shown; both 0: nothing to show)
    const feats = sideFeats(battle, range);
    const featRow = (what, label, hint, fmt) => {
      const m = feats[what];
      if (!m) return;
      const a = sum1(m.ours), b = sum1(m.theirs);
      if (a + b > 0) rows.push([label, hint, a, b, 'more', fmt, featCard(battle, feats, what)]);
    };
    featRow('silenced', L('Silêncios'), L('inimigos silenciados (cada um conta um por uso; só quando o silêncio pegou)'), num);
    featRow('reflected', L('Dano refletido'), L('dano que a Armadura Demoníaca devolveu em quem bateu'), short);
    // allies whose hits were out of the recorders' view (a big fight, few recording): our damage is undercounted,
    // so the damage line names no winner and says why
    const unseen = ours.filter((p) => battle.breakdowns && battle.breakdowns[p.name] && battle.breakdowns[p.name].hitsUnseen).length;
    const damageLabel = L('Dano causado');
    const body = rows.map((r) => {
      const total = Math.max(1, r[2] + r[3]);
      const undercounted = unseen >= UNDERCOUNT_ALLIES && r[0] === damageLabel;
      const win = undercounted || r[4] === 'none' || r[2] === r[3] ? 'none' : (r[2] > r[3]) === (r[4] === 'more') ? 'ours' : 'theirs';
      const bars = r[2] + r[3] === 0
        ? '<span class="vb vb-zero"></span>'
        : '<span class="vb vb-ours" style="--w:' + (r[2] / total * 100).toFixed(1) + '%"></span><span class="vb vb-theirs" style="--w:' + (r[3] / total * 100).toFixed(1) + '%"></span>';
      return '<tr class="win-' + win + '"><th scope="row"' + (r[1] ? ' title="' + h(r[1]) + '"' : '') + '>' + h(r[0]) + (r[6] || '') + '</th>'
        + '<td class="num v-ours">' + r[5](r[2]) + '</td>'
        + '<td class="vs-bar">' + bars + '</td>'
        + '<td class="num v-theirs">' + r[5](r[3]) + '</td></tr>';
    }).join('');
    return '<div class="panel versus-panel"><div class="panel-head"><h2>' + h(US) + ' × ' + THEM + tip(L('Os dois lados lado a lado, contando só o que os gravadores viram. O lado de quem gravou costuma ser mais visto que o outro: a diferença de cobertura pesa a favor de quem tem mais gente gravando. Com um trecho escolhido no gráfico da luta, só o trecho.')) + ('</h2><p class="hint">' + L('em destaque o lado que levou a melhor em cada linha · visto pelos gravadores') + '</p></div>')
      + '<table class="versus-table"><thead><tr><th></th><th class="num">' + h(US) + '</th><th></th><th class="num">' + THEM + '</th></tr></thead><tbody>' + body + '</tbody></table>'
      + (unseen >= UNDERCOUNT_ALLIES ? '<p class="hint">' + L('{n} aliados tiveram os acertos fora da visão da gravação: o nosso dano aparece menor do que foi. Os abates dizem melhor quem levou a melhor.', { n: unseen }) + '</p>' : '')
      + '</div>';
  }

`
