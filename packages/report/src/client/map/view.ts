// Part of the report's browser script (client.ts): the square maps' zoom, tools and skill areas.
// It runs in the script's one scope, after the parts before it (client.ts lists the order). Plain JavaScript
// in a string: no backticks.

export const MAP_VIEW_JS = String.raw`
  // The square maps (aims, where it happened): wheel = zoom, drag = move, ↻ resets, ⤢ full screen.
  const MAP_ZOOM = { type: 'inside', filterMode: 'none', zoomOnMouseWheel: true, moveOnMouseMove: true, moveOnMouseWheel: false };
  // view: the fight [x0, x1, y0, y1], where the map opens (and ↻ returns); the axes reach the whole
  // zone (minimap bounds, shifted to the chart's origin), so zooming out shows where in the map it was
  // Square in meters (both axes the same span), so zooming keeps 1 m the same on x and y
  const mapRange = (view, m, shift) => {
    if (!m) return view;
    const [bx, by, bw, bh] = m.bounds;
    const corners = [[bx, by], [bx + bw, by], [bx, by + bh], [bx + bw, by + bh]].map((c) => { const q = turn(c); return [q[0] - shift[0], q[1] - shift[1]]; });
    const xs = corners.map((c) => c[0]), ys = corners.map((c) => c[1]);
    const r = [Math.min(view[0], ...xs), Math.max(view[1], ...xs), Math.min(view[2], ...ys), Math.max(view[3], ...ys)];
    const half = Math.max(r[1] - r[0], r[3] - r[2]) / 2, cx = (r[0] + r[1]) / 2, cy = (r[2] + r[3]) / 2;
    return [cx - half, cx + half, cy - half, cy + half];
  };
  // A square plot inside the chart (pad: room for the toolbox on top and notes below): with the
  // square ranges, the map image is never letterboxed and circles stay round
  const squareGrid = (el, top, bottom, side) => {
    const w = el.clientWidth - 2 * side, h = el.clientHeight - top - bottom;
    if (!(w > 0 && h > 0)) return { left: side, right: side, top, bottom };
    const size = Math.min(w, h);
    return { left: (el.clientWidth - size) / 2, top: top + (h - size) / 2, width: size, height: size };
  };
  const mapZoom = (view) => [Object.assign({ xAxisIndex: 0 }, MAP_ZOOM, view ? { startValue: view[0], endValue: view[1] } : {}),
    Object.assign({ yAxisIndex: 0 }, MAP_ZOOM, view ? { startValue: view[2], endValue: view[3] } : {})];
  const ZONE = 'path://M12,2L22,12L12,22L2,12ZM12,5L5,12L12,19L19,12ZM11,11H13V13H11Z';
  const FULL = 'path://M2,2H9V4H4V9H2ZM15,2H22V9H20V4H15ZM2,15H4V20H9V22H2ZM20,15H22V22H15V20H20Z';
  const mapTools = (el, t, zone) => ({ right: 0, top: 0, itemSize: 14, iconStyle: { borderColor: t.text3 }, emphasis: { iconStyle: { borderColor: t.text } },
    feature: {
      restore: { title: zone ? L('Voltar para a luta') : L('Resetar zoom') },
      // the whole zone in one click (the wheel zooms ~10% a notch); ↻ comes back to the fight
      myZone: { show: !!zone, title: L('Ver a zona inteira'), icon: ZONE, onclick: () => {
        const chart = echarts.getInstanceByDom(el);
        if (chart) chart.dispatchAction({ type: 'dataZoom', batch: [{ dataZoomIndex: 0, start: 0, end: 100 }, { dataZoomIndex: 1, start: 0, end: 100 }] });
      } },
      myFull: { show: true, title: L('Tela cheia'), icon: FULL, onclick: () => {
        const box = el.closest('figure') || el.parentElement;
        return document.fullscreenElement ? document.exitFullscreen() : box.requestFullscreen && box.requestFullscreen();
      } },
    } });

  // A skill's area as the game draws it, in a map's coordinates (relative to origin): a circle at the
  // aim (or around the caster), a cone or a line from where the caster stood toward the aim. Cones and
  // lines need the caster's position: without it nothing is drawn (the tooltip still says the shape).
  // value = [kind 0 circle | 1 cone | 2 line, x, y, dirX, dirY, a, b, c] (+ hit, color kept aside)
  // center: where the analysis placed the area (DropUse.at: a leap's area is where the caster landed)
  function areaOf(shape, aim, from, hit, color, origin, center) {
    if (!shape || !aim) return null;
    const o = origin || [0, 0];
    if (shape.kind === 'circle') {
      const at = center || (shape.atCaster && from ? from : aim);
      return { value: [0, at[0] - o[0], at[1] - o[1], 0, 0, shape.radius, 0, 0], hit, color };
    }
    if (!from) return null;
    const dx = aim[0] - from[0], dy = aim[1] - from[1], len = Math.hypot(dx, dy);
    if (len < 0.1) return null;
    const ux = dx / len, uy = dy / len;
    const sx = from[0] + ux * shape.offset - o[0], sy = from[1] + uy * shape.offset - o[1];
    return shape.kind === 'cone'
      ? { value: [1, sx, sy, ux, uy, shape.radius, shape.inner, shape.angle], hit, color }
      : { value: [2, sx, sy, ux, uy, shape.width, shape.length, 0], hit, color };
  }
  // where a skill's number is drawn: the origin of its area (a circle's center; a cone or a line starts
  // on the caster: the aim is only the cursor, giving the direction). The aim when the caster is unknown.
  const originOf = (e) => {
    const s = e.shape;
    if (s && s.kind !== 'circle' && e.from) return e.from;
    if (s && s.kind === 'circle' && s.atCaster && (e.at || e.from)) return e.at || e.from;
    return e.aim;
  };
  const shapeText = (e) => {
    const s = e.shape;
    if (!s) return e.radius ? L('área: círculo de ') + e.radius + ' m' : L('área desconhecida');
    const text = s.kind === 'circle' ? L('área: círculo de ') + s.radius + ' m' + (s.atCaster ? L(' em volta de quem usou') : '')
      : s.kind === 'cone' ? L('área: cone de ') + s.angle + '° e ' + s.radius + ' m' : L('área: linha de ') + s.width + ' × ' + s.length + ' m';
    return text + (s.kind !== 'circle' && !e.from ? (' <span style="opacity:.75">' + L('(sem a posição de quem usou: não desenhada)') + '</span>') : '');
  };
  function areasSeries(areas, t) {
    return { type: 'custom', z: 2, silent: true, encode: { x: 1, y: 2 },
      renderItem: (params, api) => {
        const area = areas[params.dataIndex];
        const v = (i) => api.value(i);
        const style = area.hit ? { fill: area.color, opacity: 0.14, stroke: area.color, lineWidth: 1 } : { fill: 'none', stroke: t.text3, lineWidth: 1, lineDash: [3, 3], opacity: 0.55 };
        const c = api.coord([v(1), v(2)]);
        const px = (m) => Math.abs(api.coord([v(1) + m, v(2)])[0] - c[0]);
        if (v(0) === 0) return { type: 'circle', shape: { cx: c[0], cy: c[1], r: px(v(5)) }, style };
        if (v(0) === 1) {
          const d = api.coord([v(1) + v(3), v(2) + v(4)]);
          const angle = Math.atan2(d[1] - c[1], d[0] - c[0]), half = (v(7) * Math.PI) / 360;
          return { type: 'sector', shape: { cx: c[0], cy: c[1], r0: px(v(6)), r: px(v(5)), startAngle: angle - half, endAngle: angle + half, clockwise: true }, style };
        }
        const nx = -v(4) * v(5) / 2, ny = v(3) * v(5) / 2, ex = v(1) + v(3) * v(6), ey = v(2) + v(4) * v(6);
        return { type: 'polygon', shape: { points: [[v(1) + nx, v(2) + ny], [ex + nx, ey + ny], [ex - nx, ey - ny], [v(1) - nx, v(2) - ny]].map((p) => api.coord(p)) }, style };
      },
      data: areas.map((x) => x.value) };
  }

`
