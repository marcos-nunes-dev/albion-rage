// Part of the report's browser script (client.ts): how a player is read (lens), a group's brawl, its pressure, a player's presence.
// It runs in the script's one scope, after the parts before it (client.ts lists the order). Plain JavaScript
// in a string: no backticks.

export const BRAWL_NUMBERS_JS = String.raw`
  /** How a player is read in the mode shown: by the drops ('count') or by the brawl numbers ('brawl'). */
  // the median presence of our damage dealers in a big fight (60+ of ours), the bar a player is read against; null otherwise
  const presenceMedians = new WeakMap();
  function presenceMedian(battle) {
    if (presenceMedians.has(battle)) return presenceMedians.get(battle);
    const ours = battle.players.filter((p) => p.friendly);
    let med = null;
    if (ours.length >= 60) {
      const shares = ours.filter((p) => !fixedRole(battle, p.name)).map((p) => presenceOf(battle, null, p.name)).filter(Boolean).map((x) => x.share).sort((a, b) => a - b);
      if (shares.length >= 10) med = shares[Math.floor(shares.length / 2)];
    }
    presenceMedians.set(battle, med);
    return med;
  }

  function lensOf(battle, name) {
    const mode = modeOf(battle);
    if (mode !== 'mixed') return mode;
    if (fixedRole(battle, name)) return 'count';
    const own = settingsOf(battle).players[name];
    return (own && own.style) || baseStyle(battle, name);
  }
  const groupOf = (battle, p) => { const own = settingsOf(battle).players[p.name]; return (own && own.group) || p.guild || L('Sem guilda'); };

  // fighting slices (the analysis' fight windows), per slice length
  function fightSlicesOf(battle, sl) {
    const out = new Set();
    for (const w of battle.fight || []) for (let s = Math.floor(w[0] / sl); s * sl < w[1]; s++) out.add(s);
    return out;
  }
  // a group's brawl over the stretch shown: our damage per enemy, what healed them, their side's healing
  function brawlOf(battle, range, members) {
    const B = battle.style.brawl, sl = B.sliceSeconds, S = battle.series;
    const inR = (s) => inRange(range, s * sl, s * sl + sl);
    const allyIdx = new Map();
    B.allies.forEach((n, i) => { if (members.has(n)) allyIdx.set(i, n); });
    const target = new Map(), slices = new Map(), ally = new Map(), pairs = new Map(), byAlly = new Map(), rest = new Map();
    for (const row of B.hits) {
      const s = row[0], a = row[1], t = row[2], d = row[3];
      if (!allyIdx.has(a) || !inR(s)) continue;
      // target -1: an ally's small hits in the slice, summed: damage, but on nobody in particular
      if (t < 0) {
        const x = ally.get(allyIdx.get(a)) || { damage: 0, cloth: 0, targets: new Set() };
        x.damage += d;
        ally.set(allyIdx.get(a), x);
        rest.set(s, (rest.get(s) || 0) + d);
        continue;
      }
      target.set(t, (target.get(t) || 0) + d);
      // who of ours hit this target, and where each of ours put their damage
      const who = allyIdx.get(a), tg = (B.targets[t] || {}).name || '?';
      const onT = pairs.get(t) || new Map();
      onT.set(who, (onT.get(who) || 0) + d);
      pairs.set(t, onT);
      const mine = byAlly.get(who) || new Map();
      mine.set(tg, (mine.get(tg) || 0) + d);
      byAlly.set(who, mine);
      const m = slices.get(s) || new Map();
      m.set(t, (m.get(t) || 0) + d);
      slices.set(s, m);
      const x = ally.get(allyIdx.get(a)) || { damage: 0, cloth: 0, targets: new Set() };
      x.damage += d;
      x.targets.add(t);
      if ((B.targets[t] || {}).armor === 'cloth') x.cloth += d;
      ally.set(allyIdx.get(a), x);
    }
    const healed = new Map();
    for (const row of B.healed) if (inR(row[0])) healed.set(row[1], (healed.get(row[1]) || 0) + row[2]);
    const total = [...target.values()].reduce((n, v) => n + v, 0);
    const armor = { cloth: 0, leather: 0, plate: 0, other: 0 };
    for (const [t, d] of target) armor[(B.targets[t] || {}).armor || 'other'] += d;
    const busy = [...slices.values()].filter((m) => [...m.values()].reduce((a, b) => a + b, 0) >= 3000);
    const focus = busy.length ? {
      targets: busy.reduce((n, m) => n + m.size, 0) / busy.length,
      top: busy.reduce((n, m) => { const v = [...m.values()]; return n + Math.max(...v) / v.reduce((a, b) => a + b, 0); }, 0) / busy.length,
    } : null;
    // their healers' healing and the group's damage taken, per slice, from the players' series
    const healerHeal = new Map(), taken = new Map(), fighting = fightSlicesOf(battle, sl);
    if (S) for (const p of battle.players) {
      const rows = S.players[p.name] || [];
      if (!p.friendly) {
        for (const r of rows) {
          if (inR(r[0]) && fighting.has(r[0])) healerHeal.set(p.name, (healerHeal.get(p.name) || 0) + (r[2] || 0));
        }
      } else if (members.has(p.name)) for (const r of rows) taken.set(r[0], (taken.get(r[0]) || 0) + (r[12] || 0));
    }
    const windows = (battle.fight || []).filter((w) => inRange(range, w[0], w[1])).map((w) => {
      let dmg = 0, heal = 0, hurt = 0;
      const first = Math.floor(w[0] / sl), inW = (slice) => slice >= first && slice * sl < w[1] && inR(slice);
      const hitHere = new Set();
      for (let s = first; s * sl < w[1]; s++) {
        if (!inR(s)) continue;
        const m = slices.get(s);
        if (m) for (const [t, v] of m) { dmg += v; hitHere.add(t); }
        dmg += rest.get(s) || 0;
        hurt += taken.get(s) || 0;
      }
      // the healing that undid this group's damage: what the enemies it hit got back in the window (another
      // group's targets, healed on another flank, are not this group's business)
      for (const row of B.healed) if (inW(row[0]) && hitHere.has(row[1])) heal += row[2];
      // who of ours hit most, and who of theirs healed most, in this window
      const dealers = new Map(), healers = new Map();
      for (const row of B.hits) if (allyIdx.has(row[1]) && inW(row[0])) dealers.set(allyIdx.get(row[1]), (dealers.get(allyIdx.get(row[1])) || 0) + row[3]);
      if (S) for (const p of battle.players) if (!p.friendly) for (const r of S.players[p.name] || []) if (r[2] && inW(r[0])) healers.set(p.name, (healers.get(p.name) || 0) + r[2]);
      return { from: w[0], to: w[1], dmg, heal, hurt, dealers, healers };
    });
    const near = B.near.filter((n) => inRange(range, n[1], n[1]) && n.slice(4).some((a) => allyIdx.has(a)));
    return { B, target, healed, total, armor, focus, windows, near, ally, allyIdx, healerHeal, pairs, byAlly };
  }
  // "Dano × cura deles" (analysis totals.ts brawlPressure): the Brawl windows of these of ours (null: our whole
  // side) summed; the whole fight's is the analysis' own number
  function pressureIn(battle, range, members) {
    if (!battle.style || !battle.style.brawl) return null;
    if (!range && !members && battle.pressure !== undefined) return battle.pressure;
    const x = brawlOf(battle, range, members || new Set(battle.players.filter((p) => p.friendly).map((p) => p.name)));
    return { dealt: x.windows.reduce((n, w) => n + w.dmg, 0), healedBack: x.windows.reduce((n, w) => n + w.heal, 0) };
  }
  // how much of the fight a player spent hitting someone (slices they were seen in while the sides fought)
  function presenceOf(battle, range, name) {
    const S = battle.series;
    if (!S) return null;
    const sl = S.sliceSeconds, fs = fightSlicesOf(battle, sl);
    const rows = new Map((S.players[name] || []).map((r) => [r[0], r]));
    // dead or out of sight (the dialog's spans): those slices do not count
    const bd = battle.breakdowns && battle.breakdowns[name];
    const off = bd ? (bd.dead || []).concat(bd.unseen || []) : [];
    const away = (s) => off.some((x) => s * sl + sl / 2 >= x[0] && s * sl + sl / 2 <= x[1]);
    let seen = 0, hit = 0, dmg = 0;
    for (const s of S.seen[name] || []) {
      if (!fs.has(s) || !inRange(range, s * sl, s * sl + sl) || away(s)) continue;
      seen++;
      const r = rows.get(s);
      if (r && r[1] > 0) { hit++; dmg += r[1]; }
    }
    return seen ? { share: hit / seen, perMin: dmg / ((seen * sl) / 60), seen } : null;
  }
`
