// The report's browser script (charts, search, filters, theme), inlined in the HTML.

export const CLIENT_JS = String.raw`
(() => {
  const data = JSON.parse(document.getElementById('report-data').textContent);
  // The reader's language (set by the server): numbers and times in its format and clock, every text
  // through L (the Portuguese text is the key; data.i18n holds the English of exactly the keys below).
  const LOCALE = data.locale || 'pt-BR';
  const TZ = data.timeZone || 'America/Sao_Paulo';
  const L = (s, v) => { let x = (data.i18n && data.i18n[s]) || s; if (v) x = x.replace(/\{(\w+)\}/g, (a, k) => (k in v ? v[k] : a)); return x; };
  // several sides recorded: this is one side's reading, named wherever "we" would mislead a shared link
  const SIDE = data.perspective || null;
  // the overview's comparison renames them while drawn (versusAll: our guild, their alliance…)
  let US = SIDE ? SIDE.label : L('Nós');
  let THEM = SIDE ? L('Adversários') : L('Eles');
  // Embedded on the site (sandboxed iframe): tell the page our height, so there is one scroll, not two.
  if (window.parent !== window) {
    document.documentElement.classList.add('embedded');
    const post = () => window.parent.postMessage({ type: 'ang-report-height', height: document.documentElement.scrollHeight }, '*');
    new ResizeObserver(post).observe(document.body);
    post();
  }
  // Tooltips are HTML: every name, label and spell comes from players/comps and is escaped.
  const spell = (id) => (id && data.spellNames && data.spellNames[id]) || id || '—';
  const h = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  // The maps are drawn as the game shows them: its camera looks at the world turned 45° (north is the
  // top corner of the zone's diamond). Every position of a phase is turned once, here; distances do not
  // change, and the zone image is turned the same way (mapBackdrop).
  const TURN = Math.SQRT1_2;
  const turn = (v) => (Array.isArray(v) && v.length === 2 ? [(v[0] + v[1]) * TURN, (v[1] - v[0]) * TURN] : v);
  function turnPhase(p) {
    const a = p.attack, e = p.defense && p.defense.enemyAttack;
    const uses = (list) => { for (const x of list || []) { x.aim = turn(x.aim); x.from = turn(x.from); x.at = turn(x.at); } };
    if (a) {
      // (the details sent with the drops tab come without it: the page already turned it)
      if ('reference' in a) a.reference = turn(a.reference);
      uses(a.sequence);
      for (const x of a.enemies || []) x.position = turn(x.position);
    }
    if (e) {
      uses(e.sequence);
      for (const d of e.deaths || []) d.position = turn(d.position);
      const m = e.map || {};
      for (const x of (m.allies || []).concat(m.enemies || [])) x.position = turn(x.position);
      for (const x of m.pulls || []) { x.from = turn(x.from); x.to = turn(x.to); }
    }
    return p;
  }
  const phases = new Map();
  for (const b of data.battles) for (const p of b.phases) phases.set(p.id, Object.assign(turnPhase(p), { gear: b.gear || {}, minimap: (b.minimaps && p.map != null ? b.minimaps[p.map] : b.minimap) || null }));
  const root = document.documentElement;
  const css = (name) => getComputedStyle(root).getPropertyValue(name).trim();
  // labels and tones of each status come with the data (labels.ts)
  const STATUS = Object.fromEntries(Object.entries(data.status).map((e) => [e[0], e[1].label]));
  const withTone = (tone) => new Set(Object.keys(data.status).filter((k) => data.status[k].tone === tone));
  const DEFENSE_STATUS = Object.assign({}, STATUS, data.defenseLabels || {});
  const MUTED = withTone('neutral');
  const BAD = withTone('bad');
  // the same style as the tables (format.ts signed): seconds in the language's numbers, "+0,42 s"
  // one decimal in the language's numbers (22,0 not 22.0: a dot reads as thousands in Portuguese)
  const dec1 = (v) => Number(v || 0).toLocaleString(LOCALE, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const fmtMs = (ms) => { const d = Math.abs(ms) < 10000 ? 2 : 1; return (ms > 0 ? '+' : ms < 0 ? '−' : '') + (Math.abs(ms) / 1000).toLocaleString(LOCALE, { minimumFractionDigits: d, maximumFractionDigits: d }) + ' s'; };
  const charts = [];

  // Tooltip card: weapon icon, player and guild; then the skill's icon, key and name (icons from the
  // game's render service; reports from before the gear data show text only).
  const RENDER = 'https://render.albiononline.com/v1/';
  const img = (kind, id, size) => '<img src="' + RENDER + kind + '/' + encodeURIComponent(id) + '.png?size=' + size * 2 + '" width="' + size + '" height="' + size + '" alt="" style="flex:none;border-radius:4px">';
  const keyOf = (g, id) => {
    if (!g || !id) return null;
    for (const [key, base] of Object.entries(g.loadout || {})) if (id === base || id.startsWith(base + '_')) return key;
    return null;
  };
  function card(gear, name, spellId, lines, guild) {
    const g = gear[name];
    const head = '<div style="display:flex;align-items:center;gap:8px">' + (g && g.weapon ? img('item', g.weapon, 36) : '')
      + '<div><b>' + h(name) + '</b>' + ((guild || (g && g.guild)) ? '<div style="opacity:.7">' + h(guild || g.guild) + '</div>' : '') + '</div></div>';
    const key = keyOf(g, spellId);
    const skill = spellId ? '<div style="display:flex;align-items:center;gap:6px;margin-top:6px">' + img('spell', spellId, 22)
      + (key ? '<span style="font-weight:700;border:1px solid currentColor;border-radius:4px;padding:0 4px;font-size:11px">' + h(key) + '</span>' : '')
      + '<span>' + h(spell(spellId)) + '</span></div>' : '';
    return head + skill + (lines.length ? '<div style="margin-top:6px">' + lines.join('<br>') + '</div>' : '');
  }
  // an ally who went down (death / knockdown)
  const CROSS = 'path://M-6,-4L-4,-6L0,-2L4,-6L6,-4L2,0L6,4L4,6L0,2L-4,6L-6,4L-2,0Z';

  // The search, shared by tables and charts.
  const norm = (v) => String(v || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
  const filter = { q: '', typed: '' };
  const nameMatches = (key) => !filter.q || key.includes(filter.q);
  const keep = (r) => r.status === 'anchor' || nameMatches(r.key);
  // nothing left to show: says which filter hid it (the search at the top is easy to forget once scrolled)
  const noMatch = () => filter.typed ? L('Ninguém com "{q}" aqui. A busca no topo filtra o relatório inteiro.', { q: h(filter.typed) }) : L('Nenhum jogador neste filtro.');
  const LIMIT = 6;

  function theme() {
    return {
      text: css('--text'), text2: css('--text-2'), text3: css('--text-3'), line: css('--line'), grid: css('--grid'),
      surface: css('--surface'), inset: css('--bg-2'), accent: css('--accent'), bad: css('--bad'), warn: css('--warn'), good: css('--good'),
      dealt: css('--series-1'), taken: css('--series-2'), font: css('--font-body'), display: css('--font-display'),
    };
  }

  function base(t) {
    return {
      backgroundColor: 'transparent',
      textStyle: { fontFamily: t.font, color: t.text2 },
      animationDuration: 500, animationEasing: 'quarticOut',
      // appended to the body: inside the chart it was clipped by the scrolling chart container
      tooltip: { appendTo: (box) => (document.fullscreenElement && document.fullscreenElement.contains(box) ? document.fullscreenElement : document.body), backgroundColor: t.surface, borderColor: t.line, textStyle: { color: t.text, fontFamily: t.font, fontSize: 12 }, extraCssText: 'box-shadow:none;border-radius:6px;z-index:1000;max-width:min(360px,90vw);white-space:normal' },
    };
  }

  const axis = (t, extra) => Object.assign({
    axisLine: { lineStyle: { color: t.line } }, axisTick: { show: false },
    axisLabel: { color: t.text3, fontFamily: t.font, fontSize: 11 }, splitLine: { lineStyle: { color: t.grid } },
  }, extra);

  // The whole fight on one time axis, three lanes sharing zoom: our attacks and the enemy's engages
  // (click one to open its detail), every kill of ours and death of ours (a ring marks deaths outside
  // any phase), and the damage dealt (up) and taken (down) every few seconds.
  function rhythm(el, battle, t) {
    const step = battle.timeline.bucketSeconds;
    const end = Math.max(step, battle.durationSeconds);
    const clockOf = (sec) => Math.floor(sec / 60) + ':' + String(Math.floor(sec % 60)).padStart(2, '0');
    const TONE = { good: t.good, warn: t.warn, bad: t.bad, neutral: t.text3 };
    // without a count there were no drops of ours: only their engages (trades included) are marked, on one row
    const brawlMode = modeOf(battle) === 'brawl';
    const ROW = brawlMode ? { trade: 0, defense: 0 } : { attack: 0, counter: 0, trade: 0, defense: 1 };
    const shown = brawlMode ? battle.phases.filter((p) => p.kind !== 'attack' && p.kind !== 'counter') : battle.phases;
    const phaseAt = (sec) => shown.find((p) => sec >= p.startSec - 3 && sec <= p.endSec + 8);
    const phaseTip = (p) => '<b>' + h(p.label) + ' ' + p.index + '</b> · ' + h(p.clock) + '<br>' + p.facts.map(h).join('<br>') + ('<br><span style="opacity:.7">' + L('clique para abrir o detalhe') + '</span>');
    const fallTip = (f) => {
      const p = phaseAt(f.sec);
      const what = f.ours ? (f.type === 'death' ? L('morreu') : L('derrubado')) : f.type === 'death' ? L('abatido') : L('derrubado');
      return card(battle.gear || {}, f.victim, null, [
        '<span style="color:' + (f.ours ? t.bad : t.good) + '">' + what + ('</span>' + L(' às ')) + h(f.clock) + (f.by ? (L(' · por ') + '<b>') + h(f.by) + '</b>' + (f.byGuild ? ' (' + h(f.byGuild) + ')' : '') : ''),
        p ? L('em ') + h(p.label) + ' ' + p.index + ' (' + h(p.clock) + ')' : (brawlMode ? L('clique para ver o que aconteceu') : '<span style="color:' + t.warn + '">' + L('fora de qualquer drop') + '</span> · ' + L('clique para ver o que aconteceu')),
      ], f.victimGuild);
    };
    const deaths = battle.falls.filter((f) => f.ours);
    const kills = battle.falls.filter((f) => !f.ours);
    const bar = (values, sign, color, name) => ({
      name, type: 'bar', xAxisIndex: 2, yAxisIndex: 2, barGap: '-100%', barMaxWidth: 14, itemStyle: { color, borderRadius: sign > 0 ? [2, 2, 0, 0] : [0, 0, 2, 2] },
      data: values.map((v, i) => ({ value: [i * step + step / 2, sign * v], tip: '<b>' + clockOf(i * step) + '–' + clockOf((i + 1) * step) + ('</b><br>' + L('dano causado ')) + battle.timeline.dealt[i].toLocaleString(LOCALE) + ('<br>' + L('dano recebido ')) + battle.timeline.taken[i].toLocaleString(LOCALE) })),
    });
    const LEFT = 84, RIGHT = 18;
    // a phase's bar: this share of its lane's height
    const BAR = 0.5;
    const grids = [{ top: 30, height: 52 }, { top: 98, height: 52 }, { top: 170, bottom: 56 }].map((g) => Object.assign({ left: LEFT, right: RIGHT }, g));
    const xAxis = grids.map((_, i) => axis(t, { type: 'value', gridIndex: i, min: 0, max: end, splitLine: { show: true, lineStyle: { color: t.grid } },
      axisLabel: { show: i === 2, color: t.text3, fontSize: 11, formatter: clockOf, showMaxLabel: false, hideOverlap: true }, axisLine: { show: i === 2, lineStyle: { color: t.line } } }));
    const lane = (i, names) => axis(t, { type: 'category', gridIndex: i, data: names, inverse: true, axisLine: { show: false }, splitLine: { show: true, lineStyle: { color: t.grid } },
      axisLabel: { color: t.text2, fontSize: 11, fontFamily: t.font } });
    const option = Object.assign(base(t), {
      grid: grids,
      tooltip: Object.assign(base(t).tooltip, { trigger: 'item', formatter: (p) => p.data && p.data.tip }),
      legend: { top: 0, right: 0, itemWidth: 12, itemHeight: 10, data: [L('Dano causado'), L('Dano recebido')], textStyle: { color: t.text2, fontFamily: t.font, fontSize: 11 } },
      toolbox: { left: 0, top: 0, itemSize: 13, iconStyle: { borderColor: t.text3 }, feature: { restore: { title: L('Resetar zoom') } } },
      dataZoom: [
        { type: 'inside', xAxisIndex: [0, 1, 2], filterMode: 'none', zoomOnMouseWheel: true, moveOnMouseMove: true, moveOnMouseWheel: false },
        { type: 'slider', xAxisIndex: [0, 1, 2], filterMode: 'none', height: 14, bottom: 8, left: LEFT, right: RIGHT, showDetail: false, borderColor: 'transparent', backgroundColor: 'transparent',
          fillerColor: 'rgba(128,140,160,0.14)', handleSize: '90%', handleStyle: { color: t.text3, borderColor: 'transparent' }, moveHandleSize: 0,
          dataBackground: { lineStyle: { color: t.line, width: 1 }, areaStyle: { color: t.grid, opacity: 0.6 } },
          selectedDataBackground: { lineStyle: { color: t.text3, width: 1 }, areaStyle: { color: t.line, opacity: 0.6 } } },
      ],
      xAxis,
      yAxis: [
        lane(0, brawlMode ? [L('Engages deles')] : [L('Ataques'), L('Defesas')]),
        lane(1, [L('Abates'), L('Mortes')]),
        axis(t, { type: 'value', gridIndex: 2, axisLabel: { color: t.text3, fontSize: 11, formatter: (v) => { const a = Math.abs(v); return a >= 1000 ? (a / 1000).toFixed(0) + 'k' : a; } } }),
      ],
      series: [
        // phases: a bar over their duration (at least a few pixels), colored by how they went
        // clipped to its lane: zoomed in, a phase off screen is not drawn over the lane names
        { type: 'custom', xAxisIndex: 0, yAxisIndex: 0, z: 3, clip: true, encode: { x: [0, 1], y: 2 },
          renderItem: (params, api) => {
            const a = api.coord([api.value(0), api.value(2)]), b = api.coord([api.value(1), api.value(2)]);
            const hgt = api.size([0, 1])[1] * BAR;
            return { type: 'rect', shape: { x: a[0], y: a[1] - hgt / 2, width: Math.max(b[0] - a[0], 7), height: hgt, r: 3 }, style: api.style() };
          },
          data: shown.map((p) => ({ value: [p.startSec, p.endSec, ROW[p.kind] ?? 0], id: p.id, tip: phaseTip(p),
            itemStyle: { color: TONE[p.tone] || t.text3, opacity: 0.9 } })) },
        // its count (+2 kills, 3† dead) just above the bar, centered on it; one that would cover another is left out
        { type: 'scatter', xAxisIndex: 0, yAxisIndex: 0, symbolSize: 0, silent: true, z: 4, clip: true, labelLayout: { hideOverlap: true },
          data: shown.filter((p) => p.short).map((p) => ({ value: [(p.startSec + p.endSec) / 2, ROW[p.kind] ?? 0],
            label: { show: true, formatter: p.short, position: 'top', distance: (grids[0].height / (brawlMode ? 1 : 2)) * BAR / 2 + 1, color: t.text2, fontSize: 10, fontWeight: 600 } })) },
        // our kills and our dead, one mark each; a ring around a death outside every phase
        { name: L('Abates'), type: 'scatter', xAxisIndex: 1, yAxisIndex: 1, z: 4, symbolSize: 9,
          data: kills.map((f) => ({ value: [f.sec, 0], tip: fallTip(f), sec: f.sec, itemStyle: { color: f.type === 'death' ? t.good : 'transparent', borderColor: t.good, borderWidth: 1.5 } })) },
        { type: 'scatter', xAxisIndex: 1, yAxisIndex: 1, z: 3, symbolSize: 20, silent: true,
          data: deaths.filter((f) => f.type === 'death' && !phaseAt(f.sec)).map((f) => ({ value: [f.sec, 1], itemStyle: { color: 'transparent', borderColor: t.warn, borderWidth: 2 } })) },
        { name: L('Mortes'), type: 'scatter', xAxisIndex: 1, yAxisIndex: 1, z: 4, symbol: CROSS,
          data: deaths.map((f) => ({ value: [f.sec, 1], tip: fallTip(f), sec: f.sec, symbolSize: f.type === 'death' ? 12 : 9, itemStyle: { color: f.type === 'death' ? t.bad : t.warn } })) },
        // damage per bucket: dealt up, taken down; the phases as faint bands behind
        Object.assign(bar(battle.timeline.dealt, 1, t.dealt, L('Dano causado')), {
          markArea: { silent: true, data: shown.map((p) => [{ xAxis: p.startSec, itemStyle: { color: p.kind === 'defense' ? 'rgba(236,131,90,0.10)' : 'rgba(224,184,90,0.10)' } }, { xAxis: Math.max(p.endSec, p.startSec + step) }]) } }),
        Object.assign(bar(battle.timeline.taken, -1, t.taken, L('Dano recebido')), battle.parts && battle.parts.length > 1 ? {
          // several fights read as one: where each begins, with its map
          markLine: { silent: true, symbol: 'none', lineStyle: { color: t.text3, type: 'dashed', width: 1 },
            label: { color: t.text3, fontSize: 10, position: 'insideEndTop', formatter: (p) => p.data.zone || '' },
            data: battle.parts.map((p) => ({ xAxis: p.offsetS, zone: p.zone })) },
        } : {}),
      ],
    });
    // zooming the chart picks the stretch of the fight everything below shows
    option.onZoom = (from, to) => applyRange(el.closest('.battle'), from <= 0.5 && to >= end - 0.5 ? null : [Math.max(0, from), Math.min(end, to)]);
    // a click on a phase (or a kill/death inside one) opens that phase's detail; a kill/death outside
    // every phase opens its own panel in the Eventos tab
    option.onClick = (params) => {
      const d = params.data || {};
      const id = d.id || (d.sec != null ? (phaseAt(d.sec) || {}).id : null);
      if (id) return openPhase(id);
      if (d.sec == null) return;
      const section = el.closest('.battle');
      if (section.querySelector('.tab-panel[data-lazy]')) return void hydrateAll().then(() => option.onClick(params));
      const events = [...section.querySelectorAll('.events [data-sec]')];
      const near = events.map((x) => ({ x, gap: Math.abs(Number(x.dataset.sec) - d.sec) })).sort((a, b) => a.gap - b.gap)[0];
      if (near && near.gap <= 1.5) openPhase(near.x.id);
    };
    return option;
  }

  function openPhase(id) {
    const d = document.getElementById(id);
    // in a tab not fetched yet: fetched, then opened
    if (!d) { if (lazyLeft()) hydrateAll().then(() => { if (document.getElementById(id)) openPhase(id); }); return; }
    showTab(d.closest('.tab-panel'));
    d.classList.remove('kind-hidden');
    d.open = true;
    d.scrollIntoView({ behavior: 'smooth', block: 'start' });
    d.classList.remove('flash');
    void d.offsetWidth;
    d.classList.add('flash');
  }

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
      const lines = ['#' + order.get(e) + ' · ' + fmtMs(at) + (e.roleLabel ? ' · ' + h(e.roleLabel) : e.job ? ' · ' + h(e.job) : L(' · fora da comp')),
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
    if (card) for (const row of card.querySelectorAll('tr[data-player]')) row.classList.toggle('pick-hidden', !!key && row.dataset.player !== key);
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
    return { slow, text: '<span style="opacity:.8">' + ready + '<br>podia ajudar desde ' + fmtMs(e.offsetMs) + ' · ' + where
      + '<br>chegou ' + fmtMs(wait) + ' depois' + (slow ? (': <b>' + L('podia ter ajudado antes') + '</b>') : '') + '</span>' };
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
          tip: card(phase.gear, e.name, e.spell, ['#' + (i + 1) + ' acertou <b>' + h(v) + '</b> · ' + fmtMs(e.offsetMs)], e.guild) });
    });
    for (const s of victims) {
      for (const a of s.actions) points.push({ lane: s.name, x: a.offsetMs, kind: 'self', symbol: 'rect', size: 10, color: t.good,
        tip: card(phase.gear, s.name, a.spell, [(SELF_KIND[a.kind] || a.kind) + L(' · usou em si ') + fmtMs(a.offsetMs)]) });
      for (const x of s.helpTimeline || []) {
        if (only && s.name !== only && x.name !== only) continue;
        const pace = helpPace(x);
        points.push({ lane: s.name, x: x.offsetMs, kind: 'help', size: 10, color: t.dealt, ring: pace.slow ? t.warn : null,
          tip: card(phase.gear, x.name, x.spell, ['ajudou <b>' + h(s.name) + '</b> · ' + fmtMs(x.offsetMs) + (x.healing ? L(' · curou ') + x.healing.toLocaleString(LOCALE) : ''), pace.text]) });
      }
      if (s.fall) points.push({ lane: s.name, x: s.fall.offsetMs, kind: 'fall', color: s.fall.type === 'death' ? t.bad : t.warn,
        tip: '<b>' + h(s.name) + '</b> · ' + (s.fall.type === 'death' ? 'morreu' : L('derrubado')) + ' ' + fmtMs(s.fall.offsetMs) + (s.fall.by ? L(' · por ') + h(s.fall.by) : '') });
    }
    for (const r of reactions) if (r.offsetMs != null)
      points.push({ lane: r.name, x: r.offsetMs, kind: 'effect', symbol: 'diamond', size: 14, color: r.color, bad: BAD.has(r.status),
        tip: card(phase.gear, r.name, r.spell, [h(r.roleLabel) + ' · ' + fmtMs(r.offsetMs) + ' · ' + DEFENSE_STATUS[r.status]]) });
    return lanesChart(t, lanes, points, { marks: [{ x: 0, label: L('Engage') }], bands: [], bandColor: 'transparent' }, el);
  }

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
        .concat(x.fell ? ['<span style="color:' + t.good + '">' + (x.fell === 'death' ? 'morreu' : L('derrubado')) + (L(' depois do drop') + '</span>')] : [])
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

  // --- the numbers of the stretch shown -------------------------------------------------------
  // Cards, us × them, players and comps are drawn here from the data: for the whole fight, or for
  // the stretch picked on the fight chart (each player's numbers come per time slice).
  const COLS = ['damageToPlayers', 'healing', 'overhealing', 'damageTaken', 'ccTotalSeconds', 'potions', 'foods', 'kills', 'deaths', 'pierceApplications', 'pushesCaused', 'damageFromOpponents', 'ccReceivedSeconds'];
  const KINDS = { attack: [L('ataque'), L('ataques')], counter: [L('contra-drop'), L('contra-drops')], trade: [L('troca'), L('trocas')], defense: [L('defesa'), L('defesas')] };
  const ranges = new Map();
  const num = (v) => Math.round(v).toLocaleString(LOCALE);
  const short = (v) => (v >= 10000 ? Math.round(v / 1000) + 'k' : num(v));
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  const pctOf = (v) => Math.round(v * 100) + '%';
  const toneOf = (score) => (score == null ? 'neutral' : score >= 0.8 ? 'good' : score >= 0.5 ? 'warn' : 'bad');
  const ringHtml = (score) => score == null
    ? '<span class="ring ring-sm tone-neutral" style="--p:0"><span>—</span></span>'
    : '<span class="ring ring-sm tone-' + toneOf(score) + '" style="--p:' + Math.round(score * 100) + '"><span>' + Math.round(score * 100) + '<small>%</small></span></span>';
  const inRange = (range, a, b) => !range || (b >= range[0] && a <= range[1]);

  // per player: their numbers in the stretch, and whether they were there at all
  function playersIn(battle, range) {
    const s = battle.series;
    const out = [];
    for (const p of battle.players) {
      if (!range || !s) { out.push(Object.assign({}, p, { m: p.metrics })); continue; }
      const m = { coverage: 0 };
      for (const c of COLS) m[c] = 0;
      let active = false;
      for (const row of s.players[p.name] || []) {
        const at = row[0] * s.sliceSeconds;
        if (!inRange(range, at, at + s.sliceSeconds)) continue;
        active = true;
        // reports from before a column existed have shorter rows
        for (let i = 0; i < COLS.length; i++) m[COLS[i]] += row[i + 1] || 0;
      }
      const first = Math.floor(range[0] / s.sliceSeconds), last = Math.floor(range[1] / s.sliceSeconds);
      let seen = 0;
      for (const slice of s.seen[p.name] || []) if (slice >= first && slice <= last) seen++;
      m.coverage = seen / Math.max(1, last - first + 1);
      // ours: anyone there; theirs: only who fought us in the stretch (dealt or took damage, CC, kills)
      const fought = m.damageToPlayers + m.damageFromOpponents + m.ccTotalSeconds + m.kills > 0
        || battle.falls.some((f) => f.sec >= range[0] && f.sec <= range[1] && (f.victim === p.name || f.by === p.name));
      if (p.friendly ? active || seen : fought) out.push(Object.assign({}, p, { m }));
    }
    return out;
  }
  const phasesIn = (battle, range) => battle.phases.filter((p) => inRange(range, p.startSec, p.endSec));
  const fallsIn = (battle, range) => battle.falls.filter((f) => !range || (f.sec >= range[0] && f.sec <= range[1]));
  const sum = (list, key) => list.reduce((n, p) => n + (p.m[key] || 0), 0);

  function score(battle, range, players) {
    const falls = fallsIn(battle, range);
    const kills = battle.falls.length || !players ? falls.filter((f) => !f.ours && f.type === 'death').length : sum(players.filter((p) => !p.friendly), 'deaths');
    const deaths = battle.falls.length || !players ? falls.filter((f) => f.ours && f.type === 'death').length : sum(players.filter((p) => p.friendly), 'deaths');
    const verdict = kills > deaths ? [SIDE ? h(SIDE.label) + L(' venceu a troca') : L('vencemos a troca'), 'good'] : kills === deaths ? [L('troca empatada'), 'warn'] : [SIDE ? h(SIDE.label) + L(' perdeu a troca') : L('perdemos a troca'), 'bad'];
    return { kills, deaths, verdict };
  }

  function kpisView(battle, range, players) {
    const phases = phasesIn(battle, range);
    // of the comp's players who could drop (skill ready, within reach), how many did: a fact, not a grade
    let used = 0, missedChance = 0;
    for (const p of phases) if (p.attack) for (const r of p.attack.players) {
      if (lensOf(battle, r.name) === 'brawl') continue;
      if (r.castMs != null) used++;
      else if (r.status === 'notUsed' && r.distance != null && r.reach && r.distance <= r.reach.total) missedChance++;
    }
    const kinds = ['attack', 'counter', 'trade', 'defense'].map((k) => [k, phases.filter((p) => p.kind === k).length]).filter((x) => x[1] > 0)
      .map((x) => '<span class="kind-' + x[0] + '">' + x[1] + ' ' + KINDS[x[0]][x[1] === 1 ? 0 : 1] + '</span>').join('');
    const ours = players.filter((p) => p.friendly);
    const coverage = ours.length ? ours.reduce((n, p) => n + p.m.coverage, 0) / ours.length : 0;
    // allies with no drop role (healers, supports) are not counted: say who
    const outside = ours.some((p) => p.role) ? ours.filter((p) => !p.role) : [];
    const outsideLine = outside.length ? '<br><span title="' + h(outside.map((p) => p.name).join(', ')) + '">' + plural(outside.length, L('aliado'), L('aliados')) + (L(' sem função de drop (cura, suporte; não contados)') + '</span>') : '';
    const chances = used + missedChance;
    const mode = modeOf(battle);
    // a big alliance: most drops are other guilds' (other callers), judged in none: say how many were ours
    const ourDrops = phases.filter((p) => p.attack), judgedDrops = ourDrops.filter((p) => !p.attack.otherGroup).length;
    const groupLine = judgedDrops < ourDrops.length
      ? '<br><span class="dim">' + L('{n} de {of} drops do nosso grupo de call: os outros, de outros callers, não são julgados', { n: judgedDrops, of: ourDrops.length }) + '</span>'
      : '';
    const coverageKpi = ('<div class="kpi"><span class="kpi-label">' + L('Cobertura')) + tip(L('Média, entre os aliados, da parte da luta em que algum gravador via o jogador (quem grava conta 100%). O que um jogador fez longe de todos os gravadores não aparece: com cobertura baixa, os números dele ficam incompletos. Mais gente gravando = mais cobertura.')) + '</span><b>' + pctOf(coverage) + '</b><span class="kpi-sub">' + plural(battle.recorderCount, L('gravador'), L('gravadores')) + '</span></div>';
    const dealt = sum(ours, 'damageToPlayers');
    // every enemy's healing in the stretch (a healer nobody hit is not in the stretch's player list)
    let healedBack = 0;
    for (const p of battle.players) {
      if (p.friendly) continue;
      if (!range || !battle.series) { healedBack += p.metrics.healing || 0; continue; }
      const sl = battle.series.sliceSeconds;
      for (const r of battle.series.players[p.name] || []) if (inRange(range, r[0] * sl, r[0] * sl + sl)) healedBack += r[2] || 0;
    }
    const pressureKpi = ('<div class="kpi"><span class="kpi-label">' + L('Dano × cura deles')) + tip(L('Nosso dano nos inimigos dividido pela cura de todo o lado deles, no trecho mostrado. Abaixo de 1×, a cura deles apagou o nosso dano: num brawl, é o primeiro número a olhar. A cura deles é só a vista pelos gravadores, então a real é maior.')) + '</span><b class="' + (healedBack && dealt / healedBack >= 1 ? 't-good' : 't-warn') + '">' + (healedBack ? (dealt / healedBack).toLocaleString(LOCALE, { maximumFractionDigits: 1 }) + '×' : '—') + '</b><span class="kpi-sub">' + short(dealt) + L(' de dano · ') + short(healedBack) + (L(' de cura deles') + '</span></div>');
    if (mode === 'brawl') {
      const engages = phases.filter((p) => p.kind === 'defense' || p.kind === 'trade').length;
      return pressureKpi + ('<div class="kpi"><span class="kpi-label">' + L('Engages deles')) + tip(L('Os drops deles em nós (e as trocas, quando os dois lados dropam juntos). Num brawl, são o que a aba Defesas julga: quem foi pego e como reagiu.')) + '</span><b>' + engages + ('</b><span class="kpi-sub">' + L('na aba Defesas') + '</span></div>') + coverageKpi;
    }
    if (mode === 'mixed') return ('<div class="kpi"><span class="kpi-label">' + L('Skills de drop usadas')) + tip(L('Só de quem jogava com contagem (aba Configuração): dos jogadores com função de drop que podiam dropar em cada drop nosso, quantos usaram.')) + '</span><div class="kpi-row">' + ringHtml(chances ? used / chances : null) + '<span class="kpi-sub">' + used + L(' usaram') + (missedChance ? '<br>' + missedChance + L(' podiam e não usaram') : '') + groupLine + '</span></div></div>' + pressureKpi + coverageKpi;
    return ('<div class="kpi"><span class="kpi-label">' + L('Skills de drop usadas')) + tip(L('Em cada drop nosso, dos jogadores com função de drop que podiam dropar (skill pronta e o alvo no alcance), quantos usaram. Quem estava em recarga, longe, derrubado ou fora da visão dos gravadores não entra na conta. É presença no drop, não nota.')) + '</span><div class="kpi-row">' + ringHtml(chances ? used / chances : null)
      + ('<span class="kpi-sub" title="' + L('Dos jogadores com função de drop que podiam dropar (skill pronta e no alcance), quantos usaram. Em recarga, longe, derrubado ou fora da visão não entram.') + '">') + used + L(' usaram') + (missedChance ? '<br>' + missedChance + L(' podiam e não usaram') : '') + groupLine + outsideLine + '</span></div></div>'
      + ('<div class="kpi"><span class="kpi-label">' + L('Fases')) + tip(L('Cada momento em que um lado dropou no outro, achado por uma rajada de dano de vários jogadores juntos (e pelos sinais da sessão, quando há). Ataque: nosso drop. Contra-drop: nosso drop respondendo ao deles. Troca: os dois no mesmo instante. Defesa: eles dropam em nós.')) + '</span><b>' + phases.length + '</b><span class="kpi-sub kinds-line">' + kinds + '</span></div>'
      + ('<div class="kpi"><span class="kpi-label">' + L('Cobertura')) + tip(L('Média, entre os aliados, da parte da luta em que algum gravador via o jogador (quem grava conta 100%). O que um jogador fez longe de todos os gravadores não aparece: com cobertura baixa, os números dele ficam incompletos. Mais gente gravando = mais cobertura.')) + '</span><b>' + pctOf(coverage) + '</b><span class="kpi-sub">' + plural(battle.recorderCount, L('gravador'), L('gravadores')) + '</span></div>';
  }

  function sides(battle, range) {
    // known per side, not per guild: against one group of the other side, not known
    if (battle.sidesUnknown) return null;
    // the effective ones (they took something off) when the report has them, as the side-by-side panel shows
    const done = cleansDone(battle, range);
    if (done) return {
      ours: { purges: sum1(done.purge.ours), cleanses: sum1(done.cleanse.ours) },
      theirs: { purges: sum1(done.purge.theirs), cleanses: sum1(done.cleanse.theirs) },
    };
    const out = { ours: { purges: 0, cleanses: 0 }, theirs: { purges: 0, cleanses: 0 } };
    if (!range || !battle.series) return battle.sides ? battle.sides : null;
    const s = battle.series;
    for (const side of ['ours', 'theirs']) for (const row of s.sides[side]) {
      const at = row[0] * s.sliceSeconds;
      if (!inRange(range, at, at + s.sliceSeconds)) continue;
      out[side].purges += row[1];
      out[side].cleanses += row[2];
    }
    return out;
  }

  // --- role against role: our healers against theirs, our tanks against theirs… Rates per minute IN COMBAT
  // (the 5 s slices in which the player dealt, took, healed or controlled), the same for both sides: the
  // recorders' side is seen the whole fight (regrouping too), theirs mostly while fighting us, so totals
  // and "per minute seen" would favor one side. A role's rate pools its players (sum / summed combat
  // time): a player who hit once in one slice does not pull it.
  const DUEL_MIN_ACTIVE_S = 30;
  // Cards built when opened, not with the page: a big fight's lines (every player of each role, both
  // sides) held over 1 MB of cards, built again at every stretch picked on the chart.
  const lazyTips = new Map();
  const lazyCardBtn = (key, build, label) => {
    lazyTips.set(key, build);
    return '<button type="button" class="card-btn" aria-label="' + h(label) + '" data-tip-lazy="' + h(key) + '">' + ICON_PEOPLE + '</button>';
  };
  const DUEL_BELOW = 0.7;
  const DUEL_EVEN = 0.1;
  // What each role is judged by, fair across sides and sizes. Raw output follows the fight, not the player:
  // healers heal what their side takes (a side that takes little heals little), tanks take what the enemy
  // deals, CC is summed per target (more enemies, more seconds per skill), kills per DPS fall with more
  // DPS. So the main line of each role is a share of its own side's fight where it can be; raw rates stay
  // as context (no winner) or rank the players inside the role.
  //   rate: role sum / role minutes in combat · of: role sum / the side's sum of another number
  //   killShare: role kills / the other side's deaths · sideRate: the side's sum / the side's minutes in combat
  // under 1%, two decimals (a big fight spreads a tank's control over 200 enemies)
  const pct1 = (v) => (v * 100).toLocaleString(LOCALE, { maximumFractionDigits: v < 0.01 ? 2 : 1 }) + '%';
  const DEATHS = (label) => ({ kind: 'perPlayer', key: 'deaths', label, tip: L('Média de mortes por jogador da função.'), better: 'less' });
  // control: the role's CC seconds over the other side's time in combat, per player of the role: how much of
  // the enemy's fighting each one kept under CC. CC per minute grows with the size of the other side (an
  // area skill catches more targets); this does not.
  const CONTROL = (label, tipText) => ({ kind: 'control', key: 'ccTotalSeconds', label, unit: L('% do combate deles'), tip: tipText, better: 'more', fmt: pct1 });
  // What decides each role is what does not follow the fight itself, and it depends on the style: a
  // tank on a count opens (control), in a brawl holds the front (load). The rest of each role's lines are
  // context (no winner).
  function duelMetrics(role, mode) {
    if (role === 'Cura') return {
      rows: [
        { kind: 'of', key: 'healing', of: 'damageTaken', label: L('Cura devolvida'), unit: L('% do dano tomado'), tip: L('A cura dos curadores dividida por todo o dano que o próprio lado tomou, no mesmo período. Um curador só cura o que o time toma: um lado que tomou pouco dano cura pouco. Esta é a medida justa entre os lados: quanto do dano recebido eles devolveram.'), better: 'more', fmt: pctOf },
        { kind: 'sideRate', key: 'damageTaken', label: L('Dano que o lado tomou por min'), tip: L('Todo o dano que o lado tomou, por jogador e por minuto em combate: o trabalho que os curadores tiveram.'), better: 'none' },
        { kind: 'rate', key: 'damageFromOpponents', label: L('Dano nos curadores por min'), tip: L('Dano que cada curador tomou do outro lado por minuto em combate. Alto: o inimigo mergulhou neles e a frente não protegeu.'), better: 'none' },
        { kind: 'overheal', label: 'Overheal', unit: L('% da cura'), tip: L('Parte da cura que caiu em quem já estava cheio. Normal ficar alto numa luta grande com cura em área: é contexto, não placar.'), better: 'none', fmt: pctOf },
        DEATHS(L('Mortes por curador')),
      ],
    };
    if (role === 'Tanque / engage') {
      const control = CONTROL(L('Controle por tanque'), L('Quanto do tempo de combate do inimigo cada tanque manteve sob CC (os segundos de CC divididos pelo tempo em combate do outro lado). Não cresce com o tamanho da zerg inimiga, como o CC por minuto. Numa luta com contagem é o trabalho do tanque: abrir o engage prendendo.'));
      const load = { kind: 'load', key: 'damageFromOpponents', label: L('Carga por tanque'), tip: L('Quanto cada tanque tomou do dano do outro lado comparado a um jogador médio do próprio lado: 2× = o dobro. Frente segurando: o dano cai nos tanques, não na backline. Num brawl é o trabalho do tanque. Não depende do tamanho das zergs, de quantos tanques cada lado levou nem de quanto o inimigo bate.'), better: 'more', fmt: (v) => v.toLocaleString(LOCALE, { maximumFractionDigits: 1 }) + '×' };
      const brawl = mode === 'brawl';
      return {
        rows: [...(brawl ? [load, control] : [control, load]), DEATHS(L('Mortes por tanque'))],
      };
    }
    if (role === 'Suporte') return {
      rows: [
        CONTROL(L('Controle por suporte'), L('Quanto do tempo de combate do inimigo cada suporte manteve sob CC. Suportes de escudo, limpeza e purge (Arcano, Juramentados) controlam pouco: a ajuda deles aparece nas Defesas e nas linhas de purge e limpeza.')),
        { kind: 'rate', key: 'pierceApplications', label: L('Debuffs por min'), tip: L('Reduções de resistência aplicadas no outro lado por minuto em combate (o trabalho das curses e dos debuffers).'), better: 'none', fmt: (v) => v.toLocaleString(LOCALE, { maximumFractionDigits: 1 }) },
        { kind: 'side', key: 'purges', label: L('Purges do lado'), tip: L('Inimigos que perderam um buff, escudo ou velocidade para o lado inteiro (suportes e quem mais purgou), no trecho: só os purges que tiraram algo.'), better: 'none', fmt: (v) => num(v) },
        { kind: 'side', key: 'cleanses', label: L('Limpezas do lado'), tip: L('Aliados que tiveram CC ou debuff tirado pelo lado inteiro (suportes, curadores e quem mais limpou), no trecho: só as limpezas que tiraram algo.'), better: 'none', fmt: (v) => num(v) },
        DEATHS(L('Mortes por suporte')),
      ],
    };
    return {
      rows: [
        { kind: 'rate', key: 'damageToPlayers', label: L('Dano por min em combate'), tip: L('Dano em jogadores do outro lado por minuto em combate.'), better: 'more' },
        { kind: 'killShare', key: 'kills', label: L('Participação nos abates'), unit: L('% dos abates'), tip: L('Abates dos DPS divididos pelas mortes do outro lado: quanto dos abates do lado foi deles. Por jogador, cairia quanto mais DPS o time tivesse.'), better: 'more', fmt: pctOf },
        DEATHS(L('Mortes por DPS')),
      ],
    };
  }
  const DUEL_ROLE_NAME = { 'Cura': L('Curadores'), 'Tanque / engage': L('Tanques'), 'Suporte': L('Suportes'), 'Dano': 'DPS' };
  // each player's seconds in combat in the stretch: the slices in which they dealt, took from the other side, healed or controlled
  function combatSeconds(battle, range, name) {
    const s = battle.series;
    if (!s) return null;
    let slices = 0;
    for (const row of s.players[name] || []) {
      const at = row[0] * s.sliceSeconds;
      if (!inRange(range, at, at + s.sliceSeconds)) continue;
      const v = (i) => row[COLS.indexOf(i) + 1] || 0;
      if (v('damageToPlayers') + v('healing') + v('damageFromOpponents') + v('ccTotalSeconds') > 0) slices++;
    }
    return slices * s.sliceSeconds;
  }
  function duelSide(battle, range, list, role) {
    const out = { players: [], unseen: 0 };
    for (const p of list) {
      // role null: the whole side (who its damage fell on), whatever the weapon
      if (role && (!p.weaponId || roleOf(p) !== role)) continue;
      const m = p.m;
      const secs = combatSeconds(battle, range, p.name);
      // passed by: nothing exchanged with the other side
      if (!(m.damageToPlayers + m.healing + m.damageFromOpponents + m.ccTotalSeconds > 0) || !secs) continue;
      // their hits never reached the recordings (a big fight): their damage is not known
      const blind = battle.breakdowns && battle.breakdowns[p.name] && battle.breakdowns[p.name].hitsUnseen;
      if (blind) out.unseen++;
      out.players.push({ p, m, secs, blind });
    }
    return out;
  }
  // a side's totals in the stretch (everyone on it, whatever their role): the denominators of the shares
  function duelTotals(battle, range, list) {
    const out = { damageFromOpponents: 0, damageTaken: 0, deaths: 0, secs: 0, n: 0 };
    for (const p of list) {
      if (p.m.damageToPlayers + p.m.healing + p.m.damageFromOpponents + p.m.ccTotalSeconds > 0) out.n++;
      out.damageFromOpponents += p.m.damageFromOpponents || 0;
      out.damageTaken += p.m.damageTaken || 0;
      out.deaths += p.m.deaths || 0;
      out.secs += combatSeconds(battle, range, p.name) || 0;
    }
    return out;
  }
  // the role's value of a row (see DUEL_METRICS)
  function duelValue(side, metric, mine, other) {
    const list = side.players.filter((x) => !(metric.key === 'damageToPlayers' && x.blind));
    if (!list.length) return null;
    const sum = (k) => list.reduce((n, x) => n + (x.m[k] || 0), 0);
    if (metric.kind === 'rate') return sum(metric.key) / Math.max(1 / 60, list.reduce((n, x) => n + x.secs, 0) / 60);
    if (metric.kind === 'of') return mine && mine[metric.of] ? sum(metric.key) / mine[metric.of] : null;
    // kills on a third party can pass the other side's deaths: at most all of them
    if (metric.kind === 'killShare') return other && other.deaths ? Math.min(1, sum('kills') / other.deaths) : null;
    // the role's share of the side's damage taken over its share of the side's players
    if (metric.kind === 'load') return mine && mine[metric.key] && mine.n ? sum(metric.key) / mine[metric.key] / (list.length / mine.n) : null;
    if (metric.kind === 'sideRate') return mine && mine.secs ? mine[metric.key] / (mine.secs / 60) : null;
    if (metric.kind === 'side') return mine && mine[metric.key] != null ? mine[metric.key] : null;
    if (metric.kind === 'control') return other && other.secs ? sum(metric.key) / other.secs / list.length : null;
    if (metric.kind === 'overheal') { const healed = sum('healing'), over = sum('overhealing'); return healed + over ? over / (healed + over) : null; }
    return sum(metric.key) / list.length;
  }
  const duelFmt = (metric, v) => (v == null ? '—' : metric.fmt ? metric.fmt(v) : metric.kind === 'perPlayer' ? v.toLocaleString(LOCALE, { maximumFractionDigits: 1 }) : short(v));
  // one player's value of a row: the row's number for them alone (a share of the same totals, their rate)
  function personValue(metric, x, mine, other) {
    const m = x.m;
    if (metric.kind === 'rate' || metric.kind === 'sideRate') return (m[metric.key] || 0) / (x.secs / 60);
    if (metric.kind === 'of') return mine && mine[metric.of] ? (m[metric.key] || 0) / mine[metric.of] : null;
    if (metric.kind === 'killShare') return other && other.deaths ? (m.kills || 0) / other.deaths : null;
    if (metric.kind === 'load') return mine && mine[metric.key] && mine.n ? (m[metric.key] || 0) / mine[metric.key] * mine.n : null;
    if (metric.kind === 'control') return other && other.secs ? (m[metric.key] || 0) / other.secs : null;
    if (metric.kind === 'overheal') { const all = (m.healing || 0) + (m.overhealing || 0); return all ? (m.overhealing || 0) / all : null; }
    return m[metric.key] || 0;
  }
  // died in the stretch: a skull before the time in combat (it explains a short one). The time already
  // counts every stretch they fought, the ones after coming back too.
  const SKULL = '<svg viewBox="0 0 24 24" width="11" height="11" fill="currentColor" aria-hidden="true"><path d="M12 2C6.5 2 3 5.6 3 10.2c0 2.6 1.2 4.6 3 5.9V19a1 1 0 0 0 1 1h1.5v1.5a.5.5 0 0 0 .5.5h1a.5.5 0 0 0 .5-.5V20h3v1.5a.5.5 0 0 0 .5.5h1a.5.5 0 0 0 .5-.5V20H17a1 1 0 0 0 1-1v-2.9c1.8-1.3 3-3.3 3-5.9C21 5.6 17.5 2 12 2zM8.5 14a2 2 0 1 1 0-4 2 2 0 0 1 0 4zm7 0a2 2 0 1 1 0-4 2 2 0 0 1 0 4z"/></svg>';
  const deathMark = (n) => (n > 0 ? '<span class="tc-dead" title="' + h(n === 1 ? L('morreu 1 vez no trecho') : L('morreu {n} vezes no trecho', { n })) + '">' + SKULL + (n > 1 ? '<b>' + n + 'x</b>' : '') + '</span>' : '');
  // per-minute numbers need time in combat to mean something; totals and shares do not
  const PER_MINUTE = new Set(['rate', 'sideRate', 'overheal']);
  // one side's players on one row, every one of them (the list scrolls): best first (deaths: most first);
  // the best 3 and who fell under the side's average marked; who was in combat under 30 s last, greyed (a
  // rate over a few seconds means little)
  function duelPeople(battle, side, metric, avg, mine, other, label, cls) {
    const timed = PER_MINUTE.has(metric.kind);
    const pool = side.players.filter((x) => !(metric.key === 'damageToPlayers' && x.blind));
    const all = pool.map((x) => ({ x, v: personValue(metric, x, mine, other), brief: timed && x.secs < DUEL_MIN_ACTIVE_S }))
      .filter((r) => r.v != null)
      .sort((a, b) => Number(a.brief) - Number(b.brief) || b.v - a.v);
    const unit = timed && metric.kind !== 'overheal' ? '<small>/min</small>' : '';
    const judged = all.filter((r) => !r.brief);
    const best = metric.better === 'more' ? new Set(judged.slice(0, 3)) : new Set();
    const tagOf = (r) => (r.brief ? 'brief' : best.has(r) ? 'best'
      : metric.better === 'more' && avg && r.v < avg * DUEL_BELOW ? 'low'
      : metric.better === 'less' && r.v > 0 ? 'low' : '');
    const row = (r) => '<div class="tc-row' + (tagOf(r) ? ' tc-' + tagOf(r) : '') + '"><span class="tc-who">' + personIcon(battle, r.x.p.name, 22) + '<span><b>' + h(r.x.p.name) + '</b><small>' + h((r.x.p.weapon || '').replace(/ \d\.\d$/, '')) + '</small></span></span>'
      + '<span class="tc-val">' + duelFmt(metric, r.v) + unit + '</span><span class="tc-time">' + deathMark(r.x.m.deaths || 0) + '<small title="' + L('tempo em combate') + '">' + Math.floor(r.x.secs / 60) + ':' + String(Math.round(r.x.secs % 60)).padStart(2, '0') + '</small></span></div>';
    // the side's head and what each column is, kept on top while the list goes by
    return '<div class="tc-sec"><div class="tc-stick"><div class="tc-sec-head"><span class="tc-dot tc-' + cls + '"></span>' + h(label) + ' <span class="dim">' + all.length + '</span>'
      + (avg != null ? '<span class="tc-total">' + L('média {v}', { v: duelFmt(metric, avg) + (unit ? '/min' : '') }) + '</span>' : '') + '</div>'
      + (all.length ? '<div class="tc-row tc-cols"><span></span><span>' + h(metric.label) + '</span><span>' + L('em combate') + '</span></div>' : '') + '</div>'
      + (all.length ? '<div class="tc-list">' + all.map(row).join('') + '</div>' : '<p class="tc-empty">' + L('ninguém') + '</p>') + '</div>';
  }
  // a row's average for one player: the role's number, or its share split among the role's players
  function personAverage(side, metric, value) {
    if (value == null) return null;
    const n = side.players.length;
    return (metric.kind === 'of' || metric.kind === 'killShare') && n ? value / n : value;
  }
  function rowCard(battle, roleName, metric, a, b, va, vb, totA, totB, allA, allB) {
    // the side's damage: who it fell on, everyone on the side
    const sa = metric.kind === 'sideRate' ? allA : a, sb = metric.kind === 'sideRate' ? allB : b;
    const avgA = metric.kind === 'sideRate' ? va : personAverage(a, metric, va), avgB = metric.kind === 'sideRate' ? vb : personAverage(b, metric, vb);
    const desc = metric.tip + ' ' + (metric.better === 'less' ? L('Todos da função, quem mais morreu primeiro.')
      : metric.kind === 'sideRate' ? L('O lado inteiro, quem mais apanhou primeiro: quem foi focado.')
      : metric.better === 'none' ? L('Todos da função, do maior para o menor.')
      : L('Todos da função, do melhor para o pior. Verde: os 3 melhores. Amarelo: menos de 70% da média por jogador do próprio lado.'))
      + (PER_MINUTE.has(metric.kind) ? ' ' + L('Em cinza, no fim: menos de 30 s em combate (a taxa diz pouco).') : '');
    return richCard(roleName + ' · ' + metric.label, desc,
      duelPeople(battle, sa, metric, avgA, totA, totB, US, 'ours') + duelPeople(battle, sb, metric, avgB, totB, totA, THEM, 'theirs'));
  }
  // too close to call: 10% apart for a rate, 5 points for a share
  const isEven = (metric, va, vb) => (metric.fmt === pctOf ? Math.abs(Math.round(va * 100) - Math.round(vb * 100)) <= 5 : Math.abs(va - vb) <= DUEL_EVEN * Math.max(va, vb));
  function roleDuel(battle, range, players) {
    // an older report without the per-slice series has no time in combat: rates over the time seen would
    // favor the recorders' side, so no duel rather than a misleading one
    if (!battle.series) return '';
    const ours = players.filter((p) => p.friendly), theirs = players.filter((p) => !p.friendly);
    const totA = duelTotals(battle, range, ours), totB = duelTotals(battle, range, theirs);
    // purges and cleanses are known per side, not per player
    const fx = sides(battle, range);
    if (fx) { Object.assign(totA, fx.ours); Object.assign(totB, fx.theirs); }
    const mode = battle.style ? modeOf(battle) : 'count';
    const allA = duelSide(battle, range, ours, null), allB = duelSide(battle, range, theirs, null);
    const blocks = [];
    const read = { ours: [], theirs: [], even: [] };
    for (const role of ['Cura', 'Tanque / engage', 'Suporte', 'Dano']) {
      const a = duelSide(battle, range, ours, role), b = duelSide(battle, range, theirs, role);
      if (!a.players.length && !b.players.length) continue;
      const spec = duelMetrics(role, mode);
      const metrics = spec.rows;
      const main = metrics[0];
      // a big fight with our hits out of view: the damage names no winner
      const blindDamage = (m) => m.key === 'damageToPlayers' && a.unseen >= 3;
      const rows = metrics.map((m) => {
        const va = duelValue(a, m, totA, totB), vb = duelValue(b, m, totB, totA);
        const both = va != null && vb != null;
        const even = both && isEven(m, va, vb);
        const win = !both || m.better === 'none' || even || blindDamage(m) || va === vb ? 'none' : (va > vb) === (m.better === 'more') ? 'ours' : 'theirs';
        const total = Math.max(1e-9, (va || 0) + (vb || 0));
        // a context line (no winner) still shows how the two sides split it, faded
        const bars = !both || (!va && !vb) ? '<span class="vb vb-zero"></span>'
          : '<span class="vb vb-ours' + (m.better === 'none' ? ' vb-muted' : '') + '" style="--w:' + ((va || 0) / total * 100).toFixed(1) + '%"></span><span class="vb vb-theirs' + (m.better === 'none' ? ' vb-muted' : '') + '" style="--w:' + ((vb || 0) / total * 100).toFixed(1) + '%"></span>';
        // each row's own players; purges and cleanses are the whole side's: who on each side made them
        const btn = m.kind === 'side' ? sideCardBtn(battle, range, m)
          : lazyCardBtn('duel|' + battle.id + '|' + role + '|' + m.label,
            () => rowCard(battle, DUEL_ROLE_NAME[role], m, a, b, va, vb, totA, totB, allA, allB), L('Ver os jogadores nesta métrica'));
        return '<tr class="win-' + win + '"><th scope="row"><span class="with-card"><span class="has-tip" data-tip="' + h(m.tip) + '">' + h(m.label) + '</span>' + (m.unit ? '<span class="duel-unit">' + h(m.unit) + '</span>' : '') + btn + '</span></th><td class="num v-ours">' + duelFmt(m, va) + '</td><td class="vs-bar">' + bars + '</td><td class="num v-theirs">' + duelFmt(m, vb) + '</td></tr>';
      }).join('');
      // the verdict: the role's main number
      const va = duelValue(a, main, totA, totB), vb = duelValue(b, main, totB, totA);
      const verdict = !a.players.length || !b.players.length ? L('sem rival do outro lado')
        : va == null || vb == null ? L('sem dados para comparar')
        : blindDamage(main) ? L('dano nosso fora da visão: sem vencedor')
        : isEven(main, va, vb) ? L('parelho')
        // a share is compared in points ("+20 pts"), a rate in percent of the other's
        : main.fmt === pctOf ? L('vantagem: {side} (+{p} pts)', { side: va > vb ? US : THEM, p: Math.abs(Math.round(va * 100) - Math.round(vb * 100)) })
        // the other near zero: "10× ou mais" (one tank of ours against 27 read 2000970774%)
        : (va > vb ? va / Math.max(1e-9, vb) : vb / Math.max(1e-9, va)) >= 10 ? L('vantagem: {side} (10× ou mais)', { side: va > vb ? US : THEM })
        : va > vb ? L('vantagem: {side} (+{p}%)', { side: US, p: Math.round((va / Math.max(1e-9, vb) - 1) * 100) })
        : L('vantagem: {side} (+{p}%)', { side: THEM, p: Math.round((vb / Math.max(1e-9, va) - 1) * 100) });
      const tone = va == null || vb == null || blindDamage(main) || isEven(main, va, vb) ? 'neutral' : va > vb ? 'ours' : 'theirs';
      if (va != null && vb != null && !blindDamage(main)) read[tone === 'neutral' ? 'even' : tone].push(DUEL_ROLE_NAME[role]);
      blocks.push('<tbody class="duel-role"><tr class="duel-head"><th scope="rowgroup" colspan="4"><span class="duel-name">' + h(DUEL_ROLE_NAME[role]) + '</span>'
        + '<span class="duel-count"><span class="v-ours">' + a.players.length + '</span> × <span class="v-theirs">' + b.players.length + '</span></span>'
        + '<span class="duel-verdict tone-' + tone + '">' + h(verdict) + '</span></th></tr>' + rows + '</tbody>');
    }
    if (!blocks.length) return '';
    return '<div class="panel versus-panel duel-panel"><div class="panel-head"><h2>' + L('Função × função') + tip(L('Cada função nossa contra a mesma função deles, pela arma: por minuto em combate (os trechos em que o jogador causou, recebeu, curou ou prendeu), igual para os dois lados, porque o lado de quem grava é visto a luta toda e o outro quase só lutando. A média da função soma os jogadores: quem passou pela luta sem trocar nada com o outro lado, ou com a arma não vista, fica de fora. Com um trecho escolhido no gráfico, só o trecho.')) + '</h2>'
      + '</div>'
      // the reading in one line: where each side was ahead
      + ((read.ours.length || read.theirs.length || read.even.length) ? '<p class="duel-read">' + [
        read.ours.length && '<span class="v-ours">' + L('{side} na frente em:', { side: h(US) }) + '</span> ' + read.ours.join(', '),
        read.theirs.length && '<span class="v-theirs">' + L('{side} na frente em:', { side: THEM }) + '</span> ' + read.theirs.join(', '),
        read.even.length && '<span class="dim">' + L('Parelho:') + '</span> ' + read.even.join(', '),
      ].filter(Boolean).join('<i class="dot-sep"></i>') + '</p>' : '')
      + '<table class="versus-table duel-table"><thead><tr><th></th><th class="num">' + h(US) + '</th><th></th><th class="num">' + THEM + '</th></tr></thead>' + blocks.join('') + '</table></div>';
  }

  // --- the fight by alliance and guild -------------------------------------------------------------
  // A fight of alliance × alliance × guild read as one "Nós" against one "Eles" hides who fought whom.
  // Groups: each alliance (a guild with no alliance alone), on each side. The comparison can be narrowed
  // to our guild or our whole side, against everyone or one group of theirs; its headers name them.
  const NO_GUILD = L('(sem guilda)');
  // a name used as a header (some places put the side's label in the page as it is)
  const label = (s) => String(s || '').replace(/[<>&"']/g, '');
  function groupsOf(battle) {
    // a guild's alliance as any of its players showed it (one seen without the tag is still in it)
    const allianceOf = new Map();
    for (const p of battle.players) if (p.alliance) allianceOf.set((p.friendly ? 'o|' : 't|') + (p.guild || NO_GUILD), p.alliance);
    const groups = new Map();
    for (const p of battle.players) {
      const guild = p.guild || NO_GUILD;
      const alliance = allianceOf.get((p.friendly ? 'o|' : 't|') + guild) || '';
      const key = (p.friendly ? 'o|' : 't|') + (alliance ? 'a:' + alliance : 'g:' + guild);
      const g = groups.get(key) || { key, friendly: p.friendly, alliance, guilds: new Map(), players: 0, windows: [] };
      g.guilds.set(guild, (g.guilds.get(guild) || 0) + 1);
      g.players++;
      g.fell = (g.fell || 0) + (p.metrics.kills || 0) + (p.metrics.deaths || 0);
      groups.set(key, g);
    }
    for (const g of groups.values()) {
      g.main = [...g.guilds].sort((a, b) => b[1] - a[1])[0][0];
      g.name = label(g.alliance || g.main);
      for (const e of battle.engagements || []) if (e.opponents.some((o) => g.guilds.has(o || NO_GUILD))) g.windows.push([e.startSec, e.endSec]);
      // a real opponent: in an engagement with us, and a group (5 or more) or someone killed or died
      g.fought = !g.friendly && g.windows.length > 0 && (g.players >= 5 || g.fell > 0);
    }
    return [...groups.values()].sort((a, b) => b.players - a.players);
  }
  // our guild: the recorders' (the one most of them play in), else our biggest
  function myGuild(battle) {
    const count = new Map();
    for (const g of battle.recorderGuilds) count.set(g || NO_GUILD, (count.get(g || NO_GUILD) || 0) + 1);
    if (!count.size) for (const p of battle.players) if (p.friendly) count.set(p.guild || NO_GUILD, (count.get(p.guild || NO_GUILD) || 0) + 1);
    return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  }
  // per battle: who "Nós" is ('side' = our whole side, 'guild' = our guild) and the group of theirs picked
  const focusPick = new Map();
  const pickOf = (battle) => focusPick.get(battle.id) || { ours: 'side', theirs: '' };

  // The matchup the panels below compare, centered: who "Nós" is and who against, one select each,
  // pinned under the tabs while the comparison scrolls. A side with one choice shows its name.
  function focusBar(battle, ourGroups, mine, theirGroups, us, them) {
    const pick = pickOf(battle);
    const ourGuilds = ourGroups.reduce((n, g) => n + g.guilds.size, 0);
    // nothing to choose on either side: the panels' own titles say who
    const targets = targetsOf(battle, theirGroups);
    if (ourGuilds < 2 && targets.length < 2) return '';
    const players = (n) => plural(n, L('jogador'), L('jogadores'));
    const guildsOf = (n) => plural(n, L('guilda'), L('guildas'));
    // a choice: its name and a line under it; the one picked marked
    const item = (side, value, name, sub, indent) => '<button type="button" class="dd-item' + (indent ? ' dd-sub' : '') + '" role="option" data-pick-side="' + side + '" data-pick-value="' + h(value) + '" aria-selected="' + (pick[side] === value) + '"><b>' + h(name) + '</b><small>' + sub + '</small></button>';
    const dropdown = (side, current, items) => '<div class="dd" data-dd="' + side + '">'
      + '<button type="button" class="dd-btn" aria-haspopup="listbox" aria-expanded="false"><span class="dd-main"><b>' + h(current.name) + '</b><small>' + current.sub + '</small></span>'
      + '<svg class="dd-chev" width="12" height="8" viewBox="0 0 12 8" aria-hidden="true"><path d="M1 1l5 5 5-5" stroke="currentColor" stroke-width="2" fill="none"/></svg></button>'
      + '<div class="dd-menu" role="listbox" hidden>' + items + '</div></div>';
    const fixed = (text) => '<span class="pick-fixed">' + h(text) + '</span>';

    const ourChoices = [
      { value: 'side', name: ourSideName(ourGroups), sub: guildsOf(ourGuilds) + ' · ' + players(ourGroups.reduce((n, g) => n + g.players, 0)) },
      { value: 'guild', name: label(mine), sub: players(ourGroups.reduce((n, g) => n + (g.guilds.get(mine) || 0), 0)) },
    ];
    const oursPick = ourGuilds > 1
      ? dropdown('ours', ourChoices.find((c) => c.value === pick.ours) || ourChoices[0], ourChoices.map((c) => item('ours', c.value, c.name, c.sub, false)).join(''))
      : fixed(us);

    // everyone; then each group, and under one of several guilds, its guilds
    const all = { value: '', name: L('Todos'), sub: players(theirGroups.reduce((n, g) => n + g.players, 0)) };
    let theirItems = item('theirs', all.value, all.name, all.sub, false);
    let current = all;
    for (const g of theirGroups) {
      const sub = (g.alliance ? L('aliança') + ' · ' + guildsOf(g.guilds.size) + ' · ' : '') + players(g.players);
      const guilds = targets.filter((x) => x.parent === g.key);
      if (pick.theirs === g.key) current = { name: g.name, sub };
      if (!guilds.length) {
        theirItems += item('theirs', g.key, g.name, sub, false);
        continue;
      }
      theirItems += '<div class="dd-group"><span>' + h(g.name) + '</span><small>' + sub + '</small></div>';
      // one group only: "Todos" is already the whole of it
      if (theirGroups.length > 1) theirItems += item('theirs', g.key, L('{name} inteira', { name: g.name }), players(g.players), true);
      for (const x of guilds) {
        if (pick.theirs === x.key) current = { name: x.name, sub: L('guilda de {group}', { group: g.name }) + ' · ' + players(x.players) };
        theirItems += item('theirs', x.key, x.name, players(x.players), true);
      }
    }
    const theirsPick = targets.length > 1 ? dropdown('theirs', current, theirItems) : fixed(them);
    return '<div class="focus-bar"><div class="focus-inner">'
      + '<div class="focus-side focus-ours"><span class="focus-label">' + h(L('Nós')) + '</span>' + oursPick + '</div>'
      + '<span class="focus-vs" aria-hidden="true">×</span>'
      + '<div class="focus-side focus-theirs"><span class="focus-label">' + h(L('Contra')) + '</span>' + theirsPick + '</div>'
      + tip(L('Escolha quem é "nós" e contra quem: os painéis abaixo comparam só esses dois. Contra um grupo do outro lado (aliança, ou guilda sem aliança): só os jogadores dele, os abates e mortes entre os dois, o nosso dano nele (exato, por jogador atingido) e os nossos números enquanto lutávamos com ele. Purges e limpezas, contados só por lado, ficam de fora.'))
      + '</div></div>';
  }
  // What "Contra" can pick: each group we fought, and inside one of several guilds, each of its guilds
  // (an alliance fights as one, but a caller wants to know how it went against each guild of it).
  function targetsOf(battle, theirGroups) {
    const out = [];
    for (const g of theirGroups) {
      out.push(g);
      if (g.guilds.size < 2) continue;
      for (const [guild, n] of [...g.guilds].sort((a, b) => b[1] - a[1])) {
        const windows = [];
        for (const e of battle.engagements || []) if (e.opponents.some((o) => (o || NO_GUILD) === guild)) windows.push([e.startSec, e.endSec]);
        // a guild not named in any engagement: the group's moments
        out.push({ key: g.key + '>' + guild, name: label(guild), guilds: new Map([[guild, n]]), players: n, windows: windows.length ? windows : g.windows, parent: g.key });
      }
    }
    return out;
  }
  // our side's name: its alliance (one alliance), else "Nosso lado"
  const ourSideName = (ourGroups) => (ourGroups.length === 1 ? ourGroups[0].name : L('Nosso lado'));

  // the comparison narrowed: our guild or side, against everyone or one group
  function focus(battle, range, players, ourGuild, group) {
    const inOurs = (guild) => !ourGuild || (guild || NO_GUILD) === ourGuild;
    const inTheirs = (guild) => !group || group.guilds.has(guild || NO_GUILD);
    const wins = group
      ? group.windows.map((w) => (range ? [Math.max(w[0], range[0]), Math.min(w[1], range[1])] : w)).filter((w) => w[1] >= w[0])
      : null;
    const inWins = (a, b) => !wins || wins.some((w) => b >= w[0] && a <= w[1]);
    // our deaths by them (one whose killer was not seen: when we were fighting them); their deaths by us
    const falls = battle.falls.filter((f) => (f.ours
      ? inOurs(f.victimGuild) && (f.by ? inTheirs(f.byGuild) : inWins(f.sec, f.sec))
      : inTheirs(f.victimGuild) && inOurs(f.byGuild)));
    // purges and cleanses are counted per side, not per guild: left out when narrowed
    const view = Object.assign({}, battle, { falls, sidesUnknown: true });
    const theirs = players.filter((p) => !p.friendly && inTheirs(p.guild));
    let ours = players.filter((p) => p.friendly && inOurs(p.guild));
    const s = battle.series;
    if (group && s && wins.length) {
      // our damage on them, exactly: who hit each of their players, in the windows
      const onThem = new Map();
      if (s.takenFrom) for (const victim of theirs) for (const r of s.takenFrom.rows[victim.name] || []) {
        const at = r[0] * s.sliceSeconds;
        if (!inWins(at, at + s.sliceSeconds)) continue;
        const who = s.takenFrom.names[r[1]];
        onThem.set(who, (onThem.get(who) || 0) + r[2]);
      }
      // the rest of our numbers: while we were fighting them
      const slices = new Set();
      for (const w of wins) for (let i = Math.floor(w[0] / s.sliceSeconds); i <= Math.floor(w[1] / s.sliceSeconds); i++) slices.add(i);
      ours = [];
      for (const p of battle.players) {
        if (!p.friendly || !inOurs(p.guild)) continue;
        const m = { coverage: 0 };
        for (const c of COLS) m[c] = 0;
        let active = false;
        for (const row of s.players[p.name] || []) {
          if (!slices.has(row[0])) continue;
          active = true;
          for (let i = 0; i < COLS.length; i++) m[COLS[i]] += row[i + 1] || 0;
        }
        let seen = 0;
        for (const slice of s.seen[p.name] || []) if (slices.has(slice)) seen++;
        m.coverage = seen / Math.max(1, slices.size);
        if (s.takenFrom) m.damageToPlayers = onThem.get(p.name) || 0;
        m.kills = falls.filter((f) => !f.ours && f.type === 'death' && f.by === p.name).length;
        m.deaths = falls.filter((f) => f.ours && f.type === 'death' && f.victim === p.name).length;
        if (active || seen) ours.push(Object.assign({}, p, { m }));
      }
    }
    return { battle: view, players: ours.concat(theirs) };
  }

  // Who was in the fight: each side's groups (alliance → its guilds), players and kills / deaths, and who
  // killed whom between the groups. A group's line picks it in "Contra".
  function groupsPanel(battle, range, players, groups) {
    // a line's numbers: players, kills / deaths, damage dealt and taken, healing (what the recorders saw)
    const KEYS = ['players', 'kills', 'deaths', 'damage', 'taken', 'healing', 'cc', 'ccIn', 'potions'];
    const zero = () => Object.fromEntries(KEYS.map((k) => [k, 0]));
    const add = (into, x) => {
      for (const k of KEYS) into[k] += x[k] || 0;
      return into;
    };
    // kills and deaths between the two sides only, from the falls (the score's): a third party's kills
    // on another enemy group made the other side's lines add up to more than the score
    const killsBy = new Map(), deathsOf = new Map();
    for (const f of battle.falls) {
      if (f.type !== 'death' || (range && (f.sec < range[0] || f.sec > range[1]))) continue;
      if (f.by) killsBy.set(f.by, (killsBy.get(f.by) || 0) + 1);
      deathsOf.set(f.victim, (deathsOf.get(f.victim) || 0) + 1);
    }
    const seen = new Map();
    for (const p of players) {
      const k = (p.friendly ? 'o|' : 't|') + (p.guild || NO_GUILD);
      seen.set(k, add(seen.get(k) || zero(), {
          players: 1,
          kills: killsBy.get(p.name) || 0,
          deaths: deathsOf.get(p.name) || 0,
          damage: p.m.damageToPlayers,
          // from the other side's players, like the Dano column (mobs left out: a fight next to a boss
          // showed 297k taken when the enemy dealt 45k)
          taken: p.m.damageFromOpponents,
          healing: p.m.healing,
          cc: p.m.ccTotalSeconds,
          ccIn: p.m.ccReceivedSeconds,
          potions: p.m.potions,
        }));
    }
    const lines = groups.map((g) => {
      const guilds = [...g.guilds.keys()].map((name) => Object.assign({ name }, seen.get((g.friendly ? 'o|' : 't|') + name) || zero()))
        .filter((x) => x.players).sort((a, b) => b.players - a.players);
      return Object.assign({ guildLines: guilds }, g, guilds.reduce(add, zero()));
    }).filter((g) => g.players);
    const ours = lines.filter((g) => g.friendly);
    // of theirs, who we fought or a real group (5 or more); the handful passing by, in one line
    const theirs = lines.filter((g) => !g.friendly && (g.fought || g.players >= 5));
    const passing = lines.filter((g) => !g.friendly && !g.fought && g.players < 5);
    // two groups only (us and them, one guild or alliance each): Nós × Eles says it all
    if (ours.length + theirs.length < 3 && lines.every((g) => g.guildLines.length < 2)) return '';
    const kd = (x) => '<span class="kd"><b class="t-good">' + x.kills + '</b> / <b class="t-bad">' + x.deaths + '</b></span>';
    const cells = (x, dim) => '<span class="num' + (dim ? ' dim' : '') + '">' + x.players + '</span>' + kd(x)
      + ['damage', 'taken', 'healing'].map((k) => '<span class="num' + (dim ? ' dim' : '') + '">' + (x[k] ? short(x[k]) : '—') + '</span>').join('')
      + ['cc', 'ccIn'].map((k) => '<span class="num' + (dim ? ' dim' : '') + '">' + (x[k] >= 0.5 ? Math.round(x[k]) + ' s' : '—') + '</span>').join('')
      + '<span class="num' + (dim ? ' dim' : '') + '">' + (x.potions || '—') + '</span>';
    const block = (g) => {
      const shown = g.guildLines.slice(0, 4), rest = g.guildLines.slice(4);
      const restLine = rest.length
        ? [Object.assign({ name: L(rest.length === 1 ? '+{n} guilda' : '+{n} guildas', { n: rest.length }), title: rest.map((x) => x.name).join(', ') }, rest.reduce(add, zero()))]
        : [];
      // the header's columns: name, players, kills / deaths, damage, damage taken, healing, CC, CC taken, potions
      const head = '<div class="grp-head grp-cols"><span class="grp-title"><span class="g-dot"></span><b class="grp-name">' + h(g.name) + '</b>'
        + (g.alliance ? '<span class="dim">' + L('aliança') + '</span>' : '') + '</span>' + cells(g, false) + '</div>';
      const guildRows = g.alliance || g.guildLines.length > 1
        ? '<ul class="grp-guilds">' + shown.concat(restLine).map((x) => '<li class="grp-cols"' + (x.title ? ' title="' + h(x.title) + '"' : '') + '><span>' + h(x.name) + '</span>' + cells(x, true) + '</li>').join('') + '</ul>'
        : '';
      return '<div class="grp ' + (g.friendly ? 'grp-ours' : 'grp-theirs') + '">' + head + guildRows + '</div>';
    };
    return '<div class="panel groups-panel"><div class="panel-head"><h2>' + L('Quem estava na luta') + tip(L('Cada lado por aliança (e as guildas dela), com o que os gravadores viram de cada uma. Para comparar só contra uma delas, use o filtro abaixo.')) + '</h2></div>'
      + '<div class="grp-list">'
      + '<div class="grp-cols grp-header"><span>' + L('Aliança / guilda') + '</span><span class="num">' + L('Jogadores') + '</span><span class="num">' + L('Abates / mortes') + tip(L('Abates: jogadores do outro lado que o grupo matou. Mortes: jogadores do grupo que morreram. Só o que os gravadores viram.')) + '</span>'
      + '<span class="num">' + L('Dano') + tip(L('Dano causado em jogadores do outro lado (mobs e reflexo não contam).')) + '</span>'
      + '<span class="num">' + L('Recebido') + tip(L('Dano que o grupo recebeu de jogadores do outro lado (mobs não contam; o reflexo das armaduras deles conta).')) + '</span>'
      + '<span class="num">' + L('Cura') + tip(L('Cura efetiva feita pelo grupo (sem o que passou da vida cheia).')) + '</span>'
      + '<span class="num">' + L('CC') + tip(L('Segundos de controle (stun, root, silence…) que o grupo aplicou no outro lado, pela duração nominal das skills.')) + '</span>'
      + '<span class="num">' + L('CC recebido') + tip(L('Segundos de controle que o grupo sofreu.')) + '</span>'
      + '<span class="num">' + L('Poções') + tip(L('Poções bebidas pelo grupo, vistas pelos gravadores.')) + '</span></div>'
      + '<p class="grp-side">' + h(L('Nosso lado')) + '</p>' + ours.map(block).join('')
      + '<p class="grp-side">' + h(L('Outro lado')) + '</p>' + theirs.map(block).join('')
      + (passing.length
        ? '<div class="grp grp-passing" title="' + h(passing.map((g) => g.name).join(', ')) + '"><div class="grp-head grp-cols"><span class="grp-title"><span class="g-dot"></span><span>' + L(passing.length === 1 ? '{n} grupo pequeno de passagem' : '{n} grupos pequenos de passagem', { n: passing.length }) + '</span></span>'
          + cells(passing.reduce(add, zero()), false) + '</div></div>'
        : '')
      + '</div></div>';
  }

  // the overview's comparison: who "Nós" and "Eles" are, then the panels, named after them
  function versusAll(battle, range, players) {
    const groups = groupsOf(battle);
    const ourGroups = groups.filter((g) => g.friendly);
    const theirGroups = groups.filter((g) => g.fought);
    const mine = myGuild(battle);
    const pick = pickOf(battle);
    const ourGuild = pick.ours === 'guild' && mine ? mine : null;
    const group = targetsOf(battle, theirGroups).find((g) => g.key === pick.theirs) || null;
    const v = ourGuild || group ? focus(battle, range, players, ourGuild, group) : { battle, players };
    // the headers say who: our guild or side, their group (or their side when it is one alliance)
    const usBefore = US, themBefore = THEM;
    const enemyGroups = groups.filter((g) => !g.friendly);
    US = ourGuild ? label(ourGuild) : SIDE ? US : ourSideName(ourGroups);
    // their side named when it is one group we fought (passers-by aside)
    THEM = group ? group.name : theirGroups.length === 1 ? theirGroups[0].name : enemyGroups.length === 1 ? enemyGroups[0].name : THEM;
    try {
      // who was in the fight first, then who "Nós" and "Eles" are, then the comparison of the two
      return groupsPanel(battle, range, players, groups)
        + focusBar(battle, ourGroups, mine, theirGroups, US, THEM)
        + versusView(v.battle, range, v.players) + roleDuel(v.battle, range, v.players);
    } finally {
      US = usBefore;
      THEM = themBefore;
    }
  }

  function sum1(m) { return [...m.values()].reduce((n, v) => n + v, 0); }
  /** Effective purges and cleanses per player and side, in the range (null: a report from before they were kept). */
  function cleansDone(battle, range) {
    const B = battle.style && battle.style.brawl;
    if (!B || !B.cleansDone) return null;
    const sl = B.sliceSeconds;
    const out = { purge: { ours: new Map(), theirs: new Map() }, cleanse: { ours: new Map(), theirs: new Map() } };
    for (const r of B.cleansDone) {
      if (!inRange(range, r[0] * sl, r[0] * sl + sl)) continue;
      const name = r[1] === 0 ? (B.allies || [])[r[2]] : (B.foes || [])[r[2]];
      if (!name) continue;
      const m = out[r[3] === 0 ? 'purge' : 'cleanse'][r[1] === 0 ? 'ours' : 'theirs'];
      m.set(name, (m.get(name) || 0) + r[4]);
    }
    return out;
  }

  /** Who made a side's effective purges or cleanses, on each side ('purge' | 'cleanse'). */
  function cleansCard(battle, done, what) {
    const purge = what === 'purge';
    return cardBtn(richCard(purge ? L('Purges efetivos') : L('Limpezas efetivas'),
      purge ? L('Inimigos que perderam um buff, escudo ou velocidade por cada jogador. Purge que não achou nada para tirar não conta.')
        : L('Aliados (ou ele mesmo) que tiveram CC ou debuff tirado por cada jogador. Limpeza usada sem nada para tirar não conta.'),
      cardList(battle, US, 'ours', done[what].ours, num, 8) + cardList(battle, THEM, 'theirs', done[what].theirs, num, 8)), L('Ver quem fez'));
  }
  /** The role duel's whole-side lines (purges, cleanses): the same card, or none in an older report. */
  function sideCardBtn(battle, range, metric) {
    const done = cleansDone(battle, range);
    if (!done) return '';
    return metric.key === 'purges' ? cleansCard(battle, done, 'purge') : metric.key === 'cleanses' ? cleansCard(battle, done, 'cleanse') : '';
  }

  function versusView(battle, range, players) {
    const ours = players.filter((p) => p.friendly), theirs = players.filter((p) => !p.friendly);
    const { kills, deaths } = score(battle, range, players);
    const sd = sides(battle, range);
    const rows = [
      [L('Abates'), L('inimigos que morreram pelas mãos do lado (derrubados não contam)'), kills, deaths, 'more', num],
      [L('Dano causado'), L('dano em jogadores do outro lado; mobs e reflexo de dano não contam'), sum(ours, 'damageToPlayers'), sum(theirs, 'damageToPlayers'), 'more', short],
      [L('Cura'), L('cura efetiva (sem o que passou da vida cheia)'), sum(ours, 'healing'), sum(theirs, 'healing'), 'more', short],
      ['Overheal', L('cura além da vida que faltava'), sum(ours, 'overhealing'), sum(theirs, 'overhealing'), 'less', short],
      [L('CC aplicado'), L('segundos de controle nas skills (nominal)'), sum(ours, 'ccTotalSeconds'), sum(theirs, 'ccTotalSeconds'), 'more', (v) => Math.round(v) + ' s'],
      [L('Poções'), L('poções bebidas na luta, vistas pelos gravadores'), sum(ours, 'potions'), sum(theirs, 'potions'), 'more', num],
    ];
    // purges and cleanses that served (the game took something off), and who did them on each side
    const done = cleansDone(battle, range);
    if (done) {
      rows.push(
        ['Purges', L('purges que tiraram algo de fato (buff, escudo, cura ou velocidade) de um inimigo; cada inimigo purgado conta um'), sum1(done.purge.ours), sum1(done.purge.theirs), 'more', num,
          cleansCard(battle, done, 'purge')],
        ['Cleanses', L('limpezas que tiraram algo de fato (CC ou debuff) de um aliado; cada aliado limpo conta um'), sum1(done.cleanse.ours), sum1(done.cleanse.theirs), 'more', num,
          cleansCard(battle, done, 'cleanse')],
      );
    } else if (sd) rows.push(
      ['Purges', L('buffs tirados do outro lado'), sd.ours.purges, sd.theirs.purges, 'more', num],
      ['Cleanses', L('efeitos negativos (CC, slow, debuffs) tirados dos próprios aliados'), sd.ours.cleanses, sd.theirs.cleanses, 'more', num],
    );
    // allies whose hits were out of the recorders' view (a big fight, few recording): our damage is undercounted,
    // so the damage line names no winner and says why
    const unseen = ours.filter((p) => battle.breakdowns && battle.breakdowns[p.name] && battle.breakdowns[p.name].hitsUnseen).length;
    const damageLabel = L('Dano causado');
    const body = rows.map((r) => {
      const total = Math.max(1, r[2] + r[3]);
      const undercounted = unseen >= 3 && r[0] === damageLabel;
      const win = undercounted || r[4] === 'none' || r[2] === r[3] ? 'none' : (r[2] > r[3]) === (r[4] === 'more') ? 'ours' : 'theirs';
      const bars = r[2] + r[3] === 0
        ? '<span class="vb vb-zero"></span>'
        : '<span class="vb vb-ours" style="--w:' + (r[2] / total * 100).toFixed(1) + '%"></span><span class="vb vb-theirs" style="--w:' + (r[3] / total * 100).toFixed(1) + '%"></span>';
      return '<tr class="win-' + win + '"><th scope="row"' + (r[1] ? ' title="' + h(r[1]) + '"' : '') + '>' + h(r[0]) + (r[6] || '') + '</th>'
        + '<td class="num v-ours">' + r[5](r[2]) + '</td>'
        + '<td class="vs-bar">' + bars + '</td>'
        + '<td class="num v-theirs">' + r[5](r[3]) + '</td></tr>';
    }).join('');
    return '<div class="panel versus-panel"><div class="panel-head"><h2>' + h(US) + ' × ' + THEM + tip(L('Os dois lados lado a lado, contando só o que os gravadores viram. O lado de quem gravou costuma ser mais visto que o outro: a diferença de cobertura pesa a favor de quem tem mais gente gravando. Com um trecho escolhido no gráfico da luta, só o trecho.')) + ('</h2><p class="hint">' + L('em destaque o lado que levou a melhor em cada linha · visto pelos gravadores') + '</p></div>')
      + '<table class="versus-table"><thead><tr><th></th><th class="num">' + h(US) + '</th><th></th><th class="num">' + THEM + '</th></tr></thead><tbody>' + body + '</tbody></table>'
      + (unseen >= 3 ? '<p class="hint">' + L('{n} aliados tiveram os acertos fora da visão da gravação: o nosso dano aparece menor do que foi. Os abates dizem melhor quem levou a melhor.', { n: unseen }) + '</p>' : '')
      + '</div>';
  }

  const barCell = (v, max, cls) => '<td class="num barcell" data-v="' + v + '"><span class="bar ' + cls + '" style="--w:' + (v / Math.max(1, max) * 100).toFixed(1) + '%"></span><span class="bar-val">' + (v ? num(v) : '—') + '</span></td>';
  const numCell = (v, text) => '<td class="num" data-v="' + v + '">' + (v ? (text || num(v)) : '—') + '</td>';
  // an "i" with the rules behind a number, shown in the hover box (see the tip box at the end)
  const tip = (text) => '<span class="tip" tabindex="0" role="note" aria-label="' + h(text) + '" data-tip="' + h(text) + '">i</span>';
  const who = (p, size) => '<span class="who">' + (p.weaponId ? img('item', p.weaponId, size) : '') + '<span><b>' + h(p.name) + '</b>'
    + '<span class="sub">' + h(p.weapon || L('arma não vista')) + '</span></span></span>';

  // the allies' average in the stretch shown, under the table (not sorted with the rows)
  function averageRow(list) {
    if (list.length < 2) return '';
    const avg = (key) => list.reduce((n, p) => n + (p.m[key] || 0), 0) / list.length;
    const one = (v, digits) => (v ? v.toLocaleString(LOCALE, { maximumFractionDigits: digits == null ? 0 : digits }) : '—');
    const cell = (v, digits) => '<td class="num">' + one(v, digits) + '</td>';
    return ('<tfoot><tr class="avg-row"><td colspan="2">' + L('Média dos ')) + list.length + L(' aliados') + tip(L('Média simples entre todos os aliados da tabela, inclusive quem jogou pouco ou foi pouco visto. Serve de régua para ler cada linha.')) + '</td>'
      + cell(Math.round(avg('damageToPlayers'))) + cell(Math.round(avg('healing'))) + cell(Math.round(avg('overhealing'))) + cell(Math.round(avg('damageTaken')))
      + cell(avg('ccTotalSeconds'), 1) + cell(avg('ccReceivedSeconds'), 1) + cell(avg('pierceApplications'), 1) + cell(avg('pushesCaused'), 1)
      + cell(avg('kills'), 1) + cell(avg('deaths'), 1) + cell(avg('potions'), 1) + cell(avg('foods'), 1)
      + '<td class="num">' + Math.round(avg('coverage') * 100) + '%</td></tr></tfoot>';
  }
  // per enemy, who hit them in the stretch: name -> damage (series.takenFrom; older reports have none)
  function takenFromIn(battle, range) {
    const s = battle.series, out = new Map();
    if (!s || !s.takenFrom) return null;
    const names = s.takenFrom.names;
    for (const victim in s.takenFrom.rows) {
      const by = new Map();
      for (const r of s.takenFrom.rows[victim]) {
        const at = r[0] * s.sliceSeconds;
        if (!inRange(range, at, at + s.sliceSeconds)) continue;
        const name = names[r[1]] || '?';
        by.set(name, (by.get(name) || 0) + r[2]);
      }
      out.set(victim, by);
    }
    return out;
  }
  // an enemy's damage taken; on hover, who hit them and each one's share of it
  function takenCell(battle, p, takers, max) {
    const v = p.m.damageTaken;
    if (!takers || !v) return barCell(v, max, 'b-taken');
    const by = new Map(takers.get(p.name) || []);
    const fromPlayers = [...by.values()].reduce((n, d) => n + d, 0);
    if (v - fromPlayers >= 1) by.set(L('sem jogador (mobs)'), v - fromPlayers);
    const card = richCard(p.name, L('Quem bateu nele e quanto do dano que ele recebeu veio de cada um.'), cardList(battle, L('Quem bateu'), 'ours', by, short, 12));
    return barCell(v, max, 'b-taken').replace('<td class="num barcell"', '<td class="num barcell has-card" tabindex="0" data-tip-html="' + h(card) + '"');
  }
  function playersView(battle, range, players) {
    const ours = players.filter((p) => p.friendly).sort((a, b) => b.m.damageToPlayers - a.m.damageToPlayers);
    const theirs = players.filter((p) => !p.friendly).sort((a, b) => b.m.damageToPlayers - a.m.damageToPlayers);
    const max = (list, key) => Math.max(1, ...list.map((p) => p.m[key] || 0));
    const share = (m) => (m.overhealing ? num(m.overhealing) + ' <span class="dim">(' + Math.round(m.overhealing / Math.max(1, m.healing + m.overhealing) * 100) + '%)</span>' : '—');
    // a mixed fight: each player's lens next to the role; hits out of the recorders' view instead of a 0
    const mixed = battle.style && battle.style.detected === 'mixed';
    const LENS_TAG = { count: L('contagem'), brawl: L('brawl') };
    const oursRows = ours.map((p) => {
      const m = p.m;
      const bd = battle.breakdowns && battle.breakdowns[p.name];
      const lens = mixed && !fixedRole(battle, p.name) ? lensOf(battle, p.name) : null;
      return '<tr data-player="' + h(p.key) + '">'
        + '<td data-v="' + h(p.name) + '"><span class="who-row">' + who(p, 20) + breakdownButton(battle, p) + '</span></td>'
        + '<td class="dim" data-v="' + h(p.role || '') + '">' + h(p.role || '—') + (LENS_TAG[lens] ? ' <span class="lens-tag lens-' + lens + '">' + LENS_TAG[lens] + '</span>' : '') + '</td>'
        + (bd && bd.hitsUnseen
          ? '<td class="num dim has-tip" data-v="' + m.damageToPlayers + '" data-tip="' + L('Usou skills de dano, mas quase nenhum acerto dele chegou à gravação: os alvos estavam longe dela. O dano dele não aparece.') + '">' + L('fora da visão') + '</td>'
          : barCell(m.damageToPlayers, max(ours, 'damageToPlayers'), 'b-dealt'))
        + barCell(m.healing, max(ours, 'healing'), 'b-heal')
        + '<td class="num dim" data-v="' + m.overhealing + '">' + share(m) + '</td>'
        + barCell(m.damageTaken, max(ours, 'damageTaken'), 'b-taken')
        + numCell(m.ccTotalSeconds, dec1(m.ccTotalSeconds)) + numCell(m.ccReceivedSeconds || 0, dec1((m.ccReceivedSeconds || 0)))
        + numCell(m.pierceApplications) + numCell(m.pushesCaused) + numCell(m.kills) + numCell(m.deaths) + numCell(m.potions) + numCell(m.foods)
        + '<td class="num ' + (m.coverage < 0.5 ? 't-warn' : '') + '" data-v="' + m.coverage + '">' + pctOf(m.coverage) + '</td></tr>';
    }).join('');
    const takers = takenFromIn(battle, range);
    const theirRows = theirs.map((p) => {
      const m = p.m;
      return '<tr><td data-v="' + h(p.name) + '">' + who(p, 20) + '</td><td class="dim" data-v="' + h(p.guild) + '">' + h(p.guild || '—') + '</td>'
        + barCell(m.damageToPlayers, max(theirs, 'damageToPlayers'), 'b-dealt') + barCell(m.healing, max(theirs, 'healing'), 'b-heal')
        + takenCell(battle, p, takers, max(theirs, 'damageTaken'))
        + numCell(m.ccTotalSeconds, dec1(m.ccTotalSeconds)) + numCell(m.ccReceivedSeconds || 0, dec1((m.ccReceivedSeconds || 0))) + numCell(m.kills) + numCell(m.deaths) + '</tr>';
    }).join('');
    const th = (label, sort, cls, info) => '<th' + (cls || info ? ' class="' + [cls, info ? 'has-tip' : ''].filter(Boolean).join(' ') + '"' : '') + ' data-sort="' + sort + '"' + (info ? ' data-tip="' + h(info) + '"' : '') + '>' + label + '</th>';
    const T = {
      role: L('A função de drop do jogador, pela arma que usou. "—" = cura ou suporte (sem drop).'),
      damage: L('Dano em jogadores do outro lado durante a luta. Dano em mobs e reflexo de dano não contam.'),
      healing: L('Cura efetiva: só a vida que faltava, em qualquer aliado (inclusive em si). O que passou da vida cheia é overheal.'),
      taken: L('Todo o dano que o jogador recebeu na luta, de qualquer fonte (jogadores, mobs, reflexo).'),
      takenEnemy: L('Todo o dano que o inimigo recebeu na luta, visto pelos gravadores. Passe o mouse no número para ver quem bateu nele e quanto veio de cada um.'),
      pierce: L('Quantas vezes acertou um inimigo com uma skill que tira resistência (pierce).'),
      pulls: L('Inimigos que ele puxou ou empurrou (deslocamento forçado causado por skills dele).'),
      kills: L('Inimigos que morreram com ele como matador, segundo o jogo. Derrubar sem finalizar não conta.'),
      deaths: L('Vezes que morreu (não só derrubado).'),
      potions: L('Poções bebidas na luta, vistas pelos gravadores.'),
      coverage: L('Parte da luta em que algum gravador via o jogador (quem grava: 100%). Abaixo de 50% fica amarelo: o que ele fez fora da vista não aparece nos números.'),
      guild: L('Guilda do jogador no jogo.'),
    };
    return ('<div class="panel players"><div class="panel-head"><h2>' + L('Aliados ') + '<span class="dim">') + ours.length + ('</span></h2></div>')
      + '<div class="table-scroll tall"><table class="grid-table compact sticky-first"><thead><tr>' + th(L('Jogador'), 'text') + th(L('Função'), 'text', '', T.role)
      + th(L('Dano'), 'num', 'num', T.damage) + th(L('Cura'), 'num', 'num', T.healing) + th('Overheal', 'num', 'num', L('Cura além da vida que faltava (a vida já estava cheia). Entre parênteses: a parte da cura total que foi overheal.')) + th(L('Recebido'), 'num', 'num', T.taken) + th(L('CC causado'), 'num', 'num', L('Segundos de controle (stun, silêncio, root, slow…) aplicados no outro lado, pela duração nominal das skills: antes de redução por resistência e de cleanses.')) + th(L('CC recebido'), 'num', 'num', L('Segundos de controle que o outro lado aplicou neste jogador, pela duração nominal das skills.'))
      + th('Pierce', 'num', 'num', T.pierce) + th(L('Puxões'), 'num', 'num', T.pulls) + th(L('Abates'), 'num', 'num', T.kills) + th(L('Mortes'), 'num', 'num', T.deaths) + th(L('Poções'), 'num', 'num', T.potions)
      + th(L('Comida'), 'num', 'num', L('Comida usada durante a luta. Quem comeu antes de a luta começar não aparece aqui.')) + th(L('Cobertura'), 'num', 'num', T.coverage) + '</tr></thead><tbody>' + oursRows + '</tbody>' + averageRow(ours) + '</table>'
      + ('<p class="filter-empty" hidden>' + L('Nenhum jogador neste filtro.') + '</p></div></div>')
      + ('<div class="panel players"><div class="panel-head"><h2>' + L('Inimigos ') + '<span class="dim">') + theirs.length + '</span>' + tip(L('Os inimigos costumam ser menos vistos que os aliados: os gravadores estão do nosso lado. Os números deles são o que deu para ver, não o total.')) + ('</h2><p class="hint">' + L('o que cada um fez, visto pelos gravadores · clique no cabeçalho para ordenar (3 cliques: volta ao original)') + '</p></div>')
      + '<div class="table-scroll tall"><table class="grid-table compact sticky-first"><thead><tr>' + th(L('Jogador'), 'text') + th(L('Guilda'), 'text', '', T.guild) + th(L('Dano'), 'num', 'num', T.damage)
      + th(L('Cura'), 'num', 'num', T.healing) + th(L('Recebido'), 'num', 'num', T.takenEnemy) + th(L('CC causado'), 'num', 'num', L('Segundos de controle aplicados em nós, pela duração nominal das skills.')) + th(L('CC recebido'), 'num', 'num', L('Segundos de controle que nós aplicamos neste jogador, pela duração nominal das skills.')) + th(L('Abates'), 'num', 'num', T.kills) + th(L('Mortes'), 'num', 'num', T.deaths) + '</tr></thead><tbody>' + theirRows + '</tbody></table></div></div>';
  }

  // --- one player's fight (analysis/breakdown.ts). A dialog read top to bottom: who (and the next
  // ally with ← →), the role's numbers, what to work on / what went well / context (a fact with a
  // moment zooms the timeline there), the timeline (phases, situation, one lane per skill, output),
  // and the skills (weapon first, situational after). Only while there was fighting.
  const ICON_TIMELINE = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 6h7M14 6h7M3 12h3M10 12h11M3 18h11M18 18h3"/><circle cx="12" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="16" cy="18" r="2"/></svg>';
  function breakdownButton(battle, p) {
    if (!battle.breakdowns || !battle.breakdowns[p.name]) return '';
    // on the site a link to the player's page (a new tab with ctrl or the middle button); elsewhere a button
    const base = document.documentElement.dataset.shareBase || '';
    const attrs = ' class="pb-btn" data-pb="' + h(p.name) + '" data-battle="' + battle.id + '" title="' + L('Ver a luta de {name}', { name: h(p.name) }) + '">' + ICON_TIMELINE;
    return base
      ? '<a href="' + h(base + '/jogadores/' + encodeURIComponent(p.name)) + '"' + attrs + '</a>'
      : '<button type="button"' + attrs + '</button>';
  }
  const SLOT_NAMES = { Q: 'Q', W: 'W', E: 'E', R: L('Peito'), D: L('Cabeça'), F: L('Bota'), 1: L('Poção'), 2: L('Comida'), C: L('Capa') };
  const spanSum = (list) => (list || []).reduce((n, x) => n + x[1] - x[0], 0);
  const secs = (v) => Math.round(v) + ' s';
  const clockAt = (sec) => Math.floor(sec / 60) + ':' + String(Math.floor(sec % 60)).padStart(2, '0');
  const PB = { idle: 'rgba(224,184,90,0.75)', cc: 'rgba(168,128,230,0.7)', away: 'rgba(224,184,90,0.35)', unseen: 'rgba(128,140,160,0.22)', active: 'rgba(128,140,160,0.32)' };
  // the player's page: it takes the report's place (the battle stays behind it, as it was), with its own
  // address (…/jogadores/Nome) and a way back (the button, the browser's back, Esc)
  let pbPage = null, pbChart = null, pbState = null, pbScroll = 0, pbTitle = '';
  const pbOpen = () => !!(pbPage && !pbPage.hidden);

  // older reports keep plain strings
  const noteOf = (n) => (typeof n === 'string' ? { tone: 'info', text: n } : n);
  const alliesOf = (battle) => battle.players.filter((x) => x.friendly && battle.breakdowns && battle.breakdowns[x.name]);

  /** how: 'push' (a click: the browser's back returns to the battle), else the address is replaced. */
  function openBreakdown(battle, name, how) {
    const b = battle.breakdowns && battle.breakdowns[name];
    const p = battle.players.find((x) => x.name === name);
    if (!b || !p) return;
    if (!pbPage) {
      pbPage = document.createElement('div');
      pbPage.className = 'pb-page';
      pbPage.hidden = true;
      pbPage.setAttribute('role', 'region');
      pbPage.setAttribute('aria-label', L('A luta do jogador'));
      (document.querySelector('main') || document.body).prepend(pbPage);
      pbPage.addEventListener('click', (e) => {
        if (e.target.closest && e.target.closest('[data-pb-back]')) return closeBreakdown();
        const tab = e.target.closest && e.target.closest('[data-pb-tab]');
        if (tab) {
          for (const t of pbPage.querySelectorAll('[data-pb-tab]')) t.setAttribute('aria-selected', String(t === tab));
          for (const panel of pbPage.querySelectorAll('[data-pb-panel]')) panel.hidden = panel.dataset.pbPanel !== tab.dataset.pbTab;
          return;
        }
        const nav = e.target.closest && e.target.closest('[data-pb-go]');
        if (nav && pbState) return step(Number(nav.dataset.pbGo));
        const at = e.target.closest && e.target.closest('[data-pb-at]');
        if (at) focusAt(Number(at.dataset.pbAt));
      });
      document.addEventListener('keydown', (e) => {
        if (!pbOpen() || !pbState || (e.target.closest && e.target.closest('input, select, textarea'))) return;
        if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
        if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
        if (e.key === 'Escape' && !document.querySelector('.dd.open')) closeBreakdown();
      });
      // the timeline follows the page's width (a window resized, a phone turned)
      window.addEventListener('resize', () => { if (pbChart) pbChart.resize(); });
      window.addEventListener('popstate', (e) => {
        const st = e.state;
        const target = st && st.pb != null ? data.battles[Number(st.battle)] : null;
        if (target) openBreakdown(target, st.pb, 'pop');
        else if (pbOpen()) hideBreakdown();
      });
    }
    if (pbChart) { pbChart.dispose(); pbChart = null; }
    const allies = alliesOf(battle);
    const index = allies.findIndex((x) => x.name === name);
    const pushed = how === 'push' || how === 'pop' || (pbState ? pbState.pushed : false);
    if (!pbOpen()) {
      pbScroll = window.scrollY;
      pbTitle = document.title;
      hideTip();
    }
    pbState = { battle, allies, index, pushed };
    pbPage.innerHTML = breakdownHtml(battle, p, b, allies, index);
    pbPage.hidden = false;
    document.body.classList.add('pb-on');
    document.title = p.name + ' · ' + pbTitle;
    window.scrollTo(0, 0);
    const state = { pb: name, battle: battle.id };
    if (how === 'push') {
      try { history.pushState(state, '', location.href); } catch {}
      setAddress(playerPath(name));
    } else if (how !== 'pop') {
      setAddress(playerPath(name));
      try { history.replaceState(state, '', location.href); } catch {}
    }
    // the chart right after the page shows (its width is known then)
    const el = pbPage.querySelector('.pb-chart');
    requestAnimationFrame(() => setTimeout(() => {
      if (!pbOpen() || !el.isConnected) return;
      pbChart = echarts.init(el, null, { renderer: 'svg' });
      pbChart.setOption(breakdownChart(battle, b, theme(), lensOf(battle, name)));
    }, 0));
  }
  function hideBreakdown() {
    if (pbChart) { pbChart.dispose(); pbChart = null; }
    pbState = null;
    hideTip();
    pbPage.hidden = true;
    pbPage.innerHTML = '';
    document.body.classList.remove('pb-on');
    if (pbTitle) document.title = pbTitle;
    setAddress(tabPath);
    window.scrollTo(0, pbScroll);
  }
  // back to the battle: the browser's own back when the page was opened from it (the history stays right)
  function closeBreakdown() {
    if (!pbOpen()) return;
    if (pbState && pbState.pushed && history.state && history.state.pb != null) history.back();
    else hideBreakdown();
  }
  function step(dir) {
    const s = pbState;
    if (!s || !s.allies.length) return;
    const next = s.allies[(s.index + dir + s.allies.length) % s.allies.length];
    openBreakdown(s.battle, next.name, 'replace');
  }
  // a fact with a moment: zoom the timeline there and bring it into view
  function focusAt(sec) {
    if (!pbChart) return;
    pbChart.dispatchAction({ type: 'dataZoom', startValue: Math.max(0, sec - 25), endValue: sec + 25 });
    const box = pbPage.querySelector('.pb-chart-box');
    if (box) box.scrollIntoView({ behavior: 'smooth', block: 'center' });
    box && box.classList.remove('pb-flash');
    box && void box.offsetWidth;
    box && box.classList.add('pb-flash');
  }

  function breakdownHtml(battle, p, b, allies, index) {
    const t = b.totals;
    const lens = lensOf(battle, p.name), brawl = lens === 'brawl';
    // the guild's average in this battle (or the allies'), next to each number: ▲▼ and a tone only when the gap matters
    const A = b.average;
    const scopeWord = A ? (A.scope === 'guild' ? 'guild' : L('aliados')) : '';
    const fmtNum = (v) => (Math.abs(v) >= 1000 ? short(v) : v.toLocaleString(LOCALE, { maximumFractionDigits: 1 }));
    const fmtPct = (v) => Math.round(v * 100) + '%';
    // better: 1 higher is better, -1 lower is better, 0 just context
    const cmp = (mine, avg, fmt, better, compact) => {
      if (!A || avg == null || mine == null) return '';
      const gap = avg ? (mine - avg) / Math.abs(avg) : 0;
      const tone = !better || Math.abs(gap) < 0.15 ? 'dim' : gap * better > 0 ? 't-good' : 't-warn';
      const title = ' title="' + L('média de {name} nesta batalha', { name: h(A.name) }) + '"';
      // chips and table cells: short; tiles: spelled out so the arrow cannot be read the other way
      if (compact) return '<span class="pb-cmp ' + tone + '"' + title + '>' + scopeWord + ' ' + fmt(avg) + '</span>';
      const where = Math.abs(gap) < 0.05 ? L('= na média da ') : gap > 0 ? L('▲ acima da ') : L('▼ abaixo da ');
      return '<span class="pb-cmp ' + tone + '"' + title + '>' + where + scopeWord + ' (' + fmt(avg) + ')</span>';
    };
    const tile = (value, label, sub, tone, vs, info) => '<div class="pb-tile' + (tone ? ' t-' + tone : '') + '"><span class="pb-tile-label">' + label + (info ? tip(info) : '') + '</span><b>' + value + '</b>'
      + (sub ? '<small>' + sub + '</small>' : '') + (vs || '') + '</div>';
    const minutes = Math.max(1, b.activeS / 60);
    const perMin = (v) => short(v / minutes) + '/min';
    const overPct = t.healing + t.overheal ? Math.round(t.overheal / (t.healing + t.overheal) * 100) : 0;
    const d = b.drops, he = b.healedEngages, st = b.stops, r = b.rank;
    const dropsTile = d && d.graded ? tile(d.good + '<span>/' + d.graded + '</span>', L('Drops certos'), d.excused ? d.excused + L(' não contam (recarga, longe…)') : L('só os avaliáveis'),
      d.good / d.graded < 0.5 ? 'warn' : d.good / d.graded >= 0.7 ? 'good' : null, cmp(d.good / d.graded, A && A.dropsGood, fmtPct, 1),
      L('Drops nossos em que ele usou a skill de drop no tempo e acertou alguém. Não entram os drops em que não dava: skill em recarga, longe demais, derrubado ou fora da visão dos gravadores.')) : null;
    const rankTile = r ? tile(r.place + ('º<span>' + L(' de ')) + r.of + '</span>', (r.metric === 'healing' ? L('Cura') : r.metric === 'damage' ? L('Dano') : 'CC') + L(' por minuto'), L('na mesma função'), r.place <= Math.ceil(r.of / 3) ? 'good' : null, null,
      L('Posição entre os aliados da mesma função, pelo ritmo por minuto de luta efetiva. Só entra quem lutou 1 min ou mais, para comparar tempos parecidos.')) : null;
    const out = b.dropOutput, su = b.setup, se = b.supportedEngages, kl = b.kills, fr = b.frontRank;
    const vsTone = (mine, peer) => (!peer ? null : mine >= peer * 1.2 ? 'good' : mine < peer * 0.4 ? 'warn' : null);
    const outTile = out && out.drops >= 2
      ? (ptRole(b.role) === 'Dano'
        ? tile(short(out.damage), L('Dano por drop'), out.targets.toLocaleString(LOCALE) + L(' inimigos/drop'), vsTone(out.damage, out.peer), cmp(out.damage, A && A.dropDamage, fmtNum, 1),
          L('Média do dano da skill de drop dele nos drops em que a usou. Mostrado a partir de 2 drops.'))
        : tile(out.targets.toLocaleString(LOCALE), L('Inimigos por drop'), L('pegos pela skill de drop'), vsTone(out.targets, out.peer), cmp(out.targets, A && A.dropTargets, fmtNum, 1),
          L('Média de inimigos pegos pela skill de drop dele nos drops em que a usou. Mostrado a partir de 2 drops.')))
      : null;
    const killTile = kl && kl.of >= 3 ? tile(kl.took + '<span>/' + kl.of + '</span>', L('Abates com participação'), L('acertou a vítima nos 10 s antes'),
      ptRole(b.role) === 'Dano' ? (kl.took / kl.of >= 0.4 ? 'good' : kl.took / kl.of < 0.15 ? 'warn' : null) : null, cmp(kl.took / kl.of, A && A.killShare, fmtPct, ptRole(b.role) === 'Dano' ? 1 : 0),
      L('Dos inimigos que morreram enquanto ele estava na luta, em quantos ele deu dano nos 10 s antes da morte. Não precisa ser o golpe final. Mostrado a partir de 3 abates.')) : null;
    const stopTile = st && (st.did || st.could) ? tile(st.did + '', L('Engages parados'), st.could ? st.could + L(' com CC pronto sem usar') : L('com CC'), st.could > st.did ? 'warn' : st.did ? 'good' : null, null,
      L('Engages inimigos em que ele pôs CC (stun, silêncio, root) em quem estava entrando, a tempo de atrapalhar. "Com CC pronto sem usar": tinha a skill pronta, estava no alcance e não usou.')) : null;
    const frontTile = fr ? tile(fr.place + ('º<span>' + L(' de ')) + fr.of + '</span>', L('Linha de frente'), short(fr.perMin) + L(' de dano recebido/min'), null, null,
      L('Posição entre os tanques pelo dano recebido por minuto de luta efetiva: quem segura a frente apanha mais. Só entra quem lutou 1 min ou mais.')) : null;
    const setupTile = su && su.drops >= 2 ? tile(su.drops + '', L('Drops preparados'), [su.cc && su.cc + ' CC', su.purges && su.purges + ' purge'].filter(Boolean).join(' · '), 'good', null,
      L('Drops em que ele pôs CC ou tirou buffs dos inimigos de 3 s antes até 2 s depois do drop, com skills que não são a de drop. Mostrado a partir de 2.')) : null;
    const supportTile = se && se.of ? tile(se.helped + '<span>/' + se.of + '</span>', L('Engages com suporte'), L('que pegaram 3+ aliados'), se.helped / se.of >= 0.7 ? 'good' : 'warn',
      cmp(se.helped / se.of, A && A.supportedShare, fmtPct, 1),
      L('Engages inimigos que acertaram 3 ou mais aliados enquanto ele estava na luta, e em quantos ele ajudou (escudo, cleanse, cura, buff) algum aliado atingido.')) : null;
    const ccTile = tile(dec1(t.ccS) + '<span> s</span>', L('CC aplicado'), (t.ccS / minutes).toLocaleString(LOCALE, { maximumFractionDigits: 1 }) + L(' s/min · nominal'), null,
      cmp(t.ccS / minutes, A && A.ccPerMin, (v) => v.toLocaleString(LOCALE, { maximumFractionDigits: 1 }) + ' s/min', 1),
      L('Segundos de controle que ele aplicou nos inimigos durante a luta efetiva, pela duração nominal das skills (antes de resistência e cleanses).'));
    const pres = brawl && battle.style ? presenceOf(battle, null, p.name) : null;
    const mine = brawl && battle.style ? brawlOf(battle, null, new Set([p.name])).ally.get(p.name) : null;
    // a big fight seen by few recorders: much of everyone's hitting is out of view, so against the side's median
    const presMed = pres ? presenceMedian(battle) : null;
    const presTone = !pres ? null : presMed != null
      ? (pres.share >= presMed * 1.5 && pres.share > 0 ? 'good' : pres.share < presMed * 0.5 ? 'warn' : null)
      : pres.share >= 0.6 ? 'good' : pres.share < 0.35 ? 'warn' : null;
    const presenceTile = pres ? tile(Math.round(pres.share * 100) + '<span>%</span>', L('Presença'), L('dos trechos de luta batendo em alguém') + (presMed != null ? ' · ' + L('mediana do lado {p}', { p: Math.round(presMed * 100) + '%' }) : ''), presTone, null,
      L('Dos trechos de 5 s de luta em que ele estava vivo e à vista, em quantos deu dano em algum inimigo. Num brawl, o DPS precisa estar batendo quase o tempo todo.')) : null;
    const clothTile = mine && mine.damage ? tile(Math.round(mine.cloth / mine.damage * 100) + '<span>%</span>', L('Dano em pano'), L('em ') + plural(mine.targets.size, L('alvo'), L('alvos')), null, null,
      L('Parte do dano dele que foi em inimigos de pano (curadores, magos), que caem mais rápido que os de couro e placa. E em quantos inimigos diferentes ele espalhou o dano.')) : null;
    const tiles = brawl
      ? (ptRole(b.role) === 'Cura' || ptRole(b.role) === 'Suporte' ? null : [ptRole(b.role) === 'Dano' ? tile(short(t.damage), L('Dano'), perMin(t.damage), null, cmp(t.damage / minutes, A && A.damagePerMin, (v) => short(v) + '/min', 1), L('Dano em jogadores inimigos durante a luta efetiva; por minuto, dividido só pelo tempo em que ele estava na luta.')) : stopTile, presenceTile, clothTile, killTile].filter(Boolean))
      : null;
    const countTiles = (ptRole(b.role) === 'Cura'
      ? [tile(short(t.healing), L('Cura efetiva'), perMin(t.healing) + (overPct ? ' · ' + overPct + '% overheal' : ''), overPct >= 40 ? 'warn' : null,
          cmp(t.healing / minutes, A && A.healingPerMin, (v) => short(v) + '/min', 1),
          L('Só a vida que faltava, durante a luta efetiva. Overheal: cura que caiu em quem já estava de vida cheia (40%+ fica amarelo).')),
        he && he.of ? tile(he.healed + '<span>/' + he.of + '</span>', L('Engages com cura'), L('que pegaram 3+ aliados'), he.healed / he.of >= 0.8 ? 'good' : 'warn',
          cmp(he.healed / he.of, A && A.healedShare, fmtPct, 1),
          L('Engages inimigos que acertaram 3 ou mais aliados enquanto ele estava na luta, e em quantos ele curou algum aliado atingido logo em seguida.')) : null, rankTile]
      : ptRole(b.role) === 'Dano'
        ? [tile(short(t.damage), L('Dano'), perMin(t.damage), null, cmp(t.damage / minutes, A && A.damagePerMin, (v) => short(v) + '/min', 1),
          L('Dano em jogadores inimigos durante a luta efetiva; por minuto, dividido só pelo tempo em que ele estava na luta.')), dropsTile, outTile, killTile]
        : ptRole(b.role) === 'Suporte'
          ? [supportTile, dropsTile, setupTile || ccTile, stopTile]
          : [dropsTile, outTile, stopTile, frontTile || ccTile]).filter(Boolean);
    const shownTiles = tiles || (brawl && ptRole(b.role) === 'Suporte' ? [supportTile, stopTile, ccTile].filter(Boolean) : countTiles);
    const controlled = spanSum(b.controlled);
    const facts = [
      [L('Na luta'), secs(b.activeS), null, '', L('Só o tempo de luta efetiva: segundos com 3+ acertos entre os dois lados (pausas de até 6 s seguem valendo), enquanto ele estava vivo, à vista de um gravador e perto da própria ação (12 s). Todos os números desta janela usam só esse tempo.')],
      [L('Dano recebido'), perMin(t.taken), null, cmp(t.taken / minutes, A && A.takenPerMin, (v) => short(v) + '/min', 0, true), L('Dano recebido por minuto de luta efetiva, de qualquer fonte.')],
      [L('Poções'), String(t.potions), null, cmp(t.potions, A && A.potions, fmtNum, 0, true), L('Poções bebidas na luta.')],
      [L('Mortes'), String(t.deaths), t.deaths ? 'bad' : null, cmp(t.deaths, A && A.deaths, fmtNum, -1, true), L('Vezes que morreu (não só derrubado).')],
      controlled >= 3 ? [L('Sob CC'), secs(controlled), null, cmp(controlled, A && A.controlledS, (v) => Math.round(v) + ' s', 0, true), L('Tempo sob controle inimigo (stun, silêncio, root…) durante a luta. Esse tempo não conta como skill parada.')] : null,
      spanSum(b.away) >= 15 ? [L('Afastado'), secs(spanSum(b.away)), 'warn', '', L('Tempo vivo e à vista durante a luta, mas a mais de 12 s de qualquer ação própria (sem usar skill, bater, apanhar ou curar). Mostrado a partir de 15 s.')] : null,
    ].filter(Boolean).map((f) => '<span class="pb-fact' + (f[2] ? ' t-' + f[2] : '') + '"><span>' + f[0] + (f[4] ? tip(f[4]) : '') + '</span><b>' + f[1] + '</b>' + (f[3] || '') + '</span>').join('');
    const versus = A ? ('<p class="pb-versus dim small">' + L('Comparado com a média ')) + (A.scope === 'guild' ? (L('da guild ') + '<b>') + h(A.name) + '</b>' : (L('dos ') + '<b>' + L('aliados') + '</b>' + L(' (a guild tinha poucos jogadores aqui)')))
      + L(' nesta batalha: ') + A.players + L(' jogadores') + (A.sameRole > 1 && A.sameRole !== A.players ? L('; nos números da função, os ') + A.sameRole + L(' da mesma função') : '') + '.</p>' : '';

    const notes = (b.notes || []).map(noteOf).filter((n) => (brawl ? n.topic !== 'drop' : n.topic !== 'brawl'));
    const item = (n) => '<li class="pb-note t-' + n.tone + '"><span class="pb-dot"></span><span>' + h(n.text) + '</span>'
      + (n.at != null ? '<button type="button" class="pb-at" data-pb-at="' + n.at + '" title="' + L('Ver na linha do tempo') + '">' + clockAt(n.at) + ' →</button>' : '') + '</li>';
    const GROUP_TIPS = {
      [L('Pontos de atenção')]: L('O que mais custou nesta luta, do mais grave ao menos: drops que dava para dar, mortes com defensivas prontas, vida baixa com poção pronta, skills paradas quando importava. Clique no horário para ver o momento.'),
      [L('Pontos fortes')]: L('O que ele fez acima da média da mesma função ou da mesma arma nesta luta.'),
      [L('Contexto')]: L('Fatos que explicam os números sem serem erro: quanto tempo ficou fora de vista, sob CC, morto, e de onde vêm as recargas.'),
    };
    const attention = notes.filter((n) => n.tone === 'bad' || n.tone === 'warn');
    const strong = notes.filter((n) => n.tone === 'good');
    const context = notes.filter((n) => n.tone === 'info');
    // the three groups as tabs: the first one with something in it is open (what to work on first)
    const groups = [['attention', L('Pontos de atenção'), attention, L('Nada a apontar.'), 'bad'], ['strong', L('Pontos fortes'), strong, L('Nada que se destaque.'), 'good'], ['context', L('Contexto'), context, '—', 'info']];
    const open = (groups.find((g) => g[2].length) || groups[0])[0];
    const insights = '<div class="pb-itabs" role="tablist">' + groups.map((g) => '<button type="button" role="tab" class="pb-itab t-' + g[4] + '" data-pb-tab="' + g[0] + '" aria-selected="' + (g[0] === open) + '">'
        + g[1] + ' <span class="pb-count">' + g[2].length + '</span></button>').join('') + '</div>'
      + groups.map((g) => '<div class="pb-ipanel" role="tabpanel" data-pb-panel="' + g[0] + '"' + (g[0] === open ? '' : ' hidden') + '>'
        + '<p class="pb-ipanel-tip dim small">' + GROUP_TIPS[g[1]] + '</p>'
        + (g[2].length ? '<ul>' + g[2].map(item).join('') + '</ul>' : '<p class="dim small">' + g[3] + '</p>') + '</div>').join('');

    const judged = (x) => !x.situational && (brawl || !x.held) && (ptRole(b.role) === 'Cura' ? x.healing > x.damage && x.healing > 0 : ptRole(b.role) === 'Dano' ? x.damage >= x.healing && x.damage > 0 : false);
    // what a skill (or the basic attack) did: the output, its share of the player's, and how it landed
    const effectOf = (x) => {
      const share = (v, of) => (of ? ' <span class="dim" title="' + L('do total dele') + '">' + (v / of < 0.005 ? '&lt;1%' : fmtPct(v / of)) + '</span>' : '');
      const main = [x.damage ? '<span class="t-help">' + short(x.damage) + (L(' dano') + '</span>') + share(x.damage, t.damage) : '',
        x.healing ? '<span class="t-good">' + short(x.healing) + (L(' cura') + '</span>') + share(x.healing, t.healing) : '',
        x.ccS ? dec1(x.ccS) + ' s CC' : ''].filter(Boolean).join(' · ');
      if (!main) return '<span class="dim">—</span>';
      const over = x.healing + (x.overheal || 0) ? Math.round((x.overheal || 0) / (x.healing + x.overheal) * 100) : 0;
      const detail = [x.hits ? plural(x.hits, L('acerto'), L('acertos')) : '', x.targets ? plural(x.targets, L('alvo'), L('alvos')) : '',
        x.maxHit ? L('maior ') + short(x.maxHit) : '', over ? over + '% overheal' : ''].filter(Boolean).join(' · ');
      return main + (detail ? '<span class="sub">' + detail + '</span>' : '');
    };
    const row = (x) => {
      const effect = effectOf(x);
      const rate = x.key === 'C' || x.key === '2' ? '<span class="dim">—</span>'
        : x.perMin.toLocaleString(LOCALE) + (x.peers ? ('<span class="sub" title="' + L('mediana de quem usou a mesma arma nesta luta') + '">' + L('mesma arma ')) + x.peers.median.toLocaleString(LOCALE) + '</span>' : '');
      const idle = x.held && !brawl ? ('<span class="pb-tag" title="' + L('skill de drop: guardar para o call é o certo; julgada pelos drops') + '">' + L('guardada p/ drop') + '</span>')
        : judged(x) ? (x.idleS ? '<b class="t-warn">' + secs(x.idleS) + '</b>' : '<span class="t-good">0 s</span>')
          + '<span class="sub">' + (b.activeS ? fmtPct(x.idleS / b.activeS) + L(' da luta') : '') + (A && A.idleShare && A.idleShare[x.key] != null && !x.held ? ' · ' + cmp(x.idleS / Math.max(1, b.activeS), A.idleShare[x.key], fmtPct, -1, true) : '') + '</span>'
        : '<span class="dim" title="' + (x.situational ? L('situacional: usada quando a situação pede') : L('utilidade / engage: importa o momento, não o ritmo')) + '">—</span>';
      return '<tr><td><span class="pb-key">' + h(x.key) + '</span></td>'
        + '<td><span class="who">' + (x.spell ? img('spell', x.spell, 24) : '') + '<span><b>' + h(x.spell ? spell(x.spell) : '—') + '</b><span class="sub">' + h(SLOT_NAMES[x.key] || x.key) + (x.key === 'C' ? L(' · passiva') : '') + (x.recastS ? L(' · recarga ') + x.recastS + ' s' : '') + '</span></span></span></td>'
        + '<td class="num">' + x.uses.length + '</td><td class="num">' + rate + '</td><td class="num">' + idle + '</td><td>' + effect + '</td></tr>';
    };
    const weapon = b.slots.filter((x) => !x.situational), situational = b.slots.filter((x) => x.situational);
    const sub = (label, list, r) => (list.length ? '<tr class="pb-sub"><th colspan="6">' + label + '</th></tr>' + list.map(r || row).join('') : '');
    // the basic attack and what came from no slot (weapon passives, item procs): no key, no cooldown
    const aa = b.autoAttack, other = b.other;
    const extraRow = (x) => '<tr><td><span class="pb-key">' + x.key + '</span></td><td><span class="who"><span><b>' + x.name + '</b><span class="sub">' + x.note + '</span></span></span></td>'
      + '<td class="num">' + (x.hits ? x.hits.toLocaleString(LOCALE) + '<span class="sub">' + L('acertos') + '</span>' : '<span class="dim">—</span>') + '</td>'
      + '<td class="num">' + (x.perMin ? x.perMin.toLocaleString(LOCALE) : '<span class="dim">—</span>') + '</td>'
      + '<td class="num"><span class="dim">—</span></td><td>' + effectOf(Object.assign({}, x, { hits: 0 })) + '</td></tr>';
    const extras = [aa && aa.hits ? Object.assign({ key: 'AA', name: L('Ataque básico'), note: L('auto ataque') }, aa) : null,
      other && (other.damage || other.healing) ? Object.assign({ key: '+', name: L('Outros'), note: L('passivas, procs e skills trocadas') }, other) : null].filter(Boolean);
    const legend = [['pb-l-use', L('uso')], ['pb-l-idle', L('pronta e parada (8 s ou mais, quando importava)')], ['pb-l-cc', L('sob CC')], ['pb-l-dead', L('morto')], ['pb-l-unseen', L('fora de vista')], ['pb-l-fight', L('luta')]]
      .map((x) => '<span class="pb-legend-item"><i class="' + x[0] + '"></i>' + x[1] + '</span>').join('');
    const roleTag = '<span class="badge tone-neutral">' + h(L(ptRole(b.role))) + '</span>';
    const nav = allies.length > 1
      ? ('<div class="pb-nav"><button type="button" data-pb-go="-1" title="' + L('Aliado anterior (←)') + '" aria-label="' + L('Aliado anterior') + '">‹</button><span>') + (index + 1) + ' / ' + allies.length + ('</span><button type="button" data-pb-go="1" title="' + L('Próximo aliado (→)') + '" aria-label="' + L('Próximo aliado') + '">›</button></div>')
      : '';

    // the battle these numbers are from: where and when (the battle's own header), and who fought whom
    const meta = document.querySelector('section.battle[data-battle="' + battle.id + '"] .fh-meta');
    const zone = meta && meta.querySelector('b') ? meta.querySelector('b').textContent : '';
    const when = meta && meta.querySelector('span') ? meta.querySelector('span').textContent : '';
    const topGuild = (list) => {
      const n = new Map();
      for (const x of list) if (x.guild) n.set(x.guild, (n.get(x.guild) || 0) + 1);
      const top = [...n].sort((x, y) => y[1] - x[1])[0];
      return top ? top[0] : '';
    };
    const ours = topGuild(battle.players.filter((x) => x.friendly)), theirs = topGuild(battle.players.filter((x) => !x.friendly));
    const matchup = ours || theirs ? '<b>' + h(ours || L('Nós')) + '</b> <span class="dim">' + L('vs') + '</span> <b>' + h(theirs || L('Eles')) + '</b>' : '';
    const fightLine = [matchup, zone ? h(zone) : '', when ? h(when) : ''].filter(Boolean).join('<span class="pb-sep">·</span>');

    return '<div class="pb-top"><button type="button" class="pb-back" data-pb-back title="' + L('Voltar para a batalha (Esc)') + '">← ' + L('Voltar para a batalha') + '</button>'
      + '<div class="pb-head-actions">' + nav + (shareBase ? ('<button type="button" class="pb-share" data-share-copy title="' + L('Copia o link direto para a luta deste jogador') + '">' + L('Copiar link') + '</button>') : '') + '</div></div>'
      + '<header class="pb-hero"><p class="pb-kicker">' + L('Dados individuais do jogador nesta batalha') + '</p>'
      + '<div class="pb-who">' + who(p, 56) + '<div class="pb-tags">' + roleTag + (p.guild ? '<span class="badge tone-neutral">' + h(p.guild) + '</span>' : '') + '</div></div>'
      + (fightLine ? '<p class="pb-context">' + L('Batalha') + ': ' + fightLine + '</p>' : '') + '</header>'
      + '<div class="pb-body">'
      + '<div class="pb-split"><section class="pb-insights">' + insights + '</section>'
      + '<section class="pb-summary"><div class="pb-tiles">' + shownTiles.join('') + '</div><div class="pb-facts">' + facts + '</div>' + versus + '</section></div>'
      + ('<section class="pb-section"><div class="pb-section-head"><h3>' + L('Linha do tempo')) + tip(L('Uma linha por skill: cada uso, os trechos em que ela estava pronta e parada quando importava, e a situação do jogador (sob CC, morto, fora de vista). Embaixo, o dano e a cura dele. As faixas de luta marcam a luta efetiva: fora delas nada é julgado.')) + '</h3><div class="pb-legend">' + legend + '</div></div>'
      + '<figure class="pb-chart-box"><div class="pb-chart" style="height:' + (30 + (b.slots.length + 2) * 26 + 26 + 100 + 40) + 'px"></div></figure>'
      + ('<p class="dim small pb-tip">' + L('Role para dar zoom, arraste para mover · clique num horário dos destaques para ir até ele.') + '</p></section>')
      + '<section class="pb-section"><div class="pb-section-head"><h3>Skills' + tip(L('Cada skill que ele usou na luta. Arma: as do Q, W, E e passiva. Situacionais: armadura, capacete, bota, poção e comida, que se usam quando a situação pede e por isso não contam como paradas. Sem skill: o ataque básico e o que não veio das skills de agora (passivas, procs de itens, skills de um loadout trocado antes).')) + '</h3></div>'
      + ('<div class="table-scroll"><table class="grid-table compact pb-table"><thead><tr><th>' + L('Tecla') + '</th><th>' + L('Skill') + '</th><th class="num">' + L('Usos') + '</th>')
      + ('<th class="num has-tip" data-tip="' + L('Usos por minuto de luta efetiva. Embaixo, a mediana de quem usou a mesma arma nesta luta.') + '">' + L('Por min') + '</th>')
      + ('<th class="num has-tip" data-tip="' + L('Tempo com a skill pronta e sem uso, só durante a luta efetiva e só quando havia o que fazer com ela: para quem cura, aliados apanhando forte; para quem dá dano, em contato com o inimigo (bateu ou apanhou nos últimos 3 s). Só contam trechos de 8 s ou mais. Não contam: sob CC inimigo, fora da visão dos gravadores, morto, e a skill de drop, que é para guardar para o call. Tanques e suportes não são julgados aqui.') + '">' + L('Pronta e parada') + '</th>')
      + ('<th class="has-tip" data-tip="' + L('Dano, cura e segundos de CC (nominais) que a skill fez na luta, e a parte do dano ou da cura total dele. Embaixo: acertos, alvos diferentes, o maior acerto e o overheal.') + '">' + L('O que fez') + '</th></tr></thead><tbody>')
      + sub(L('Arma'), weapon) + sub(L('Situacionais · usadas quando a situação pede'), situational) + sub(L('Sem skill'), extras, extraRow) + '</tbody></table></div></section>'
      + '</div>';
  }

  function breakdownChart(battle, b, t, lens) {
    const end = Math.max(1, battle.durationSeconds);
    const lanes = [L('Fases'), L('Situação')].concat(b.slots.map((x) => x.key + '  ' + (x.spell ? spell(x.spell) : SLOT_NAMES[x.key])));
    const LEFT = 168, RIGHT = 16, LANE = 26, TOP = 8;
    const laneH = lanes.length * LANE;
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
    const uses = [];
    b.slots.forEach((x, i) => {
      const lane = i + 2;
      // the drop skill held for the call is not idle with a count; in a brawl it is plain damage
      for (const s of (x.held && lens !== 'brawl' ? [] : x.idle)) bands.push({ value: [s[0], s[1], lane, 0.45], itemStyle: { color: PB.idle },
        tip: '<b>' + h(x.spell ? spell(x.spell) : x.key) + ('</b>' + L(' pronta e parada') + '<br>') + clockAt(s[0]) + '–' + clockAt(s[1]) + ' · ' + Math.round(s[1] - s[0]) + ' s' });
      const color = x.healing > x.damage ? t.good : x.damage ? t.dealt : x.key === 'C' ? t.text3 : t.text2;
      for (const u of x.uses) uses.push({ value: [u, lane], itemStyle: { color, borderColor: t.surface, borderWidth: 1 },
        tip: '<div style="display:flex;align-items:center;gap:6px">' + (x.spell ? img('spell', x.spell, 22) : '') + '<b>' + h(x.spell ? spell(x.spell) : x.key) + '</b></div>' + clockAt(u) + (x.recastS ? L(' · recarga ') + x.recastS + ' s' : '') });
    });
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
        axis(t, { type: 'category', gridIndex: 0, data: lanes, inverse: true, axisLine: { show: false }, splitLine: { show: true, lineStyle: { color: t.grid } },
          axisLabel: { color: t.text2, fontSize: 11, width: LEFT - 14, overflow: 'truncate', formatter: (v, i) => (i < 2 ? '{s|' + v + '}' : v),
            rich: { s: { color: t.text3, fontSize: 11, fontWeight: 600 } } } }),
        axis(t, { type: 'value', gridIndex: 1, splitNumber: 2, axisLabel: { color: t.text3, fontSize: 10, formatter: (v) => { const a = Math.abs(v); return a >= 1000 ? Math.round(a / 1000) + 'k' : a; } } }),
      ],
      series: [
        // the fight's windows behind every lane
        { type: 'line', xAxisIndex: 0, yAxisIndex: 0, data: [], silent: true,
          markArea: { silent: true, itemStyle: { color: 'rgba(128,140,160,0.07)' }, data: (battle.fight || []).map((f) => [{ xAxis: f[0] }, { xAxis: f[1] }]) } },
        { type: 'custom', xAxisIndex: 0, yAxisIndex: 0, renderItem: rect, encode: { x: [0, 1], y: 2 }, data: bands, z: 2, clip: true },
        { type: 'scatter', xAxisIndex: 0, yAxisIndex: 0, symbolSize: 9, data: uses, z: 3, clip: true },
        bars(1, 1, t.dealt, L('Dano')), bars(2, 1, t.good, L('Cura')), bars(4, -1, t.taken, L('Recebido')),
      ],
    });
  }
  document.addEventListener('click', (e) => {
    const btn = e.target.closest && e.target.closest('.pb-btn');
    if (!btn) return;
    e.stopPropagation();
    // ctrl/cmd/shift + click: the browser opens the player's page in a new tab or window
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault();
    const battle = data.battles[Number(btn.dataset.battle)];
    if (battle) openBreakdown(battle, btn.dataset.pb, 'push');
  });

  // the role a weapon usually plays in a ZvZ: a hint for reading comps, not what the player did
  // the role a weapon usually plays in a ZvZ comes with each player (analysis/weapon-roles.ts)
  // weapon roles are compared in Portuguese (the data may come translated) and shown through L
  const ROLE_PT = { [L('Tanque / engage')]: 'Tanque / engage', [L('Suporte')]: 'Suporte', [L('Cura')]: 'Cura', [L('Dano')]: 'Dano' };
  const ptRole = (v) => ROLE_PT[v] || v;
  const ROLES = (data.weaponRoles || ['Tanque / engage', 'Suporte', 'Cura', 'Dano']).map(ptRole);
  const roleOf = (p) => ptRole(p.weaponRole || 'Dano');
  // --- Comps: each guild in detail, every build seen (weapon to food, the skills picked) and the gear
  // changed in the map (before, during or after the fight)
  const BUILD_SLOTS = ['main', 'off', 'head', 'chest', 'shoes', 'cape'];
  const SLOT_LABEL = { main: L('Arma'), off: L('Mão secundária'), head: L('Capacete'), chest: L('Peitoral'), shoes: L('Botas'), cape: L('Capa'), bag: L('Bolsa'), mount: L('Montaria'), potion: L('Poção'), food: L('Comida') };
  const SKILL_KEYS = ['Q', 'W', 'E', 'R', 'D', 'F'];
  const ROLE_CLASS = { 'Tanque / engage': 'tank', 'Suporte': 'support', 'Cura': 'heal', 'Dano': 'dps' };
  const itemName = (id) => (id && data.itemNames && data.itemNames[id]) || id || '';
  const itemIcon = (id, size, slot) => id
    ? '<span class="bd-item" data-tip="' + h((slot ? SLOT_LABEL[slot] + ': ' : '') + itemName(id)) + '">' + img('item', id, size) + '</span>'
    : '<span class="bd-item bd-empty" style="--s:' + size + 'px" data-tip="' + h(slot ? SLOT_LABEL[slot] + ': ' + L('vazio') : '') + '"></span>';
  // a swap's moment against the fight: before it, in it, or after it
  const swapWhen = (battle, sec) => {
    const f = battle.fight || [];
    if (!f.length) return '';
    if (sec < f[0][0]) return L('antes da luta');
    if (sec > f[f.length - 1][1]) return L('depois da luta');
    return L('durante a luta');
  };
  const swapLine = (battle, x) => {
    const sec = x.offsetMs / 1000;
    const at = Math.floor(sec / 60) + ':' + String(Math.round(sec % 60)).padStart(2, '0');
    return at + ' · ' + swapWhen(battle, sec) + ' · ' + SLOT_LABEL[x.slot] + ': ' + (x.from ? itemName(x.from) : L('vazio')) + ' → ' + (x.to ? itemName(x.to) : L('vazio'));
  };
  function buildRow(battle, p) {
    const b = p.build || {};
    const seen = BUILD_SLOTS.some((k) => b[k]);
    const loadout = ((battle.gear || {})[p.name] || {}).loadout || {};
    const role = roleOf(p);
    const attrs = (p.key ? ' data-player="' + h(p.key) + '"' : '') + ' data-comp-role="' + h(roleOf(p)) + '" data-comp-name="' + h(norm(p.name)) + '" data-comp-guild="' + h((p.friendly ? 'o|' : 't|') + (p.guild || '')) + '"';
    const who = '<td class="bd-who"><span class="bd-role bd-' + (ROLE_CLASS[role] || 'dps') + '" data-tip="' + h(L(role)) + '"></span><span><b>' + h(p.name) + '</b>'
      + (p.weapon ? '<span class="sub">' + h(p.weapon) + '</span>' : '') + '</span></td>';
    if (!seen && !p.weaponId) return '<tr' + attrs + '>' + who + '<td colspan="4" class="dim">' + L('build não vista (passou longe dos gravadores)') + '</td></tr>';
    const gear = '<td><span class="bd-gear">' + BUILD_SLOTS.map((k) => itemIcon(k === 'main' ? (b.main || p.weaponId) : b[k], 34, k)).join('') + '</span></td>';
    const skills = '<td><span class="bd-skills">' + SKILL_KEYS.map((k) => (loadout[k]
      ? '<span class="bd-skill" data-tip="' + h(k + ' · ' + spell(loadout[k])) + '">' + img('spell', loadout[k], 28) + '<kbd>' + k + '</kbd></span>'
      : '<span class="bd-skill bd-empty"><kbd>' + k + '</kbd></span>')).join('') + '</span></td>';
    // potion and food come as the skills of keys 1 and 2 (their item slots arrive empty), bag and mount as items
    const consumable = (key, slot) => (loadout[key]
      ? '<span class="bd-skill" data-tip="' + h(SLOT_LABEL[slot] + ': ' + spell(loadout[key])) + '">' + img('spell', loadout[key], 28) + '</span>'
      : '<span class="bd-skill bd-empty" data-tip="' + h(SLOT_LABEL[slot] + ': ' + L('não vista')) + '"></span>');
    const consum = '<td><span class="bd-gear">' + consumable('1', 'potion') + consumable('2', 'food') + itemIcon(b.bag, 28, 'bag') + itemIcon(b.mount, 28, 'mount') + '</span></td>';
    const swaps = p.swaps || [];
    const when = [...new Set(swaps.map((x) => swapWhen(battle, x.offsetMs / 1000)).filter(Boolean))];
    const swapCell = '<td>' + (swaps.length
      ? '<span class="bd-swap' + (when.includes(L('durante a luta')) ? ' bd-swap-live' : '') + '" data-tip="' + h(swaps.map((x) => swapLine(battle, x)).join('\n')) + '">⇄ '
        + (swaps.length === 1 ? L('trocou 1 item') : L('trocou {n} itens', { n: swaps.length })) + '</span><span class="sub">' + h(when.join(', ')) + '</span>'
      : '<span class="dim">—</span>') + '</td>';
    return '<tr' + attrs + '>' + who + gear + skills + consum + swapCell + '</tr>';
  }
  const roleChip = (role, n) => '<span class="gc-count"><i class="bd-role bd-' + (ROLE_CLASS[role] || 'dps') + '"></i>' + h(L(role)) + ' <b>' + n + '</b></span>';
  // one guild: its size, its roles (a bar), the weapons by role, then every member's build
  function guildCard(battle, name, members, alliance) {
    const byRole = ROLES.map((role) => [role, members.filter((p) => roleOf(p) === role)]).filter((r) => r[1].length);
    const healers = (byRole.find((r) => r[0] === 'Cura') || [null, []])[1].length;
    const ratio = members.length >= 5 ? '<span class="gc-ratio">' + (healers ? L('1 cura : {n}', { n: Math.round(members.length / healers) }) : L('sem cura')) + '</span>' : '';
    const weapons = byRole.map((r) => {
      const ws = new Map();
      for (const p of r[1]) {
        const label = (p.weapon || L('arma não vista')).replace(/ \d\.\d$/, '');
        const w = ws.get(label) || { n: 0, id: p.weaponId, who: [] };
        w.n++; w.who.push(p.name); ws.set(label, w);
      }
      // one block per role, side by side: its weapons as icons (the name on hover); a click shows only them below
      return '<button type="button" class="gc-role-btn" data-comp-role="' + h(r[0]) + '" aria-pressed="false">' + roleChip(r[0], r[1].length)
        + '<span class="gc-icons">' + [...ws].sort((a, b) => b[1].n - a[1].n || a[0].localeCompare(b[0]))
          .map((x) => '<span class="gc-weapon" data-tip="' + h(x[0] + ' · ' + x[1].who.join(', ')) + '">' + (x[1].id ? img('item', x[1].id, 28) : '<span class="bd-item bd-empty" style="--s:28px"></span>') + (x[1].n > 1 ? '<b>×' + x[1].n + '</b>' : '') + '</span>').join('')
        + '</span><span class="gc-clear" aria-label="' + L('Tirar o filtro') + '">×</span></button>';
    }).join('');
    const sorted = byRole.flatMap((r) => r[1].slice().sort((a, b) => (a.weapon || '~').localeCompare(b.weapon || '~') || a.name.localeCompare(b.name)));
    const swapped = members.filter((p) => (p.swaps || []).length).length;
    const seenBuilds = members.filter((p) => p.build && BUILD_SLOTS.some((k) => p.build[k])).length;
    const head = '<div class="gc-head"><div><h3>' + h(name) + '</h3><span class="dim">' + (alliance ? h(alliance) + ' · ' : '') + plural(members.length, L('jogador'), L('jogadores'))
      + ' · ' + L('{n} de {of} builds vistas', { n: seenBuilds, of: members.length }) + (swapped ? ' · ' + plural(swapped, L('trocou equipamento'), L('trocaram equipamento')) : '') + '</span></div>' + ratio + '</div>';
    return '<section class="guild-card" data-comp-card="' + h(name) + '">' + head + '<div class="gc-summary">' + weapons + '</div>'
      + '<div class="bd-scroll"><table class="grid-table compact build-table"><thead><tr><th>' + L('Jogador') + '</th><th>' + L('Arma · mão sec. · capacete · peitoral · botas · capa') + '</th><th>Skills</th><th>' + L('Poção · comida · bolsa · montaria') + '</th><th>' + L('Trocas') + '</th></tr></thead><tbody>'
      + sorted.map((p) => buildRow(battle, p)).join('') + '</tbody></table></div></section>';
  }
  function sideComps(battle, list, title) {
    if (!list.length) return '';
    const guilds = new Map();
    for (const p of list) { const g = p.guild || L('(sem guilda)'); guilds.set(g, (guilds.get(g) || []).concat([p])); }
    // the big ones first; guilds of one or two among many: together at the end
    const all = [...guilds].sort((a, b) => b[1].length - a[1].length);
    const big = all.filter((g) => g[1].length >= 3 || all.length <= 3), small = all.filter((g) => !big.includes(g));
    return '<div class="comp-side"><div class="comp-side-head"><h2>' + h(title) + ' <span class="dim">' + list.length + '</span></h2></div>'
      + big.map((g) => guildCard(battle, g[0], g[1], (g[1][0] || {}).alliance || '')).join('')
      + (small.length ? guildCard(battle, L('Outras guildas ({n})', { n: small.length }), small.flatMap((g) => g[1]), '') : '')
      + '</div>';
  }
  // the tab's own filter (a player's name, a guild): kept while the page lives, applied after each draw
  const compFilter = { q: '', guild: '', roles: new Map() };
  function compsView(battle, range, players) {
    const ours = players.filter((p) => p.friendly), theirs = players.filter((p) => !p.friendly);
    const guildsOf = (list, side) => [...new Set(list.map((p) => p.guild || ''))].map((g) => [side + '|' + g, g || L('(sem guilda)'), list.filter((p) => (p.guild || '') === g).length])
      .sort((a, b) => b[2] - a[2]);
    const options = (label, list) => (list.length ? '<optgroup label="' + h(label) + '">' + list.map((g) => '<option value="' + h(g[0]) + '"' + (compFilter.guild === g[0] ? ' selected' : '') + '>' + h(g[1]) + ' (' + g[2] + ')</option>').join('') + '</optgroup>' : '');
    const bar = '<div class="comp-filter">'
      + '<label class="search"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 3a7 7 0 0 1 5.6 11.2l5.1 5.1-1.4 1.4-5.1-5.1A7 7 0 1 1 10 3Zm0 2a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z"/></svg><input type="search" data-comp-q value="' + h(compFilter.q) + '" placeholder="' + L('Filtrar jogador') + '" aria-label="' + L('Filtrar jogador') + '" autocomplete="off" spellcheck="false"></label>'
      + '<select data-comp-g aria-label="' + L('Filtrar guilda') + '"><option value="">' + L('Todas as guildas') + '</option>' + options(L('Nosso lado'), guildsOf(ours, 'o')) + options(L('Outro lado'), guildsOf(theirs, 't')) + '</select>'
      + '<span class="comp-filter-count dim" aria-live="polite"></span></div>';
    // a fight analyzed before the builds were kept: only each player's weapon is known
    const old = !players.some((p) => p.build);
    const note = old ? '<p class="comp-old">' + L('Luta analisada antes das builds completas: aqui só aparece a arma de cada jogador.') + '</p>' : '';
    return '<div class="comps-view">' + bar + note + sideComps(battle, ours, L('Nosso lado')) + sideComps(battle, theirs, L('Outro lado'))
      + '<p class="comp-empty dim" hidden>' + L('Ninguém com esse filtro.') + '</p></div>';
  }
  function applyCompFilter(root) {
    const q = norm(compFilter.q), g = compFilter.guild;
    let shown = 0, total = 0;
    for (const card of root.querySelectorAll('.guild-card')) {
      let any = false;
      const role = compFilter.roles.get(card.dataset.compCard) || '';
      for (const b of card.querySelectorAll('.gc-role-btn')) b.setAttribute('aria-pressed', String(b.dataset.compRole === role));
      for (const tr of card.querySelectorAll('tr[data-comp-name]')) {
        total++;
        const ok = (!q || tr.dataset.compName.includes(q)) && (!g || tr.dataset.compGuild === g) && (!role || tr.dataset.compRole === role);
        tr.hidden = !ok;
        if (ok) { any = true; shown++; }
      }
      // narrowed to some players by name: the guild's summary (everyone's weapons) steps aside
      card.classList.toggle('filtering', !!q);
      card.hidden = !any;
    }
    for (const side of root.querySelectorAll('.comp-side')) side.hidden = !side.querySelector('.guild-card:not([hidden])');
    const count = root.querySelector('.comp-filter-count');
    if (count) count.textContent = q || g ? shown + L(' de ') + total : '';
    const empty = root.querySelector('.comp-empty');
    if (empty) empty.hidden = shown > 0;
  }
  // a role block of a guild: only its players in that guild's table; again (or its ×) shows everyone
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('.gc-role-btn');
    if (!b) return;
    const card = b.closest('.guild-card'), key = card.dataset.compCard;
    if (compFilter.roles.get(key) === b.dataset.compRole) compFilter.roles.delete(key);
    else compFilter.roles.set(key, b.dataset.compRole);
    applyCompFilter(b.closest('.comps-view'));
  });
  document.addEventListener('input', (e) => {
    const t = e.target;
    if (!t || !t.matches || !t.matches('[data-comp-q],[data-comp-g]')) return;
    if (t.matches('[data-comp-q]')) compFilter.q = t.value; else compFilter.guild = t.value;
    const root = t.closest('.comps-view');
    if (root) applyCompFilter(root);
  });

  // the matchup of the stretch: who was there, by alliance (same layout as the page's first draw)
  // the ones most in the fight first (damage dealt and taken against the other side, healing; html.ts alliancesOf)
  function alliancesOf(list) {
    const groups = new Map(), weight = new Map();
    for (const p of list) {
      const guilds = groups.get(p.alliance || '') || new Map();
      guilds.set(p.guild || L('(sem guilda)'), (guilds.get(p.guild || L('(sem guilda)')) || 0) + 1);
      groups.set(p.alliance || '', guilds);
      const m = p.m || p.metrics || {};
      weight.set(p.alliance || '', (weight.get(p.alliance || '') || 0) + (m.damageToPlayers || 0) + (m.damageFromOpponents || 0) + (m.healing || 0));
    }
    return [...groups].map((g) => ({ alliance: g[0], players: [...g[1].values()].reduce((a, b) => a + b, 0), weight: weight.get(g[0]) || 0, guilds: [...g[1]].sort((a, b) => b[1] - a[1]) }))
      .sort((a, b) => Number(a.alliance === '') - Number(b.alliance === '') || b.weight - a.weight || b.players - a.players);
  }
  // an alliance with less than this share of its side's fighting is a third party: not in the side's name
  const NAME_SHARE = 0.05;
  const fought = (alliances) => {
    const total = alliances.reduce((n, a) => n + a.weight, 0);
    return alliances.filter((a) => a.alliance && (a === alliances[0] || !total || a.weight >= total * NAME_SHARE));
  };
  const GUILDS_SHOWN = 4;
  function team(list, label, cls) {
    const alliances = alliancesOf(list);
    const named = fought(alliances);
    const title = named.length ? named.map((a) => a.alliance) : (alliances[0] ? alliances[0].guilds.map((g) => g[0]) : []);
    const shown = title.slice(0, 3);
    const groups = alliances.map((a) => '<span class="ally">' + (a.alliance ? '<b>' + h(a.alliance) + '</b>' : ('<b class="dim">' + L('sem aliança') + '</b>'))
      + a.guilds.slice(0, GUILDS_SHOWN).map((g) => '<span class="guild-chip">' + h(g[0]) + '<span class="guild-n">' + g[1] + '</span></span>').join('')
      + (a.guilds.length > GUILDS_SHOWN ? '<span class="guild-more">+' + (a.guilds.length - GUILDS_SHOWN) + '</span>' : '') + '</span>').join('');
    const single = alliances.length === 1 && !named.length && alliances[0].guilds.length <= 1;
    const sideTip = cls === 'team-ours'
      ? (SIDE ? SIDE.label + L(': o lado deste ponto de vista (mais de um lado gravou a luta)') : L('Nós: o lado de quem gravou (a aliança, ou a guilda, da maioria dos gravadores)')) + L(', mais quem luta junto: lados que se curam e nunca se atacam. Conta todo jogador que algum gravador viu na luta.')
      : (SIDE ? L('Adversários') : L('Eles')) + L(': todos os outros jogadores que algum gravador viu na luta, de qualquer guilda.');
    return '<div class="team ' + cls + '"><span class="team-label"><i class="side-dot"></i>' + label + ' · ' + plural(list.length, L('jogador'), L('jogadores')) + tip(sideTip) + '</span>'
      + '<div class="team-name">' + (shown.length ? shown.map(h).join('<i>·</i>') : '—') + (title.length > shown.length ? '<small>+' + (title.length - shown.length) + '</small>' : '') + '</div>'
      + (single || !list.length ? '' : '<div class="team-guilds">' + groups + '</div>') + '</div>';
  }
  // the short name of a side: its alliances (else its biggest guild), for the folded bar
  function sideName(list) {
    const alliances = alliancesOf(list);
    const named = fought(alliances).map((a) => a.alliance);
    const names = named.length ? named : (alliances[0] ? [alliances[0].guilds[0][0]] : ['—']);
    return h(names.slice(0, 2).join(' · ')) + (names.length > 2 ? ' +' + (names.length - 2) : '');
  }
  function matchupView(battle, range, players) {
    const ours = players.filter((p) => p.friendly), theirs = players.filter((p) => !p.friendly);
    const { kills, deaths, verdict } = score(battle, range, players);
    return team(ours, h(US), 'team-ours')
      + '<div class="fh-score tone-' + verdict[1] + '"><b>' + kills + '<i>×</i>' + deaths + '</b><span>' + verdict[0] + tip(L('Abates: inimigos que morreram (não só derrubados) pelas mãos do nosso lado. Mortes: aliados que morreram. Só o que os gravadores viram; com um trecho escolhido no gráfico, só o trecho. A troca compara os dois.')) + '</span></div>'
      + team(theirs, THEM, 'team-theirs');
  }
  // the header folded into the slim bar: who, the score, how it went
  function miniView(battle, range, players) {
    const ours = players.filter((p) => p.friendly), theirs = players.filter((p) => !p.friendly);
    const { kills, deaths, verdict } = score(battle, range, players);
    return '<span class="fm-side fm-ours"><i class="side-dot"></i><b>' + sideName(ours) + '</b><small>' + ours.length + '</small></span>'
      + '<span class="fm-score tone-' + verdict[1] + '">' + kills + '<i>×</i>' + deaths + '</span>'
      + '<span class="fm-side fm-theirs"><b>' + sideName(theirs) + '</b><small>' + theirs.length + '</small><i class="side-dot"></i></span>'
      + '<span class="fm-verdict tone-' + verdict[1] + '">' + verdict[0] + '</span>'
      + (battle.style ? '<span class="fm-mode">· ' + MODE_LABEL[modeOf(battle)].toLowerCase() + '</span>' : '');
  }

  // --- fight styles (analysis/styles.ts): with a count (each drop judged), without one (brawl: pressure,
  // focus, presence) or mixed (each group by its own reading). The report keeps both readings: the page
  // opens on the detected style and the reader switches or regroups here, kept in this browser and in the
  // link. Nothing is analyzed again.
  const MODE_LABEL = { count: L('Com contagem'), brawl: L('Sem contagem'), mixed: L('Misto') };
  const MODE_PARAM = { count: 'contagem', brawl: 'brawl', mixed: 'misto' };
  const PARAM_MODE = { contagem: 'count', brawl: 'brawl', misto: 'mixed' };
  const STYLE_LABEL = { count: L('Com contagem'), brawl: 'Brawl', heal: L('Cura'), support: L('Suporte') };
  const ARMOR_LABEL = { cloth: L('pano'), leather: L('couro'), plate: L('placa'), other: '?' };
  // --- the site's friendly addresses: each tab and each player's fight has its own path under the
  // battle's (…/jogadores, …/eventos, …/jogadores/Nome), kept in the address bar so whatever is on
  // screen can be shared. Elsewhere (the CLI's file, a session's report) the tab stays in the #hash.
  const shareBase = document.documentElement.dataset.shareBase || '';
  const TAB_SLUG = { overview: '', brawl: 'brawl', phases: 'drops', players: 'jogadores', comps: 'comps', events: 'eventos', config: 'configuracao' };
  let tabPath = '';
  function setAddress(path) {
    if (!shareBase) return;
    // the site's own hand-over (aba, jogador) leaves the address; the view's settings (modo, cfg) stay
    const q = new URLSearchParams(location.search);
    q.delete('aba');
    q.delete('jogador');
    const rest = q.toString();
    // the page's own state (the player's page open) stays with the address
    try { history.replaceState(history.state, '', shareBase + path + (rest ? '?' + rest : '')); } catch {}
  }
  const playerPath = (name) => '/jogadores/' + encodeURIComponent(name);
  const linkParams = new URLSearchParams(location.search);
  const settings = new Map();
  let keepSetup = false;
  const settingsKey = (battle) => 'ar-estilo:' + battle.key + ':' + battle.startT;
  function settingsOf(battle) {
    let s = settings.get(battle.id);
    if (!s) {
      s = { mode: null, players: {} };
      // only known modes and, per player, a known style and a short group name (from the link or this
      // browser: anything else is dropped)
      const cleanPlayers = (raw) => {
        const out = {};
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
        for (const name of Object.keys(raw)) {
          const v = raw[name];
          if (!v || typeof v !== 'object' || name === '__proto__') continue;
          const o = {};
          if (v.style === 'count' || v.style === 'brawl') o.style = v.style;
          if (typeof v.group === 'string' && v.group.trim()) o.group = v.group.trim().slice(0, 40);
          if (o.style || o.group) out[name] = o;
        }
        return out;
      };
      try {
        const stored = JSON.parse(localStorage.getItem(settingsKey(battle)) || '{}') || {};
        if (MODE_LABEL[stored.mode]) s.mode = stored.mode;
        if (stored.checked === true) s.checked = true;
        s.players = cleanPlayers(stored.players);
      } catch {}
      // a shared link wins over what this browser had
      const fromLink = linkParams.get('cfg' + battle.id);
      if (fromLink) { try { s.players = cleanPlayers(JSON.parse(fromLink)); } catch {} }
      const m = PARAM_MODE[linkParams.get('modo') || ''];
      if (m) s.mode = m;
      settings.set(battle.id, s);
    }
    return s;
  }
  function saveSettings(battle) {
    try { localStorage.setItem(settingsKey(battle), JSON.stringify(settingsOf(battle))); } catch {}
  }
  const modeOf = (battle) => (battle.style ? settingsOf(battle).mode || battle.style.detected : 'count');
  const baseStyle = (battle, name) => { const st = battle.style && battle.style.players[name]; return st ? st.style : 'count'; };
  const fixedRole = (battle, name) => { const b = baseStyle(battle, name); return b === 'heal' || b === 'support'; };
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
  const BRAWL_TIPS = {
    pressure: L('Janela a janela de luta: o dano do grupo nos inimigos contra a cura que esses mesmos inimigos receberam (o que os curadores deles devolveram do dano do grupo). Só conta o que caiu dentro das janelas de luta (os dois lados trocando dano), por isso o total pode ser menor que o do topo da página. Abaixo de 1×, a cura apagou o dano. "Cura vista": inimigos fora da visão dos gravadores curam sem aparecer, então a cura real é maior.'),
    focus: L('Em cada trecho de 5 s com 3k+ de dano do grupo: em quantos inimigos o dano se dividiu e quanto foi no alvo mais batido. Num brawl, mata quem empilha dano num alvo mais rápido do que a cura chega; dano espalhado por muitos alvos é curado de volta. Golpes pequenos (menos de 300 num trecho, num alvo) ficam de fora.'),
    armor: L('Onde foi o dano do grupo, pela armadura do peito do alvo. Pano (os curadores e os magos) cai rápido; placa (os tanques) aguenta e é curada com folga.'),
    targets: L('Os inimigos que mais levaram dano do grupo, a cura que receberam do lado deles no mesmo período (só a vida que faltava) e se caíram.'),
    healers: L('Os curadores deles (pela arma): quanto curaram e quanto dano levaram do grupo. Pressionar quem cura é o que abre espaço para os abates.'),
    near: L('Inimigos que o grupo levou abaixo de 30% de vida e que voltaram (curados acima de 60%) ou morreram. Os curados de volta são onde faltou só mais dano no mesmo alvo.'),
    presence: L('Por jogador do grupo: dos trechos de luta em que ele estava vivo e à vista, em quantos bateu em alguém; o dano por minuto desses trechos; em quantos alvos se espalhou e quanto do dano foi em pano.'),
  };
  const CC_LABEL = { stun: 'Stun', silence: L('Silêncio'), root: 'Root', knockback: L('Empurrão'), pull: L('Puxão'), forcedmovement: L('Deslocamento') };
  const CC_TIP = {
    stun: L('Atordoado: não anda nem usa skill.'),
    silence: L('Silenciado: não usa skill (anda e bate normal). Num brawl, silêncio nos curadores deles corta a cura.'),
    root: L('Preso no lugar: usa skill, mas não anda.'),
    knockback: L('Empurrado para longe: tira o alvo da luta e do alcance dos aliados.'),
    pull: L('Puxado para perto: tira o alvo do grupo dele e o traz para o nosso.'),
    forcedmovement: L('Deslocado à força (outros movimentos forçados).'),
  };
  // the group's control and survival over the stretch: CC both ways by kind, defensives, purges, potions
  // --- hover cards: a title, what it counts, then who did it (weapon icon, guild, how much, their share)
  const peopleOf = new Map();
  function personOf(battle, name) {
    let m = peopleOf.get(battle.id);
    if (!m) { m = new Map(battle.players.map((p) => [p.name, p])); peopleOf.set(battle.id, m); }
    return m.get(name);
  }
  const personIcon = (battle, name, size) => {
    const p = personOf(battle, name);
    return p && p.weaponId ? img('item', p.weaponId, size) : '<i class="tc-noicon" style="width:' + size + 'px;height:' + size + 'px"></i>';
  };
  // who hit an enemy: a big fight puts 30+ names on one line; the first few, the rest on hover
  const CHIPS_SHOWN = 8;
  const chipsOf = (battle, names) => names.slice(0, CHIPS_SHOWN).map((x) => '<span class="who-chip" title="' + h(x) + '">' + personIcon(battle, x, 18) + h(x) + '</span>').join('')
    + (names.length > CHIPS_SHOWN ? '<span class="who-chip more" title="' + h(names.slice(CHIPS_SHOWN).join(', ')) + '">+' + (names.length - CHIPS_SHOWN) + '</span>' : '');
  /** One side of a card: its players, most first. side: 'ours' | 'theirs' | 'neutral'. */
  function cardList(battle, title, side, map, fmt, max) {
    const list = [...map].filter((e) => e[1] > 0).sort((a, b) => b[1] - a[1]);
    const total = list.reduce((n, e) => n + e[1], 0);
    const shown = max || 10;
    const rows = list.slice(0, shown).map((e) => {
      const p = personOf(battle, e[0]);
      const share = total ? e[1] / total : 0;
      return '<div class="tc-row"><span class="tc-who">' + personIcon(battle, e[0], 22) + '<span><b>' + h(e[0]) + '</b>' + (p ? '<small>' + h(p.weapon || p.guild || '') + '</small>' : '') + '</span></span>'
        + '<span class="tc-val">' + fmt(e[1]) + '</span>'
        + '<span class="tc-share"><i class="tc-bar tc-' + side + '" style="--w:' + Math.round(share * 100) + '%"></i><small>' + Math.round(share * 100) + '%</small></span></div>';
    }).join('');
    return '<div class="tc-sec"><div class="tc-sec-head"><span class="tc-dot tc-' + side + '"></span>' + h(title)
      + (list.length ? '<span class="tc-total">' + fmt(total) + ' · ' + plural(list.length, L('jogador'), L('jogadores')) + '</span>' : '') + '</div>'
      + (rows || ('<p class="tc-empty">' + L('ninguém') + '</p>')) + (list.length > shown ? '<p class="tc-more">' + L(list.length - shown === 1 ? '+{n} outro' : '+{n} outros', { n: list.length - shown }) + '</p>' : '') + '</div>';
  }
  const richCard = (title, desc, body, sub) => '<div class="tc"><div class="tc-head"><b>' + h(title) + '</b>' + (sub ? '<span>' + sub + '</span>' : '') + '</div>'
    + (desc ? '<p class="tc-desc">' + h(desc) + '</p>' : '') + body + '</div>';
  // the only way to open a card: a small "who did it" button next to what it explains
  const ICON_PEOPLE = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>';
  const cardBtn = (html, label) => '<button type="button" class="card-btn" aria-label="' + h(label || L('Ver quem fez')) + '" data-tip-html="' + h(html) + '">' + ICON_PEOPLE + '</button>';
  /** A player in a table cell: weapon icon, name, and a line under it. */
  const personCell = (battle, name, line) => '<span class="who">' + personIcon(battle, name, 20) + '<span><b>' + h(name) + '</b>' + (line ? '<span class="sub">' + line + '</span>' : '') + '</span></span>';
  const ARMOR_DOT = (k) => '<span class="armor-tag"><i class="armor-' + (k || 'other') + '"></i>' + ARMOR_LABEL[k || 'other'] + '</span>';

  function controlOf(battle, range, members, allyIdx) {
    const B = battle.style.brawl, sl = B.sliceSeconds, S = battle.series;
    const inR = (slice) => inRange(range, slice * sl, slice * sl + sl);
    const foe = (i) => (B.foes || [])[i] || '?';
    const add = (m, name, v) => m.set(name, (m.get(name) || 0) + v);
    const pair = () => ({ ours: new Map(), theirs: new Map() });
    // CC per kind: who of ours put it on them, who of theirs put it on us, who of ours sat under it
    const cc = new Map();
    const ccOf = (k) => { let v = cc.get(k); if (!v) { v = { ours: new Map(), theirs: new Map(), onUs: new Map() }; cc.set(k, v); } return v; };
    for (const r of B.ccDealt || []) if (allyIdx.has(r[1]) && inR(r[0])) add(ccOf(r[2]).ours, allyIdx.get(r[1]), r[3]);
    for (const r of B.ccTaken || []) if (allyIdx.has(r[1]) && inR(r[0])) add(ccOf(r[2]).onUs, allyIdx.get(r[1]), r[3]);
    for (const r of B.ccByFoe || []) if (inR(r[0])) add(ccOf(r[2]).theirs, foe(r[1]), r[3]);
    const defensives = pair(), purges = pair(), cleanses = pair(), potions = pair(), pierce = pair();
    for (const r of B.defensives || []) {
      if (!inR(r[0])) continue;
      if (r[1] === 0) { if (allyIdx.has(r[2])) add(defensives.ours, allyIdx.get(r[2]), r[3]); }
      else add(defensives.theirs, foe(r[2]), r[3]);
    }
    // the effective ones (they took something off) when the report has them, else every use
    for (const r of B.cleansDone || B.cleans || []) {
      if (!inR(r[0])) continue;
      const target = r[3] === 0 ? purges : cleanses;
      if (r[1] === 0) { if (allyIdx.has(r[2])) add(target.ours, allyIdx.get(r[2]), r[4]); }
      else add(target.theirs, foe(r[2]), r[4]);
    }
    // a report from before the per-player purges and cleanses: the side totals, without names
    if (!B.cleans && S && S.sides) [['ours', L('nosso lado')], ['theirs', L('lado deles')]].forEach((x) => {
      for (const row of S.sides[x[0]] || []) if (inR(row[0])) { add(purges[x[0]], x[1], row[1] || 0); add(cleanses[x[0]], x[1], row[2] || 0); }
    });
    if (S) for (const p of battle.players) {
      if (p.friendly && !members.has(p.name)) continue;
      const side = p.friendly ? 'ours' : 'theirs';
      for (const r of S.players[p.name] || []) {
        if (!inR(r[0])) continue;
        if (r[6]) add(potions[side], p.name, r[6]);
        if (r[10]) add(pierce[side], p.name, r[10]);
      }
    }
    return { cc, defensives, purges, cleanses, potions, pierce };
  }
  function controlPanel(battle, range, x, group, titled) {
    // the whole side when there are no groups: healers and supports get CC'd too (a silenced healer heals nobody)
    const B = x.B;
    const members = titled ? group : new Set(battle.players.filter((p) => p.friendly).map((p) => p.name));
    const allyIdx = new Map();
    B.allies.forEach((n, i) => { if (members.has(n)) allyIdx.set(i, n); });
    const c = controlOf(battle, range, members, allyIdx);
    const secsTxt = (v) => (v ? v.toLocaleString(LOCALE, { maximumFractionDigits: 1 }) + ' s' : '0');
    const sumOf = (m) => [...m.values()].reduce((n, v) => n + v, 0);
    const merge = (maps) => { const out = new Map(); for (const m of maps) for (const e of m) out.set(e[0], (out.get(e[0]) || 0) + e[1]); return out; };
    const us = titled ? L('o grupo') : L('nós');
    const kinds = [...c.cc.keys()].sort((a, b) => (sumOf(c.cc.get(b).ours) + sumOf(c.cc.get(b).onUs)) - (sumOf(c.cc.get(a).ours) + sumOf(c.cc.get(a).onUs)));
    const allCc = { ours: merge(kinds.map((k) => c.cc.get(k).ours)), theirs: merge(kinds.map((k) => c.cc.get(k).theirs)), onUs: merge(kinds.map((k) => c.cc.get(k).onUs)) };
    // a row: [label, what it counts, ours, theirs, which is better, format, a CC kind (indented), who of ours, who of theirs, who of ours took it]
    const ccRow = (label, desc, v, kind) => [label, desc, sumOf(v.ours), sumOf(v.onUs), 'more', secsTxt, kind, v.ours, v.theirs, v.onUs];
    const rows = [ccRow(L('CC total'), L('Segundos de controle (pela duração nominal das skills que acertaram) que ') + us + L(' pôs neles, contra o que eles puseram em ') + us + L('. Quem fica preso não bate nem cura.'), allCc, false)]
      .concat(kinds.map((k) => { const name = B.ccTypes[k]; return ccRow(CC_LABEL[name] || name, CC_TIP[name] || '', c.cc.get(k), true); }))
      .concat([
        [L('Defensivas usadas'), L('Skills de armadura e de capacete usadas (escudos, imunidades, reflexos, cleanses próprios). Mais defensivas deles = mais burst absorvido.'), sumOf(c.defensives.ours), sumOf(c.defensives.theirs), 'none', num, false, c.defensives.ours, c.defensives.theirs],
        ['Purges', L('Inimigos que perderam um buff, escudo ou velocidade: só os purges que tiraram algo (as defensivas deles desligadas na hora).'), sumOf(c.purges.ours), sumOf(c.purges.theirs), 'more', num, false, c.purges.ours, c.purges.theirs],
        ['Cleanses', L('Aliados que tiveram CC ou debuff tirado: só as limpezas que tiraram algo.'), sumOf(c.cleanses.ours), sumOf(c.cleanses.theirs), 'more', num, false, c.cleanses.ours, c.cleanses.theirs],
        [L('Poções'), L('Poções bebidas.'), sumOf(c.potions.ours), sumOf(c.potions.theirs), 'none', num, false, c.potions.ours, c.potions.theirs],
        ['Pierce', L('Acertos com skills que tiram resistência: o dano entra mais no alvo.'), sumOf(c.pierce.ours), sumOf(c.pierce.theirs), 'more', num, false, c.pierce.ours, c.pierce.theirs],
      ])
      // a kind of CC nobody used on either side is noise
      .filter((r) => !(r[6] && !r[2] && !r[3]));
    const body = rows.map((r) => {
      const sumv = Math.max(1, r[2] + r[3]);
      const win = r[4] === 'none' || r[2] === r[3] ? 'none' : (r[2] > r[3]) === (r[4] === 'more') ? 'ours' : 'theirs';
      const bars = r[2] + r[3] === 0 ? '<span class="vb vb-zero"></span>'
        : '<span class="vb vb-ours" style="--w:' + (r[2] / sumv * 100).toFixed(1) + '%"></span><span class="vb vb-theirs" style="--w:' + (r[3] / sumv * 100).toFixed(1) + '%"></span>';
      // the hover card: what it counts, then who did it on each side (and, for CC, who of ours sat under it)
      const card = cardBtn(richCard(r[0], r[1],
        cardList(battle, titled ? L('Do grupo') : h(US), 'ours', r[7], r[5])
        + cardList(battle, THEM + (r[9] && titled ? L(' (em todo o nosso lado)') : ''), 'theirs', r[8], r[5])
        + (r[9] ? cardList(battle, L('Quem ') + (titled ? L('do grupo') : L('de nós')) + L(' mais ficou preso'), 'neutral', r[9], r[5], 5) : ''),
        '<span class="tc-vs"><i class="tc-dot tc-ours"></i>' + r[5](r[2]) + ' <em>×</em> <i class="tc-dot tc-theirs"></i>' + r[5](r[3]) + '</span>'));
      return '<tr class="win-' + win + (r[6] ? ' cc-kind' : '') + '"><th scope="row"><span class="with-card">' + h(r[0]) + card + '</span></th>'
        + '<td class="num v-ours">' + r[5](r[2]) + '</td><td class="vs-bar">' + bars + '</td><td class="num v-theirs">' + r[5](r[3]) + '</td></tr>';
    }).join('');
    const perHead = members.size ? sumOf(allCc.onUs) / members.size : 0;
    const read = [];
    // the kinds where one side clearly controlled the other (1.5× and 10 s or more), the biggest gaps first
    const gaps = kinds.map((k) => ({ k, mine: sumOf(c.cc.get(k).ours), theirs: sumOf(c.cc.get(k).onUs) }))
      .filter((g) => Math.max(g.mine, g.theirs) >= 10 && (g.theirs > g.mine * 1.5 || g.mine > g.theirs * 1.5))
      .sort((a, b) => Math.abs(b.theirs - b.mine) - Math.abs(a.theirs - a.mine)).slice(0, 2);
    for (const g of gaps) {
      const label = (CC_LABEL[B.ccTypes[g.k]] || B.ccTypes[g.k]).toLowerCase();
      read.push(g.theirs > g.mine ? L('eles nos deram mais ') + label + ': ' + secsTxt(g.theirs) + L(' contra ') + secsTxt(g.mine) : L('demos mais ') + label + ': ' + secsTxt(g.mine) + L(' contra ') + secsTxt(g.theirs));
    }
    if (sumOf(c.defensives.theirs) > sumOf(c.defensives.ours) * 1.5 && sumOf(c.defensives.theirs) >= 5) read.push(L('eles usaram bem mais defensivas'));
    if (sumOf(c.purges.theirs) > sumOf(c.purges.ours) * 1.5 && sumOf(c.purges.theirs) >= 3) read.push(L('eles tiraram mais buffs nossos do que nós os deles'));
    return ('<div class="panel"><div class="panel-head"><h2>' + L('Controle e defesas')) + tip(L('O que mais pesa num brawl além do dano: quem prendeu quem (CC por tipo, em segundos nominais), quem se defendeu (armadura e capacete, cleanses, poções) e quem desligou as defesas do outro (purges). "') + (titled ? L('Nós') : US) + L('" é ') + (titled ? L('o grupo') : L('o nosso lado')) + '; "' + THEM + L('", o lado todo deles. O ícone de pessoas ao lado de cada linha mostra quem fez, dos dois lados, e quanto. Só conta o que caiu nas janelas de luta.')) + '</h2>'
      + ('<p class="hint">' + L('cada um de nós ficou em média ')) + secsTxt(perHead) + L(' sob CC deles') + (read.length ? ' · <b>' + h(read.join(' · ')) + '</b>' : '') + (L(' · o ícone de pessoas em cada linha mostra quem fez') + '</p></div>')
      + '<table class="versus-table control-table"><thead><tr><th></th><th class="num">' + (titled ? L('Nós') : h(US)) + '</th><th></th><th class="num">' + THEM + '</th></tr></thead><tbody>' + body + '</tbody></table></div>';
  }
  function brawlView(battle, range) {
    if (!battle.style) return ('<div class="panel"><p class="dim">' + L('Relatório antigo, sem a leitura de brawl. Ele é refeito sozinho em alguns minutos.') + '</p></div>');
    const mode = modeOf(battle);
    const groups = new Map();
    for (const p of battle.players) {
      if (!p.friendly || fixedRole(battle, p.name)) continue;
      if (mode === 'mixed' && lensOf(battle, p.name) !== 'brawl') continue;
      const g = mode === 'mixed' ? groupOf(battle, p) : L('Nosso lado');
      groups.set(g, (groups.get(g) || new Set()).add(p.name));
    }
    if (!groups.size) return ('<div class="panel"><p class="dim">' + L('Ninguém marcado como brawl. Diga quem jogava sem contagem na aba Configuração.') + '</p></div>');
    const lone = battle.recorderCount < 2
      ? ('<p class="hint brawl-warn">' + L('Só um gravador nesta luta: golpes em inimigos fora da tela dele não entram, então o foco e a presença de quem joga na frente ficam subestimados.') + '</p>') : '';
    return lone + [...groups].map((g) => brawlGroup(battle, range, g[0], g[1], groups.size > 1)).join('');
  }
  function brawlGroup(battle, range, name, members, titled) {
    const x = brawlOf(battle, range, members), B = x.B;
    const pctTxt = (v) => Math.round(v * 100) + '%';
    const times = (v) => v.toLocaleString(LOCALE, { maximumFractionDigits: 1 }) + '×';
    const totalHeal = x.windows.reduce((n, w) => n + w.heal, 0), totalDmg = x.windows.reduce((n, w) => n + w.dmg, 0);
    const ratio = totalHeal ? totalDmg / totalHeal : null;
    const head = titled ? '<h3 class="brawl-group">' + h(name) + ' <span class="dim">' + plural(members.size, L('jogador'), L('jogadores')) + '</span></h3>' : '';
    // a tiny window (a pick, a poke: under 5k between damage, healing and damage taken) says nothing about
    // damage against healing: it leaves the table and is mentioned under it
    const TINY = 5000;
    const small = x.windows.filter((w) => w.dmg + w.heal + w.hurt < TINY);
    const winRows = x.windows.filter((w) => w.dmg + w.heal + w.hurt >= TINY).map((w) => {
      const r = w.heal ? w.dmg / w.heal : null;
      const card = cardBtn(richCard(L('Janela ') + timeOf(battle, w.from) + '–' + timeOf(battle, w.to), L('Quem mais bateu do nosso lado e quem mais curou do lado deles nesta janela.'),
        cardList(battle, L('Nosso dano'), 'ours', w.dealers, short) + cardList(battle, L('Cura deles'), 'theirs', w.healers, short),
        r == null ? '' : '<span class="tc-vs ' + (r >= 1 ? 't-good' : 't-warn') + '">' + times(r) + '</span>'));
      return '<tr><td><span class="with-card"><span class="mono">' + h(timeOf(battle, w.from)) + '–' + h(timeOf(battle, w.to)) + ' <span class="dim">(' + lengthOf(w.to - w.from) + ')</span></span>' + card + '</span></td>'
        + (!w.dmg && !w.heal
          // we took damage and saw none of ours nor their healing: the group fought out of the recorders' view
          ? '<td class="num dim" colspan="2">' + L('nada visto: fora da visão da gravação') + '</td>'
          : '<td class="num">' + short(w.dmg) + '</td><td class="num">' + short(w.heal) + '</td>')
        + '<td class="num ' + (r == null ? (w.dmg ? 't-good' : 'dim') : r >= 1 ? 't-good' : 't-warn') + '">' + (r == null ? (w.dmg ? L('sem cura deles') : '—') : times(r)) + '</td>'
        + '<td class="num">' + short(w.hurt) + '</td></tr>';
    }).join('');
    const pressure = ('<div class="panel"><div class="panel-head"><h2>' + L('Dano × cura deles')) + tip(BRAWL_TIPS.pressure) + '</h2>'
      + (ratio != null ? '<p class="hint">' + L('nas janelas de luta: {ratio} · {dmg} de dano contra {heal} de cura vista nos alvos do grupo', { ratio: '<b class="' + (ratio >= 1 ? 't-good' : 't-warn') + '">' + times(ratio) + '</b>', dmg: short(totalDmg), heal: short(totalHeal) }) + '</p>' : '') + '</div>'
      + ('<div class="table-scroll"><table class="grid-table compact"><thead><tr><th>' + L('Janela de luta') + '</th><th class="num">' + L('Nosso dano') + '</th><th class="num">' + L('Cura nos alvos') + '</th><th class="num">' + L('Dano ÷ cura') + '</th><th class="num">' + L('Dano recebido') + '</th></tr></thead><tbody>')
      + (winRows || ('<tr><td colspan="5" class="dim">' + L('Nenhuma janela de luta com troca de verdade neste trecho.') + '</td></tr>')) + '</tbody></table></div>'
      + (small.length ? '<p class="hint brawl-small">' + plural(small.length, L('trecho pequeno'), L('trechos pequenos')) + L(' fora da tabela (') + small.map((w) => h(timeOf(battle, w.from)) + ', ' + short(w.dmg + w.heal + w.hurt)).join(' · ') + (L(' somando dano e cura): um pick ou uma troca rápida, sem luta de verdade entre os grupos.') + '</p>') : '') + '</div>';
    const armorTotal = Math.max(1, x.armor.cloth + x.armor.leather + x.armor.plate + x.armor.other);
    const armorBar = '<div class="armor-bar">' + ['cloth', 'leather', 'plate', 'other'].filter((k) => x.armor[k]).map((k) => '<span class="armor-' + k + '" style="--w:' + (x.armor[k] / armorTotal * 100).toFixed(1) + '%" title="' + ARMOR_LABEL[k] + ': ' + short(x.armor[k]) + '"></span>').join('') + '</div>'
      + '<div class="armor-legend">' + ['cloth', 'leather', 'plate'].map((k) => '<span><i class="armor-' + k + '"></i>' + ARMOR_LABEL[k] + ' <b>' + pctTxt(x.armor[k] / armorTotal) + '</b></span>').join('') + '</div>';
    const nearOf = new Map();
    for (const n of x.near) { const v = nearOf.get(n[0]) || { saved: 0, died: 0 }; n[3] ? v.died++ : v.saved++; nearOf.set(n[0], v); }
    const top = [...x.target].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([t, d]) => {
      const tg = B.targets[t] || {}, nv = nearOf.get(t);
      const card = cardBtn(richCard(tg.name || '?', L('Quem do nosso lado bateu nele, e quanto. ') + (tg.died ? L('Morreu.') : nv && nv.saved ? L('Chegou abaixo de 30% e foi curado de volta ') + plural(nv.saved, L('vez'), L('vezes')) + '.' : L('Sobreviveu.')),
        cardList(battle, L('Quem bateu'), 'ours', x.pairs.get(t) || new Map(), short), ARMOR_DOT(tg.armor) + L(' · cura recebida ') + short(x.healed.get(t) || 0)));
      return '<tr><td><span class="with-card">' + personCell(battle, tg.name || '?', h(tg.guild || '') + (tg.healer ? (' · <span class="t-good">' + L('curador') + '</span>') : '')) + card + '</span></td>'
        + '<td>' + ARMOR_DOT(tg.armor) + '</td><td class="num">' + short(d) + ' <span class="dim">' + pctTxt(d / Math.max(1, x.total)) + '</span></td>'
        + '<td class="num">' + short(x.healed.get(t) || 0) + '</td>'
        + '<td>' + (tg.died ? '<span class="t-good">' + L('morreu') + '</span>' : nv && nv.saved ? '<span class="t-warn">' + plural(nv.saved, L('quase-abate'), L('quase-abates')) + '</span>' : '<span class="dim">—</span>') + '</td></tr>';
    }).join('');
    // the group's players who hit someone (the focus is theirs)
    const hitters = x.ally && x.ally.size ? x.ally.size : members.size;
    const focus = '<div class="panel"><div class="panel-head"><h2>' + L('Foco') + tip(BRAWL_TIPS.focus) + '</h2></div>'
      + '<div class="brawl-kpis">'
      + ('<div class="kpi"><span class="kpi-label">' + L('Alvos ao mesmo tempo') + '</span><b>') + (x.focus ? x.focus.targets.toLocaleString(LOCALE, { maximumFractionDigits: 1 }) : '—') + ('</b><span class="kpi-sub">' + L('inimigos dividindo o dano, por trecho de 5 s'))
        // the number means little without the group's size: 9 targets for 56 is a focus, for 10 a spread
        + (x.focus && x.focus.targets
          ? '<br>' + (hitters / x.focus.targets < 1.5
            // about one target each: the damage is spread, the healing wins
            ? '<span class="t-warn">' + L('quase um alvo por jogador: dano espalhado') + '</span>'
            : L('1 alvo para cada {n} do grupo que bateu', { n: Math.round(hitters / x.focus.targets) }))
          : '') + '</span></div>'
      + ('<div class="kpi"><span class="kpi-label">' + L('No alvo principal') + '</span><b>') + (x.focus ? pctTxt(x.focus.top) : '—') + ('</b><span class="kpi-sub">' + L('do dano de cada trecho no inimigo mais batido') + '</span></div>')
      + ('<div class="kpi kpi-wide"><span class="kpi-label">' + L('Dano por armadura')) + tip(BRAWL_TIPS.armor) + '</span>' + armorBar + '</div></div>'
      + ('<h3 class="brawl-sub">' + L('Alvos mais batidos')) + tip(BRAWL_TIPS.targets) + '</h3>'
      + ('<div class="table-scroll"><table class="grid-table compact"><thead><tr><th>' + L('Inimigo') + '</th><th>' + L('Armadura') + '</th><th class="num">' + L('Nosso dano') + '</th><th class="num">' + L('Cura recebida') + '</th><th>' + L('Resultado') + '</th></tr></thead><tbody>')
      + (top || ('<tr><td colspan="5" class="dim">' + L('Nenhum dano do grupo neste trecho.') + '</td></tr>')) + '</tbody></table></div></div>';
    const healers = B.targets.map((tg, t) => ({ tg, t })).filter((o) => o.tg.healer).map((o) => ({ name: o.tg.name, guild: o.tg.guild, heal: x.healerHeal.get(o.tg.name) || 0, dmg: x.target.get(o.t) || 0, died: o.tg.died }))
      .sort((a, b) => b.heal - a.heal);
    // the pressure on their healers at a glance: how many fell and how much of the group's damage went into them
    const onHealers = healers.reduce((n, o) => n + o.dmg, 0), healersDied = healers.filter((o) => o.died).length;
    const healersPanel = healers.length ? ('<div class="panel"><div class="panel-head"><h2>' + L('Curadores deles')) + tip(BRAWL_TIPS.healers) + '</h2>'
      + '<p class="hint">' + L('{n} curadores à vista · {d} morreram · {p} do dano do grupo foi neles', { n: healers.length, d: '<b class="' + (healersDied ? 't-good' : '') + '">' + healersDied + '</b>', p: '<b>' + pctTxt(onHealers / Math.max(1, x.total)) + '</b>' }) + '</p></div>'
      + ('<div class="table-scroll"><table class="grid-table compact"><thead><tr><th>' + L('Curador') + '</th><th class="num">' + L('Cura vista') + '</th><th class="num">' + L('Dano do grupo nele') + '</th><th>' + L('Resultado') + '</th></tr></thead><tbody>')
      + healers.map((o) => {
        const t = B.targets.findIndex((tg) => tg.name === o.name);
        const card = cardBtn(richCard(o.name, L('Quem do nosso lado pressionou este curador. Quanto mais dano nele, menos ele cura os outros.'),
          cardList(battle, L('Quem bateu nele'), 'ours', x.pairs.get(t) || new Map(), short), L('cura vista ') + short(o.heal)));
        return '<tr><td><span class="with-card">' + personCell(battle, o.name, h(o.guild)) + card + '</span></td><td class="num">' + short(o.heal) + '</td><td class="num">' + short(o.dmg) + '</td><td>' + (o.died ? '<span class="t-good">' + L('morreu') + '</span>' : '<span class="dim">' + L('sobreviveu') + '</span>') + '</td></tr>';
      }).join('')
      + '</tbody></table></div></div>' : '';
    const died = x.near.filter((n) => n[3]).length;
    const nearRows = x.near.slice().sort((a, b) => a[1] - b[1]).slice(0, 15).map((n) => {
      const tg = B.targets[n[0]] || {};
      return '<tr><td class="mono">' + h(timeOf(battle, n[1])) + '</td><td>' + personCell(battle, tg.name || '?', ARMOR_DOT(tg.armor)) + '</td><td class="num">' + n[2] + '%</td>'
        + '<td>' + (n[3] ? '<span class="t-good">' + L('morreu') + '</span>' : ('<span class="t-warn">' + L('curado de volta') + '</span>')) + '</td>'
        + '<td><span class="who-chips">' + chipsOf(battle, n.slice(4).map((a) => B.allies[a] || '?')) + '</span></td></tr>';
    }).join('');
    const nearPanel = ('<div class="panel"><div class="panel-head"><h2>' + L('Quase-abates')) + tip(BRAWL_TIPS.near) + '</h2><p class="hint">' + plural(x.near.length, L('inimigo levado'), L('inimigos levados')) + L(' abaixo de 30% · ') + died + L(' morreram · ') + (x.near.length - died) + (L(' curados de volta') + '</p></div>')
      + (nearRows ? ('<div class="table-scroll"><table class="grid-table compact"><thead><tr><th>' + L('Quando') + '</th><th>' + L('Inimigo') + '</th><th class="num">' + L('Menor vida') + '</th><th>' + L('Resultado') + '</th><th>' + L('Quem bateu (10 s antes)') + '</th></tr></thead><tbody>') + nearRows + '</tbody></table></div>' : ('<p class="dim">' + L('Nenhum inimigo levado abaixo de 30% neste trecho.') + '</p>')) + '</div>';
    const people = battle.players.filter((p) => members.has(p.name)).map((p) => {
      const pr = presenceOf(battle, range, p.name), a = x.ally.get(p.name), bd = battle.breakdowns && battle.breakdowns[p.name];
      const away = bd ? (bd.away || []).reduce((n, s) => n + s[1] - s[0], 0) : null;
      // their hits were out of the recorders' view (breakdown.hitsUnseen): not judged here, listed last
      return { p, pr, a, away, unseen: !!(bd && bd.hitsUnseen) };
    }).sort((u, v) => (u.unseen - v.unseen) || ((v.a && v.a.damage) || 0) - ((u.a && u.a.damage) || 0));
    const presRows = people.map((o) => '<tr><td><span class="with-card">' + who(o.p, 20) + cardBtn(richCard(o.p.name, L('Onde foi o dano dele nos inimigos, e quanto em cada um.'),
        cardList(battle, L('Alvos'), 'theirs', x.byAlly.get(o.p.name) || new Map(), short, 8),
        o.a && o.a.damage ? Math.round(o.a.cloth / o.a.damage * 100) + L('% em pano · ') + plural(o.a.targets.size, L('alvo'), L('alvos')) : ''), L('Ver onde foi o dano de ') + o.p.name) + '</span></td>'
      + (o.unseen
        ? '<td class="num dim has-tip" data-v="-1" colspan="2" data-tip="' + L('Usou skills de dano, mas quase nenhum acerto dele chegou à gravação: os alvos estavam longe dela. Não dá para julgar a presença dele.') + '">' + L('acertos fora da visão') + '</td>'
        : (o.pr ? '<td class="num barcell" data-v="' + o.pr.share + '"><span class="bar b-dealt" style="--w:' + (o.pr.share * 100).toFixed(1) + '%"></span><span class="bar-val">' + pctTxt(o.pr.share) + '</span></td>' : '<td class="num dim">—</td>')
          + '<td class="num">' + (o.pr ? short(o.pr.perMin) + '/min' : '—') + '</td>')
      + '<td class="num">' + (o.a ? o.a.targets.size : '—') + '</td>'
      + '<td class="num">' + (o.a && o.a.damage ? pctTxt(o.a.cloth / o.a.damage) : '—') + '</td>'
      + '<td class="num' + (o.away != null && o.away >= 60 ? ' t-warn' : '') + '">' + (o.away == null ? '—' : Math.round(o.away) + ' s') + '</td></tr>').join('');
    const presence = ('<div class="panel"><div class="panel-head"><h2>' + L('Presença')) + tip(BRAWL_TIPS.presence) + '</h2></div>'
      + ('<div class="table-scroll"><table class="grid-table compact sticky-first"><thead><tr><th>' + L('Jogador') + '</th><th class="num has-tip" data-tip="' + L('Dos trechos de 5 s de luta em que ele estava vivo e à vista, em quantos deu dano em alguém.') + '">' + L('Batendo') + '</th><th class="num has-tip" data-tip="' + L('Dano por minuto nos trechos de luta em que estava à vista.') + '">' + L('Dano/min') + '</th><th class="num has-tip" data-tip="' + L('Inimigos diferentes em que deu dano.') + '">' + L('Alvos') + '</th><th class="num has-tip" data-tip="' + L('Parte do dano dele que foi em inimigos de pano.') + '">' + L('Em pano') + '</th><th class="num has-tip" data-tip="' + L('Tempo vivo e à vista durante a luta, mas a mais de 12 s de qualquer ação própria (a luta inteira). Amarelo: 1 min ou mais.') + '">' + L('Afastado') + '</th></tr></thead><tbody>')
      + presRows + '</tbody></table></div></div>';
    const control = B.ccTypes ? controlPanel(battle, range, x, members, titled) : '';
    return '<section class="brawl">' + head + pressure + control + focus + healersPanel + nearPanel + presence + '</section>';
  }

  // a big fight reads each weapon group as one: say so where the player's own numbers would read otherwise
  function groupWhy(battle, p, style) {
    const groups = battle.style && battle.style.groups;
    const w = (p.weapon || '').replace(/ \d\.\d$/, '');
    if (!groups || !groups[w]) return '';
    // read against the group (its own drops outweighed it): say that instead
    return ' · ' + (groups[w] === style ? L('lido pelo grupo {w}', { w: h(w) }) : L('pelos próprios drops (o grupo {w} jogou diferente)', { w: h(w) }));
  }

  // the setup of a mixed fight: who played which style, in which group (by guild, or player by player)
  function configView(battle) {
    if (!battle.style) return '';
    const s = settingsOf(battle);
    const ours = battle.players.filter((p) => p.friendly);
    const byGuild = new Map();
    for (const p of ours) byGuild.set(p.guild || L('Sem guilda'), (byGuild.get(p.guild || L('Sem guilda')) || []).concat([p]));
    const opt = (v, cur, label) => '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + label + '</option>';
    const groups = [...new Set(ours.map((p) => groupOf(battle, p)))];
    const rows = [...byGuild].sort((a, b) => b[1].length - a[1].length).map((entry) => {
      const g = entry[0], list = entry[1];
      const lenses = new Set(list.filter((p) => !fixedRole(battle, p.name)).map((p) => lensOf(battle, p.name)));
      const gs = lenses.size === 1 ? [...lenses][0] : '';
      const head = '<tr class="cfg-guild"><th scope="row">' + h(g) + ' <span class="dim">' + list.length + '</span></th>'
        + '<td>' + (lenses.size ? '<select data-cfg-guild="' + h(g) + '" aria-label="' + L('Estilo de toda a guilda {guild}', { guild: h(g) }) + '">' + (gs ? '' : opt('', '', L('Vários'))) + opt('count', gs, L('Com contagem')) + opt('brawl', gs, 'Brawl') + '</select>' : '') + '</td>'
        + '<td><input data-cfg-guild-group="' + h(g) + '" list="cfg-groups-' + battle.id + '" placeholder="' + L('Grupo de toda a guilda') + '" aria-label="' + L('Grupo de toda a guilda {guild}', { guild: h(g) }) + '"></td><td></td></tr>';
      const body = list.map((p) => {
        const st = battle.style.players[p.name], own = s.players[p.name] || {};
        return '<tr data-cfg-player="' + h(p.key) + '"><td>' + who(p, 20) + '</td>'
          + '<td>' + (fixedRole(battle, p.name) ? '<span class="dim">' + STYLE_LABEL[baseStyle(battle, p.name)] + (L(' (nas duas leituras)') + '</span>')
            : '<select data-cfg-style="' + h(p.name) + '" aria-label="' + L('Estilo de {name}', { name: h(p.name) }) + '">' + opt('count', lensOf(battle, p.name), L('Com contagem')) + opt('brawl', lensOf(battle, p.name), 'Brawl') + '</select>') + '</td>'
          + '<td><input data-cfg-group="' + h(p.name) + '" list="cfg-groups-' + battle.id + '" value="' + h(own.group || '') + '" placeholder="' + h(p.guild || L('Sem guilda')) + '" aria-label="' + L('Grupo de {name}', { name: h(p.name) }) + '"></td>'
          + '<td class="dim small">' + (st && !fixedRole(battle, p.name) ? STYLE_LABEL[st.style] + (st.synced ? ' · ' + plural(st.synced, L('drop junto'), L('drops juntos')) : '') + ' · ' + Math.round(st.inDrops * 100) + L('% do dano em drops') + groupWhy(battle, p, st.style) : '') + '</td></tr>';
      }).join('');
      return head + body;
    }).join('');
    return ('<div class="panel config-panel"><div class="panel-head"><h2>' + L('Quem jogava em cada estilo')) + tip(L('Numa luta mista, cada grupo é lido pela sua lente: quem jogava com contagem pelos drops, quem brawlava pela pressão, pelo foco e pela presença. Vem preenchido pelo que a análise deduziu; mude a guilda inteira ou jogador a jogador, e dê nome aos grupos (front A, bomb…) para ver cada um na aba Brawl. Fica salvo neste navegador; o link leva a configuração para quem você mandar.')) + '</h2>'
      + ('<div class="cfg-actions"><button type="button" class="chip-btn" data-cfg-reset>' + L('Voltar ao detectado') + '</button><button type="button" class="chip-btn" data-cfg-link>' + L('Copiar link com esta configuração') + '</button></div></div>')
      + '<datalist id="cfg-groups-' + battle.id + '">' + groups.map((g) => '<option value="' + h(g) + '">').join('') + '</datalist>'
      + ('<div class="table-scroll tall"><table class="grid-table compact config-table sticky-first"><thead><tr><th>' + L('Jogador') + '</th><th>' + L('Estilo') + '</th><th>' + L('Grupo') + '</th><th>' + L('O que a análise viu') + '</th></tr></thead><tbody>') + rows + '</tbody></table></div></div>';
  }

  // A mixed fight needs its setup checked before the numbers mean anything: the big notice at the top
  // says which guilds played which way, why the setup matters, and opens it.
  function mixedAlert(battle) {
    const s = settingsOf(battle);
    // the guilds the analysis could read on their own (enough damage seen), and the ones it could not
    // a big fight is read by weapon group (a perma group inside a brawl guild), else by guild
    const byWeapon = !!battle.style.groups;
    let read = battle.style.groups || battle.style.guilds;
    if (!read) {
      // a report from before the per-guild reading: each guild by most of its players
      const tally = {};
      for (const p of battle.players) {
        if (!p.friendly || fixedRole(battle, p.name)) continue;
        const g = p.guild || '', v = tally[g] || (tally[g] = { count: 0, brawl: 0 });
        v[baseStyle(battle, p.name) === 'count' ? 'count' : 'brawl']++;
      }
      read = {};
      for (const g of Object.keys(tally)) read[g] = tally[g].count > tally[g].brawl ? 'count' : 'brawl';
    }
    const named = (style) => Object.keys(read).filter((g) => read[g] === style).map((g) => '<b>' + h(g || L('sem guilda')) + '</b>');
    const counted = named('count'), unread = named(null);
    // a big fight's weapon groups: the brawl ones are most of the zerg, a handful named is enough
    const allBrawl = named('brawl');
    const brawled = byWeapon && allBrawl.length > 4 ? allBrawl.slice(0, 4).concat([L('mais {n} armas', { n: allBrawl.length - 4 })]) : allBrawl;
    const changed = Object.keys(s.players).length;
    if (s.checked) {
      return ('<div class="mx-slim"><span class="mx-icon" aria-hidden="true">!</span><span><b>' + L('Luta mista') + '</b>' + L(' · configuração conferida')) + (changed ? ' (' + plural(changed, L('jogador ajustado'), L('jogadores ajustados')) + ')' : '') + '</span>'
        + ('<button type="button" class="chip-btn" data-mx-open>' + L('Rever a Configuração') + '</button></div>');
    }
    return ('<div class="mx-box"><div class="mx-head"><span class="mx-icon" aria-hidden="true">!</span><div><h2>' + L('Luta mista: confira a Configuração antes de ler os números') + '</h2>')
      + ('<p>' + L('Os grupos do nosso lado jogaram de jeitos diferentes')) + (counted.length || brawled.length ? ': ' + [counted.length ? counted.join(', ') + L(' com contagem (dropando no call)') : '', brawled.length ? brawled.join(', ') + L(' sem contagem (brawl)') : ''].filter(Boolean).join('; ') : '') + L('. Cada grupo precisa ser lido pela sua lente, e é a aba Configuração que diz qual é a de cada um.')
      + (unread.length ? ' ' + unread.join(', ') + (unread.length === 1 ? L(' foi pouco vista') : L(' foram pouco vistas')) + L(' para a análise ler sozinha: confira essas com atenção.') : '') + '</p></div></div>'
      + ('<div class="mx-why"><div><b>' + L('Por que configurar') + '</b><ul>')
      + ('<li>' + L('Quem brawlava e ficar marcado como "com contagem" é cobrado pelos drops que nunca fez: aparece como "não usou" e derruba a nota dos drops.') + '</li>')
      + ('<li>' + L('Quem dropava e ficar como brawl some das tabelas de drop, e o dano dele entra no foco e na presença do brawl.') + '</li>')
      + ('<li>' + (byWeapon
        ? L('Luta grande: a análise separou por arma, pelo grupo que soltou junto (mesmo ponto, mesmo segundo). Quem jogava diferente do grupo da própria arma só fica certo se você marcar.')
        : L('A análise separa por guilda. Um bomb squad dentro de uma guilda de brawl, ou um front com gente de várias guildas, só fica certo se você marcar os jogadores e os grupos.')) + '</li>')
      + ('</ul></div><div><b>' + L('O que fazer') + '</b><ol>')
      + ('<li>' + (byWeapon ? L('Abra a Configuração e confira quem ficou com contagem e quem ficou no brawl.') : L('Abra a Configuração e confira o estilo de cada guilda.')) + '</li>')
      + ('<li>' + (byWeapon ? L('Mude, jogador a jogador, quem jogava diferente do grupo da própria arma.') : L('Mude, jogador a jogador, quem jogava diferente da própria guilda.')) + '</li>')
      + ('<li>' + L('Dê nome aos grupos (front A, bomb…): a aba Brawl mostra cada um separado.') + '</li>')
      + ('<li>' + L('Copie o link com a configuração e mande para a guilda: quem abrir vê a luta já configurada.') + '</li>')
      + '</ol></div></div>'
      + ('<div class="mx-actions"><button type="button" class="btn-cfg" data-mx-open>' + L('Abrir a Configuração') + '</button><button type="button" class="chip-btn" data-mx-done>' + L('Já conferi') + '</button>')
      + (changed ? ('<span class="dim small">' + L('você já ajustou ')) + plural(changed, L('jogador'), L('jogadores')) + '</span>' : '') + '</div></div>';
  }

  // the switch above the tabs
  function modeBar(battle) {
    const st = battle.style, mode = modeOf(battle);
    const why = (st.weak ? L('Dedução fraca (') : L('Detectado: ') + MODE_LABEL[st.detected] + ' (') + st.reasons.join('; ') + '). ';
    return ('<span class="mode-label">' + L('Estilo da luta')) + tip(why + L('Com contagem: julga cada drop nosso e cada defesa. Sem contagem: julga o brawl (dano contra a cura deles, foco, presença) e as defesas. Misto: as duas, com a aba Configuração para dizer quem jogava em cada estilo. Trocar aqui só muda o que você vê.')) + '</span>'
      + ('<div class="mode-seg" role="group" aria-label="' + L('Estilo da luta') + '">') + ['count', 'brawl', 'mixed'].map((m) => '<button type="button" class="chip-btn" data-mode="' + m + '" aria-pressed="' + (m === mode) + '">' + MODE_LABEL[m] + (m === st.detected && !st.weak ? ' <span class="mode-detected" title="' + (st.close ? L('detectado, no limite') : L('detectado')) + '">' + (st.close ? L('detectado, no limite') : L('detectado')) + '</span>' : '') + '</button>').join('') + '</div>';
  }
  function applyMode(section, switched) {
    const battle = data.battles[Number(section.dataset.battle)];
    if (!battle || !battle.style) return;
    if (switched) {
      // the fight chart marks the phases of the mode: drawn again, from the whole fight
      for (const entry of [...fixed]) if (section.contains(entry[0])) { entry[1].dispose(); fixed.delete(entry[0]); }
      ranges.delete(battle.id);
      scheduleRender();
    }
    const mode = modeOf(battle);
    section.dataset.fightMode = mode;
    const bar = section.querySelector('[data-mode-bar]');
    if (bar) { bar.hidden = false; bar.innerHTML = modeBar(battle); }
    const alert = section.querySelector('[data-mixed-alert]');
    if (alert) { alert.hidden = false; alert.innerHTML = mixedAlert(battle); }
    for (const t of section.querySelectorAll('[data-mode-tab]')) t.hidden = !t.dataset.modeTab.split(' ').includes(mode);
    const label = section.querySelector('[data-phases-label]');
    if (label) label.textContent = mode === 'brawl' ? L('Defesas') : L('Drops e defesas');
    // without a count there were no drops of ours to judge: only their engages stay
    for (const d of section.querySelectorAll('details.phase')) d.classList.toggle('mode-hidden', mode === 'brawl' && (d.dataset.kind === 'attack' || d.dataset.kind === 'counter'));
    for (const c of section.querySelectorAll('.phase-filters [data-kinds="attack counter trade"]')) {
      c.hidden = mode === 'brawl';
      if (c.hidden && c.getAttribute('aria-pressed') === 'true') {
        const all = c.parentElement.querySelector('[data-kinds=""]');
        if (all) all.click();
      }
    }
    // mixed: who brawled leaves the drop tables (they were never in the count)
    const brawlers = new Set(battle.players.filter((p) => p.friendly && lensOf(battle, p.name) === 'brawl').map((p) => p.key));
    for (const tr of section.querySelectorAll('.attack-tables tr[data-player]')) tr.classList.toggle('mode-hidden', mode === 'mixed' && brawlers.has(tr.dataset.player));
    // with a count the events open on the falls outside every phase, when there are any (the phases tell the
    // rest); without one, on all
    const evGroup = section.querySelector('.ev-filters');
    const outside = section.querySelectorAll('details.kind-single[data-ctx="out"]').length;
    if (evGroup && !evGroup.dataset.touched) filterEvents(evGroup, mode === 'count' && outside ? 'out' : '');
    const current = section.querySelector('.tab[aria-selected="true"]');
    if (current && current.hidden) showTab(document.getElementById(section.querySelector('.tab').getAttribute('aria-controls')));
    applyRange(section, ranges.get(battle.id) || null);
  }
  // the matchup's dropdowns: open one (closing the other), pick, close on a click outside or Esc
  const closeDropdowns = (except) => {
    for (const dd of document.querySelectorAll('.dd.open')) {
      if (dd === except) continue;
      dd.classList.remove('open');
      dd.querySelector('.dd-btn').setAttribute('aria-expanded', 'false');
      dd.querySelector('.dd-menu').hidden = true;
    }
  };
  document.addEventListener('click', (e) => {
    const t = e.target.closest ? e.target : null;
    const toggle = t && t.closest('.dd-btn');
    if (toggle) {
      const dd = toggle.closest('.dd');
      closeDropdowns(dd);
      const open = !dd.classList.contains('open');
      dd.classList.toggle('open', open);
      toggle.setAttribute('aria-expanded', String(open));
      dd.querySelector('.dd-menu').hidden = !open;
      if (open) (dd.querySelector('.dd-item[aria-selected="true"]') || dd.querySelector('.dd-item')).focus();
      return;
    }
    const choice = t && t.closest('.dd-item');
    if (!choice) return closeDropdowns(null);
    const at = choice.closest('section.battle');
    const battle = at && data.battles[Number(at.dataset.battle)];
    if (!battle) return;
    focusPick.set(battle.id, Object.assign({}, pickOf(battle), { [choice.dataset.pickSide]: choice.dataset.pickValue }));
    const range = ranges.get(battle.id) || null;
    for (const el of at.querySelectorAll('[data-view="versus"]')) drawView(el, battle, range, playersIn(battle, range));
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.querySelector('.dd.open')) {
      const btn = document.querySelector('.dd.open .dd-btn');
      closeDropdowns(null);
      if (btn) btn.focus();
    }
  });
  document.addEventListener('click', (e) => {
    const btn = e.target.closest && e.target.closest('[data-mode], [data-cfg-reset], [data-cfg-link], [data-mx-open], [data-mx-done]');
    const section = btn && btn.closest('section.battle');
    if (!section) return;
    const battle = data.battles[Number(section.dataset.battle)];
    if (!battle || !battle.style) return;
    const s = settingsOf(battle);
    if (btn.hasAttribute('data-mx-open')) {
      // the setup lives in the mixed reading
      if (modeOf(battle) !== 'mixed') { s.mode = 'mixed'; saveSettings(battle); applyMode(section, true); }
      const tab = section.querySelector('.tab[aria-controls$="-config"]');
      if (tab) { showTab(document.getElementById(tab.getAttribute('aria-controls'))); tab.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
      return;
    }
    if (btn.hasAttribute('data-mx-done')) { s.checked = true; saveSettings(battle); applyMode(section); return; }
    if (btn.dataset.mode) {
      if (s.mode === btn.dataset.mode || (!s.mode && battle.style.detected === btn.dataset.mode)) return;
      s.mode = btn.dataset.mode;
      saveSettings(battle);
      return applyMode(section, true);
    }
    else if (btn.hasAttribute('data-cfg-reset')) s.players = {};
    else {
      const url = new URL(location.href);
      url.searchParams.set('modo', MODE_PARAM[modeOf(battle)]);
      url.searchParams.set('cfg' + battle.id, JSON.stringify(s.players));
      const done = () => { btn.textContent = L('Link copiado'); setTimeout(() => { btn.textContent = L('Copiar link com esta configuração'); }, 1800); };
      if (navigator.clipboard) navigator.clipboard.writeText(url.toString()).then(done, () => {});
      return;
    }
    saveSettings(battle);
    applyMode(section);
  });
  document.addEventListener('change', (e) => {
    const el = e.target;
    const section = el.closest && el.closest('section.battle');
    if (!section || !el.closest('.config-panel')) return;
    const battle = data.battles[Number(section.dataset.battle)];
    if (!battle || !battle.style) return;
    const s = settingsOf(battle);
    const set = (name, key, value) => {
      const o = Object.assign({}, s.players[name]);
      if (value) o[key] = value; else delete o[key];
      if (Object.keys(o).length) s.players[name] = o; else delete s.players[name];
    };
    const guildOf = (p) => p.guild || L('Sem guilda');
    if (el.hasAttribute('data-cfg-guild-group')) { for (const p of battle.players) if (p.friendly && guildOf(p) === el.dataset.cfgGuildGroup) set(p.name, 'group', el.value.trim()); }
    else if (el.hasAttribute('data-cfg-guild')) { if (el.value) for (const p of battle.players) if (p.friendly && guildOf(p) === el.dataset.cfgGuild && !fixedRole(battle, p.name)) set(p.name, 'style', el.value); }
    else if (el.hasAttribute('data-cfg-style')) set(el.dataset.cfgStyle, 'style', el.value);
    else if (el.hasAttribute('data-cfg-group')) set(el.dataset.cfgGroup, 'group', el.value.trim());
    else return;
    saveSettings(battle);
    // a name typed in a box: the table stays as it is (focus, scroll); the rest follows the new groups
    keepSetup = el.tagName === 'INPUT';
    applyMode(section);
    keepSetup = false;
  });

  // the report's one clock (format.ts TIME_ZONE), never the reader's own zone
  // several fights read as one (battle.parts): a moment's real time is its own fight's
  const realAt = (battle, sec) => {
    const part = battle.parts && battle.parts.reduce((found, p) => (sec >= p.offsetS ? p : found), battle.parts[0]);
    return part ? Date.parse(part.start) + (sec - part.offsetS) * 1000 : Date.parse(battle.clockStart) + sec * 1000;
  };
  const timeOf = (battle, sec) => new Date(realAt(battle, sec)).toLocaleTimeString(LOCALE, { timeZone: TZ });
  const lengthOf = (sec) => Math.floor(sec / 60) + 'm' + String(Math.round(sec % 60)).padStart(2, '0') + 's';

  // draw every view of a battle for its stretch (null = the whole fight)
  const VIEWS = { kpis: kpisView, versus: versusAll, players: playersView, comps: compsView, matchup: matchupView, mini: miniView, brawl: brawlView, config: configView };
  function drawView(el, battle, range, players) {
    if (keepSetup && el.dataset.view === 'config') return;
    el.innerHTML = VIEWS[el.dataset.view](battle, range, players, el);
    if (el.dataset.view === 'comps') applyCompFilter(el);
    delete el.dataset.dirty;
  }

  function applyRange(section, range) {
    const battle = data.battles[Number(section.dataset.battle)];
    if (!battle) return;
    ranges.set(battle.id, range);
    const players = playersIn(battle, range);
    // only the views on screen are drawn now; a hidden tab's are drawn when it opens (showTab)
    for (const el of section.querySelectorAll('[data-view]')) {
      const panel = el.closest('.tab-panel');
      if (panel && panel.hidden) el.dataset.dirty = '1';
      else drawView(el, battle, range, players);
    }
    // phases of the stretch only (a phase overlapping it counts)
    let shown = 0;
    for (const d of section.querySelectorAll('details.phase:not(.kind-single)')) {
      const out = !inRange(range, Number(d.dataset.start), Number(d.dataset.end));
      d.classList.toggle('range-hidden', out);
      if (!out && !d.classList.contains('mode-hidden')) shown++;
    }
    const counts = { phases: shown, players: players.length, events: section.querySelectorAll('details.kind-single').length };
    // a tab not fetched yet: its phases counted from the data, its events count left as sent
    if (section.querySelector('.tab-panel[data-lazy][id$="-phases"]')) {
      const brawl = section.dataset.fightMode === 'brawl';
      counts.phases = (battle.phases || []).filter((p) => inRange(range, p.startSec, p.endSec) && !(brawl && (p.kind === 'attack' || p.kind === 'counter'))).length;
    }
    if (section.querySelector('.tab-panel[data-lazy][id$="-events"]')) delete counts.events;
    for (const c of section.querySelectorAll('[data-count]')) if (counts[c.dataset.count] != null) c.textContent = counts[c.dataset.count];
    const empty = section.querySelector('[data-range-empty]');
    if (empty) empty.hidden = shown > 0;
    // the drops tab's own phases: the events tab's cards are details.phase too ("Todas" counted both)
    const phasesTab = section.querySelector('.tab-panel[id$="-phases"]') || section;
    for (const btn of section.querySelectorAll('.phase-filters .chip-btn')) {
      const kinds = btn.dataset.kinds ? btn.dataset.kinds.split(' ') : [];
      const n = [...phasesTab.querySelectorAll('details.phase:not(.range-hidden):not(.mode-hidden)')].filter((d) => !kinds.length || (kinds.includes('deaths') ? d.dataset.deaths === '1' : kinds.includes(d.dataset.kind))).length;
      const span = btn.querySelector('span');
      if (span) span.textContent = n;
    }
    const bar = section.querySelector('[data-range-bar]');
    if (bar) {
      bar.hidden = !range;
      // an older report has no per-slice numbers: only the phases follow the stretch
      if (range) bar.querySelector('[data-range-text]').innerHTML = (L('Mostrando só ') + '<b>') + timeOf(battle, range[0]) + '–' + timeOf(battle, range[1]) + ('</b>' + L(' da luta ') + '<span class="dim">(') + lengthOf(range[1] - range[0]) + ')</span> · '
        + (battle.series ? L('tudo abaixo vale para este trecho') : L('só as fases seguem o trecho (relatório antigo: números da luta inteira)'));
    }
    if (typeof applyFilter === 'function') applyFilter();
  }

  for (const btn of document.querySelectorAll('[data-range-clear]')) btn.addEventListener('click', () => {
    const section = btn.closest('.battle');
    for (const c of fixed.values()) if (section.contains(c.getDom())) c.dispatchAction({ type: 'dataZoom', start: 0, end: 100 });
    applyRange(section, null);
  });

  // Tabs: one panel at a time; the chosen one is remembered in the address (#aba).
  function showTab(panel) {
    if (!panel || !panel.hidden && panel.dataset.shown) return;
    if (panel.dataset.lazy) hydrate(panel);
    const battle = panel.closest('.battle');
    for (const t of battle.querySelectorAll('.tab')) {
      const on = t.getAttribute('aria-controls') === panel.id;
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
      const other = document.getElementById(t.getAttribute('aria-controls'));
      if (other) other.hidden = !on;
    }
    panel.dataset.shown = '1';
    const dirty = panel.querySelectorAll('[data-view][data-dirty]');
    if (dirty.length) {
      const b = data.battles[Number(battle.dataset.battle)];
      const range = ranges.get(b.id) || null;
      const players = playersIn(b, range);
      for (const el of dirty) drawView(el, b, range, players);
      if (typeof applyFilter === 'function') applyFilter();
    }
    const slug = TAB_SLUG[panel.id.replace(/^b\d+-/, '')];
    tabPath = slug ? '/' + slug : '';
    if (!shareBase) { try { history.replaceState(null, '', '#' + panel.id); } catch {} }
    else if (!pbOpen()) setAddress(tabPath);
    scheduleRender();
    setTimeout(() => resizeAll(), 30);
  }
  for (const t of document.querySelectorAll('.tab')) {
    t.addEventListener('click', () => showTab(document.getElementById(t.getAttribute('aria-controls'))));
    t.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const tabs = [...t.parentElement.querySelectorAll('.tab:not([hidden])')];
      const next = tabs[(tabs.indexOf(t) + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      next.focus();
      next.click();
    });
  }
  const initial = location.hash && document.getElementById(location.hash.slice(1));
  const initialTab = initial && document.querySelector('.tab[aria-controls="' + initial.id + '"]');
  if (initial && initial.classList.contains('tab-panel') && !(initialTab && initialTab.hidden)) showTab(initial);
  // Eventos: filter chips (all, our deaths, our kills, outside every phase) and the link to the phase
  function filterEvents(group, kind) {
    for (const b of group.querySelectorAll('[data-ev]')) b.setAttribute('aria-pressed', b.dataset.ev === kind ? 'true' : 'false');
    for (const d of group.parentElement.querySelectorAll('details.kind-single')) {
      const show = !kind || (kind === 'ours' ? d.dataset.ours === '1' : kind === 'kills' ? d.dataset.ours === '0' : d.dataset.ctx === 'out');
      d.classList.toggle('ev-hidden', !show);
    }
  }

  // the chips and cards of the drops and events tabs: bound for the page, and again for a tab fetched
  // when opened (hydrate)
  function bindPanels(root) {
    for (const group of root.querySelectorAll('.phase-filters')) {
      for (const btn of group.querySelectorAll('.chip-btn')) btn.addEventListener('click', () => {
        for (const b of group.querySelectorAll('.chip-btn')) b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
        const kinds = btn.dataset.kinds ? btn.dataset.kinds.split(' ') : [];
        for (const d of group.parentElement.querySelectorAll('details.phase')) {
          const show = !kinds.length || (kinds.includes('deaths') ? d.dataset.deaths === '1' : kinds.includes(d.dataset.kind));
          d.classList.toggle('kind-hidden', !show);
        }
      });
    }

    for (const group of root.querySelectorAll('.ev-filters')) {
      for (const btn of group.querySelectorAll('[data-ev]')) btn.addEventListener('click', () => {
        group.dataset.touched = '1';
        filterEvents(group, btn.dataset.ev);
      });
    }
    // Charts inside collapsed phases are drawn when opened.
    for (const d of root.querySelectorAll('details.phase, details.enemy-attack')) d.addEventListener('toggle', () => { if (d.open) scheduleRender(); });
  }
  bindPanels(document);

  // --- the site sends the two heaviest tabs (drops and defenses, events: half of a big fight's page)
  // empty, with data-lazy: fetched once when opened (or when a search, a link or the chart needs them),
  // then bound and brought to the page's state (reading mode, stretch, search)
  const lazyLoads = new Map();
  function hydrate(panel) {
    if (!panel || !panel.dataset.lazy) return Promise.resolve();
    let load = lazyLoads.get(panel);
    if (!load) {
      load = fetch(panel.dataset.lazy)
        .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
        .then((html) => {
          panel.innerHTML = html;
          delete panel.dataset.lazy;
          // the phases' details (their charts' data) come with the drops tab: into the phases the page has
          const details = panel.querySelector('script[data-phase-data]');
          if (details) {
            for (const [id, x] of Object.entries(JSON.parse(details.textContent))) {
              const p = phases.get(id);
              if (!p) continue;
              turnPhase(x);
              if (p.attack && x.attack) Object.assign(p.attack, x.attack);
              if (p.defense && x.defense) Object.assign(p.defense, x.defense);
            }
            details.remove();
          }
          bindPanels(panel);
          const section = panel.closest('section.battle[data-battle]');
          const b = section && data.battles[Number(section.dataset.battle)];
          if (b && b.style) applyMode(section); else if (section) applyRange(section, ranges.get(b && b.id) || null);
          scheduleRender();
        })
        .catch((error) => {
          console.error('aba sob demanda', error);
          lazyLoads.delete(panel);
          panel.innerHTML = ('<p class="dim">' + L('Não foi possível carregar esta aba. ') + '<button type="button" class="chip-btn" data-lazy-retry>' + L('Tentar de novo') + '</button></p>');
        });
      lazyLoads.set(panel, load);
    }
    return load;
  }
  const lazyLeft = () => document.querySelector('.tab-panel[data-lazy]');
  const hydrateAll = () => Promise.all([...document.querySelectorAll('.tab-panel[data-lazy]')].map(hydrate));
  document.addEventListener('click', (e) => {
    const retry = e.target.closest && e.target.closest('[data-lazy-retry]');
    if (retry) hydrate(retry.closest('.tab-panel'));
  });
  document.addEventListener('click', (e) => {
    const link = e.target.closest && e.target.closest('[data-open-phase]');
    if (!link) return;
    e.preventDefault();
    e.stopPropagation();
    openPhase(link.dataset.openPhase);
  }, true);

  const resizeAll = () => { charts.forEach((c) => c.resize()); fixed.forEach((c) => c.resize()); };
  // once the window settles, and only when its width changed: a phone's address bar changes the
  // height on every scroll, and turning the phone redrew every chart several times in a row
  let resizeTimer = 0, lastWidth = innerWidth;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (innerWidth === lastWidth) return;
      lastWidth = innerWidth;
      resizeAll();
    }, 150);
  });
  // tooltips go to <body> (no clipping) but only the full-screen element shows: draw the charts again
  // so the ones inside it put their tooltips there (and back on the way out)
  document.addEventListener('fullscreenchange', () => setTimeout(() => render(false), 50));

  const saved = (() => { try { return localStorage.getItem('ang-theme'); } catch { return null; } })();
  if (saved) root.dataset.theme = saved;
  document.querySelector('.theme-toggle')?.addEventListener('click', () => {
    root.dataset.theme = root.dataset.theme === 'light' ? 'dark' : 'light';
    try { localStorage.setItem('ang-theme', root.dataset.theme); } catch {}
    render(true);
  });

  // PT | EN: the site's lang cookie (a year, like the site's switch), then the page again in it. A
  // frame that can't keep cookies gets the language in its address (the report routes read ?lang= first).
  document.querySelector('.lang-switch')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-lang]');
    if (!btn || btn.getAttribute('aria-pressed') === 'true') return;
    const code = btn.dataset.lang;
    let kept = false;
    try { document.cookie = 'lang=' + code + '; path=/; max-age=31536000; samesite=lax'; kept = document.cookie.indexOf('lang=' + code) >= 0; } catch {}
    btn.parentNode.dataset.pending = '';
    const url = new URL(location.href);
    if (!kept || url.searchParams.has('lang')) url.searchParams.set('lang', code);
    if (url.toString() === location.href) location.reload();
    else location.replace(url.toString());
  });

  // Every data table sorts by its header (delegated: tables are redrawn for each stretch and tab).
  // Each click cycles: sorted (numbers high first, text A→Z), reversed, then back to the original order.
  // A row spanning the whole table (a group title, an "empty" line) splits it: each group sorts on its
  // own. Cells with no value ("—") stay at the bottom either way.
  const cellNum = (cell) => {
    if (cell.dataset.v != null) return cell.dataset.v === '' ? NaN : Number(cell.dataset.v);
    const t = cell.textContent.trim().replace(/−/g, '-');
    let m = t.match(/^([+-]?)(\d+)m(\d+)s/);
    if (m) return (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]));
    m = t.match(/^([+-]?[\d.,]*\d)\s*(ms|s|k|M)?(?![a-zA-Z])/);
    if (!m) return NaN;
    // pt-BR: "1.234" is a thousand (a dot before exactly 3 digits), "12,5" and "1.23" are decimals
    const raw = /\.\d{3}(?!\d)/.test(m[1]) ? m[1].replace(/\./g, '').replace(',', '.') : m[1].replace(',', '.');
    const v = Number(raw);
    return m[2] === 'ms' ? v / 1000 : m[2] === 'k' ? v * 1e3 : m[2] === 'M' ? v * 1e6 : v;
  };
  const cellText = (cell) => {
    const t = (cell.dataset.v ?? cell.textContent).trim();
    return t === '—' || t === '-' ? '' : t;
  };
  const sortTable = (th) => {
    const table = th.closest('table');
    const col = [...th.parentElement.children].indexOf(th);
    // a column of durations ("+600ms", "−1.20s") is a number column even without the "num" class
    const durations = () => [...table.tBodies].flatMap((b) => [...b.rows]).map((r) => r.cells[col]).filter((c) => c && cellText(c))
      .every((c) => /^[+−-]?[\d.,]+\s?(ms|s)$/.test(c.textContent.trim()));
    const isNum = th.dataset.sort ? th.dataset.sort === 'num' : th.classList.contains('num') || durations();
    const first = isNum ? 'desc' : 'asc', second = isNum ? 'asc' : 'desc';
    const dir = !th.dataset.dir ? first : th.dataset.dir === first ? second : null;
    table.querySelectorAll('thead th').forEach((x) => { delete x.dataset.dir; x.removeAttribute('aria-sort'); });
    if (dir) { th.dataset.dir = dir; th.setAttribute('aria-sort', dir === 'asc' ? 'ascending' : 'descending'); }
    for (const tbody of table.tBodies) {
      const rows = [...tbody.rows];
      rows.forEach((r, i) => { if (r.dataset.o == null) r.dataset.o = String(i); });
      const key = (r) => {
        const cell = r.cells[col];
        if (!cell) return null;
        const v = isNum ? cellNum(cell) : cellText(cell);
        return isNum ? (Number.isFinite(v) ? v : null) : v || null;
      };
      const cmp = (a, b) => {
        if (!dir) return a.dataset.o - b.dataset.o;
        const va = key(a), vb = key(b);
        if (va == null || vb == null) return va == null && vb == null ? a.dataset.o - b.dataset.o : va == null ? 1 : -1;
        const c = isNum ? va - vb : va.localeCompare(vb, LOCALE, { numeric: true, sensitivity: 'base' });
        return (dir === 'asc' ? c : -c) || a.dataset.o - b.dataset.o;
      };
      // groups between full-width rows, each sorted in place
      const out = [];
      let group = [];
      const flush = () => { out.push(...group.sort(cmp)); group = []; };
      for (const r of rows.sort((a, b) => a.dataset.o - b.dataset.o)) {
        if (r.cells.length === 1 && r.cells[0].colSpan > 1) { flush(); out.push(r); } else group.push(r);
      }
      flush();
      tbody.append(...out);
    }
  };
  const sortHead = (e) => e.target.closest && e.target.closest('table.grid-table thead th');
  document.addEventListener('click', (e) => { const th = sortHead(e); if (th) sortTable(th); });
  document.addEventListener('keydown', (e) => {
    const th = sortHead(e);
    if (th && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); sortTable(th); }
  });

  const search = document.querySelector('.finder input[type=search]');
  const count = document.querySelector('.finder-count');
  function applyFilter() {
    filter.q = norm(search ? search.value : '');
    filter.typed = search ? search.value.trim() : '';
    // a search looks in every tab: the ones not fetched yet come first (each runs this again)
    if (filter.q && lazyLeft()) hydrateAll();
    const active = !!filter.q;
    for (const row of document.querySelectorAll('[data-player]')) {
      const show = nameMatches(row.dataset.player);
      row.classList.toggle('is-hidden', !show);
    }
    for (const empty of document.querySelectorAll('.filter-empty')) {
      const rows = [...empty.parentElement.querySelectorAll('tr[data-player]')];
      empty.hidden = !rows.length || rows.some((r) => !r.classList.contains('is-hidden') && !r.classList.contains('pick-hidden'));
      if (!empty.hidden && !empty.dataset.rangeEmpty) empty.innerHTML = rows.some((r) => r.classList.contains('is-hidden')) ? noMatch() : L('Nenhum jogador neste filtro.');
    }
    for (const d of document.querySelectorAll('details.phase')) {
      const names = d.dataset.players ? d.dataset.players.split('|') : [];
      const hit = !filter.q || names.some(nameMatches);
      d.classList.toggle('phase-miss', !hit);
      if (filter.q && hit) d.open = true;
    }
    if (filter.q) {
      const first = document.querySelector('details.phase:not(.phase-miss):not(.range-hidden):not(.kind-hidden)');
      const panel = first && first.closest('.tab-panel');
      if (panel && panel.hidden && !document.querySelector('.tab-panel:not([hidden]) tr[data-player]:not(.is-hidden)')) showTab(panel);
    }
    // from the data, not a table: the players' table is drawn only once its tab opens ("0 de 0" before)
    const everyone = data.battles.flatMap((b) => b.players || []);
    if (count) count.textContent = active ? everyone.filter((p) => nameMatches(p.key)).length + L(' de ') + everyone.length : '';
    scheduleRender();
  }
  // typing a name: one pass over every row once the keys stop, not one per key (big fights have thousands)
  let typing = 0;
  search?.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(applyFilter, 120); });
  search?.addEventListener('keydown', (e) => { if (e.key === 'Escape') { clearTimeout(typing); search.value = ''; applyFilter(); search.blur(); } });
  document.addEventListener('keydown', (e) => {
    if (e.key !== '/' || !search || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) return;
    e.preventDefault();
    search.focus();
  });

  // every battle's numbers, for the whole fight to start with
  for (const section of document.querySelectorAll('section.battle[data-battle]')) {
    const b = data.battles[Number(section.dataset.battle)];
    if (b && b.style) applyMode(section); else applyRange(section, null);
  }

  // --- the hover box: every [data-tip] (and every old title=, turned into one) shows its text in one
  // floating box, never cut by a scrolling table. Mouse, keyboard focus and touch all open it.
  const tipBox = document.createElement('div');
  tipBox.className = 'tipbox';
  tipBox.setAttribute('role', 'tooltip');
  tipBox.hidden = true;
  document.body.appendChild(tipBox);
  let tipFor = null;
  const tipTarget = (node) => {
    const el = node && node.closest ? node.closest('[data-tip],[data-tip-html],[data-tip-lazy],[title]') : null;
    if (el && el.hasAttribute('title')) {
      if (el.getAttribute('title')) el.dataset.tip = el.getAttribute('title');
      el.removeAttribute('title');
    }
    return el && (el.dataset.tip || el.dataset.tipHtml || (el.dataset.tipLazy && lazyTips.has(el.dataset.tipLazy))) ? el : null;
  };
  const showTip = (el) => {
    tipFor = el;
    // an open dialog sits above the page: the box goes inside it to show on top
    const host = el.closest('dialog') || document.body;
    if (tipBox.parentNode !== host) host.appendChild(tipBox);
    tipBox.scrollTop = 0;
    // a card built by this page (every name in it escaped where it was built), else plain text
    const html = el.dataset.tipHtml || (el.dataset.tipLazy ? lazyTips.get(el.dataset.tipLazy)() : '');
    if (html) { tipBox.innerHTML = html; tipBox.classList.add('rich'); }
    else { tipBox.textContent = el.dataset.tip; tipBox.classList.remove('rich'); }
    tipBox.hidden = false;
    tipBox.style.left = '0px';
    tipBox.style.top = '0px';
    // where (0, 0) landed: a transformed parent moves "fixed" boxes
    const origin = tipBox.getBoundingClientRect();
    const r = el.getBoundingClientRect(), b = origin;
    let left, top;
    if (tipBox.classList.contains('rich')) {
      // a card: past the cell holding its button (so it never covers the buttons of the rows around),
      // right of it, else left; level with the button; always on screen
      const cell = (el.closest('td, th') || el).getBoundingClientRect();
      left = cell.right + 12 + b.width <= innerWidth - 8 ? cell.right + 12 : Math.max(8, cell.left - 12 - b.width);
      top = Math.max(8, Math.min(r.top + r.height / 2 - 28, innerHeight - b.height - 8));
    } else {
      left = Math.min(Math.max(8, r.left + r.width / 2 - b.width / 2), innerWidth - b.width - 8);
      const above = r.top - b.height - 8;
      top = Math.max(8, Math.min(above >= 8 ? above : r.bottom + 8, innerHeight - b.height - 8));
    }
    tipBox.style.left = (left - origin.left) + 'px';
    tipBox.style.top = (top - origin.top) + 'px';
  };
  let hideTimer = 0;
  const hideTip = () => { clearTimeout(hideTimer); tipFor = null; tipBox.hidden = true; };
  // a card waits a moment before going: the mouse can travel into it, scroll it and read it all
  const hideSoon = () => { clearTimeout(hideTimer); hideTimer = setTimeout(hideTip, tipBox.classList.contains('rich') ? 350 : 0); };
  const onTip = (e) => {
    if (tipBox.contains(e.target)) { clearTimeout(hideTimer); return; }
    const el = tipTarget(e.target);
    if (el && el !== tipFor) { clearTimeout(hideTimer); showTip(el); }
    else if (el && el === tipFor) clearTimeout(hideTimer);
    else if (!el && tipFor) hideSoon();
  };
  document.addEventListener('mouseover', onTip);
  document.addEventListener('focusin', onTip);
  document.addEventListener('focusout', (e) => { if (!tipBox.contains(e.relatedTarget)) hideSoon(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideTip(); });
  // scrolling the page closes it; scrolling inside the card does not
  addEventListener('scroll', (e) => { if (!tipBox.contains(e.target) && e.target !== tipBox) hideTip(); }, true);

  // the battle's header folds into the slim bar once scrolled past it, and unfolds back at the top
  for (const section of document.querySelectorAll('section.battle[data-battle]')) {
    const head = section.querySelector('.fight-head');
    // the whole slim bar goes back up (not only its arrow)
    const mini = section.querySelector('.fight-mini');
    if (mini) mini.addEventListener('click', () => section.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    if (!head || !('IntersectionObserver' in window)) continue;
    new IntersectionObserver((entries) => {
      for (const e of entries) section.classList.toggle('compact', !e.isIntersecting && e.boundingClientRect.top < 0);
    }, { rootMargin: '-110px 0px 0px 0px' }).observe(head);
  }

  // a shared address: open on the tab (…/jogadores) and the player (…/jogadores/Nome) it points at, and
  // copy whatever is on screen
  if (shareBase) {
    const section = document.querySelector('section.battle[data-battle]');
    const battle = section && data.battles[Number(section.dataset.battle)];
    const wantTab = linkParams.get('aba');
    const tabId = wantTab ? Object.keys(TAB_SLUG).find((k) => TAB_SLUG[k] === wantTab) : null;
    const panelOf = (id) => section && section.querySelector('.tab-panel[id$="-' + id + '"]');
    const visible = (panel) => panel && !(section.querySelector('.tab[aria-controls="' + panel.id + '"]') || {}).hidden;
    // the Brawl and Configuração tabs live in some readings only: their link switches to one (for this
    // visit, nothing saved)
    const needs = { brawl: 'brawl', config: 'mixed' }[tabId];
    if (needs && battle && battle.style && panelOf(tabId) && !visible(panelOf(tabId))) {
      settingsOf(battle).mode = needs;
      applyMode(section, true);
    }
    if (tabId && visible(panelOf(tabId))) showTab(panelOf(tabId));
    const who = (linkParams.get('jogador') || '').toLowerCase();
    const p = who && battle ? battle.players.find((x) => x.name.toLowerCase() === who) : null;
    if (p && battle.breakdowns && battle.breakdowns[p.name]) openBreakdown(battle, p.name);
    else if (p) {
      // no fight of their own to open (an enemy): the search finds them, and moves on to the first tab
      // that has them when the players' tables do not (an enemy's kills and deaths, in Eventos)
      if (visible(panelOf('players'))) showTab(panelOf('players'));
      if (search) { search.value = p.name; applyFilter(); }
      setAddress(playerPath(p.name));
    } else setAddress(tabPath);
  }
  // another side's reading: the same spot (tab, player) of the same battle, from that side
  document.addEventListener('click', (e) => {
    const link = e.target.closest && e.target.closest('a[data-side]');
    if (!link || !SIDE || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    const url = new URL(location.href);
    url.hash = '';
    if (link.dataset.side === SIDE.sides[0].key) url.searchParams.delete('lado');
    else url.searchParams.set('lado', link.dataset.side);
    (window.top || window).location.href = url.toString();
  });
  // the question for an AI, with the document's address, for an AI the menu does not open
  document.addEventListener('click', (e) => {
    const btn = e.target.closest && e.target.closest('[data-ai-copy]');
    if (!btn) return;
    btn.dataset.label = btn.dataset.label || btn.textContent;
    const done = () => { btn.textContent = L('Pedido copiado: cole na sua IA'); setTimeout(() => { btn.textContent = btn.dataset.label; }, 2200); };
    if (navigator.clipboard) navigator.clipboard.writeText(btn.dataset.aiCopy).then(done, () => {});
  });
  document.addEventListener('click', (e) => {
    const btn = e.target.closest && e.target.closest('[data-share-copy]');
    if (!btn) return;
    // only the label changes (the header's button keeps its icon; icon only, the hint says it)
    const label = btn.querySelector('.tb-label') || btn;
    label.dataset.label = label.dataset.label || label.textContent;
    btn.dataset.title = btn.dataset.title || btn.title;
    const done = () => {
      label.textContent = L('Link copiado');
      btn.title = L('Link copiado');
      btn.classList.add('copied');
      setTimeout(() => { label.textContent = label.dataset.label; btn.title = btn.dataset.title; btn.classList.remove('copied'); }, 1800);
    };
    if (navigator.clipboard) navigator.clipboard.writeText(location.href).then(done, () => {});
  });

  // --- first visit: a guided tour of the page (on the site only, once per browser) -----------------
  // A corner card asks whether it is the reader's first time; yes walks through the page with the rest
  // darkened around each part. Either answer is kept: the card never comes back (the ? in the header
  // replays the tour).
  const TOUR_KEY = 'ang-tour';
  const tourSeen = () => { try { return localStorage.getItem(TOUR_KEY); } catch { return 'blocked'; } };
  const tourMark = (v) => { try { localStorage.setItem(TOUR_KEY, v); } catch {} };
  function tourSteps() {
    const section = document.querySelector('section.battle[data-battle]');
    if (!section) return [];
    const battle = data.battles[Number(section.dataset.battle)];
    const mode = battle && battle.style ? modeOf(battle) : 'count';
    const one = (sel) => () => section.querySelector(sel);
    const panelOf = (id) => () => document.getElementById('b' + section.dataset.battle + '-' + id);
    const tabOf = (id) => () => section.querySelector('.tab[aria-controls="b' + section.dataset.battle + '-' + id + '"]');
    const openTab = (id) => { const b = tabOf(id)(); if (b && b.getAttribute('aria-selected') !== 'true') b.click(); };
    // a tab: opened, its button lit with the top of what it shows
    const tab = (id, title, body) => ({ el: tabOf(id), with: panelOf(id), tab: true, title, body, before: () => openTab(id) });
    const st = battle && battle.style;
    const guess = !st ? '' : st.weak
      ? L('Nesta luta o relatório não teve certeza do estilo: escolha você o certo.')
      : L('Nesta luta, o palpite foi <b>{m}</b>.', { m: MODE_LABEL[st.detected] });
    const steps = [
      { el: null, title: L('Bem-vindo ao relatório da luta'),
        body: L('Aqui está tudo o que as gravações viram desta luta: dano, cura, mortes, cada drop e quem fez o quê. É bastante coisa, então vamos por partes. Leva uns 2 minutos.') },
      { el: () => document.querySelector('.ai-menu'), title: L('O jeito mais fácil: pergunte à IA'),
        body: L('Não quer ler tabela nenhuma? Clique em <b>Perguntar à IA</b>. Ele abre o ChatGPT ou o Claude com a luta inteira e um pedido pronto: quem levou a melhor e por quê, os nossos 3 erros e os 3 destaques.') + '<br><br>' + L('Depois é só conversar, como com um analista: “por que o segundo drop não matou ninguém?”, “como foi o fulano?”.') },
      { el: () => document.querySelector('.finder'), title: L('Procure um jogador'),
        body: L('Digite um nome (ou aperte <b>/</b>) e a página mostra só o que envolve esse jogador: as linhas dele nas tabelas e os drops e mortes em que ele aparece.') },
      { el: one('.matchup-band'), title: L('O resumo da luta'),
        body: L('Quem lutou contra quem, onde e quando, o placar de abates e os números que mais importam.') + '<br><br>' + L('Viu um <b>i</b> do lado de um número? Passe o mouse nele: ele explica como aquele número é contado. Vale para a página inteira.') },
      st ? { el: one('[data-mode-bar]'), title: L('Primeiro passo: confira o estilo da luta'),
        body: L('Cada estilo de luta é analisado de um jeito. O relatório tenta adivinhar qual foi e marca a opção com <b>detectado</b>.') + ' ' + guess
          + '<ul><li>' + L('<b>Com contagem</b>: o caller conta e todo mundo solta as skills grandes juntas (o drop). O relatório olha cada drop nosso: quem usou, quem não usou e por quê.') + '</li>'
          + '<li>' + L('<b>Sem contagem</b> (brawl): sem drop combinado, cada um vai batendo. O relatório olha se o nosso dano venceu a cura deles, se o grupo bateu no mesmo alvo e quem ficou sem lutar.') + '</li>'
          + '<li>' + L('<b>Misto</b>: parte do grupo jogou na contagem e parte no brawl. Aparece a aba <b>Configuração</b> para dizer quem jogou em cada estilo.') + '</li></ul>'
          + L('Se o palpite estiver errado, clique no certo. Isso só muda o que você vê: não apaga nem estraga nada.') } : null,
      { el: one('.panel.rhythm'), keep: 'bottom', title: L('O ritmo da luta também é um filtro'),
        body: L('O gráfico mostra a luta do começo ao fim: para cima, o dano que causamos; para baixo, o que levamos. Em cima ficam os drops e engages, os inimigos abatidos (●) e os aliados mortos (✕).') + '<br><br>'
          + L('<b>Arraste as pontas da barrinha embaixo do gráfico</b> para escolher só um pedaço da luta (por exemplo, só a primeira briga). <b>Tudo o que está abaixo do gráfico</b> passa a contar só esse pedaço. Para voltar, clique em <b>ver a luta inteira</b>.') },
      { el: one('.tabs'), tab: true, title: L('As abas'), before: () => openTab('overview'),
        body: L('Daqui para baixo, cada aba mostra a luta por um ângulo diferente. Vamos passar por elas.') },
      tab('overview', L('Visão geral: nós contra eles'),
        L('Os dois lados lado a lado: abates, dano, cura, CC, poções, purges e quantos tanques, suportes, curadores e DPS cada um tinha. A barra de cada linha mostra quem ficou com a maior parte.') + '<br><br>'
        + L('Tudo aqui é o que os gravadores viram: quanto mais gente gravando, mais completo.')),
      mode !== 'count' ? tab('brawl', L('Brawl: a briga sem contagem'),
        '<ul><li>' + L('<b>Dano × cura deles</b>: o nosso dano dividido pela cura deles. Acima de 1×, o dano venceu; abaixo, a cura deles apagou o nosso dano.') + '</li>'
        + '<li>' + L('<b>Foco</b>: se o grupo bateu no mesmo alvo. Dano junto num alvo mata; dano espalhado é curado de volta.') + '</li>'
        + '<li>' + L('<b>Curadores deles</b> e <b>Quase-abates</b>: quem os segurou vivos e os inimigos que quase morreram mas foram curados (faltou pouco dano).') + '</li>'
        + '<li>' + L('<b>Presença</b>: quem passou a luta batendo em alguém e quem ficou parado.') + '</li></ul>') : null,
      mode === 'brawl' ? tab('phases', L('Defesas'),
        L('Sem contagem, esta aba mostra as <b>defesas</b>: cada vez que eles caíram em cima de nós vira um cartão. Clique num cartão para abrir: quem foi pego, quem se defendeu e quem morreu.') + '<br><br>'
        + L('As cores: <span class="t-good">verde-água</span> é bom, <span class="t-warn">amarelo</span> é atenção, <span class="t-bad">vermelho</span> é erro ou morte e cinza não conta contra ninguém.'))
      : tab('phases', L('Drops e defesas'),
        L('Cada vez que um lado caiu em cima do outro vira um cartão. <b>Ataque</b>: nosso drop. <b>Defesa</b>: o drop deles em nós. <b>Contra-drop</b>: nosso drop respondendo ao deles. <b>Troca</b>: os dois ao mesmo tempo.') + '<br><br>'
        + L('Clique num cartão para abrir. No nosso drop: quem usou a skill, quem não usou e por quê (em recarga, longe, derrubado) e quantos caíram logo depois. Na defesa: quem foi pego, quem se defendeu e quem morreu.') + '<br><br>'
        + L('As cores: <span class="t-good">verde-água</span> é bom, <span class="t-warn">amarelo</span> é atenção, <span class="t-bad">vermelho</span> é erro ou morte e cinza não conta contra ninguém.')),
      tab('players', L('Jogadores'),
        L('Cada aliado e cada inimigo numa tabela: dano, cura, dano recebido, CC, abates, mortes, poções. Clique no título de uma coluna para ordenar.') + '<br><br>'
        + L('O ícone ao lado do nome abre <b>a luta daquele jogador</b>: uma linha do tempo com cada skill que ele usou e o que dá para melhorar. Cobertura em amarelo quer dizer que ele foi pouco visto: os números dele estão incompletos.')),
      tab('comps', 'Comps',
        L('As armas que cada lado levou, por guilda. Passe o mouse numa arma para ver quem usou. Bom para entender a comp deles e comparar com a nossa.')),
      tab('events', L('Eventos'),
        L('Toda morte nossa e todo inimigo que derrubamos, em ordem, com o que aconteceu nos 15 s antes: quem bateu, que CC pegou e quem tentou ajudar. Use os filtros para ver só as nossas mortes.')),
      mode === 'mixed' ? tab('config', L('Configuração'),
        L('Só aparece em luta mista. Diga quem jogou na contagem e quem jogou no brawl: cada um passa a ser analisado do jeito certo.')) : null,
      { el: () => document.querySelector('.tour-help'), title: L('Pronto!'), before: () => openTab('overview'),
        body: L('Na dúvida, passe o mouse em qualquer <b>i</b>, ou pergunte à IA. Para ver este tour de novo, clique aqui.') },
    ];
    return steps.filter((s) => s && (!s.el || (s.el() && !s.el().hidden)));
  }
  let tour = null;
  // what the sticky bars cover at the top: the header, and the battle's slim bar once scrolled past
  const tourCovered = (el) => {
    const bar = document.querySelector('.topbar');
    if (!bar || el.closest('.topbar')) return 4;
    let y = Math.max(4, bar.getBoundingClientRect().bottom);
    const mini = el.closest('.battle.compact') && el.closest('.battle').querySelector('.fight-mini');
    if (mini && !el.closest('.fight-head')) y = Math.max(y, mini.getBoundingClientRect().bottom);
    return y;
  };
  function tourPlace() {
    if (!tour) return;
    const s = tour.steps[tour.i], el = s.el ? s.el() : null;
    const vw = document.documentElement.clientWidth, vh = window.innerHeight, pad = 6;
    let r = null;
    if (el) {
      let b = el.getBoundingClientRect();
      const more = s.with && s.with();
      if (more && !more.hidden) { const c = more.getBoundingClientRect(); b = { left: Math.min(b.left, c.left), top: Math.min(b.top, c.top), right: Math.max(b.right, c.right), bottom: Math.max(b.bottom, c.bottom) }; }
      const left = Math.max(b.left - pad, 4), top = Math.max(b.top - pad, tourCovered(el));
      r = { left, top, width: Math.max(0, Math.min(b.right + pad, vw - 4) - left), height: Math.max(0, Math.min(b.bottom + pad, vh - 4) - top) };
    }
    const pop = tour.pop, pw = pop.offsetWidth, ph = pop.offsetHeight, gap = 14;
    // too tall for the card to fit above or below: lit down to where the card starts
    if (r && r.top + r.height + gap + ph > vh - 8 && r.top - gap - ph < 8 && vh - 12 - ph - gap - r.top >= 140) r.height = vh - 12 - ph - gap - r.top;
    const hs = tour.hole.style;
    if (r) { hs.left = r.left + 'px'; hs.top = r.top + 'px'; hs.width = r.width + 'px'; hs.height = r.height + 'px'; }
    else { hs.left = vw / 2 + 'px'; hs.top = vh / 2 + 'px'; hs.width = '0px'; hs.height = '0px'; }
    tour.hole.classList.toggle('none', !r);
    // the dark layer with the part cut out: the outer square, then the hole the other way round
    const c = r || { left: vw / 2, top: vh / 2, width: 0, height: 0 };
    const L0 = c.left + 'px', T0 = c.top + 'px', R0 = c.left + c.width + 'px', B0 = c.top + c.height + 'px';
    tour.shade.style.clipPath = 'polygon(0 0, 0 100%, ' + L0 + ' 100%, ' + L0 + ' ' + T0 + ', ' + R0 + ' ' + T0 + ', ' + R0 + ' ' + B0 + ', ' + L0 + ' ' + B0 + ', ' + L0 + ' 100%, 100% 100%, 100% 0)';
    let x, y;
    if (!r) { x = (vw - pw) / 2; y = (vh - ph) / 2; }
    else {
      x = Math.min(Math.max(12, r.left), vw - pw - 12);
      if (r.top + r.height + gap + ph <= vh - 8) y = r.top + r.height + gap;
      else if (r.top - gap - ph >= 8) y = r.top - gap - ph;
      else { y = vh - ph - 12; x = vw - pw - 12; }
    }
    pop.style.left = Math.max(8, x) + 'px';
    pop.style.top = Math.max(8, y) + 'px';
  }
  function tourShow(i) {
    tour.i = i;
    const s = tour.steps[i], n = tour.steps.length, last = i === n - 1;
    tour.pop.innerHTML = '<div class="tour-count">' + L('{i} de {n}', { i: i + 1, n }) + '</div><h3>' + s.title + '</h3><div class="tour-body">' + s.body + '</div>'
      + '<div class="tour-actions">' + (last ? '<span></span>' : '<button type="button" class="tour-skip" data-tour="close">' + L('Sair do tour') + '</button>')
      + (i ? '<button type="button" class="chip-btn" data-tour="back">' + L('Voltar') + '</button>' : '')
      + '<button type="button" class="tour-next" data-tour="' + (last ? 'close' : 'next') + '">' + (last ? L('Concluir') : L('Próximo')) + '</button></div>';
    tour.pop.querySelector('.tour-next').focus({ preventScroll: true });
    if (s.before) s.before();
    // the part in view: a tab with the card above its button, a small part in the middle, a tall one
    // from the top (the card goes under what fits of it)
    const el = s.el ? s.el() : null;
    if (el && !el.closest('.topbar')) {
      const r = el.getBoundingClientRect(), vh = window.innerHeight, ph = tour.pop.offsetHeight, covered = tourCovered(el) + 8;
      const want = s.tab ? Math.min(vh * 0.6, Math.max(ph + 40, covered + 60))
        : r.height + ph + 40 < vh - covered ? Math.max(covered, (vh - r.height - ph) / 2)
        // too tall: its bottom kept in view when that is the part that matters, else its top
        : s.keep === 'bottom' ? vh - ph - 30 - r.height : covered;
      window.scrollTo({ top: Math.max(0, r.top + window.scrollY - want), behavior: 'instant' });
    }
    // the tab just opened may still be drawing: placed again once it has its size
    tourPlace();
    requestAnimationFrame(tourPlace);
    setTimeout(tourPlace, 150);
  }
  function tourClose() {
    if (!tour) return;
    for (const x of [tour.shade, tour.hole, tour.pop]) x.remove();
    tour.watch.disconnect();
    tour = null;
    tourMark('done');
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  function tourOpen() {
    const steps = tourSteps();
    if (!steps.length) return;
    if (tour) tourClose();
    const card = document.querySelector('.tour-invite');
    if (card) card.remove();
    const open = document.querySelector('dialog[open]');
    if (open) open.close();
    const ai = document.querySelector('.ai-menu[open]');
    if (ai) ai.open = false;
    const make = (cls) => { const x = document.createElement('div'); x.className = cls; document.body.append(x); return x; };
    // a tab fetched when opened (or a chart drawn late) changes the page under the lit part
    const watch = new ResizeObserver(() => replaceTour());
    watch.observe(document.body);
    tour = { steps, i: 0, shade: make('tour-shade'), hole: make('tour-hole'), pop: make('tour-pop'), watch };
    tour.pop.setAttribute('role', 'dialog');
    tour.pop.setAttribute('aria-modal', 'true');
    tour.pop.setAttribute('aria-label', L('Tour do relatório'));
    tourShow(0);
  }
  const tourStep = (act) => {
    if (act === 'close') tourClose();
    else tourShow(Math.max(0, Math.min(tour.steps.length - 1, tour.i + (act === 'next' ? 1 : -1))));
  };
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-tour]');
    if (b && tour) { tourStep(b.dataset.tour); return; }
    if (e.target.closest && e.target.closest('.tour-help')) tourOpen();
  });
  // while the tour is open its keys come first: arrows to walk, Esc to leave
  document.addEventListener('keydown', (e) => {
    const act = tour && { Escape: 'close', ArrowRight: 'next', ArrowLeft: 'back' }[e.key];
    if (!act) return;
    e.preventDefault();
    e.stopPropagation();
    tourStep(act);
  }, true);
  const replaceTour = () => { if (tour) requestAnimationFrame(tourPlace); };
  window.addEventListener('resize', replaceTour);
  window.addEventListener('scroll', replaceTour, { passive: true });
  // the corner card, a moment after the page opens: only on the site, never inside a frame
  // not over a player's page (opened by its link): the tour shows the battle
  if (shareBase && window.parent === window && !tourSeen() && !pbOpen() && document.querySelector('section.battle[data-battle]')) {
    setTimeout(() => {
      if (tour || tourSeen()) return;
      const card = document.createElement('div');
      card.className = 'tour-invite';
      card.setAttribute('role', 'dialog');
      card.setAttribute('aria-label', L('Primeira vez por aqui?'));
      card.innerHTML = '<button type="button" class="tour-x" data-invite="no" aria-label="' + L('Fechar') + '">×</button>'
        + '<b>' + L('Primeira vez por aqui?') + '</b>'
        + '<p>' + L('O relatório tem muitos dados. Quer um tour rápido mostrando como ler cada parte? Leva uns 2 minutos.') + '</p>'
        + '<div class="tour-actions"><button type="button" class="chip-btn" data-invite="no">' + L('Não, obrigado') + '</button><button type="button" class="tour-next" data-invite="yes">' + L('Sim, me mostre') + '</button></div>';
      document.body.append(card);
      requestAnimationFrame(() => card.classList.add('in'));
      card.addEventListener('click', (e) => {
        const b = e.target.closest('[data-invite]');
        if (!b) return;
        tourMark(b.dataset.invite === 'yes' ? 'done' : 'no');
        card.remove();
        if (b.dataset.invite === 'yes') tourOpen();
      });
    }, 1500);
  }
  render();
})();
`
