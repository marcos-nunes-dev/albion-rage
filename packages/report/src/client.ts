// The report's browser script (charts, search, filters, theme), inlined in the HTML.

export const CLIENT_JS = String.raw`
(() => {
  const data = JSON.parse(document.getElementById('report-data').textContent);
  // Embedded on the site (sandboxed iframe): tell the page our height, so there is one scroll, not two.
  if (window.parent !== window) {
    root.classList.add('embedded');
    const post = () => window.parent.postMessage({ type: 'ang-report-height', height: document.documentElement.scrollHeight }, '*');
    new ResizeObserver(post).observe(document.body);
    post();
  }
  // Tooltips are HTML: every name, label and spell comes from players/comps and is escaped.
  const spell = (id) => (id && data.spellNames && data.spellNames[id]) || id || '—';
  const h = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const phases = new Map();
  for (const b of data.battles) for (const p of b.phases) phases.set(p.id, Object.assign(p, { gear: b.gear || {} }));
  const root = document.documentElement;
  const css = (name) => getComputedStyle(root).getPropertyValue(name).trim();
  const STATUS = { ok: 'No tempo', late: 'Atrasado', early: 'Fora de ordem', missed: 'Usou e errou', notUsed: 'Não usou', cooldown: 'Em recarga', maybeCooldown: 'Talvez em recarga', down: 'Derrubado', uncovered: 'Sem cobertura', anchor: 'Âncora' };
  const MUTED = new Set(['uncovered', 'down', 'cooldown', 'maybeCooldown']);
  const BAD = new Set(['late', 'missed', 'notUsed']);
  const fmtMs = (ms) => (ms > 0 ? '+' : ms < 0 ? '−' : '') + (Math.abs(ms) >= 1000 ? (Math.abs(ms) / 1000).toFixed(2) + 's' : Math.round(Math.abs(ms)) + 'ms');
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

  // Search + "only problems" filter, shared by tables and charts.
  const norm = (v) => String(v || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
  const filter = { q: '', problems: false };
  const nameMatches = (key) => !filter.q || key.includes(filter.q);
  const keep = (r) => r.status === 'anchor' || (nameMatches(r.key) && (!filter.problems || r.severity > 0));
  const NO_MATCH = 'Nenhum jogador neste filtro.';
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
      tooltip: { appendTo: 'body', backgroundColor: t.surface, borderColor: t.line, textStyle: { color: t.text, fontFamily: t.font, fontSize: 12 }, extraCssText: 'box-shadow:none;border-radius:6px;z-index:1000;max-width:min(360px,90vw);white-space:normal' },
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
    const ROW = { attack: 0, counter: 0, trade: 0, defense: 1 };
    const phaseAt = (sec) => battle.phases.find((p) => sec >= p.startSec - 3 && sec <= p.endSec + 8);
    const phaseTip = (p) => '<b>' + h(p.label) + ' ' + p.index + '</b> · ' + h(p.clock) + '<br>' + p.facts.map(h).join('<br>') + '<br><span style="opacity:.7">clique para abrir o detalhe</span>';
    const fallTip = (f) => {
      const p = phaseAt(f.sec);
      const what = f.ours ? (f.type === 'death' ? 'morreu' : 'derrubado') : f.type === 'death' ? 'abatido' : 'derrubado';
      return card(battle.gear || {}, f.victim, null, [
        '<span style="color:' + (f.ours ? t.bad : t.good) + '">' + what + '</span> às ' + h(f.clock) + (f.by ? ' · por <b>' + h(f.by) + '</b>' + (f.byGuild ? ' (' + h(f.byGuild) + ')' : '') : ''),
        p ? 'em ' + h(p.label) + ' ' + p.index + ' (' + h(p.clock) + ')' : '<span style="color:' + t.warn + '">fora de qualquer drop</span>',
      ], f.victimGuild);
    };
    const deaths = battle.falls.filter((f) => f.ours);
    const kills = battle.falls.filter((f) => !f.ours);
    const bar = (values, sign, color, name) => ({
      name, type: 'bar', xAxisIndex: 2, yAxisIndex: 2, barGap: '-100%', barMaxWidth: 14, itemStyle: { color, borderRadius: sign > 0 ? [2, 2, 0, 0] : [0, 0, 2, 2] },
      data: values.map((v, i) => ({ value: [i * step + step / 2, sign * v], tip: '<b>' + clockOf(i * step) + '–' + clockOf((i + 1) * step) + '</b><br>dano causado ' + battle.timeline.dealt[i].toLocaleString('pt-BR') + '<br>dano recebido ' + battle.timeline.taken[i].toLocaleString('pt-BR') })),
    });
    const LEFT = 84, RIGHT = 18;
    const grids = [{ top: 30, height: 52 }, { top: 98, height: 52 }, { top: 170, bottom: 56 }].map((g) => Object.assign({ left: LEFT, right: RIGHT }, g));
    const xAxis = grids.map((_, i) => axis(t, { type: 'value', gridIndex: i, min: 0, max: end, splitLine: { show: true, lineStyle: { color: t.grid } },
      axisLabel: { show: i === 2, color: t.text3, fontSize: 11, formatter: clockOf, showMaxLabel: false, hideOverlap: true }, axisLine: { show: i === 2, lineStyle: { color: t.line } } }));
    const lane = (i, names) => axis(t, { type: 'category', gridIndex: i, data: names, inverse: true, axisLine: { show: false }, splitLine: { show: true, lineStyle: { color: t.grid } },
      axisLabel: { color: t.text2, fontSize: 11, fontFamily: t.font } });
    const option = Object.assign(base(t), {
      grid: grids,
      tooltip: Object.assign(base(t).tooltip, { trigger: 'item', formatter: (p) => p.data && p.data.tip }),
      legend: { top: 0, right: 0, itemWidth: 12, itemHeight: 10, data: ['Dano causado', 'Dano recebido'], textStyle: { color: t.text2, fontFamily: t.font, fontSize: 11 } },
      toolbox: { left: 0, top: 0, itemSize: 13, iconStyle: { borderColor: t.text3 }, feature: { restore: { title: 'Resetar zoom' } } },
      dataZoom: [
        { type: 'inside', xAxisIndex: [0, 1, 2], filterMode: 'none', zoomOnMouseWheel: true, moveOnMouseMove: true, moveOnMouseWheel: false },
        { type: 'slider', xAxisIndex: [0, 1, 2], filterMode: 'none', height: 14, bottom: 8, left: LEFT, right: RIGHT, showDetail: false, borderColor: 'transparent', backgroundColor: 'transparent',
          fillerColor: 'rgba(128,140,160,0.14)', handleSize: '90%', handleStyle: { color: t.text3, borderColor: 'transparent' }, moveHandleSize: 0,
          dataBackground: { lineStyle: { color: t.line, width: 1 }, areaStyle: { color: t.grid, opacity: 0.6 } },
          selectedDataBackground: { lineStyle: { color: t.text3, width: 1 }, areaStyle: { color: t.line, opacity: 0.6 } } },
      ],
      xAxis,
      yAxis: [
        lane(0, ['Ataques', 'Defesas']),
        lane(1, ['Abates', 'Mortes']),
        axis(t, { type: 'value', gridIndex: 2, axisLabel: { color: t.text3, fontSize: 11, formatter: (v) => { const a = Math.abs(v); return a >= 1000 ? (a / 1000).toFixed(0) + 'k' : a; } } }),
      ],
      series: [
        // phases: a bar over their duration (at least a few pixels), colored by how they went
        { type: 'custom', xAxisIndex: 0, yAxisIndex: 0, z: 3, encode: { x: [0, 1], y: 2 },
          renderItem: (params, api) => {
            const a = api.coord([api.value(0), api.value(2)]), b = api.coord([api.value(1), api.value(2)]);
            const hgt = api.size([0, 1])[1] * 0.56;
            return { type: 'rect', shape: { x: a[0], y: a[1] - hgt / 2, width: Math.max(b[0] - a[0], 7), height: hgt, r: 3 }, style: api.style() };
          },
          data: battle.phases.map((p) => ({ value: [p.startSec, p.endSec, ROW[p.kind] ?? 0], id: p.id, tip: phaseTip(p),
            itemStyle: { color: TONE[p.tone] || t.text3, opacity: 0.9 } })) },
        { type: 'scatter', xAxisIndex: 0, yAxisIndex: 0, symbolSize: 0, silent: true, z: 4,
          data: battle.phases.filter((p) => p.short).map((p) => ({ value: [p.startSec, ROW[p.kind] ?? 0],
            label: { show: true, formatter: p.short, position: 'top', distance: 2, color: t.text2, fontSize: 10, fontWeight: 600 } })) },
        // our kills and our dead, one mark each; a ring around a death outside every phase
        { name: 'Abates', type: 'scatter', xAxisIndex: 1, yAxisIndex: 1, z: 4, symbolSize: 9,
          data: kills.map((f) => ({ value: [f.sec, 0], tip: fallTip(f), sec: f.sec, itemStyle: { color: f.type === 'death' ? t.good : 'transparent', borderColor: t.good, borderWidth: 1.5 } })) },
        { type: 'scatter', xAxisIndex: 1, yAxisIndex: 1, z: 3, symbolSize: 20, silent: true,
          data: deaths.filter((f) => f.type === 'death' && !phaseAt(f.sec)).map((f) => ({ value: [f.sec, 1], itemStyle: { color: 'transparent', borderColor: t.warn, borderWidth: 2 } })) },
        { name: 'Mortes', type: 'scatter', xAxisIndex: 1, yAxisIndex: 1, z: 4, symbol: CROSS,
          data: deaths.map((f) => ({ value: [f.sec, 1], tip: fallTip(f), sec: f.sec, symbolSize: f.type === 'death' ? 12 : 9, itemStyle: { color: f.type === 'death' ? t.bad : t.warn } })) },
        // damage per bucket: dealt up, taken down; the phases as faint bands behind
        Object.assign(bar(battle.timeline.dealt, 1, t.dealt, 'Dano causado'), {
          markArea: { silent: true, data: battle.phases.map((p) => [{ xAxis: p.startSec, itemStyle: { color: p.kind === 'defense' ? 'rgba(236,131,90,0.10)' : 'rgba(224,184,90,0.10)' } }, { xAxis: Math.max(p.endSec, p.startSec + step) }]) } }),
        bar(battle.timeline.taken, -1, t.taken, 'Dano recebido'),
      ],
    });
    // a click on a phase (or a kill/death inside one) opens that phase's detail
    option.onClick = (params) => {
      const d = params.data || {};
      const id = d.id || (d.sec != null ? (phaseAt(d.sec) || {}).id : null);
      if (id) openPhase(id);
    };
    return option;
  }

  function openPhase(id) {
    const d = document.getElementById(id);
    if (!d) return;
    showTab(d.closest('.tab-panel'));
    d.classList.remove('kind-hidden');
    d.open = true;
    d.scrollIntoView({ behavior: 'smooth', block: 'start' });
    d.classList.remove('flash');
    void d.offsetWidth;
    d.classList.add('flash');
  }

  // Lanes (one per player, top to bottom) with points at ms offsets; used by drop and defense charts.
  function lanesChart(t, lanes, points, opts) {
    const names = lanes.map((l) => l.name);
    const statusOf = Object.fromEntries(lanes.map((l) => [l.name, l.status]));
    const xs = points.map((p) => p.x).concat(opts.marks.map((m) => m.x)).concat(opts.bands.flatMap((b) => [b[0], b[1]]));
    const min = Math.floor((Math.min(-500, ...xs) - 250) / 500) * 500, max = Math.ceil((Math.max(500, ...xs) + 250) / 500) * 500;
    return Object.assign(base(t), {
      grid: { left: 140, right: 22, top: 26, bottom: 44 },
      tooltip: Object.assign(base(t).tooltip, { trigger: 'item', formatter: (p) => p.data.tip }),
      // zoom into the time axis: wheel or the slider below, drag to move; ↻ resets
      toolbox: { right: 4, top: 0, itemSize: 13, iconStyle: { borderColor: t.text3 }, feature: { restore: { title: 'Resetar zoom' } } },
      dataZoom: [
        { type: 'inside', xAxisIndex: 0, filterMode: 'none', zoomOnMouseWheel: true, moveOnMouseMove: true, moveOnMouseWheel: false },
        { type: 'slider', xAxisIndex: 0, filterMode: 'none', height: 12, bottom: 6, left: 140, right: 22, showDetail: false, borderColor: 'transparent',
          backgroundColor: 'transparent', fillerColor: 'rgba(128,140,160,0.18)', handleSize: '120%', handleStyle: { color: t.text3, borderColor: 'transparent' },
          moveHandleSize: 0, dataBackground: { lineStyle: { opacity: 0 }, areaStyle: { opacity: 0 } }, selectedDataBackground: { lineStyle: { opacity: 0 }, areaStyle: { opacity: 0 } } },
      ],
      xAxis: axis(t, { type: 'value', min, max, minInterval: 100, axisLabel: { color: t.text3, fontSize: 11, formatter: (v) => (v / 1000).toFixed(1) + 's' } }),
      yAxis: axis(t, { type: 'category', data: names, inverse: true, axisLine: { show: false }, splitLine: { show: true, lineStyle: { color: t.grid } },
        axisLabel: { fontSize: 12, color: t.text2, formatter: (v) => BAD.has(statusOf[v]) ? '{bad|' + v + '}' : MUTED.has(statusOf[v]) ? '{muted|' + v + '}' : v,
          rich: { bad: { color: t.bad, fontWeight: 600, fontSize: 12, fontFamily: t.font }, muted: { color: t.text3, fontSize: 12, fontFamily: t.font } } } }),
      series: [
        { type: 'scatter', name: 'cast', symbol: 'diamond', symbolSize: 11, z: 3,
          data: points.filter((p) => p.kind === 'cast').map((p) => ({ value: [p.x, p.lane], tip: p.tip, itemStyle: { color: t.inset, borderColor: t.text2, borderWidth: 1.5 } })) },
        { type: 'scatter', name: 'efeito', symbolSize: 13, z: 4,
          data: points.filter((p) => p.kind !== 'cast').map((p) => ({ value: [p.x, p.lane], tip: p.tip, symbol: p.kind === 'enemy' ? 'triangle' : p.kind === 'fall' ? CROSS : 'circle',
            itemStyle: { color: p.color, borderColor: p.bad ? t.bad : t.inset, borderWidth: p.bad ? 2.5 : 2 } })),
          markLine: { silent: true, symbol: 'none', label: { color: t.accent, fontFamily: t.display, fontSize: 11, fontWeight: 600, formatter: (p) => p.name, position: 'start' }, lineStyle: { color: t.accent, width: 2, type: 'solid' },
            data: opts.marks.map((m) => ({ xAxis: m.x, name: m.label })) },
          markArea: { silent: true, itemStyle: { color: opts.bandColor }, label: { color: t.text3, fontSize: 10, position: 'insideBottom' },
            data: opts.bands.map((b) => [{ xAxis: b[0], name: b[2] || '' }, { xAxis: b[1] }]) } },
      ],
    });
  }

  function timeline(el, phase, t) {
    const a = phase.attack;
    const anchor = a.anchorT != null;
    const ref = anchor ? a.anchorT - phase.t : 0;
    const rows = a.players.filter(keep);
    if (!rows.some((r) => r.status !== 'anchor')) return NO_MATCH;
    el.style.setProperty('--lanes', rows.length);
    const lanes = rows.map((r) => ({ name: r.name, status: r.status }));
    const points = [];
    for (const r of rows) {
      const lines = [h(r.roleLabel) + ' · ' + STATUS[r.status] + (r.deltaMs != null ? ' · ' + fmtMs(r.deltaMs) + ' da âncora' : '')]
        .concat(r.castMs != null && r.boostText ? ['↻ ' + h(r.boostText)] : [])
        .concat(r.issues.length ? ['<span style="opacity:.75">' + r.issues.map(h).join('<br>') + '</span>'] : []);
      if (r.castMs != null) points.push({ lane: r.name, x: r.castMs - ref, kind: 'cast', tip: card(phase.gear, r.name, r.spell, ['Cast'].concat(lines)) });
      if (r.effectMs != null) points.push({ lane: r.name, x: r.effectMs - ref, kind: 'effect', color: r.color, bad: BAD.has(r.status), tip: card(phase.gear, r.name, r.spell, lines) });
    }
    const marks = anchor ? [{ x: 0, label: a.anchorLabel || 'Âncora' }] : [];
    return lanesChart(t, lanes, points, { marks, bands: anchor ? a.bands : [], bandColor: 'rgba(255,90,60,0.13)' });
  }

  function defense(el, phase, t) {
    const d = phase.defense;
    const rows = d.players.filter(keep);
    if (!rows.length && d.players.length) return NO_MATCH;
    // our players who went down during the engage, on their own lane
    const falls = (d.survival || []).filter((s) => s.fall);
    el.style.setProperty('--lanes', rows.length + 1 + (falls.length ? 1 : 0));
    const lanes = [{ name: 'Inimigos', status: '' }].concat(falls.length ? [{ name: 'Caídos', status: '' }] : [], rows.map((r) => ({ name: r.name, status: r.status })));
    const points = d.enemies.map((e) => ({ lane: 'Inimigos', x: e.offsetMs, kind: 'enemy', color: t.taken, tip: card(phase.gear, e.name, e.spell, [fmtMs(e.offsetMs) + ' do engage'], e.guild) }));
    // falls within 400 ms share one mark (a drop kills several at once), every name in its tooltip
    const groups = [];
    for (const s of [...falls].sort((a, b) => a.fall.offsetMs - b.fall.offsetMs)) {
      const last = groups[groups.length - 1];
      if (last && s.fall.offsetMs - last[0].fall.offsetMs <= 400) last.push(s);
      else groups.push([s]);
    }
    for (const g of groups) {
      const died = g.some((s) => s.fall.type === 'death');
      points.push({ lane: 'Caídos', x: g[0].fall.offsetMs, kind: 'fall', color: died ? t.bad : t.warn, bad: false,
        tip: g.map((s) => {
          const gear = phase.gear[s.name];
          return '<div style="display:flex;align-items:center;gap:6px;margin:2px 0">' + (gear && gear.weapon ? img('item', gear.weapon, 26) : '')
            + '<span><b>' + h(s.name) + '</b> · ' + (s.fall.type === 'death' ? 'morreu' : 'derrubado') + ' · ' + fmtMs(s.fall.offsetMs) + (s.fall.by ? ' · por ' + h(s.fall.by) : '') + '</span></div>';
        }).join('') });
    }
    for (const r of rows) {
      if (r.offsetMs != null) points.push({ lane: r.name, x: r.offsetMs, kind: 'effect', color: r.color, bad: BAD.has(r.status), tip: card(phase.gear, r.name, r.spell, [h(r.roleLabel) + ' · ' + fmtMs(r.offsetMs) + ' · ' + STATUS[r.status]]) });
    }
    return lanesChart(t, lanes, points, { marks: [{ x: 0, label: 'Engage' }], bands: [], bandColor: 'transparent' });
  }

  // Where it happened: our players (the dead where they died, the others where they were at the
  // engage), the enemies where they cast, the enemy skills' aim points in order, pulls on us, and a
  // dashed line from each of our dead to the skills that hit them. World coordinates, square.
  function enemyMap(el, phase, t) {
    const a = phase.defense.enemyAttack;
    if (!a) return 'Sem dados do ataque inimigo.';
    const m = a.map;
    const allies = m.allies || [], enemies = m.enemies || [];
    const aims = a.sequence.map((e, i) => ({ e, i })).filter((x) => x.e.aim);
    const unplaced = (a.deaths || []).filter((d) => !d.position).map((d) => d.name);
    const pts = aims.map((x) => x.e.aim).concat(m.pulls.flatMap((p) => [p.from, p.to]), allies.map((x) => x.position), enemies.map((x) => x.position));
    if (!pts.length) return 'Nenhuma posição vista neste engage (longe de quem gravava).' + (unplaced.length ? ' Mortos: ' + unplaced.join(', ') + '.' : '');
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const half = Math.max(8, (Math.max(...xs) - Math.min(...xs)) / 2, (Math.max(...ys) - Math.min(...ys)) / 2) + 3;
    const deathOf = new Map((a.deaths || []).map((d) => [d.name, d]));
    // dead ally -> aim points of the skills that hit them in the seconds before
    const links = [];
    for (const d of a.deaths || []) {
      if (!d.position) continue;
      for (const s of d.sources) {
        const hit = aims.find((x) => x.e.name === s.name && x.e.spell === s.spell && (x.e.victims || []).includes(d.name));
        if (hit) links.push({ coords: [hit.e.aim, d.position] });
      }
    }
    const allyTip = (x) => {
      const d = deathOf.get(x.name);
      const lines = x.outcome === 'died'
        ? ['<span style="color:' + t.bad + '">Morreu ' + fmtMs(x.offsetMs) + '</span>' + (d && d.by ? ' · por ' + h(d.by) : '')]
          .concat(x.approx ? ['<span style="opacity:.75">posição aproximada: onde caíram as skills que o acertaram</span>'] : [])
          .concat(d && d.sources.length ? d.sources.map((s) => h(spell(s.spell)) + ' de ' + h(s.name) + ' · ' + s.damage.toLocaleString('pt-BR')) : ['dano que matou fora da visão do gravador'])
        : [x.outcome === 'down' ? 'Derrubado ' + fmtMs(x.offsetMs) : 'Sobreviveu · posição no engage'];
      return card(phase.gear, x.name, null, lines);
    };
    // fallen allies within 2 m share one label (several die on the same spot)
    const labelOf = new Map();
    const placed = [];
    for (const x of allies) {
      if (x.outcome === 'alive') continue;
      const spot = placed.find((p) => Math.hypot(p.position[0] - x.position[0], p.position[1] - x.position[1]) < 2);
      if (spot) spot.names.push(x.name);
      else { const p = { position: x.position, names: [x.name], first: x }; placed.push(p); labelOf.set(x, p); }
    }
    const OUTCOME = { died: { symbol: CROSS, size: 16, color: t.bad }, down: { symbol: CROSS, size: 13, color: t.warn }, alive: { symbol: 'circle', size: 10, color: t.good } };
    // an estimated position: a bigger, see-through cross with a solid outline
    const allyPoint = (x) => ({ value: x.position, tip: allyTip(x), symbol: OUTCOME[x.outcome].symbol, symbolSize: OUTCOME[x.outcome].size + (x.approx ? 6 : 0),
      itemStyle: x.approx
        ? { color: 'rgba(255,90,60,0.25)', borderColor: OUTCOME[x.outcome].color, borderWidth: 2 }
        : { color: OUTCOME[x.outcome].color, borderColor: t.inset, borderWidth: x.outcome === 'alive' ? 1.5 : 0 },
      label: { show: labelOf.has(x), formatter: labelOf.has(x) ? labelOf.get(x).names.join(', ') + (x.approx ? ' (aprox.)' : '') : '', position: x.position[0] > cx ? 'left' : 'right', color: t.text, fontSize: 10 } });
    // navigable: wheel zooms, drag pans (both axes together, so the map stays square)
    const zoom = { type: 'inside', filterMode: 'none', zoomOnMouseWheel: true, moveOnMouseMove: true, moveOnMouseWheel: false };
    const FULL = 'path://M2,2H9V4H4V9H2ZM15,2H22V9H20V4H15ZM2,15H4V20H9V22H2ZM20,15H22V22H15V20H20Z';
    return Object.assign(base(t), {
      grid: { left: 10, right: 10, top: 40, bottom: 30 },
      // the dead whose position no recorder saw (nor any skill aimed at them)
      graphic: [{ type: 'text', left: 10, bottom: 6, style: { fill: t.text3, font: '11px ' + t.font,
        text: !(a.deaths || []).length ? 'Ninguém nosso morreu neste engage' : unplaced.length ? 'Sem posição: ' + unplaced.join(', ') : '' } }],
      tooltip: Object.assign(base(t).tooltip, { trigger: 'item', formatter: (p) => p.data && p.data.tip }),
      // click a layer to hide it: looking at one thing at a time
      legend: { top: 0, left: 0, right: 70, itemGap: 12, selected: { 'Puxões': false }, itemWidth: 12, itemHeight: 10, textStyle: { color: t.text2, fontFamily: t.font, fontSize: 11 }, inactiveColor: t.line },
      toolbox: { right: 0, top: 0, itemSize: 14, iconStyle: { borderColor: t.text3 }, emphasis: { iconStyle: { borderColor: t.text } },
        feature: {
          restore: { title: 'Resetar zoom' },
          myFull: { show: true, title: 'Tela cheia', icon: FULL, onclick: () => (document.fullscreenElement ? document.exitFullscreen() : el.parentElement.requestFullscreen && el.parentElement.requestFullscreen()) },
        } },
      dataZoom: [Object.assign({ xAxisIndex: 0 }, zoom), Object.assign({ yAxisIndex: 0 }, zoom)],
      xAxis: axis(t, { type: 'value', min: cx - half, max: cx + half, interval: 5, axisLabel: { show: false }, splitLine: { lineStyle: { color: t.grid } } }),
      yAxis: axis(t, { type: 'value', min: cy - half, max: cy + half, interval: 5, axisLabel: { show: false }, splitLine: { lineStyle: { color: t.grid } } }),
      series: [
        { name: 'O que acertou os mortos', type: 'lines', coordinateSystem: 'cartesian2d', z: 1, silent: true, itemStyle: { color: t.bad }, lineStyle: { color: t.bad, width: 1, type: 'dashed', opacity: 0.55 }, data: links },
        { name: 'Puxões', type: 'lines', coordinateSystem: 'cartesian2d', z: 2, itemStyle: { color: t.warn }, symbol: ['none', 'arrow'], symbolSize: 8, lineStyle: { color: t.warn, width: 2, opacity: 0.9 },
          data: m.pulls.map((p) => ({ coords: [p.from, p.to], tip: card(phase.gear, p.name, p.spell, [h(p.victim) + ' puxado/empurrado · ' + fmtMs(p.offsetMs)]) })) },
        { name: 'Inimigos', type: 'scatter', z: 3, symbol: 'triangle', symbolSize: 11, itemStyle: { color: t.taken },
          data: enemies.map((x) => ({ value: x.position, tip: card(phase.gear, x.name, null, ['Inimigo · posição ao castar ' + fmtMs(x.offsetMs)]), itemStyle: { color: t.taken, opacity: 0.75 } })) },
        { name: 'Skills inimigas (ordem)', type: 'scatter', z: 4, symbolSize: 16, itemStyle: { color: t.inset, borderColor: t.taken, borderWidth: 1.5 },
          data: aims.map(({ e, i }) => ({ value: e.aim,
            tip: card(phase.gear, e.name, e.spell, ['#' + (i + 1) + ' · ' + fmtMs(e.offsetMs) + (e.damage ? ' · ' + e.damage.toLocaleString('pt-BR') + ' de dano' : ' · acerto não visto')]
              .concat((e.victims || []).length ? ['em ' + e.victims.map(h).join(', ')] : []), e.guild),
            itemStyle: { color: t.inset, borderColor: e.damage ? t.taken : t.text3, borderWidth: 1.5, opacity: 0.95 },
            label: { show: true, formatter: String(i + 1), color: e.damage ? t.taken : t.text3, fontSize: 9, fontWeight: 600 } })) },
        { name: 'Mortos e derrubados', type: 'scatter', z: 6, symbol: CROSS, itemStyle: { color: t.bad }, labelLayout: { moveOverlap: 'shiftY' },
          data: allies.filter((x) => x.outcome !== 'alive').map(allyPoint) },
        { name: 'Sobreviventes', type: 'scatter', z: 5, itemStyle: { color: t.good }, data: allies.filter((x) => x.outcome === 'alive').map(allyPoint) },
      ],
    });
  }

  function radar(el, phase, t) {
    const a = phase.attack;
    if (!a.reference) return 'Sem posições de mira neste drop.';
    const center = a.reference;
    const R = LIMIT * 2.5; // display radius (m); farther points are pinned to the edge
    const pts = a.players.filter((r) => r.aim && keep(r)).map((r) => {
      const dx = r.aim[0] - center[0], dy = r.aim[1] - center[1];
      const d = Math.hypot(dx, dy);
      const pinned = d > R;
      const k = pinned ? (R * 0.94) / d : 1;
      const bad = r.outlier || r.wrongDirection;
      const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      return {
        value: [dx * k, dy * k],
        symbol: pinned ? 'triangle' : 'circle', symbolRotate: pinned ? angle - 90 : 0, symbolSize: pinned ? 14 : 12,
        tip: card(phase.gear, r.name, r.spell, [h(r.roleLabel) + ' · ' + d.toFixed(1) + ' m do ponto' + (r.wrongDirection ? '<br>direção errada (' + Math.round(r.directionErrorDeg) + '°)' : '')]),
        itemStyle: { color: r.color, borderColor: bad ? t.bad : t.inset, borderWidth: bad ? 2.5 : 1.5 },
        label: { show: bad, formatter: r.name + (pinned ? ' · ' + Math.round(d) + ' m' : ''), color: t.text, fontSize: 11, fontFamily: t.font,
          position: dx * k > R * 0.3 ? 'left' : 'right' },
      };
    });
    // Many far points: name only the pinned ones, or the board gets unreadable.
    const crowded = pts.filter((p) => p.label.show).length > 4;
    if (crowded) for (const p of pts) p.label.show = p.label.show && p.symbol === 'triangle';
    const far = R * 1.06;
    const circle = (r, c) => Array.from({ length: 73 }, (_, i) => [c[0] + r * Math.cos((i / 72) * 2 * Math.PI), c[1] + r * Math.sin((i / 72) * 2 * Math.PI)]);
    const ringLine = (r, kind, c) => ({ type: 'line', data: circle(r, c || [0, 0]), showSymbol: false, silent: true, z: 1,
      lineStyle: { color: kind === 'limit' ? t.bad : t.line, width: 1, type: kind === 'limit' ? 'dashed' : 'solid', opacity: kind === 'limit' ? 0.8 : kind === 'inner' ? 0.6 : 1 } });
    const cross = [[[-R, 0], [R, 0]], [[0, -R], [0, R]]].map((d) => ({ type: 'line', data: d, showSymbol: false, silent: true, lineStyle: { color: t.grid, width: 1 } }));
    const STAR = 'path://M0,-6L1.5,-1.5L6,0L1.5,1.5L0,6L-1.5,1.5L-6,0L-1.5,-1.5Z';
    return Object.assign(base(t), {
      grid: { left: 6, right: 6, top: 6, bottom: 6 },
      tooltip: Object.assign(base(t).tooltip, { trigger: 'item', formatter: (p) => p.data && p.data.tip }),
      xAxis: { type: 'value', min: -far, max: far, show: false }, yAxis: { type: 'value', min: -far, max: far, show: false },
      series: [...cross, ringLine(R, 'edge'), ringLine(LIMIT / 2, 'inner'), ringLine(LIMIT, 'limit'),
        { type: 'scatter', data: [{ value: [0, 0], tip: 'Ponto do drop', itemStyle: { color: t.accent } }], symbol: STAR, symbolSize: 18, z: 3 },
        { type: 'scatter', data: pts, z: 4 }],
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
      const onClick = option.onClick;
      delete option.onClick;
      chart.setOption(option);
      if (onClick) chart.on('click', onClick);
      if (kind === 'rhythm') fixed.set(el, chart);
      else charts.push(chart);
    }
  }

  let frame = 0;
  const scheduleRender = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => render(false)); };

  // Tabs: one panel at a time; the chosen one is remembered in the address (#aba).
  function showTab(panel) {
    if (!panel || !panel.hidden && panel.dataset.shown) return;
    const battle = panel.closest('.battle');
    for (const t of battle.querySelectorAll('.tab')) {
      const on = t.getAttribute('aria-controls') === panel.id;
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
      const other = document.getElementById(t.getAttribute('aria-controls'));
      if (other) other.hidden = !on;
    }
    panel.dataset.shown = '1';
    try { history.replaceState(null, '', '#' + panel.id); } catch {}
    scheduleRender();
    setTimeout(() => resizeAll(), 30);
  }
  for (const t of document.querySelectorAll('.tab')) {
    t.addEventListener('click', () => showTab(document.getElementById(t.getAttribute('aria-controls'))));
    t.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const tabs = [...t.parentElement.querySelectorAll('.tab')];
      const next = tabs[(tabs.indexOf(t) + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      next.focus();
      next.click();
    });
  }
  const initial = location.hash && document.getElementById(location.hash.slice(1));
  if (initial && initial.classList.contains('tab-panel')) showTab(initial);
  for (const group of document.querySelectorAll('.phase-filters')) {
    for (const btn of group.querySelectorAll('.chip-btn')) btn.addEventListener('click', () => {
      for (const b of group.querySelectorAll('.chip-btn')) b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
      const kinds = btn.dataset.kinds ? btn.dataset.kinds.split(' ') : [];
      for (const d of group.parentElement.querySelectorAll('details.phase')) {
        const show = !kinds.length || (kinds.includes('deaths') ? d.dataset.deaths === '1' : kinds.includes(d.dataset.kind));
        d.classList.toggle('kind-hidden', !show);
      }
    });
  }

  // Charts inside collapsed phases are drawn when opened.
  for (const d of document.querySelectorAll('details.phase, details.enemy-attack')) d.addEventListener('toggle', () => { if (d.open) scheduleRender(); });
  const resizeAll = () => { charts.forEach((c) => c.resize()); fixed.forEach((c) => c.resize()); };
  window.addEventListener('resize', resizeAll);
  document.addEventListener('fullscreenchange', () => setTimeout(resizeAll, 50));

  const saved = (() => { try { return localStorage.getItem('ang-theme'); } catch { return null; } })();
  if (saved) root.dataset.theme = saved;
  document.querySelector('.theme-toggle')?.addEventListener('click', () => {
    root.dataset.theme = root.dataset.theme === 'light' ? 'dark' : 'light';
    try { localStorage.setItem('ang-theme', root.dataset.theme); } catch {}
    render(true);
  });

  // Sortable tables.
  for (const table of document.querySelectorAll('table.sortable')) {
    table.querySelectorAll('th').forEach((th, col) => th.addEventListener('click', () => {
      const tbody = table.tBodies[0];
      const dir = th.dataset.dir === 'desc' ? 'asc' : 'desc';
      table.querySelectorAll('th').forEach((h) => delete h.dataset.dir);
      th.dataset.dir = dir;
      const num = th.dataset.sort === 'num';
      const rows = [...tbody.rows].sort((a, b) => {
        const va = a.cells[col].dataset.v ?? a.cells[col].textContent, vb = b.cells[col].dataset.v ?? b.cells[col].textContent;
        const cmp = num ? Number(va) - Number(vb) : String(va).localeCompare(String(vb), 'pt-BR');
        return dir === 'asc' ? cmp : -cmp;
      });
      tbody.append(...rows);
    }));
  }

  const search = document.querySelector('.finder input[type=search]');
  const onlyProblems = document.querySelector('.finder .only-problems');
  const count = document.querySelector('.finder-count');
  function applyFilter() {
    filter.q = norm(search ? search.value : '');
    filter.problems = !!(onlyProblems && onlyProblems.checked);
    const active = !!filter.q || filter.problems;
    for (const row of document.querySelectorAll('[data-player]')) {
      const show = nameMatches(row.dataset.player) && (!filter.problems || Number(row.dataset.sev) > 0);
      row.classList.toggle('is-hidden', !show);
    }
    for (const empty of document.querySelectorAll('.filter-empty')) {
      const rows = [...empty.parentElement.querySelectorAll('tr[data-player]')];
      empty.hidden = !rows.length || rows.some((r) => !r.classList.contains('is-hidden'));
    }
    for (const d of document.querySelectorAll('details.phase')) {
      const names = d.dataset.players ? d.dataset.players.split('|') : [];
      const hit = !filter.q || names.some(nameMatches);
      d.classList.toggle('phase-miss', !(hit && (!filter.problems || Number(d.dataset.sev) > 0)));
      if (filter.q && hit) d.open = true;
    }
    if (filter.q) {
      const first = document.querySelector('details.phase:not(.phase-miss)');
      const panel = first && first.closest('.tab-panel');
      if (panel && panel.hidden && !document.querySelector('.tab-panel:not([hidden]) tr[data-player]:not(.is-hidden)')) showTab(panel);
    }
    const allies = [...document.querySelectorAll('.players tr[data-player]')];
    if (count) count.textContent = active ? allies.filter((r) => !r.classList.contains('is-hidden')).length + ' de ' + allies.length : '';
    scheduleRender();
  }
  search?.addEventListener('input', applyFilter);
  onlyProblems?.addEventListener('change', applyFilter);
  search?.addEventListener('keydown', (e) => { if (e.key === 'Escape') { search.value = ''; applyFilter(); search.blur(); } });
  document.addEventListener('keydown', (e) => {
    if (e.key !== '/' || !search || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) return;
    e.preventDefault();
    search.focus();
  });

  render();
})();
`
