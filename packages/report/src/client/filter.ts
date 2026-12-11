// Part of the report's browser script (client.ts): the player search, and every battle's first draw.
// It runs in the script's one scope, after the parts before it (client.ts lists the order). Plain JavaScript
// in a string: no backticks.

export const FILTER_JS = String.raw`
  const search = document.querySelector('.finder input[type=search]');
  const OPEN_MIN_CHARS = 3;
  const count = document.querySelector('.finder-count');
  function applyFilter() {
    filter.q = norm(search ? search.value : '');
    filter.typed = search ? search.value.trim() : '';
    // a search looks in every tab: the ones not fetched yet come first (each runs this again)
    if (filter.q && lazyLeft()) hydrateAll();
    const active = !!filter.q;
    filterRows(document);
    // from the data, not a table: the players' table is drawn only once its tab opens ("0 de 0" before)
    const everyone = data.battles.flatMap((b) => b.players || []);
    const found = active ? everyone.filter((p) => nameMatches(p.key)).length : 0;
    // the cards with the player open by themselves only for a name, not a letter: "a" opened every card of a
    // big fight (160 bodies, ~17 MB fetched); with fewer letters they are only marked, unless one player is found
    const opens = filter.q.length >= OPEN_MIN_CHARS || found === 1;
    for (const d of document.querySelectorAll('details.phase')) {
      const names = d.dataset.players ? d.dataset.players.split('|') : [];
      const hit = !filter.q || names.some(nameMatches);
      d.classList.toggle('phase-miss', !hit);
      if (filter.q && hit && opens) d.open = true;
    }
    if (filter.q) {
      const first = document.querySelector('details.phase:not(.phase-miss):not(.range-hidden):not(.kind-hidden)');
      const panel = first && first.closest('.tab-panel');
      if (panel && panel.hidden && !document.querySelector('.tab-panel:not([hidden]) tr[data-player]:not(.is-hidden)')) showTab(panel);
    }
    if (count) count.textContent = active ? found + L(' de ') + everyone.length : '';
    scheduleRender();
  }
  // the rows of the player searched (and the "nobody here" lines), in the page or in what came later
  function filterRows(root) {
    for (const row of root.querySelectorAll('[data-player]')) {
      const show = nameMatches(row.dataset.player);
      row.classList.toggle('is-hidden', !show);
    }
    for (const empty of root.querySelectorAll('.filter-empty')) {
      const rows = [...empty.parentElement.querySelectorAll('tr[data-player], li[data-player]')];
      empty.hidden = !rows.length || rows.some((r) => !r.classList.contains('is-hidden') && !r.classList.contains('pick-hidden'));
      if (!empty.hidden && !empty.dataset.rangeEmpty) empty.innerHTML = rows.some((r) => r.classList.contains('is-hidden')) ? noMatch() : L('Nenhum jogador neste filtro.');
    }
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

`
