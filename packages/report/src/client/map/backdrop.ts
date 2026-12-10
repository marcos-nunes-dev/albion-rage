// Part of the report's browser script (client.ts): the zone's map under a chart: turned image, vector tiles.
// It runs in the script's one scope, after the parts before it (client.ts lists the order). Plain JavaScript
// in a string: no backticks.

export const MAP_BACKDROP_JS = String.raw`
  // The zone's top-down image under a map, where it really is (world meters, north up; shift = the
  // chart's origin in the world). Clipped to the chart, follows zoom and pan.
  // The zone image turned 45° like the positions, drawn ONCE into a canvas when first needed: a
  // rotation applied on every zoom/scroll frame made the map flicker and lag. Until it is ready the
  // map is drawn without the image (a render follows).
  const turnedMaps = new Map();
  function turnedImage(m) {
    const ready = turnedMaps.get(m.src);
    if (ready) return ready.src ? ready : null;
    turnedMaps.set(m.src, {});
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth, hh = img.naturalHeight, side = Math.ceil((w + hh) * TURN);
      const canvas = document.createElement('canvas');
      canvas.width = side;
      canvas.height = side;
      const g = canvas.getContext('2d');
      g.translate(side / 2, side / 2);
      g.rotate(Math.PI / 4); // clockwise on screen, as turn() does to the positions
      g.drawImage(img, -w / 2, -hh / 2);
      // the source pixels as palette indexes, for the vector tiles (refineMap)
      const flat = document.createElement('canvas');
      flat.width = w;
      flat.height = hh;
      const fg = flat.getContext('2d');
      fg.drawImage(img, 0, 0);
      const rgba = new Uint32Array(fg.getImageData(0, 0, w, hh).data.buffer);
      const palette = [], indexOf = new Map(), pixels = new Uint8Array(w * hh);
      for (let i = 0; i < rgba.length; i++) {
        let k = indexOf.get(rgba[i]);
        if (k === undefined) {
          k = palette.length;
          indexOf.set(rgba[i], k);
          const v = rgba[i];
          palette.push('rgb(' + (v & 255) + ',' + ((v >> 8) & 255) + ',' + ((v >> 16) & 255) + ')');
        }
        pixels[i] = k;
      }
      // pixels -> meters of the zone (1 px = 1 m in the generated maps)
      turnedMaps.set(m.src, { src: canvas.toDataURL('image/png'), meters: side * (m.bounds[2] / w), pixels: { width: w, height: hh, palette, pixels } });
      scheduleRender();
    };
    img.src = m.src;
    return null;
  }

  // Sharp map when zoomed in: the zone image (1 px = 1 m) turns into blocks, so the part on screen is
  // traced into smooth vector shapes here, in 128 m tiles, on demand (nothing more in the report). Each
  // tile is an SVG turned 45° inside itself, drawn over the image.
  const TILE_PX = 128, TILE_PAD = 3, VECTOR_BELOW_M = 260, TILES_PER_PASS = 6;
  function tileOutlines(px, W, index, x0, y0, w, h) {
    const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? -1 : px[(y0 + y) * W + x0 + x]);
    const next = new Map(), key = (x, y) => y * (w + 1) + x;
    const add = (ax, ay, bx, by) => { const k = key(ax, ay); const l = next.get(k); if (l) l.push(key(bx, by)); else next.set(k, [key(bx, by)]); };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (at(x, y) !== index) continue;
      if (at(x, y - 1) !== index) add(x, y, x + 1, y);
      if (at(x + 1, y) !== index) add(x + 1, y, x + 1, y + 1);
      if (at(x, y + 1) !== index) add(x + 1, y + 1, x, y + 1);
      if (at(x - 1, y) !== index) add(x, y + 1, x, y);
    }
    const loops = [];
    for (const [start, ends] of next) {
      while (ends.length) {
        const loop = [];
        let from = start, to = ends.pop();
        for (let guard = 0; guard < 200000; guard++) {
          loop.push([from % (w + 1), Math.floor(from / (w + 1))]);
          if (to === start) break;
          const options = next.get(to);
          if (!options || !options.length) break;
          from = to;
          to = options.pop();
        }
        if (loop.length >= 4) loops.push(loop);
      }
    }
    return loops;
  }
  // straight runs dropped, corners rounded (two Chaikin passes), then simplified (Douglas-Peucker)
  function tileSmooth(loop, tol) {
    const n = loop.length;
    let pts = loop.filter((p, i) => {
      const a = loop[(i - 1 + n) % n], b = loop[(i + 1) % n];
      return (b[0] - p[0]) * (p[1] - a[1]) !== (b[1] - p[1]) * (p[0] - a[0]);
    });
    if (pts.length < 3) pts = loop;
    for (let pass = 0; pass < 2; pass++) {
      const out = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        out.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]], [0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
      }
      pts = out;
    }
    if (pts.length < 8) return pts;
    const keep = new Uint8Array(pts.length);
    const rdp = (a, b) => {
      const ax = pts[a][0], ay = pts[a][1], bx = pts[b][0], by = pts[b][1], dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
      let far = -1, farD = tol;
      for (let i = a + 1; i < b; i++) {
        const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + bx * ay - by * ax) / len;
        if (d > farD) { farD = d; far = i; }
      }
      if (far < 0) return;
      keep[far] = 1;
      rdp(a, far);
      rdp(far, b);
    };
    const mid = pts.length >> 1;
    keep[0] = 1; keep[mid] = 1; keep[pts.length - 1] = 1;
    rdp(0, mid);
    rdp(mid, pts.length - 1);
    return pts.filter((_, i) => keep[i]);
  }
  const tileNum = (v) => String(Math.round(v * 10) / 10);
  function tilePath(loop, scale) {
    let d = 'M' + tileNum(loop[0][0] / scale) + ' ' + tileNum(loop[0][1] / scale) + 'L';
    for (let i = 1; i < loop.length; i++) d += (i > 1 ? ' ' : '') + tileNum(loop[i][0] / scale) + ' ' + tileNum(loop[i][1] / scale);
    return d + 'Z';
  }
  // one tile (pixel col c0, row r0) of a decoded zone image -> a turned SVG layer around its world center
  function vectorTile(img, m, c0, r0) {
    const W = img.width, H = img.height, scale = W / m.bounds[2];
    const tw = Math.min(TILE_PX, W - c0), th = Math.min(TILE_PX, H - r0);
    const x0 = Math.max(0, c0 - TILE_PAD), y0 = Math.max(0, r0 - TILE_PAD);
    const x1 = Math.min(W, c0 + tw + TILE_PAD), y1 = Math.min(H, r0 + th + TILE_PAD);
    const w = x1 - x0, h = y1 - y0;
    const counts = new Map();
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = img.pixels[y * W + x]; counts.set(i, (counts.get(i) || 0) + 1); }
    const order = [...counts].sort((a, b) => b[1] - a[1]).map((e) => e[0]);
    let body = '<rect width="' + tileNum(w / scale) + '" height="' + tileNum(h / scale) + '" fill="' + img.palette[order[0]] + '"/>';
    for (const index of order.slice(1)) {
      const d = tileOutlines(img.pixels, W, index, x0, y0, w, h).map((loop) => tilePath(tileSmooth(loop, 0.15 * scale), scale)).join('');
      if (d) body += '<path d="' + d + '" fill="' + img.palette[index] + '" stroke="' + img.palette[index] + '" stroke-width="0.35" stroke-linejoin="round" fill-rule="evenodd"/>';
    }
    // the tile's own area plus 2 px over its neighbours (same shapes there: no hairline between tiles);
    // the rest of the padding traced past its edges is cut away
    const ext = Math.min(2, c0 - x0, r0 - y0), tm = (tw + 2 * ext) / scale, hm = (th + 2 * ext) / scale, side = (tm + hm) * TURN;
    const inner = '<svg width="' + tm + '" height="' + hm + '" viewBox="' + (c0 - x0 - ext) / scale + ' ' + (r0 - y0 - ext) / scale + ' ' + tm + ' ' + hm + '">' + body + '</svg>';
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + side + ' ' + side + '"><g transform="translate(' + side / 2 + ' ' + side / 2 + ') rotate(45) translate(' + -tm / 2 + ' ' + -hm / 2 + ')">' + inner + '</g></svg>';
    const wx = m.bounds[0] + (c0 - ext) / scale + tm / 2, wy = m.bounds[1] + m.bounds[3] - (r0 - ext) / scale - hm / 2;
    return { src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg), center: turn([wx, wy]), half: side / 2 };
  }
  const vectorTiles = new Map();
  // Adds the tiles on screen to a map chart (a few per pass; the next pass follows right away).
  function refineMap(chart, map) {
    const img = map.img();
    if (!img) return;
    const o = chart.getOption(), dz = o.dataZoom;
    const span = dz[0].endValue - dz[0].startValue;
    if (span > VECTOR_BELOW_M) return;
    // the view's corners back in world coordinates (undo the turn), then the image tiles they cover
    const corners = [[dz[0].startValue, dz[1].startValue], [dz[0].endValue, dz[1].startValue], [dz[0].startValue, dz[1].endValue], [dz[0].endValue, dz[1].endValue]]
      .map((v) => { const a = v[0] + map.shift[0], b = v[1] + map.shift[1]; return [(a - b) * TURN, (a + b) * TURN]; });
    const m = map.m, scale = img.width / m.bounds[2];
    const cols = corners.map((c) => (c[0] - m.bounds[0]) * scale), rows = corners.map((c) => (m.bounds[1] + m.bounds[3] - c[1]) * scale);
    const tc0 = Math.max(0, Math.floor(Math.min(...cols) / TILE_PX)), tc1 = Math.min(Math.ceil(img.width / TILE_PX) - 1, Math.floor(Math.max(...cols) / TILE_PX));
    const tr0 = Math.max(0, Math.floor(Math.min(...rows) / TILE_PX)), tr1 = Math.min(Math.ceil(img.height / TILE_PX) - 1, Math.floor(Math.max(...rows) / TILE_PX));
    let made = 0, missing = false;
    for (let tr = tr0; tr <= tr1; tr++) for (let tc = tc0; tc <= tc1; tc++) {
      const k = m.src.length + '|' + m.bounds.join(',') + '|' + tc + ',' + tr;
      if (map.shown.has(k)) continue;
      let tile = vectorTiles.get(k);
      if (!tile) {
        if (made >= TILES_PER_PASS) { missing = true; continue; }
        tile = vectorTile(img, m, tc * TILE_PX, tr * TILE_PX);
        vectorTiles.set(k, tile);
        made++;
      }
      map.shown.add(k);
      map.layers.push({ src: tile.src, cx: tile.center[0] - map.shift[0], cy: tile.center[1] - map.shift[1], half: tile.half });
    }
    chart.setOption({ series: [{ id: 'map', data: map.layers.map((l) => [l.cx, l.cy]) }] });
    if (missing) setTimeout(() => refineMap(chart, map), 0);
  }

  function mapBackdrop(m, shift, t) {
    if (!m) return null;
    const turned = turnedImage(m);
    if (!turned) return null;
    const [bx, by, w, hh] = m.bounds;
    const c = turn([bx + w / 2, by + hh / 2]), cx = c[0] - shift[0], cy = c[1] - shift[1], half = turned.meters / 2;
    const layers = [{ src: turned.src, cx, cy, half }];
    return { id: 'map', name: L('Mapa'), type: 'custom', silent: true, z: -1, clip: true, data: layers.map((l) => [l.cx, l.cy]), itemStyle: { color: t.text3 },
      // read by refineMap (vector tiles added as the view zooms in)
      mapState: { m, shift, layers, shown: new Set(), img: () => turned.pixels || null },
      renderItem: (params, api) => {
        // each layer around its center, already turned: no transform per frame
        const l = layers[params.dataIndex];
        if (!l) return null;
        const a = api.coord([l.cx - l.half, l.cy + l.half]), b = api.coord([l.cx + l.half, l.cy - l.half]);
        return { type: 'image', silent: true, style: { image: l.src, x: a[0], y: a[1], width: b[0] - a[0], height: b[1] - a[1] } };
      } };
  }

`
