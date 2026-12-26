// Part of the report's browser script (client.ts): the guided tour on a first visit (and the end of the script).
// It runs in the script's one scope, after the parts before it (client.ts lists the order). Plain JavaScript
// in a string: no backticks.

export const TOUR_JS = String.raw`
  // --- first visit: a guided tour of the page (on the site only, once per browser) -----------------
  // A corner card asks whether it is the reader's first time; yes walks through the page with the rest
  // darkened around each part. Either answer is kept: the card never comes back (the ? in the header
  // replays the tour).
  // a new key when the tour changes a lot: it is offered again to who saw the old one
  const TOUR_KEY = 'ang-tour-2';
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
        body: L('Cada estilo de luta é analisado de um jeito. O relatório deduz qual foi pelo ritmo das skills (soltaram juntas ou cada um na sua hora), por onde caiu o nosso dano e pelo que foi marcado no envio, e marca a opção com <b>detectado</b>.') + ' ' + guess
          + '<ul><li>' + L('<b>Com contagem</b>: o caller conta e todo mundo solta as skills grandes juntas (o drop). O relatório olha cada drop nosso: quem usou, quem não usou e por quê.') + '</li>'
          + '<li>' + L('<b>Sem contagem</b> (brawl): sem drop combinado, cada um vai batendo. O relatório olha se o nosso dano venceu a cura deles, se o grupo bateu no mesmo alvo e quem ficou sem lutar.') + '</li>'
          + '<li>' + L('<b>Misto</b>: parte do grupo jogou na contagem e parte no brawl. Aparece a aba <b>Configuração</b> para dizer quem jogou em cada estilo.') + '</li></ul>'
          + L('Se o palpite estiver errado, clique no certo. Isso só muda o que você vê: não apaga nem estraga nada.') } : null,
      { el: one('.panel.rhythm'), keep: 'bottom', title: L('O ritmo da luta também é um filtro'),
        body: L('O gráfico mostra a luta do começo ao fim: para cima, o dano que causamos; para baixo, o que levamos. Em cima ficam os drops e engages, os inimigos abatidos (●) e os aliados mortos (✕).')
          // our mounted retreats (analysis retreats.ts): only drawn when one of ours stayed on foot and died after one
          + (data.battles.some((b) => b.retreats && b.retreats.length) ? ' ' + L('A linha tracejada é uma retirada montada nossa; o balão diz quem ficou a pé e morreu depois, e o que o dado mostra até a queda. É fato, não erro.') : '') + '<br><br>'
          + L('<b>Arraste as pontas da barrinha embaixo do gráfico</b> para escolher só um pedaço da luta (por exemplo, só a primeira briga). <b>Tudo o que está abaixo do gráfico</b> passa a contar só esse pedaço. Para voltar, clique em <b>ver a luta inteira</b>.') },
      { el: one('.tabs'), tab: true, title: L('As abas'), before: () => openTab('overview'),
        body: L('Daqui para baixo, cada aba mostra a luta por um ângulo diferente. Vamos passar por elas.') },
      tab('overview', L('Visão geral: nós contra eles'),
        L('<b>Quem estava na luta</b>, por aliança e guilda, com um filtro para comparar só contra uma delas. Depois os dois lados lado a lado: abates, dano, cura, CC, poções, os purges e cleanses <b>efetivos</b> (só os que tiraram algo), os silêncios que pegaram e o dano refletido pela Demoníaca, com quem fez cada um. A barra de cada linha mostra quem ficou com a maior parte.') + '<br><br>'
        + L('<b>Função × função</b>: cada função nossa contra a mesma deles (tanques, suportes, curadores, DPS), por minuto na luta. Tudo aqui é o que os gravadores viram: quanto mais gente gravando, mais completo.')),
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
        + L('Clique num cartão para abrir. No nosso drop: quem usou a skill <b>na hora</b>, <b>atrasado</b>, <b>adiantado</b> ou <b>fora do ponto</b> (os três contam contra o acerto), quem não usou ou errou, e quem não conta e por quê ({why}). E quantos caíram logo depois. Quando um CC abriu sozinho antes do grosso, o cartão diz quem abriu e quanto antes: o tempo de cada um conta a partir do grosso. Na defesa: quem foi pego, quem se defendeu e quem morreu. Em cada fase, <b>Silêncio e reflexo</b>: quem silenciou quem e quanto a Demoníaca devolveu. Numa aliança, cada guilda com o próprio caller tem os drops dela (<b>Drops de</b>).', { why: excusedLabels() }) + '<br><br>'
        + L('As cores: <span class="t-good">verde-água</span> é bom, <span class="t-warn">amarelo</span> é atenção, <span class="t-bad">vermelho</span> é erro ou morte e cinza não conta contra ninguém.')),
      tab('players', L('Jogadores'),
        L('Cada aliado e cada inimigo numa tabela: dano, cura, dano recebido, CC, silêncios, dano refletido, abates, mortes, poções. Clique no título de uma coluna para ordenar.') + '<br><br>'
        + L('O ícone ao lado do nome abre <b>a página do jogador</b>: os números dele, uma linha do tempo com cada skill que usou, o loot e o que dá para melhorar. A <b>bolsinha</b> ao lado do nome mostra quem pegou itens do chão (apagada: morreu depois). Cobertura em amarelo e sublinhada quer dizer que ele foi pouco visto: os números dele estão incompletos.')),
      tab('comps', 'Comps',
        L('A comp de cada lado, por guilda: as armas por função (clique numa função para ver só ela), quantos jogadores para cada curador e a build de cada um (equipamento, skills, poção, comida) com as trocas de equipamento no mapa. Filtre por jogador ou guilda no topo.')),
      tab('events', L('Eventos'),
        L('Toda morte nossa e todo inimigo que derrubamos, em ordem, com o que aconteceu nos {s} s antes: quem bateu, que CC pegou e quem tentou ajudar. Use os filtros para ver só as nossas mortes, ou busque um nome.', { s: data.fallBeforeS })),
      mode === 'mixed' ? tab('config', L('Configuração'),
        L('Só aparece em luta mista. Diga quem jogou na contagem e quem jogou no brawl: cada um passa a ser analisado do jeito certo.')) : null,
      { el: () => document.querySelector('.tour-help'), title: L('Pronto!'), before: () => openTab('overview'),
        body: L('Na dúvida, passe o mouse em qualquer <b>i</b>, ou pergunte à IA. Para ver este tour de novo, clique aqui.') },
    ];
    // only what is on screen: hidden itself or inside something hidden, nothing to light
    return steps.filter((s) => s && (!s.el || (s.el() && !s.el().hidden && s.el().getClientRects().length > 0)));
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
    // the tour shows the battle: a player's page open over it goes first (its parts would light empty spots)
    if (pbOpen()) hideBreakdown();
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
