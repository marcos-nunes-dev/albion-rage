// Part of the report's browser script (client.ts): the enemy engage ally by ally, and the pace of the help that came.
// It runs in the script's one scope, after the parts before it (client.ts lists the order). Plain JavaScript
// in a string: no backticks.

export const PHASE_DEFENSE_JS = String.raw`
  const SLOW_HELP_MS = 1500;
  function helpPace(x) {
    const ready = x.readyMs == null ? L('skill pronta antes do engage (nenhum uso anterior visto)')
      : x.readyMs < -5000 ? L('skill pronta antes do engage') : L('skill pronta desde ') + fmtMs(x.readyMs) + L(' (estimado)');
    const e = x.earliest;
    if (!e) return { slow: false, text: '<span style="opacity:.8">' + ready + '</span>' };
    const wait = x.offsetMs - e.offsetMs;
    const where = e.distance == null ? L('posição dele ou do aliado não vista')
      : L('estava a ') + dec1(e.distance) + L(' m (alcance ≈ ') + dec1(e.reach) + ' m)' + (e.distance > e.reach ? L(': fora do alcance') : '');
    const slow = e.distance != null && e.distance <= e.reach && wait > SLOW_HELP_MS;
    return { slow, text: '<span style="opacity:.8">' + ready + '<br>' + L('podia ajudar desde {t}', { t: fmtMs(e.offsetMs) }) + ' · ' + where
      + '<br>' + L('chegou {t} depois', { t: fmtMs(wait) }) + (slow ? (': <b>' + L('podia ter ajudado antes') + '</b>') : '') + '</span>' };
  }
  const SELF_KIND = { potion: L('Poção'), armor: L('Armadura'), head: L('Capacete'), shoes: L('Botas'), food: L('Comida') };
  function defense(el, phase, t) {
    const d = phase.defense;
    const seq = (d.enemyAttack && d.enemyAttack.sequence) || d.enemies.map((e) => ({ name: e.name, guild: e.guild, spell: e.spell, offsetMs: e.offsetMs, damage: 0, victims: [] }));
    const hitAt = new Map();
    seq.forEach((e) => { for (const v of e.victims || []) if (!hitAt.has(v)) hitAt.set(v, e.offsetMs); });
    const first = (s) => hitAt.has(s.name) ? hitAt.get(s.name) : s.fall ? s.fall.offsetMs : (s.actions[0] || { offsetMs: 0 }).offsetMs;
    // one player picked in the chart's select: their own lane, and the lanes of the allies they helped
    const only = laneFilter.get(phase.id) || '';
    const helpedBy = (s, name) => (s.helpTimeline || []).some((x) => x.name === name);
    const victims = (d.survival || []).filter((s) => s.hit || s.fall).filter((s) => keep(s))
      .filter((s) => !only || s.name === only || helpedBy(s, only)).sort((a, b) => first(a) - first(b));
    const victimNames = new Set(victims.map((s) => s.name));
    const reactions = d.players.filter(keep).filter((r) => !only || r.name === only);
    const defenders = reactions.filter((r) => !victimNames.has(r.name));
    if (!victims.length && !defenders.length && (d.survival || []).length) return noMatch();
    const lanes = [{ name: L('Inimigos'), status: '' }]
      .concat(victims.map((s) => ({ name: s.name, status: '', tone: s.died ? 'bad' : '' })))
      .concat(defenders.map((r) => ({ name: r.name, status: r.status })));
    el.style.setProperty('--lanes', lanes.length);
    const points = [];
    seq.forEach((e, i) => {
      const who = (e.victims || []).length ? L('acertou ') + e.victims.map(h).join(', ') : L('nenhum acerto visto');
      points.push({ lane: L('Inimigos'), x: e.offsetMs, kind: 'enemy', color: t.taken, label: String(i + 1),
        tip: card(phase.gear, e.name, e.spell, ['#' + (i + 1) + ' · ' + fmtMs(e.offsetMs) + L(' do engage') + (e.damage ? ' · ' + e.damage.toLocaleString(LOCALE) + L(' de dano') : ''), who], e.guild) });
      for (const v of e.victims || []) if (victimNames.has(v))
        points.push({ lane: v, x: e.offsetMs, kind: 'enemy', color: t.taken, size: 9,
          tip: card(phase.gear, e.name, e.spell, ['#' + (i + 1) + ' ' + L('acertou ') + '<b>' + h(v) + '</b> · ' + fmtMs(e.offsetMs)], e.guild) });
    });
    for (const s of victims) {
      for (const a of s.actions) points.push({ lane: s.name, x: a.offsetMs, kind: 'self', symbol: 'rect', size: 10, color: t.good,
        tip: card(phase.gear, s.name, a.spell, [(SELF_KIND[a.kind] || a.kind) + L(' · usou em si ') + fmtMs(a.offsetMs)]) });
      for (const x of s.helpTimeline || []) {
        if (only && s.name !== only && x.name !== only) continue;
        const pace = helpPace(x);
        points.push({ lane: s.name, x: x.offsetMs, kind: 'help', size: 10, color: t.dealt, ring: pace.slow ? t.warn : null,
          tip: card(phase.gear, x.name, x.spell, [L('ajudou') + ' <b>' + h(s.name) + '</b> · ' + fmtMs(x.offsetMs) + (x.healing ? L(' · curou ') + x.healing.toLocaleString(LOCALE) : ''), pace.text]) });
      }
      if (s.fall) points.push({ lane: s.name, x: s.fall.offsetMs, kind: 'fall', color: s.fall.type === 'death' ? t.bad : t.warn,
        tip: '<b>' + h(s.name) + '</b> · ' + (s.fall.type === 'death' ? L('morreu') : L('derrubado')) + ' ' + fmtMs(s.fall.offsetMs) + (s.fall.by ? L(' · por ') + h(s.fall.by) : '') });
    }
    // on the engage's timeline (from its first skill); older reports: the offset from the landing, the landing at 0
    for (const r of reactions) if (r.offsetMs != null)
      points.push({ lane: r.name, x: r.atMs != null ? r.atMs : r.offsetMs + (d.landedOffsetMs || 0), kind: 'effect', symbol: 'diamond', size: 14, color: r.color, bad: BAD.has(r.status),
        tip: card(phase.gear, r.name, r.spell, [h(r.roleLabel) + ' · ' + fmtMs(r.offsetMs) + ' · ' + DEFENSE_STATUS[r.status]]) });
    // a poke opened it seconds before the dive: where the dive landed, the moment the defenses are timed from
    const marks = [{ x: 0, label: L('Engage') }].concat(d.landedOffsetMs > 0 ? [{ x: d.landedOffsetMs, label: L('Pouso') }] : []);
    return lanesChart(t, lanes, points, { marks, bands: [], bandColor: 'transparent' }, el);
  }

`
