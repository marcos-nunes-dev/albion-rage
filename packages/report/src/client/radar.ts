// Part of the report's browser script (client.ts): our drop's aims and the enemies, on the map.
// It runs in the script's one scope, after the parts before it (client.ts lists the order). Plain JavaScript
// in a string: no backticks.

export const RADAR_JS = String.raw`
  function radar(el, phase, t) {
    const a = phase.attack;
    if (!a.reference) return L('Sem posições de mira neste drop.');
    const center = a.reference;
    const R = LIMIT * 2.5; // display radius (m); farther points are pinned to the edge
    const only = laneFilter.get(phase.id) || '';
    const uses = (a.sequence || []).map((e, i) => ({ e, n: i + 1 })).filter((x) => originOf(x.e) && nameMatches(norm(x.e.name)) && (!only || x.e.name === only));
    const mine = new Set(uses.map((x) => x.n));
    const pts = uses.map(({ e, n }) => {
      const o = originOf(e), mid = e.at || o;
      const dx = o[0] - center[0], dy = o[1] - center[1];
      const d = Math.hypot(mid[0] - center[0], mid[1] - center[1]);
      const pinned = Math.hypot(dx, dy) > R;
      const k = pinned ? (R * 0.94) / Math.hypot(dx, dy) : 1;
      const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      return {
        value: [dx * k, dy * k],
        symbol: pinned ? 'triangle' : 'circle', symbolRotate: pinned ? angle - 90 : 0, symbolSize: pinned ? 15 : 16,
        tip: card(phase.gear, e.name, e.spell, ['#' + n + ' · ' + dec1(d) + L(' m do centro') + (e.roleLabel ? ' · ' + h(e.roleLabel) : ''), shapeText(e)]),
        itemStyle: { color: e.color || t.text3, borderColor: t.inset, borderWidth: 1.5, opacity: e.effectMs == null && !e.enemies ? 0.45 : 1 },
        label: { show: true, formatter: pinned ? n + ' · ' + Math.round(d) + ' m' : String(n), color: pinned ? t.text : '#101014', fontSize: 9, fontWeight: 700, fontFamily: t.font,
          position: pinned ? (dx * k > R * 0.3 ? 'left' : 'right') : 'inside' },
      };
    });
    // areas of the skills seen landing inside the board (pinned aims have none)
    const areas = uses.map(({ e }) => areaOf(e.shape || (e.radius ? { kind: 'circle', radius: e.radius, atCaster: false } : null), e.aim, e.from,
      e.effectMs != null || e.enemies > 0, e.color || t.dealt, center, e.at)).filter((x) => x && Math.hypot(x.value[1], x.value[2]) <= R);
    // the enemies when the drop landed: hit (filled), not hit (ring), fell (✕); far ones pinned to the edge
    const enemyPts = (a.enemies || []).filter((x) => (nameMatches(norm(x.name)) || x.hitBy.length) && (!only || x.hitBy.some((n) => mine.has(n)))).map((x) => {
      const dx = x.position[0] - center[0], dy = x.position[1] - center[1];
      const d = Math.hypot(dx, dy);
      const pinned = d > R;
      const k = pinned ? (R * 0.97) / d : 1;
      const hit = x.hitBy.length > 0;
      const lines = [h(x.guild || L('sem guilda')) + ' · ' + dec1(d) + L(' m do centro'),
        hit ? L('atingido por #') + x.hitBy.join(', #') : L('não foi atingido pelo drop')]
        .concat(x.fell ? ['<span style="color:' + t.good + '">' + (x.fell === 'death' ? L('morreu') : L('derrubado')) + (L(' depois do drop') + '</span>')] : [])
        .concat(x.approx ? [('<span style="opacity:.75">' + L('posição aproximada: onde caiu a skill que o acertou') + '</span>')] : []);
      return {
        value: [dx * k, dy * k], tip: '<b>' + h(x.name) + '</b><br>' + lines.join('<br>'),
        symbol: x.fell ? CROSS : 'circle', symbolSize: x.fell ? 13 : pinned ? 6 : 9,
        itemStyle: x.fell ? { color: x.fell === 'death' ? t.good : t.warn, opacity: x.approx ? 0.6 : 1 }
          : { color: hit ? t.taken : 'transparent', borderColor: t.taken, borderWidth: 1.5, opacity: (pinned ? 0.45 : 1) * (x.approx ? 0.6 : 1) },
      };
    });
    const far = R * 1.06;
    const view = [-far, far, -far, far], range = mapRange(view, phase.minimap, center);
    const circle = (r, c) => Array.from({ length: 73 }, (_, i) => [c[0] + r * Math.cos((i / 72) * 2 * Math.PI), c[1] + r * Math.sin((i / 72) * 2 * Math.PI)]);
    const ringLine = (r, kind, c) => ({ type: 'line', data: circle(r, c || [0, 0]), showSymbol: false, silent: true, z: 1,
      lineStyle: { color: kind === 'limit' ? t.bad : t.line, width: 1, type: kind === 'limit' ? 'dashed' : 'solid', opacity: kind === 'limit' ? 0.8 : kind === 'inner' ? 0.6 : 1 } });
    const cross = [[[-R, 0], [R, 0]], [[0, -R], [0, R]]].map((d) => ({ type: 'line', data: d, showSymbol: false, silent: true, lineStyle: { color: t.grid, width: 1 } }));
    const STAR = 'path://M0,-6L1.5,-1.5L6,0L1.5,1.5L0,6L-1.5,1.5L-6,0L-1.5,-1.5Z';
    return Object.assign(base(t), {
      grid: squareGrid(el, 24, 6, 6),
      tooltip: Object.assign(base(t).tooltip, { trigger: 'item', formatter: (p) => p.data && p.data.tip }),
      toolbox: mapTools(el, t, !!phase.minimap),
      dataZoom: mapZoom(view),
      xAxis: { type: 'value', min: range[0], max: range[1], show: false }, yAxis: { type: 'value', min: range[2], max: range[3], show: false },
      series: [mapBackdrop(phase.minimap, center, t), ...cross, ringLine(R, 'edge'), ringLine(LIMIT / 2, 'inner'), ringLine(LIMIT, 'limit'),
        { type: 'scatter', data: [{ value: [0, 0], tip: L('Ponto do drop'), itemStyle: { color: t.accent } }], symbol: STAR, symbolSize: 18, z: 3 },
        // the area the game draws for each of our skills: circle, cone or line (no hit seen: faint and dashed)
        areasSeries(areas, t),
        { type: 'scatter', data: enemyPts, z: 3 },
        { type: 'scatter', data: pts, z: 4 }].filter(Boolean),
    });
  }

`
