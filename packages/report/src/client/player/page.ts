// Part of the report's browser script (client.ts): it runs inside the same scope, so it uses the page's
// helpers (L, h, img, spell, short…) and adds its own. Plain JavaScript in a string: no backticks.

/**
 * The player's page: it takes the report's place (the battle stays behind it, as it was), with its own address
 * (…/jogadores/Nome) and a way back (the button, the browser's back, Esc). Its body is PB_SECTIONS, in order:
 * each section is { id, render(ctx) → html, mount?(root, ctx) → { resize?, focus?(sec), dispose? }, click?(e,
 * root) → handled }. A new block on the page is one more section.
 */
export const PLAYER_PAGE_JS = String.raw`
  const PB_SECTIONS = [pbSummarySection, pbTimelineSection, pbLootSection, pbSkillsSection];

  function breakdownButton(battle, p) {
    if (!battle.breakdowns || !battle.breakdowns[p.name]) return '';
    // on the site a link to the player's page (a new tab with ctrl or the middle button); elsewhere a button
    const base = document.documentElement.dataset.shareBase || '';
    const attrs = ' class="pb-btn" data-pb="' + h(p.name) + '" data-battle="' + battle.id + '" title="' + L('Ver a luta de {name}', { name: h(p.name) }) + '">' + ICON_TIMELINE;
    return base
      ? '<a href="' + h(base + '/jogadores/' + encodeURIComponent(p.name)) + '"' + attrs + '</a>'
      : '<button type="button"' + attrs + '</button>';
  }

  // the page's state: its element, the page shown (ctx), its sections' mounted parts, where the battle was
  let pbPage = null, pbState = null, pbMounted = [], pbScroll = 0, pbTitle = '';
  const pbOpen = () => !!(pbPage && !pbPage.hidden);

  function pbUnmount() {
    for (const m of pbMounted) if (m && m.dispose) m.dispose();
    pbMounted = [];
  }

  function pbInit() {
    pbPage = document.createElement('div');
    pbPage.className = 'pb-page';
    pbPage.hidden = true;
    pbPage.setAttribute('role', 'region');
    pbPage.setAttribute('aria-label', L('A luta do jogador'));
    (document.querySelector('main') || document.body).prepend(pbPage);
    pbPage.addEventListener('click', (e) => {
      if (!e.target.closest) return;
      if (e.target.closest('[data-pb-back]')) return closeBreakdown();
      if (e.target.closest('[data-pb-retry]') && pbWaiting) return pbWait(pbWaiting.battle, pbWaiting.name, pbWaiting.how);
      const nav = e.target.closest('[data-pb-go]');
      if (nav && pbState) return step(Number(nav.dataset.pbGo));
      // a moment picked anywhere on the page: the sections that can show it do
      const at = e.target.closest('[data-pb-at]');
      if (at) return pbMounted.forEach((m) => m && m.focus && m.focus(Number(at.dataset.pbAt)));
      for (const s of PB_SECTIONS) if (s.click && s.click(e, pbPage)) return;
    });
    document.addEventListener('keydown', (e) => {
      if (!pbOpen() || !pbState || (e.target.closest && e.target.closest('input, select, textarea'))) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
      if (e.key === 'Escape' && !document.querySelector('.dd.open')) closeBreakdown();
    });
    // the page follows the window's width (a window resized, a phone turned)
    window.addEventListener('resize', () => pbMounted.forEach((m) => m && m.resize && m.resize()));
    window.addEventListener('popstate', (e) => {
      const st = e.state;
      const target = st && st.pb != null ? data.battles[Number(st.battle)] : null;
      if (target) openBreakdown(target, st.pb, 'pop');
      else if (pbOpen()) hideBreakdown();
    });
  }

  // On the site the battle page has only what its tabs read of each player's page (html/payload.ts
  // breakdownsOf, lazy): the rest is fetched as the page opens, once per player.
  const pbLoads = new Map();
  function pbLoad(battle, name) {
    const key = battle.id + '|' + name;
    let load = pbLoads.get(key);
    if (!load) {
      load = fetch(panelUrl(battle.id, 'player', '&j=' + encodeURIComponent(name)))
        .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
        .then((html) => {
          const tpl = document.createElement('template');
          tpl.innerHTML = html;
          const json = tpl.content.querySelector('script[data-breakdown]');
          if (!json) throw new Error('sem a página do jogador');
          const b = battle.breakdowns[name];
          Object.assign(b, JSON.parse(json.textContent));
          delete b.lazy;
        })
        .catch((error) => { pbLoads.delete(key); throw error; });
      pbLoads.set(key, load);
    }
    return load;
  }
  // the page while its player's numbers come: the way back, and a line (or why they did not come, and again)
  let pbWaiting = null;
  function pbWait(battle, name, how) {
    if (!pbPage) pbInit();
    if (!pbOpen()) {
      pbScroll = window.scrollY;
      pbTitle = document.title;
      hideTip();
    }
    pbUnmount();
    const wait = pbWaiting = { battle, name, how };
    const back = '<div class="pb-top"><button type="button" class="pb-back" data-pb-back title="' + L('Voltar para a batalha (Esc)') + '">← ' + L('Voltar para a batalha') + '</button></div>';
    pbPage.innerHTML = back + '<p class="dim lazy-loading">' + L('Carregando…') + '</p>';
    pbPage.hidden = false;
    document.body.classList.add('pb-on');
    window.scrollTo(0, 0);
    pbLoad(battle, name).then(() => {
      // still the page asked for (not closed, nor another player's since)
      if (pbWaiting === wait && pbOpen()) openBreakdown(battle, name, how);
    }, (error) => {
      console.error('página do jogador sob demanda', error);
      if (pbWaiting !== wait || !pbOpen()) return;
      pbPage.innerHTML = back + '<p class="dim">' + L('Não foi possível carregar a página do jogador. ') + '<button type="button" class="chip-btn" data-pb-retry>' + L('Tentar de novo') + '</button></p>';
    });
  }

  /** how: 'push' (a click: the browser's back returns to the battle), 'pop' (the browser's own move), else the address is replaced. */
  function openBreakdown(battle, name, how) {
    const b = battle.breakdowns && battle.breakdowns[name];
    const p = battle.players.find((x) => x.name === name);
    if (!b || !p) return;
    if (b.lazy && data.panelsUrl) return pbWait(battle, name, how);
    pbWaiting = null;
    if (!pbPage) pbInit();
    pbUnmount();
    const allies = alliesOf(battle);
    const ctx = pbContext(battle, p, b, allies, allies.findIndex((x) => x.name === name));
    const pushed = how === 'push' || how === 'pop' || (pbState ? pbState.pushed : false);
    if (!pbOpen()) {
      pbScroll = window.scrollY;
      pbTitle = document.title;
      hideTip();
    }
    pbState = { ctx, pushed };
    pbPage.innerHTML = pbHeader(ctx) + '<div class="pb-body">' + PB_SECTIONS.map((s) => s.render(ctx)).join('') + '</div>';
    pbPage.hidden = false;
    document.body.classList.add('pb-on');
    document.title = p.name + ' · ' + pbTitle;
    window.scrollTo(0, 0);
    pbMounted = PB_SECTIONS.map((s) => {
      const root = pbPage.querySelector('[data-pb-section="' + s.id + '"]') || pbPage;
      return s.mount ? s.mount(root, ctx) : null;
    });
    const state = { pb: name, battle: battle.id };
    if (how === 'push') {
      try { history.pushState(state, '', location.href); } catch {}
      setAddress(playerPath(name));
    } else if (how !== 'pop') {
      setAddress(playerPath(name));
      try { history.replaceState(state, '', location.href); } catch {}
    }
  }
  function hideBreakdown() {
    pbUnmount();
    pbState = null;
    pbWaiting = null;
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
    const c = pbState && pbState.ctx;
    if (!c || !c.allies.length) return;
    const next = c.allies[(c.index + dir + c.allies.length) % c.allies.length];
    openBreakdown(c.battle, next.name, 'replace');
  }

  // the most present guild of a side
  const pbTopGuild = (list) => {
    const n = new Map();
    for (const x of list) if (x.guild) n.set(x.guild, (n.get(x.guild) || 0) + 1);
    const top = [...n].sort((x, y) => y[1] - x[1])[0];
    return top ? top[0] : '';
  };

  /** The page's top: the way back and the allies' arrows, whose numbers these are and from which battle. */
  function pbHeader(ctx) {
    const { battle, p, b, allies, index } = ctx;
    const nav = allies.length > 1
      ? ('<div class="pb-nav"><button type="button" data-pb-go="-1" title="' + L('Aliado anterior (←)') + '" aria-label="' + L('Aliado anterior') + '">‹</button><span>') + (index + 1) + ' / ' + allies.length + ('</span><button type="button" data-pb-go="1" title="' + L('Próximo aliado (→)') + '" aria-label="' + L('Próximo aliado') + '">›</button></div>')
      : '';
    // where and when: the battle's own header
    const meta = document.querySelector('section.battle[data-battle="' + battle.id + '"] .fh-meta');
    const zone = meta && meta.querySelector('b') ? meta.querySelector('b').textContent : '';
    const when = meta && meta.querySelector('span') ? meta.querySelector('span').textContent : '';
    const ours = pbTopGuild(battle.players.filter((x) => x.friendly)), theirs = pbTopGuild(battle.players.filter((x) => !x.friendly));
    const matchup = ours || theirs ? '<b>' + h(ours || L('Nós')) + '</b> <span class="dim">' + L('vs') + '</span> <b>' + h(theirs || L('Eles')) + '</b>' : '';
    const fightLine = [matchup, zone ? h(zone) : '', when ? h(when) : ''].filter(Boolean).join('<span class="pb-sep">·</span>');
    return '<div class="pb-top"><button type="button" class="pb-back" data-pb-back title="' + L('Voltar para a batalha (Esc)') + '">← ' + L('Voltar para a batalha') + '</button>'
      + '<div class="pb-head-actions">' + nav + (shareBase ? ('<button type="button" class="pb-share" data-share-copy title="' + L('Copia o link direto para a luta deste jogador') + '">' + L('Copiar link') + '</button>') : '') + '</div></div>'
      + '<header class="pb-hero"><p class="pb-kicker">' + L('Dados individuais do jogador nesta batalha') + '</p>'
      + '<div class="pb-who">' + who(p, 56) + '<div class="pb-tags"><span class="badge tone-neutral">' + h(L(ptRole(b.role))) + '</span>' + (p.guild ? '<span class="badge tone-neutral">' + h(p.guild) + '</span>' : '') + '</div></div>'
      + (fightLine ? '<p class="pb-context">' + L('Batalha') + ': ' + fightLine + '</p>' : '') + '</header>';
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
`
