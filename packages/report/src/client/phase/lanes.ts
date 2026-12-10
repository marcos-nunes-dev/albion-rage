// Part of the report's browser script (client.ts): lanes (one per player) of points over time: the drop and defense charts.
// It runs in the script's one scope, after the parts before it (client.ts lists the order). Plain JavaScript
// in a string: no backticks.

export const PHASE_LANES_JS = String.raw`
  // Lanes (one per player, top to bottom) with points at ms offsets; used by drop and defense charts.
  function lanesChart(t, lanes, points, opts, el) {
    const names = lanes.map((l) => l.name);
    // a lane's name in red (a fault, a death) or faded (excused); a lane may set its tone directly
    const toneOf = Object.fromEntries(lanes.map((l) => [l.name, l.tone || (BAD.has(l.status) ? 'bad' : MUTED.has(l.status) ? 'muted' : '')]));
    const xs = points.map((p) => p.x).concat(opts.marks.map((m) => m.x)).concat(opts.bands.flatMap((b) => [b[0], b[1]]));
    const min = Math.floor((Math.min(-500, ...xs) - 250) / 500) * 500, max = Math.ceil((Math.max(500, ...xs) + 250) / 500) * 500;
    return Object.assign(base(t), {
      grid: { left: 140, right: 22, top: 26, bottom: 44 },
      tooltip: Object.assign(base(t).tooltip, { trigger: 'item', formatter: (p) => p.data.tip }),
      // zoom into the time axis: wheel or the slider below, drag to move; ↻ resets
      toolbox: el ? mapTools(el, t) : { right: 4, top: 0, itemSize: 13, iconStyle: { borderColor: t.text3 }, feature: { restore: { title: L('Resetar zoom') } } },
      dataZoom: [
        { type: 'inside', xAxisIndex: 0, filterMode: 'none', zoomOnMouseWheel: true, moveOnMouseMove: true, moveOnMouseWheel: false },
        { type: 'slider', xAxisIndex: 0, filterMode: 'none', height: 12, bottom: 6, left: 140, right: 22, showDetail: false, borderColor: 'transparent',
          backgroundColor: 'transparent', fillerColor: 'rgba(128,140,160,0.18)', handleSize: '120%', handleStyle: { color: t.text3, borderColor: 'transparent' },
          moveHandleSize: 0, dataBackground: { lineStyle: { opacity: 0 }, areaStyle: { opacity: 0 } }, selectedDataBackground: { lineStyle: { opacity: 0 }, areaStyle: { opacity: 0 } } },
      ],
      xAxis: axis(t, { type: 'value', min, max, minInterval: 100, axisLabel: { color: t.text3, fontSize: 11, formatter: (v) => (v / 1000).toLocaleString(LOCALE, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' s' } }),
      yAxis: axis(t, { type: 'category', data: names, inverse: true, axisLine: { show: false }, splitLine: { show: true, lineStyle: { color: t.grid } },
        axisLabel: { fontSize: 12, color: t.text2, formatter: (v) => toneOf[v] ? '{' + toneOf[v] + '|' + v + '}' : v,
          rich: { bad: { color: t.bad, fontWeight: 600, fontSize: 12, fontFamily: t.font }, muted: { color: t.text3, fontSize: 12, fontFamily: t.font } } } }),
      series: [
        { type: 'scatter', name: 'cast', symbol: 'diamond', symbolSize: 11, z: 3,
          data: points.filter((p) => p.kind === 'cast').map((p) => ({ value: [p.x, p.lane], tip: p.tip, itemStyle: { color: t.inset, borderColor: t.text2, borderWidth: 1.5 } })) },
        { type: 'scatter', name: L('efeito'), symbolSize: 13, z: 4,
          data: points.filter((p) => p.kind !== 'cast').map((p) => ({ value: [p.x, p.lane], tip: p.tip, kind: p.kind,
            symbol: p.symbol || (p.kind === 'enemy' ? 'triangle' : p.kind === 'fall' ? CROSS : 'circle'), symbolSize: p.size || 13,
            label: p.label ? { show: true, formatter: p.label, position: 'top', distance: 2, fontSize: 10, color: t.text3, fontFamily: t.font } : { show: false },
            itemStyle: { color: p.color, borderColor: p.ring || (p.bad ? t.bad : t.inset), borderWidth: p.ring ? 2.5 : p.bad ? 2.5 : 2 } })),
          markLine: { silent: true, symbol: 'none', label: { color: t.accent, fontFamily: t.display, fontSize: 11, fontWeight: 600, formatter: (p) => p.name, position: 'start' }, lineStyle: { color: t.accent, width: 2, type: 'solid' },
            data: opts.marks.map((m) => ({ xAxis: m.x, name: m.label })) },
          markArea: { silent: true, itemStyle: { color: opts.bandColor }, label: { color: t.text3, fontSize: 10, position: 'insideBottom' },
            data: opts.bands.map((b) => [{ xAxis: b[0], name: b[2] || '' }, { xAxis: b[1] }]) } },
      ],
    });
  }

`
