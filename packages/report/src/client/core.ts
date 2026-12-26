// Part of the report's browser script (client.ts): the page's data, texts, escaping, map turn, chart theme and the search's matching.
// It runs in the script's one scope, after the parts before it (client.ts lists the order). Plain JavaScript
// in a string: no backticks.

import { fightClock } from '@ang/analysis'
import { duration } from '@ang/i18n/web'

// the fight's clock ("3:07", analysis clock.ts) and a length ("12m03s", i18n duration): their own source put in the
// script, never a second m:ss here (a rounded copy read "1:60")
const CLOCKS_JS = `
  const fightClock = (${fightClock.toString()});
  const duration = (${duration.toString()});
`

export const CORE_JS =
  String.raw`
(() => {
` +
  CLOCKS_JS +
  String.raw`
  const data = JSON.parse(document.getElementById('report-data').textContent);
  // each fight's per-slice numbers come packed (html/payload.ts packSeries): back to the arrays every part reads
  for (const b of data.battles) if (b.series && b.series.packed) unpackSeries(b.series);
  function unpackSeries(s) {
    const width = s.packed.width;
    for (const rows of Object.values(s.players)) for (const r of rows) while (r.length < width) r.push(0);
    for (const name of Object.keys(s.seen)) {
      const runs = s.seen[name], out = [];
      for (let i = 0; i < runs.length; i += 2) for (let j = 0; j < runs[i + 1]; j++) out.push(runs[i] + j);
      s.seen[name] = out;
    }
    delete s.packed;
  }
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
      // confined to the chart: on a phone a tip near an edge was cut off the screen (2026-12-25)
      tooltip: { confine: true, appendTo: (box) => (document.fullscreenElement && document.fullscreenElement.contains(box) ? document.fullscreenElement : document.body), backgroundColor: t.surface, borderColor: t.line, textStyle: { color: t.text, fontFamily: t.font, fontSize: 12 }, extraCssText: 'box-shadow:none;border-radius:6px;z-index:1000;max-width:min(360px,90vw);white-space:normal' },
    };
  }

  const axis = (t, extra) => Object.assign({
    axisLine: { lineStyle: { color: t.line } }, axisTick: { show: false },
    axisLabel: { color: t.text3, fontFamily: t.font, fontSize: 11 }, splitLine: { lineStyle: { color: t.grid } },
  }, extra);

`
