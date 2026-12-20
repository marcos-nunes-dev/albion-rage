// Part of the report's browser script (client.ts): the styles' labels, the friendly addresses, the reader's style settings.
// It runs in the script's one scope, after the parts before it (client.ts lists the order). Plain JavaScript
// in a string: no backticks.

export const SETTINGS_JS = String.raw`
  // --- fight styles (analysis/styles.ts): with a count (each drop judged), without one (brawl: pressure,
  // focus, presence) or mixed (each group by its own reading). The report keeps both readings: the page
  // opens on the detected style and the reader switches or regroups here, kept in this browser and in the
  // link. Nothing is analyzed again.
  const MODE_LABEL = { count: L('Com contagem'), brawl: L('Sem contagem'), mixed: L('Misto') };
  const MODE_PARAM = { count: 'contagem', brawl: 'brawl', mixed: 'misto' };
  const PARAM_MODE = { contagem: 'count', brawl: 'brawl', misto: 'mixed' };
  const STYLE_LABEL = { count: L('Com contagem'), brawl: 'Brawl', heal: L('Cura'), support: L('Suporte'), mount: L('Montaria de batalha') };
  const ARMOR_LABEL = { cloth: L('pano'), leather: L('couro'), plate: L('placa'), other: '?' };
  // --- the site's friendly addresses: each tab and each player's fight has its own path under the
  // battle's (…/jogadores, …/eventos, …/jogadores/Nome), kept in the address bar so whatever is on
  // screen can be shared. Elsewhere (the CLI's file, a session's report) the tab stays in the #hash.
  const shareBase = document.documentElement.dataset.shareBase || '';
  // each tab's address part (tabs.ts REPORT_TABS)
  const TAB_SLUG = data.tabSlugs;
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
  // read by their job in either reading (analysis styles.ts PlayerStyle): healers, supports, a battle mount's rider
  const fixedRole = (battle, name) => { const b = baseStyle(battle, name); return b === 'heal' || b === 'support' || b === 'mount'; };
`
