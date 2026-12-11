// Part of the report's browser script (client.ts): the header that folds, a shared address's tab and player, copying links.
// It runs in the script's one scope, after the parts before it (client.ts lists the order). Plain JavaScript
// in a string: no backticks.

export const SHARE_JS = String.raw`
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
  // the site footer's name to copy (the author's Discord)
  document.addEventListener('click', (e) => {
    const btn = e.target.closest && e.target.closest('[data-copy-text]');
    if (!btn) return;
    const hint = btn.querySelector('small');
    hint.dataset.label = hint.dataset.label || hint.textContent;
    const done = () => {
      hint.textContent = btn.dataset.copyDone;
      btn.classList.add('copied');
      setTimeout(() => { hint.textContent = hint.dataset.label; btn.classList.remove('copied'); }, 1600);
    };
    if (navigator.clipboard) navigator.clipboard.writeText(btn.dataset.copyText).then(done, () => {});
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
    // read in English: the link says so (a chat app's preview has no cookie to know it)
    const link = new URL(location.href);
    if (document.documentElement.lang === 'en' && !link.searchParams.has('lang')) link.searchParams.set('lang', 'en');
    if (navigator.clipboard) navigator.clipboard.writeText(link.toString()).then(done, () => {});
  });

`
