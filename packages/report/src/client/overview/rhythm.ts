// Part of the report's browser script (client.ts): the fight chart above the tabs (phases, deaths, the stretch picked) and opening a phase.
// It runs in the script's one scope, after the parts before it (client.ts lists the order). Plain JavaScript
// in a string: no backticks.

export const RHYTHM_JS = String.raw`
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
    const phaseTip = (p) => '<b>' + h(p.label) + ' ' + p.index + '</b> · ' + h(p.clock) + (p.front ? ' · ' + h(p.front) : '') + '<br>' + p.facts.map(h).join('<br>') + ('<br><span style="opacity:.7">' + L('clique para abrir o detalhe') + '</span>');
    const fallTip = (f) => {
      const p = phaseAt(f.sec);
      const what = f.ours ? (f.type === 'death' ? L('morreu') : L('derrubado')) : f.type === 'death' ? L('abatido') : L('derrubado');
      return card(battle.gear || {}, f.victim, null, [
        '<span style="color:' + (f.ours ? t.bad : t.good) + '">' + what + ('</span>' + L(' às ')) + h(f.clock) + (f.by ? (L(' · por ') + '<b>') + h(f.by) + '</b>' + (f.byGuild ? ' (' + h(f.byGuild) + ')' : '') : ''),
        p ? L('em ') + h(p.label) + ' ' + p.index + ' (' + h(p.clock) + ')' : (brawlMode ? L('clique para ver o que aconteceu') : '<span style="color:' + t.warn + '">' + L('fora de qualquer drop') + '</span> · ' + L('clique para ver o que aconteceu')),
      ].concat((() => { const l = f.ours && leftOf(f); return l ? [L('a pé, {s} s depois da retirada das {c}', { s: Math.round(l.x.sec - l.r.sec), c: h(l.r.clock) }) + ' · ' + fateText(l.x)] : []; })()), f.victimGuild);
    };
    // our mounted retreats (analysis retreats.ts) and who stayed on foot and died after one: said, never judged
    const retreats = battle.retreats || [];
    const FATE = { held: L('sob dano ou CC até cair'), dismounted: L('montou e estava a pé de novo'), unseen: L('fora da vista de quem gravava') };
    const retreatTip = (r) => '<b>' + L('Retirada montada') + '</b> · ' + h(r.clock) + (r.guild ? ' · ' + h(r.guild) : '') + '<br>'
      + L('{n} de {m} montaram juntos', { n: r.mounted, m: r.of }) + '<br>' + L('Ficaram a pé e morreram depois:') + '<br>'
      + r.left.map((x) => '· <b>' + h(x.name) + '</b> · ' + L('caiu {s} s depois', { s: Math.round(x.sec - r.sec) }) + (fateText(x) ? ' · ' + fateText(x) : '')).join('<br>');
    // a fate this page does not know (a newer report, a forged one): nothing said, never "undefined" nor a built-in's text
    const fateText = (x) => (x.fate === 'chased' ? L('livre {f} s a pé, depois caçado até cair', { f: x.freeS || 0 }) : Object.hasOwn(FATE, x.fate) ? FATE[x.fate] : '');
    const leftOf = (f) => { if (f.type !== 'death') return null; for (const r of retreats) { const x = r.left.find((y) => y.name === f.victim && Math.abs(y.sec - f.sec) < 1); if (x) return { r, x }; } return null; };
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
          data: deaths.map((f) => ({ value: [f.sec, 1], tip: fallTip(f), sec: f.sec, symbolSize: f.type === 'death' ? 12 : 9, itemStyle: { color: f.type === 'death' ? t.bad : t.warn } })),
          // where the group rode off, a dashed line over the deaths' lane
          markLine: retreats.length ? { symbol: 'none', lineStyle: { color: t.warn, type: 'dashed', width: 1.5 },
            label: { color: t.warn, fontSize: 10, position: 'insideEndTop', formatter: () => L('Retirada') },
            data: retreats.map((r) => ({ xAxis: r.sec, tip: retreatTip(r) })) } : undefined },
        // a mark on the line, big enough to tap on a phone (the line alone is 1,5 px)
        { type: 'scatter', xAxisIndex: 1, yAxisIndex: 1, z: 5, symbol: 'triangle', symbolSize: 11, symbolRotate: 180, symbolOffset: [0, -14],
          data: retreats.map((r) => ({ value: [r.sec, 1], tip: retreatTip(r), itemStyle: { color: t.warn } })) },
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

`
