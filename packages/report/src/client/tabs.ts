// Part of the report's browser script (client.ts): a stretch picked, the views drawn, the tabs, the phases' and events' filters, the lazy tabs.
// It runs in the script's one scope, after the parts before it (client.ts lists the order). Plain JavaScript
// in a string: no backticks.

export const TABS_JS = String.raw`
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

  // the drops tab's chips: each one's phases in the stretch (and the guild picked in "Drops de": the other chips count
  // its drops; the defenses, the whole side's, hide with it)
  function countPhaseChips(section) {
    // the drops tab's own phases: the events tab's cards are details.phase too ("Todas" counted both)
    const phasesTab = section.querySelector('.tab-panel[id$="-phases"]') || section;
    for (const btn of section.querySelectorAll('.phase-filters .chip-btn')) {
      const kinds = btn.dataset.kinds ? btn.dataset.kinds.split(' ') : [];
      // a front's chip counts its drops (front-filters)
      const front = btn.dataset.front;
      // a guild picked in "Drops de": the other chips count its drops (and the defenses, the whole side's, hide)
      const pool = front != null ? 'details.phase:not(.range-hidden):not(.mode-hidden)' : 'details.phase:not(.range-hidden):not(.mode-hidden):not(.front-hidden)';
      const n = [...phasesTab.querySelectorAll(pool)].filter((d) => (front != null ? !front || d.dataset.front === front : !kinds.length || (kinds.includes('deaths') ? d.dataset.deaths === '1' : kinds.includes(d.dataset.kind)))).length;
      const span = btn.querySelector('span');
      if (span) span.textContent = n;
    }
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
    countPhaseChips(section);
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
  // and the tab's own name search (the victim, the killer, the attackers, who helped: the card's data-players), so an
  // event is found without the page's global search
  function filterEvents(group, kind) {
    if (kind != null) group.dataset.kind = kind;
    kind = group.dataset.kind || '';
    const q = norm(group.dataset.q || '');
    for (const b of group.querySelectorAll('[data-ev]')) b.setAttribute('aria-pressed', b.dataset.ev === kind ? 'true' : 'false');
    let shown = 0;
    for (const d of group.parentElement.querySelectorAll('details.kind-single')) {
      const show = (!kind || (kind === 'ours' ? d.dataset.ours === '1' : kind === 'kills' ? d.dataset.ours === '0' : d.dataset.ctx === 'out'))
        && (!q || (d.dataset.players || '').split('|').some((n) => n.includes(q)));
      d.classList.toggle('ev-hidden', !show);
      if (show) shown++;
    }
    const none = group.parentElement.querySelector('.ev-none');
    if (none) none.hidden = !q || shown > 0;
  }

  // the chips and cards of the drops and events tabs: bound for the page, and again for a tab fetched
  // when opened (hydrate)
  function bindPanels(root) {
    // an alliance's fronts: a guild's drops only (a defense, the whole side's, has none and hides)
    for (const group of root.querySelectorAll('.front-filters')) {
      for (const btn of group.querySelectorAll('[data-front]')) btn.addEventListener('click', () => {
        for (const b of group.querySelectorAll('[data-front]')) b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
        const front = btn.dataset.front;
        for (const d of group.parentElement.querySelectorAll('details.phase')) d.classList.toggle('front-hidden', !!front && d.dataset.front !== front);
        const section = group.closest('[data-battle]') || document;
        countPhaseChips(section);
      });
    }
    for (const group of root.querySelectorAll('.phase-filters:not(.front-filters)')) {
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
      const search = group.querySelector('.ev-search input');
      if (search) search.addEventListener('input', () => {
        group.dataset.q = search.value;
        filterEvents(group, null);
      });
    }
    // our reaction's cards: one open at a time in a phase (<details name>; the same by hand where unsupported)
    for (const card of root.querySelectorAll('details.rc-card')) card.addEventListener('toggle', () => {
      if (!card.open) return;
      for (const other of document.querySelectorAll('details.rc-card[name="' + CSS.escape(card.getAttribute('name') || '') + '"]')) if (other !== card) other.open = false;
    });
    // Charts inside collapsed phases are drawn when opened.
    // (a lazy drops tab's card brings its body as it opens: loadBody)
    for (const d of root.querySelectorAll('details.phase')) d.addEventListener('toggle', () => { if (d.open) { loadBody(d); scheduleRender(); } });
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
          bindPanels(panel);
          refreshSection(panel);
          // a search typed before the tab came: its cards that have the player open (and fetch their bodies)
          if (filter.q) applyFilter();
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
  // what came later is brought to the page's state: the reading mode, the stretch
  function refreshSection(el) {
    const section = el.closest('section.battle[data-battle]');
    const b = section && data.battles[Number(section.dataset.battle)];
    if (b && b.style) applyMode(section); else if (section) applyRange(section, ranges.get(b && b.id) || null);
  }
  // a phase's details (its charts' data), into the phase the page has
  function mergePhases(list) {
    for (const [id, x] of Object.entries(list)) {
      const p = phases.get(id);
      if (!p) continue;
      turnPhase(x);
      if (p.attack && x.attack) Object.assign(p.attack, x.attack);
      if (p.defense && x.defense) Object.assign(p.defense, x.defense);
    }
  }
  // a panel's address (html/page.ts renderReportPanel): a lazy tab, a card's body, a player's page
  const panelUrl = (bi, which, extra) => data.panelsUrl + (data.panelsUrl.indexOf('?') >= 0 ? '&' : '?') + 'b=' + bi + '&aba=' + which + (extra || '');

  // --- a lazy drops or events tab comes with its cards closed and empty (a big fight's drops tab was 14 MB,
  // its events 2.1 MB): each card's body is fetched as it opens; cards opened together (a search opens every
  // card with the player) go ten to a request
  const BODIES_PER_REQUEST = 10;
  const bodyWant = new Set();
  let bodyTimer = 0;
  // whose body: a drop's card (b0p3: its index in the drops tab) or an event's (b0-ev-…: its index in data-event)
  function pieceOf(d, body) {
    const phase = /^b(\d+)p(\d+)$/.exec(d.id);
    if (phase) return phase[1] + ' phase ' + phase[2];
    const event = /^b(\d+)-ev-/.exec(d.id);
    return event && /^\d+$/.test(body.dataset.event || '') ? event[1] + ' event ' + body.dataset.event : null;
  }
  function loadBody(d) {
    const body = d.querySelector(':scope > .phase-body[data-lazy-body]');
    if (!body || body.dataset.loading || !data.panelsUrl) return;
    const piece = pieceOf(d, body);
    if (!piece) return;
    body.dataset.loading = '1';
    bodyWant.add(piece);
    clearTimeout(bodyTimer);
    bodyTimer = setTimeout(() => {
      const asked = new Map();
      for (const want of bodyWant) {
        const [bi, which, i] = want.split(' ');
        const key = bi + ' ' + which;
        asked.set(key, (asked.get(key) || []).concat([Number(i)]));
      }
      bodyWant.clear();
      for (const [key, list] of asked) {
        const [bi, which] = key.split(' ');
        for (let i = 0; i < list.length; i += BODIES_PER_REQUEST) fetchBodies(bi, which, list.slice(i, i + BODIES_PER_REQUEST));
      }
    }, 0);
  }
  function fetchBodies(bi, which, list) {
    const bodyOf = (i) => {
      if (which === 'event') return document.querySelector('#b' + bi + '-events .phase-body[data-lazy-body][data-event="' + i + '"]');
      const d = document.getElementById('b' + bi + 'p' + i);
      return d && d.querySelector(':scope > .phase-body[data-lazy-body]');
    };
    return fetch(panelUrl(bi, which, '&f=' + list.join('.')))
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then((html) => {
        const tpl = document.createElement('template');
        tpl.innerHTML = html;
        for (const piece of tpl.content.querySelectorAll('[data-phase-body], [data-event-body]')) {
          const details = piece.querySelector('script[data-phase-data]');
          if (details) { mergePhases(JSON.parse(details.textContent)); details.remove(); }
          const body = bodyOf(Number(piece.dataset.eventBody != null ? piece.dataset.eventBody : piece.dataset.phaseBody.replace(/^b\d+p/, '')));
          if (!body) continue;
          body.replaceChildren(...piece.childNodes);
          delete body.dataset.lazyBody;
          delete body.dataset.loading;
          bindPanels(body);
          refreshSection(body);
          if (filter.q) filterRows(body);
        }
        scheduleRender();
      })
      .catch((error) => {
        console.error(which === 'event' ? 'evento sob demanda' : 'fase sob demanda', error);
        for (const i of list) {
          const body = bodyOf(i);
          if (!body) continue;
          delete body.dataset.loading;
          body.innerHTML = '<p class="dim">' + (which === 'event' ? L('Não foi possível carregar este evento. ') : L('Não foi possível carregar esta fase. ')) + '<button type="button" class="chip-btn" data-body-retry>' + L('Tentar de novo') + '</button></p>';
        }
      });
  }
  document.addEventListener('click', (e) => {
    const retry = e.target.closest && e.target.closest('[data-body-retry]');
    if (!retry) return;
    const d = retry.closest('details.phase');
    retry.closest('.phase-body').innerHTML = '<p class="dim lazy-loading">' + L('Carregando…') + '</p>';
    if (d) loadBody(d);
  });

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

`
