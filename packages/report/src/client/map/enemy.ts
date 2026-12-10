// Part of the report's browser script (client.ts): where the enemy engage happened.
// It runs in the script's one scope, after the parts before it (client.ts lists the order). Plain JavaScript
// in a string: no backticks.

export const MAP_ENEMY_JS = String.raw`
  // Where it happened: our players (the dead where they died, the others where they were at the
  // engage), the enemies where they cast, the enemy skills' aim points in order, pulls on us, and a
  // dashed line from each of our dead to the skills that hit them. World coordinates, square.
  function enemyMap(el, phase, t) {
    const a = phase.defense.enemyAttack;
    if (!a) return L('Sem dados do ataque inimigo.');
    const m = a.map;
    const allies = (m.allies || []).filter((x) => !laneFilter.get(phase.id) || x.name === laneFilter.get(phase.id)), enemies = m.enemies || [];
    const only = laneFilter.get(phase.id) || '';
    const aims = a.sequence.map((e, i) => ({ e, i })).filter((x) => originOf(x.e) && (!only || (x.e.victims || []).includes(only)));
    const unplaced = (a.deaths || []).filter((d) => !d.position).map((d) => d.name);
    const reachOf = (e) => (e.shape ? (e.shape.kind === 'line' ? e.shape.length : e.shape.radius) : e.radius || 0);
    const pts = aims.flatMap((x) => { const r = reachOf(x.e), p = originOf(x.e); return [[p[0] - r, p[1] - r], [p[0] + r, p[1] + r]]; })
      .concat(m.pulls.flatMap((p) => [p.from, p.to]), allies.map((x) => x.position), enemies.map((x) => x.position));
    if (!pts.length) return L('Nenhuma posição vista neste engage (longe de quem gravava).') + (unplaced.length ? L(' Mortos: ') + unplaced.join(', ') + '.' : '');
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const half = Math.max(8, (Math.max(...xs) - Math.min(...xs)) / 2, (Math.max(...ys) - Math.min(...ys)) / 2) + 3;
    const view = [cx - half, cx + half, cy - half, cy + half], range = mapRange(view, phase.minimap, [0, 0]);
    const deathOf = new Map((a.deaths || []).map((d) => [d.name, d]));
    // each skill -> every ally it hit, from its aim to where that ally was (dead or alive)
    const hitAllies = new Map(allies.filter((x) => x.outcome !== 'other').map((x) => [x.name, x]));
    const links = [];
    for (const { e } of aims) for (const v of e.victims || []) {
      const ally = hitAllies.get(v);
      if (ally) links.push({ coords: [originOf(e), ally.position], lineStyle: { color: ally.outcome === 'died' ? t.bad : t.taken } });
    }
    const allyTip = (x) => {
      const d = deathOf.get(x.name);
      const lines = x.outcome === 'died'
        ? ['<span style="color:' + t.bad + '">' + L('Morreu ') + fmtMs(x.offsetMs) + '</span>' + (d && d.by ? L(' · por ') + h(d.by) : '')]
          .concat(x.approx ? [('<span style="opacity:.75">' + L('posição aproximada: onde caíram as skills que o acertaram') + '</span>')] : [])
          .concat(d && d.sources.length ? d.sources.map((s) => h(spell(s.spell)) + L(' de ') + h(s.name) + ' · ' + s.damage.toLocaleString(LOCALE)) : [L('dano que matou fora da visão do gravador')])
        : [x.outcome === 'down' ? L('Derrubado ') + fmtMs(x.offsetMs) : x.outcome === 'other' ? L('Não foi atingido · por perto do engage') : L('Atingido e sobreviveu')]
          .concat(x.approx ? [('<span style="opacity:.75">' + L('posição aproximada: onde caíram as skills que o acertaram') + '</span>')] : []);
      return card(phase.gear, x.name, null, lines);
    };
    // fallen allies within 2 m share one label (several die on the same spot)
    const labelOf = new Map();
    const placed = [];
    // the dead always named; survivors only when few (else their name shows on hover)
    const fewAlive = allies.filter((x) => x.outcome === 'alive').length <= 4;
    for (const x of allies) {
      if (x.outcome === 'other' || (x.outcome === 'alive' && !fewAlive)) continue;
      const spot = placed.find((p) => Math.hypot(p.position[0] - x.position[0], p.position[1] - x.position[1]) < 2);
      if (spot) spot.names.push(x.name);
      else { const p = { position: x.position, names: [x.name], first: x }; placed.push(p); labelOf.set(x, p); }
    }
    const OUTCOME = { died: { symbol: CROSS, size: 16, color: t.bad }, down: { symbol: CROSS, size: 13, color: t.warn }, alive: { symbol: 'circle', size: 11, color: t.good }, other: { symbol: 'circle', size: 8, color: t.text3 } };
    // an estimated position: a bigger, see-through mark with a solid outline
    const allyPoint = (x) => ({ value: x.position, tip: allyTip(x), symbol: OUTCOME[x.outcome].symbol, symbolSize: OUTCOME[x.outcome].size + (x.approx ? 6 : 0),
      itemStyle: x.approx
        ? { color: OUTCOME[x.outcome].color, opacity: 0.45, borderColor: OUTCOME[x.outcome].color, borderWidth: 2 }
        : { color: OUTCOME[x.outcome].color, borderColor: t.inset, borderWidth: x.outcome === 'alive' ? 1.5 : 0 },
      label: { show: labelOf.has(x), formatter: labelOf.has(x) ? labelOf.get(x).names.join(', ') + (x.approx ? L(' (aprox.)') : '') : x.name, position: x.position[0] > cx ? 'left' : 'right', color: t.text, fontSize: 10 },
      emphasis: { label: { show: true } } });
    // navigable: wheel zooms, drag pans (both axes together, so the map stays square)
    return Object.assign(base(t), {
      grid: squareGrid(el, 30, 30, 10),
      // the dead whose position no recorder saw (nor any skill aimed at them)
      graphic: [{ type: 'text', left: 10, bottom: 6, style: { fill: t.text3, font: '11px ' + t.font,
        text: !(a.deaths || []).length ? L('Ninguém nosso morreu neste engage') : unplaced.length ? L('Sem posição: ') + unplaced.join(', ') : '' } }],
      tooltip: Object.assign(base(t).tooltip, { trigger: 'item', formatter: (p) => p.data && p.data.tip }),
      // click a layer to hide it: looking at one thing at a time
      // the layers are picked in the card's legend (checkboxes), not on the chart
      legend: { show: false, selected: layersOf(phase.id) },
      toolbox: mapTools(el, t, !!phase.minimap),
      dataZoom: mapZoom(view),
      xAxis: axis(t, { type: 'value', min: range[0], max: range[1], minInterval: 5, axisLabel: { show: false }, splitLine: { lineStyle: { color: t.grid } } }),
      yAxis: axis(t, { type: 'value', min: range[2], max: range[3], minInterval: 5, axisLabel: { show: false }, splitLine: { lineStyle: { color: t.grid } } }),
      series: [
        mapBackdrop(phase.minimap, [0, 0], t),
        // the area the game draws for each skill (a skill with no hit seen: faint and dashed)
        // each enemy skill's area as the game draws it: circle, cone or line (no hit seen: faint and dashed)
        Object.assign(areasSeries(aims.map(({ e }) => areaOf(e.shape || (e.radius ? { kind: 'circle', radius: e.radius, atCaster: false } : null), e.aim, e.from, e.damage > 0, t.taken, null, e.at)).filter(Boolean), t),
          { name: L('Área das skills'), z: 0, itemStyle: { color: t.taken } }),
        { name: L('Acertos (skill → aliado)'), type: 'lines', coordinateSystem: 'cartesian2d', z: 1, silent: true, itemStyle: { color: t.taken }, lineStyle: { color: t.taken, width: 1.2, type: 'dashed', opacity: 0.75 }, data: links },
        { name: L('Puxões'), type: 'lines', coordinateSystem: 'cartesian2d', z: 2, itemStyle: { color: t.warn }, symbol: ['none', 'arrow'], symbolSize: 8, lineStyle: { color: t.warn, width: 2, opacity: 0.9 },
          data: m.pulls.map((p) => ({ coords: [p.from, p.to], tip: card(phase.gear, p.name, p.spell, [h(p.victim) + L(' puxado/empurrado · ') + fmtMs(p.offsetMs)]) })) },
        { name: L('Inimigos'), type: 'scatter', z: 3, symbol: 'triangle', symbolSize: 11, itemStyle: { color: t.taken },
          data: enemies.map((x) => ({ value: x.position, tip: card(phase.gear, x.name, null, [L('Inimigo · posição ao castar ') + fmtMs(x.offsetMs)]), itemStyle: { color: t.taken, opacity: 0.75 } })) },
        { name: L('Skills inimigas (ordem)'), type: 'scatter', z: 4, symbolSize: 16, itemStyle: { color: t.inset, borderColor: t.taken, borderWidth: 1.5 },
          data: aims.map(({ e, i }) => ({ value: originOf(e), symbolSize: e.damage ? 18 : 14,
            tip: card(phase.gear, e.name, e.spell, ['#' + (i + 1) + ' · ' + fmtMs(e.offsetMs), shapeText(e)]
              .concat(e.damage
                ? ['<span style="color:' + t.taken + '">' + L('acertou ') + (e.victims || []).map(h).join(', ') + '</span> · ' + e.damage.toLocaleString(LOCALE) + L(' de dano')]
                : [('<span style="opacity:.75">' + L('nenhum acerto visto (errou, ou acertou fora da visão de quem gravava)') + '</span>')]), e.guild),
            // a hit: filled; no hit seen: hollow and faded
            itemStyle: e.damage ? { color: t.taken, borderColor: t.inset, borderWidth: 1.5 } : { color: t.inset, borderColor: t.text3, borderWidth: 1.2, opacity: 0.55 },
            label: { show: true, formatter: String(i + 1), color: e.damage ? '#fff' : t.text3, fontSize: 9, fontWeight: 700 } })) },
        { name: L('Mortos e derrubados'), type: 'scatter', z: 6, symbol: CROSS, itemStyle: { color: t.bad }, labelLayout: { moveOverlap: 'shiftY' },
          data: allies.filter((x) => x.outcome === 'died' || x.outcome === 'down').map(allyPoint) },
        { name: L('Atingidos que sobreviveram'), type: 'scatter', z: 5, itemStyle: { color: t.good }, data: allies.filter((x) => x.outcome === 'alive').map(allyPoint) },
        { name: L('Outros aliados'), type: 'scatter', z: 4, itemStyle: { color: t.text3 }, data: allies.filter((x) => x.outcome === 'other').map(allyPoint) },
      ].filter(Boolean),
    });
  }

`
