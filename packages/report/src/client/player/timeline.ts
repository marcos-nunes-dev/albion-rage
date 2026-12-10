// Part of the report's browser script (client.ts): it runs inside the same scope, so it uses the page's
// helpers (L, h, img, spell, short…) and adds its own. Plain JavaScript in a string: no backticks.

/**
 * The player's page: the timeline. Lanes of what went on (the phases, the player's situation, the moments
 * of note) and one lane per skill (each use, the stretches ready and idle), and the damage, healing and
 * damage taken under them. The moments of note come from PB_MOMENTS: one entry per kind (a gear swap, a
 * mount, loot…), which gives its marker, its legend and its tooltip; a new kind is one more entry.
 */
export const PLAYER_TIMELINE_JS = String.raw`
  const PB = { idle: 'rgba(224,184,90,0.75)', cc: 'rgba(168,128,230,0.7)', away: 'rgba(224,184,90,0.35)', unseen: 'rgba(128,140,160,0.22)', active: 'rgba(128,140,160,0.32)' };
  const PB_LANE = 26;
  // the skill lanes say only the key and the skill's icon (the name is in the tooltip and the skills table)
  const PB_LABEL_W = 76;

  /** The moments of note on the timeline. collect(ctx) gives [{ at (s), tip (html) }]. */
  const PB_MOMENTS = [
    { id: 'swap', label: L('troca de equipamento'), symbol: 'diamond', color: 'warn',
      collect: (ctx) => {
        // the slots changed at once are one swap
        const at = new Map();
        for (const x of ctx.p.swaps || []) {
          const sec = x.offsetMs / 1000;
          if (sec < 0 || sec > ctx.battle.durationSeconds) continue;
          at.set(sec, (at.get(sec) || []).concat(x));
        }
        return [...at].map(([sec, list]) => ({ at: sec, tip: '<b>' + L('Trocou equipamento') + '</b><br>' + list.map((x) => h(swapLine(ctx.battle, x))).join('<br>') }));
      } },
    { id: 'mount', label: L('montou'), symbol: 'triangle', color: 'text2',
      collect: (ctx) => (ctx.b.mountChanges || []).filter((m) => m.mounted).map((m) => ({ at: m.at, tip: '<b>' + L('Montou') + '</b> · ' + clockAt(m.at) })) },
    { id: 'dismount', label: L('desmontou'), symbol: 'triangle', rotate: 180, color: 'text3',
      collect: (ctx) => (ctx.b.mountChanges || []).filter((m) => !m.mounted).map((m) => ({ at: m.at, tip: '<b>' + L('Desmontou') + '</b> · ' + clockAt(m.at) })) },
    { id: 'loot', label: L('loot'), symbol: 'roundRect', color: 'good',
      collect: (ctx) => pbLootGroups(ctx).map((g) => ({ at: g.at, tip: pbLootTip(g) })) },
  ];
  const pbMoments = (ctx) => pbMemo(ctx, 'moments', () => PB_MOMENTS.map((k) => ({ kind: k, list: k.collect(ctx) })));

  // the legend's marker for a moment: the chart's own shape, in the theme's color
  const PB_SHAPES = { diamond: 'M6 1 11 6 6 11 1 6z', triangle: 'M6 1.5 11 10.5H1z', roundRect: 'M2.5 2.5h7v7h-7z' };
  const pbShape = (k) => '<svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true" style="flex:none' + (k.rotate ? ';transform:rotate(' + k.rotate + 'deg)' : '') + '"><path d="' + PB_SHAPES[k.symbol] + '" fill="var(--' + (k.color === 'text2' ? 'text-2' : k.color === 'text3' ? 'text-3' : k.color) + ')"/></svg>';

  /** The lanes, top to bottom: their count sizes the chart box (render) and the chart (mount) alike. */
  const pbLanes = (ctx) => [{ label: L('Fases') }, { label: L('Situação') }, { label: L('Momentos') }]
    .concat(ctx.b.slots.map((x) => ({ slot: x })));

  const pbTimelineSection = {
    id: 'timeline',
    render(ctx) {
      const lanes = pbLanes(ctx);
      const height = 30 + lanes.length * PB_LANE + 26 + 100 + 40;
      const seen = new Set(pbMoments(ctx).filter((m) => m.list.length).map((m) => m.kind.id));
      const legend = [['pb-l-use', L('uso')], ['pb-l-idle', L('pronta e parada (8 s ou mais, quando importava)')], ['pb-l-cc', L('sob CC')], ['pb-l-dead', L('morto')], ['pb-l-unseen', L('fora de vista')], ['pb-l-fight', L('luta')]]
        .map((x) => '<span class="pb-legend-item"><i class="' + x[0] + '"></i>' + x[1] + '</span>')
        .concat(PB_MOMENTS.filter((k) => seen.has(k.id)).map((k) => '<span class="pb-legend-item">' + pbShape(k) + k.label + '</span>')).join('');
      return pbSection('timeline', L('Linha do tempo'), L('Uma linha por skill: cada uso, os trechos em que ela estava pronta e parada quando importava, e a situação do jogador (sob CC, morto, fora de vista). Momentos: trocas de equipamento, montaria e loot. Embaixo, o dano e a cura dele. As faixas de luta marcam a luta efetiva: fora delas nada é julgado.'),
        '<figure class="pb-chart-box"><div class="pb-chart" style="height:' + height + 'px"></div></figure>'
        + '<p class="dim small pb-tip">' + L('Role para dar zoom, arraste para mover · clique num horário dos destaques para ir até ele.') + '</p>',
        '<div class="pb-legend">' + legend + '</div>');
    },
    // the chart right after the page shows (its width is known then)
    mount(root, ctx) {
      const el = root.querySelector('.pb-chart');
      let chart = null;
      const frame = requestAnimationFrame(() => {
        if (!el.isConnected) return;
        chart = echarts.init(el, null, { renderer: 'svg' });
        chart.setOption(pbChart(ctx, theme()));
      });
      return {
        resize: () => chart && chart.resize(),
        // a moment picked elsewhere on the page: zoom there and bring the chart into view
        focus(sec) {
          if (!chart) return;
          chart.dispatchAction({ type: 'dataZoom', startValue: Math.max(0, sec - 25), endValue: sec + 25 });
          const box = root.querySelector('.pb-chart-box');
          box.scrollIntoView({ behavior: 'smooth', block: 'center' });
          box.classList.remove('pb-flash');
          void box.offsetWidth;
          box.classList.add('pb-flash');
        },
        dispose() {
          cancelAnimationFrame(frame);
          if (chart) chart.dispose();
        },
      };
    },
  };

  function pbChart(ctx, t) {
    const { battle, b, lens } = ctx;
    const end = Math.max(1, battle.durationSeconds);
    const lanes = pbLanes(ctx);
    const LEFT = PB_LABEL_W, RIGHT = 16, TOP = 8;
    const laneH = lanes.length * PB_LANE;
    const grids = [{ left: LEFT, right: RIGHT, top: TOP, height: laneH }, { left: LEFT, right: RIGHT, top: TOP + laneH + 26, height: 100 }];
    const starts = b.active.map((s) => s[0]), ends = b.active.map((s) => s[1]);
    const from = starts.length ? Math.max(0, Math.min(...starts) - 15) : 0;
    const to = ends.length ? Math.min(end, Math.max(...ends) + 15) : end;
    const rect = (params, api) => {
      const a = api.coord([api.value(0), api.value(2)]), c = api.coord([api.value(1), api.value(2)]);
      const hgt = api.size([0, 1])[1] * (api.value(3) || 0.5);
      return { type: 'rect', shape: { x: a[0], y: a[1] - hgt / 2, width: Math.max(c[0] - a[0], 2), height: hgt, r: 3 }, style: api.style() };
    };
    const bands = [];
    const band = (lane, list, label, color, size) => {
      for (const s of list || []) bands.push({ value: [s[0], s[1], lane, size || 0.5], itemStyle: { color }, tip: '<b>' + label + '</b><br>' + clockAt(s[0]) + '–' + clockAt(s[1]) + ' · ' + Math.round(s[1] - s[0]) + ' s' });
    };
    for (const ph of battle.phases || []) {
      // a brawler had no drops: only their engages
      if (lens === 'brawl' && (ph.kind === 'attack' || ph.kind === 'counter')) continue;
      const ours = ph.kind !== 'defense';
      bands.push({ value: [ph.startSec, Math.max(ph.endSec, ph.startSec + 2), 0, 0.5], itemStyle: { color: ours ? t.dealt : t.taken, opacity: 0.85 },
        tip: '<b>' + h(ph.label) + ' ' + ph.index + '</b> · ' + h(ph.clock) });
    }
    band(1, b.active, L('Na luta'), PB.active, 0.2);
    band(1, b.away, L('Afastado da luta'), PB.away);
    band(1, b.unseen, L('Fora da visão dos gravadores'), PB.unseen);
    band(1, b.controlled, L('Sob CC do inimigo'), PB.cc);
    band(1, b.mounted, L('Montado'), t.text3);
    band(1, b.dead, L('Morto'), t.bad, 0.6);
    // the moments of note: one series per kind (its own shape and color)
    const moments = pbMoments(ctx).filter((m) => m.list.length).map((m) => ({
      type: 'scatter', xAxisIndex: 0, yAxisIndex: 0, symbol: m.kind.symbol, symbolRotate: m.kind.rotate || 0, symbolSize: 11, z: 4, clip: true,
      itemStyle: { color: t[m.kind.color], borderColor: t.surface, borderWidth: 1 },
      data: m.list.map((x) => ({ value: [x.at, 2], tip: x.tip })),
    }));
    const uses = [];
    const SKILL0 = 3;
    b.slots.forEach((x, i) => {
      const lane = i + SKILL0;
      // the drop skill held for the call is not idle with a count; in a brawl it is plain damage
      for (const s of (x.held && lens !== 'brawl' ? [] : x.idle)) bands.push({ value: [s[0], s[1], lane, 0.45], itemStyle: { color: PB.idle },
        tip: '<b>' + h(x.spell ? spell(x.spell) : x.key) + ('</b>' + L(' pronta e parada') + '<br>') + clockAt(s[0]) + '–' + clockAt(s[1]) + ' · ' + Math.round(s[1] - s[0]) + ' s' });
      const color = x.healing > x.damage ? t.good : x.damage ? t.dealt : x.key === 'C' ? t.text3 : t.text2;
      for (const u of x.uses) uses.push({ value: [u, lane], itemStyle: { color, borderColor: t.surface, borderWidth: 1 },
        tip: '<div style="display:flex;align-items:center;gap:6px">' + (x.spell ? img('spell', x.spell, 22) : '') + '<b>' + h(x.spell ? spell(x.spell) : x.key) + '</b></div>' + clockAt(u) + (x.recastS ? L(' · recarga ') + x.recastS + ' s' : '') });
    });
    // the skill lanes' labels: the key and the skill's icon
    const rich = { s: { color: t.text3, fontSize: 11, fontWeight: 600 }, k: { color: t.text2, fontSize: 11, fontWeight: 700, width: 18, align: 'center' } };
    b.slots.forEach((x, i) => {
      if (x.spell) rich['i' + i] = { height: 20, width: 20, backgroundColor: { image: RENDER + 'spell/' + encodeURIComponent(x.spell) + '.png?size=40' } };
    });
    const laneLabel = (v, i) => (i < SKILL0 ? '{s|' + v + '}' : '{k|' + b.slots[i - SKILL0].key + '}' + (rich['i' + (i - SKILL0)] ? ' {i' + (i - SKILL0) + '|}' : ''));
    const stepS = b.sliceSeconds;
    const col = (i, sign) => b.series.map((r) => ({ value: [r[0] * stepS + stepS / 2, sign * r[i]],
      tip: '<b>' + clockAt(r[0] * stepS) + ('</b><br>' + L('dano ')) + num(r[1]) + ('<br>' + L('cura ')) + num(r[2]) + (r[3] ? ' (+' + num(r[3]) + ' overheal)' : '') + ('<br>' + L('recebido ')) + num(r[4]) }));
    const bars = (i, sign, color, name) => ({ name, type: 'bar', xAxisIndex: 1, yAxisIndex: 1, barGap: '-100%', barMaxWidth: 8, itemStyle: { color }, data: col(i, sign), clip: true });
    return Object.assign(base(t), {
      grid: grids,
      tooltip: Object.assign(base(t).tooltip, { trigger: 'item', formatter: (q) => q.data && q.data.tip }),
      legend: { bottom: 26, left: LEFT, itemWidth: 10, itemHeight: 10, data: [L('Dano'), L('Cura'), L('Recebido')], textStyle: { color: t.text2, fontFamily: t.font, fontSize: 11 } },
      dataZoom: [
        { type: 'inside', xAxisIndex: [0, 1], filterMode: 'none', startValue: from, endValue: to },
        { type: 'slider', xAxisIndex: [0, 1], filterMode: 'none', height: 14, bottom: 4, left: LEFT, right: RIGHT, showDetail: false, borderColor: 'transparent', backgroundColor: 'transparent',
          fillerColor: 'rgba(128,140,160,0.14)', handleStyle: { color: t.text3, borderColor: 'transparent' }, moveHandleSize: 0, startValue: from, endValue: to },
      ],
      xAxis: [0, 1].map((i) => axis(t, { type: 'value', gridIndex: i, min: 0, max: end,
        axisLabel: { show: i === 0, color: t.text3, fontSize: 10, formatter: clockAt, hideOverlap: true }, axisLine: { show: false }, splitLine: { show: true, lineStyle: { color: t.grid } } })),
      yAxis: [
        axis(t, { type: 'category', gridIndex: 0, data: lanes.map((x, i) => x.label || String(i)), inverse: true, axisLine: { show: false }, splitLine: { show: true, lineStyle: { color: t.grid } },
          axisLabel: { color: t.text2, fontSize: 11, width: LEFT - 10, overflow: 'truncate', formatter: laneLabel, rich } }),
        axis(t, { type: 'value', gridIndex: 1, splitNumber: 2, axisLabel: { color: t.text3, fontSize: 10, formatter: (v) => { const a = Math.abs(v); return a >= 1000 ? Math.round(a / 1000) + 'k' : a; } } }),
      ],
      series: [
        // the fight's windows behind every lane
        { type: 'line', xAxisIndex: 0, yAxisIndex: 0, data: [], silent: true,
          markArea: { silent: true, itemStyle: { color: 'rgba(128,140,160,0.07)' }, data: (battle.fight || []).map((f) => [{ xAxis: f[0] }, { xAxis: f[1] }]) } },
        { type: 'custom', xAxisIndex: 0, yAxisIndex: 0, renderItem: rect, encode: { x: [0, 1], y: 2 }, data: bands, z: 2, clip: true },
        { type: 'scatter', xAxisIndex: 0, yAxisIndex: 0, symbolSize: 9, data: uses, z: 3, clip: true },
        ...moments,
        bars(1, 1, t.dealt, L('Dano')), bars(2, 1, t.good, L('Cura')), bars(4, -1, t.taken, L('Recebido')),
      ],
    });
  }
`
