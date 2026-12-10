// Part of the report's browser script (client.ts): draw every chart on screen (and again on theme, size and full screen).
// It runs in the script's one scope, after the parts before it (client.ts lists the order). Plain JavaScript
// in a string: no backticks.

export const RENDER_JS = String.raw`
  const BUILDERS = { rhythm, timeline, defense, radar, enemyMap };

  const fixed = new Map();
  function render(full) {
    for (const c of charts.splice(0)) c.dispose();
    if (full) { for (const c of fixed.values()) c.dispose(); fixed.clear(); }
    const t = theme();
    for (const el of document.querySelectorAll('[data-chart]')) {
      const details = el.closest('details');
      if (details && !details.open) continue;
      if (el.closest('.tab-panel[hidden]')) continue;
      const kind = el.dataset.chart;
      if (kind === 'rhythm' && fixed.has(el)) continue;
      const source = kind === 'rhythm' ? data.battles[Number(el.dataset.battle)] : phases.get(el.dataset.phase);
      if (!source) continue;
      const option = BUILDERS[kind](el, source, t);
      if (typeof option === 'string') { el.style.setProperty('--lanes', 0); el.innerHTML = '<p class="chart-empty">' + option + '</p>'; continue; }
      el.textContent = '';
      const chart = echarts.init(el, null, { renderer: 'svg' });
      const onClick = option.onClick, onZoom = option.onZoom;
      delete option.onClick;
      delete option.onZoom;
      // maps: nothing drawn past the plot (areas, lines and points of a fight dragged off screen)
      if (kind === 'radar' || kind === 'enemyMap') for (const x of option.series) x.clip = true;
      chart.setOption(option);
      if (onClick) chart.on('click', onClick);
      if (kind === 'radar' || kind === 'enemyMap') keepSquare(chart, el, (option.series.find((x) => x && x.id === 'map') || {}).mapState || null);
      if (onZoom) {
        let timer = 0;
        const zoomed = () => {
          clearTimeout(timer);
          timer = setTimeout(() => {
            const dz = chart.getOption().dataZoom[0];
            onZoom(dz.startValue, dz.endValue);
          }, 180);
        };
        chart.on('datazoom', zoomed);
        chart.on('restore', zoomed);
      }
      if (kind === 'rhythm') fixed.set(el, chart);
      else charts.push(chart);
    }
  }

  // A map stays square in meters while zooming and dragging: at the zone's edge the chart clamps one
  // axis and keeps zooming the other, which would stretch the map; the spans are made equal again (the
  // larger one, kept inside the range). The zone image also stretches with the axes, never letterboxed.
  function keepSquare(chart, el, map) {
    let pending = 0;
    if (map) refineMap(chart, map);
    const stretch = () => { for (const img of el.querySelectorAll('image')) img.setAttribute('preserveAspectRatio', 'none'); };
    chart.on('finished', stretch);
    chart.on('datazoom', () => {
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(() => {
        const o = chart.getOption();
        const dz = o.dataZoom, x = dz[0], y = dz[1];
        const sx = x.endValue - x.startValue, sy = y.endValue - y.startValue;
        if (Math.abs(sx - sy) <= 0.005 * Math.max(sx, sy)) {
          if (map) refineMap(chart, map);
          return;
        }
        const span = Math.max(sx, sy);
        const fit = (d, ax) => {
          const lo = ax.min, hi = ax.max, size = Math.min(span, hi - lo);
          let a = (d.startValue + d.endValue) / 2 - size / 2;
          a = Math.max(lo, Math.min(a, hi - size));
          return { startValue: a, endValue: a + size };
        };
        chart.dispatchAction({ type: 'dataZoom', batch: [Object.assign({ dataZoomIndex: 0 }, fit(x, o.xAxis[0])), Object.assign({ dataZoomIndex: 1 }, fit(y, o.yAxis[0]))] });
      });
    });
  }

  let frame = 0;
  const scheduleRender = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => render(false)); };

`
