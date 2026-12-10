// Part of the report's browser script (client.ts): resize, theme, language and the sortable tables.
// It runs in the script's one scope, after the parts before it (client.ts lists the order). Plain JavaScript
// in a string: no backticks.

export const CONTROLS_JS = String.raw`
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

`
