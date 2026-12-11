// Part of the report's browser script (client.ts): the drop skill by skill, its zero, the player and layer filters, the legends' place.
// It runs in the script's one scope, after the parts before it (client.ts lists the order). Plain JavaScript
// in a string: no backticks.

export const PHASE_TIMELINE_JS = String.raw`
  // The drop skill by skill: one lane per player in the order they first used their skill; each use is
  // its skill icon where it landed (its number in the drop), a dotted line from the cast (◇), faded
  // when it hit nobody; on top, the enemy defenses (burned before / up in the drop) and the enemies
  // that fell. 0 = the drop's first skill. No right or wrong: the reader knows the plan.
  const COMBO_ICON = 15;
  function timeline(el, phase, t) {
    const a = phase.attack;
    const all = a.sequence || [];
    const only = laneFilter.get(phase.id) || '';
    const uses = all.filter((e) => nameMatches(norm(e.name)) && (!only || e.name === only));
    if (!uses.length) return all.length ? noMatch() : L('Nenhuma skill de drop vista.');
    const landedAt = (e) => (e.effectMs != null ? e.effectMs : e.castMs);
    // 0 = the drop's first skill, or the skill the reader clicked (clicking it again goes back)
    const picked = all[timelineZero.get(phase.id)];
    const ref = picked ? landedAt(picked) : Math.min(...all.map(landedAt));
    const order = new Map(all.map((e, i) => [e, i + 1]));
    const setup = (a.setup || []).filter((x) => nameMatches(norm(x.name)) && (!only || x.name === only));
    const names = [...new Set(uses.map((e) => e.name).concat(setup.map((x) => x.name)))];
    const lanes = [{ name: L('Inimigos'), status: '' }].concat(names.map((n) => ({ name: n, status: '', tone: uses.some((e) => e.name === n && e.role) ? '' : 'muted' })));
    el.style.setProperty('--lanes', lanes.length);
    const points = [], links = [], icons = [];
    for (const e of uses) {
      const at = landedAt(e) - ref;
      const hit = e.effectMs != null || e.enemies > 0;
      const lines = ['#' + order.get(e) + ' · ' + fmtMs(at) + (e.roleLabel ? ' · ' + h(e.roleLabel) : e.job ? ' · ' + h(e.job) : L(' · sem função de drop')),
        hit ? L('acertou ') + (e.victims && e.victims.length ? e.victims.map(h).join(', ') : e.enemies + (e.enemies > 1 ? L(' inimigos') : L(' inimigo'))) + (e.damage ? ' · ' + e.damage.toLocaleString(LOCALE) + L(' de dano') : '')
          : ('<span style="opacity:.75">' + L('nenhum acerto visto (errou, ou acertou fora da visão de quem gravava)') + '</span>')];
      if (e.effectMs != null && e.castMs < e.effectMs - 60) {
        points.push({ lane: e.name, x: e.castMs - ref, kind: 'cast', tip: card(phase.gear, e.name, e.spell, ['Cast · ' + fmtMs(e.castMs - ref)]) });
        links.push([[e.castMs - ref, e.name], [at, e.name]]);
      }
      lines.push('<span style="opacity:.75">' + (e === picked ? L('clique para voltar o 0 para a 1ª skill') : L('clique para medir a partir desta skill')) + '</span>');
      icons.push({ value: [at, e.name], seq: all.indexOf(e), tip: card(phase.gear, e.name, e.spell, lines),
        symbol: 'image://' + RENDER + 'spell/' + encodeURIComponent(e.spell) + '.png?size=56', symbolSize: 24, itemStyle: { opacity: hit ? 1 : 0.35 },
        label: { show: true, formatter: String(order.get(e)), position: 'top', distance: 1, fontSize: 10, fontWeight: 700, color: hit ? t.text2 : t.text3, fontFamily: t.font } });
    }
    // the rest of each player's combo around the drop (boots, helmet, Q/W, potion…): small icons with
    // their key, faded a little; the drop skill itself is the big icon
    const combo = [];
    for (const name of names) for (const c of (a.combos || {})[name] || []) {
      const at = c.castMs - ref;
      if (uses.some((e) => e.name === name && Math.abs(e.castMs - c.castMs) < 80)) continue;
      // a setup skill is drawn as setup (in color) instead
      if (setup.some((x) => x.name === name && x.spell === c.spell && Math.abs(x.castMs - c.castMs) < 2000)) continue;
      const key = keyOf(phase.gear[name], c.spell);
      combo.push({ value: [at, name], tip: card(phase.gear, name, c.spell, [L('usou ') + fmtMs(at) + (key ? L(' · tecla ') + h(key) : '')]),
        symbol: 'image://' + RENDER + 'spell/' + encodeURIComponent(c.spell) + '.png?size=32', symbolSize: COMBO_ICON,
        label: { show: !!key, formatter: key || '', position: 'bottom', distance: 1, fontSize: 9, fontWeight: 700, color: t.text3, fontFamily: t.font } });
      points.push({ lane: name, x: at, kind: 'none' });
    }
    // the setup: CC or purge on enemies from skills other than the drop skill, in color with its effect
    for (const x of setup) {
      const at = x.castMs - ref;
      const effect = (data.effectLabels || {})[x.effect] || x.effect;
      combo.push({ value: [at, x.name], tip: card(phase.gear, x.name, x.spell, ['setup · ' + h(effect) + L(' em ') + x.enemies.map(h).join(', ') + ' · ' + fmtMs(at)]),
        symbol: 'image://' + RENDER + 'spell/' + encodeURIComponent(x.spell) + '.png?size=40', symbolSize: 18,
        label: { show: true, formatter: effect, position: 'bottom', distance: 1, fontSize: 9, fontWeight: 700, color: t.warn, fontFamily: t.font } });
      points.push({ lane: x.name, x: at, kind: 'none' });
    }
    // enemy defenses: offsets are from our first hit
    const hits = all.filter((e) => e.effectMs != null).map((e) => e.effectMs);
    const firstHit = hits.length ? Math.min(...hits) - ref : 0;
    for (const d of a.enemyDefenses || []) points.push({ lane: L('Inimigos'), x: firstHit + d.offsetMs, kind: 'enemy', symbol: 'roundRect', size: 11,
      color: d.timing === 'burned' ? t.good : t.bad,
      tip: card(phase.gear, d.name, d.spell, [h(d.label) + ' · ' + fmtMs(firstHit + d.offsetMs) + ' · ' + (d.timing === 'burned' ? L('queimada antes do drop') : L('ativa quando o drop caiu'))], d.guild) });
    for (const f of (a.followUp && a.followUp.falls) || []) points.push({ lane: L('Inimigos'), x: f.offsetMs - ref, kind: 'fall', color: f.type === 'death' ? t.good : t.warn,
      tip: '<b>' + h(f.name) + '</b> · ' + (f.type === 'death' ? L('morreu') : L('derrubado')) + ' ' + fmtMs(f.offsetMs - ref) + (f.by ? L(' · por ') + h(f.by) : '') });
    // the icons widen the axis like any point
    const option = lanesChart(t, lanes, points.concat(icons.map((i) => ({ lane: i.value[1], x: i.value[0], kind: 'none' }))), { marks: [{ x: 0, label: picked ? spell(picked.spell) : L('1ª skill') }], bands: [], bandColor: 'transparent' }, el);
    option.series[1].data = option.series[1].data.filter((d) => d.kind !== 'none');
    option.series.push(
      { type: 'lines', coordinateSystem: 'cartesian2d', silent: true, z: 2, data: links.map((c) => ({ coords: c })), lineStyle: { color: t.text3, width: 1.5, type: 'dotted', opacity: 0.9 } },
      // grey and faint until hovered (styles.ts: their size=32 images), the drop skill in color
      { type: 'scatter', name: 'combo', z: 4, emphasis: { scale: false }, data: combo },
      { type: 'scatter', name: 'skills', z: 5, data: icons },
    );
    option.onClick = (p) => {
      if (p.seriesName !== 'skills' || p.data.seq == null) return;
      if (timelineZero.get(phase.id) === p.data.seq) timelineZero.delete(phase.id);
      else timelineZero.set(phase.id, p.data.seq);
      // the phase's tables measure from the same 0 (data-ms: the moment in the sequence's own time)
      const zero = all[timelineZero.get(phase.id)];
      const to = zero ? landedAt(zero) : Math.min(...all.map(landedAt));
      const card = document.getElementById(phase.id);
      if (card) for (const td of card.querySelectorAll('td[data-ms]')) td.textContent = fmtMs(Number(td.dataset.ms) - to);
      scheduleRender();
    };
    return option;
  }
  // the timeline's 0 picked by the reader: per phase, the index of the skill in its sequence
  const timelineZero = new Map();


  // The engage ally by ally: the enemy skills in order on top (numbered like the table and the map);
  // then one lane per ally it hit, first hit first: the skills that hit them (▲ with their number),
  // what they used themselves (■ potion, armor…), the help that came from others (●, who and with
  // what), when they fell (✕); and the defensive roles' reaction (◆) on their own lane.
  // the chart's select (one player): per phase
  const laneFilter = new Map();
  document.addEventListener('change', (ev) => {
    const sel = ev.target.closest && ev.target.closest('[data-lane-filter]');
    if (!sel) return;
    laneFilter.set(sel.dataset.laneFilter, sel.value);
    for (const other of document.querySelectorAll('[data-lane-filter]')) if (other.dataset.laneFilter === sel.dataset.laneFilter) other.value = sel.value;
    // the phase's tables follow too: only that player's rows
    const card = document.getElementById(sel.dataset.laneFilter);
    const key = norm(sel.value);
    if (card) for (const row of card.querySelectorAll('tr[data-player], li[data-player]')) row.classList.toggle('pick-hidden', !!key && row.dataset.player !== key);
    if (typeof applyFilter === 'function') applyFilter();
    else scheduleRender();
  });
  // Could the help have come earlier? The earliest it could (the helper's skill ready and the ally
  // already hit) and whether the helper was within the skill's reach of the ally then. Slow = ready,
  // in reach, and still 1.5 s+ later. Unknown positions are never called slow.
  // Layers of a chart, from the checkboxes in its legend (per phase): { series name: shown }
  function layersOf(phaseId) {
    const out = {};
    for (const box of document.querySelectorAll('[data-layer]')) if (box.dataset.layerPhase === phaseId) out[box.dataset.layer] = box.checked;
    return out;
  }
  document.addEventListener('change', (ev) => {
    if (ev.target.dataset && ev.target.dataset.layer != null) scheduleRender();
  });
  // a legend near the right edge opens to the left (no popover past the screen)
  const placeLegend = (ev) => {
    const lg = ev.target.closest && ev.target.closest('.legend');
    if (!lg) return;
    lg.classList.remove('flip');
    const pop = lg.querySelector('.legend-pop');
    if (pop && pop.getBoundingClientRect().right > document.documentElement.clientWidth - 8) lg.classList.add('flip');
  };
  document.addEventListener('mouseover', placeLegend);
  document.addEventListener('focusin', placeLegend);
`
