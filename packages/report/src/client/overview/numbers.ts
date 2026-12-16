// Part of the report's browser script (client.ts): the numbers of the stretch shown: players' sums, seen, score, drops, the KPIs, the sides.
// It runs in the script's one scope, after the parts before it (client.ts lists the order). Plain JavaScript
// in a string: no backticks.

export const OVERVIEW_NUMBERS_JS = String.raw`
  // --- the numbers of the stretch shown -------------------------------------------------------
  // Cards, us × them, players and comps are drawn here from the data: for the whole fight, or for
  // the stretch picked on the fight chart (each player's numbers come per time slice).
  const COLS = ['damageToPlayers', 'healing', 'overhealing', 'damageTaken', 'ccTotalSeconds', 'potions', 'foods', 'kills', 'deaths', 'pierceApplications', 'pushesCaused', 'damageFromOpponents', 'ccReceivedSeconds'];
  const KINDS = { attack: [L('ataque'), L('ataques')], counter: [L('contra-drop'), L('contra-drops')], trade: [L('troca'), L('trocas')], defense: [L('defesa'), L('defesas')] };
  const ranges = new Map();
  const num = (v) => Math.round(v).toLocaleString(LOCALE);
  const short = (v) => (v >= 10000 ? Math.round(v / 1000) + 'k' : num(v));
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  const pctOf = (v) => Math.round(v * 100) + '%';
  // the share of the healing that went on full health (analysis util.ts overhealShare), null with no healing
  const overhealShare = (healing, overheal) => ((healing || 0) + (overheal || 0) > 0 ? (overheal || 0) / ((healing || 0) + (overheal || 0)) : null);
  // a drop accuracy's tone: the player's notes' thresholds (analysis breakdown.ts DROPS_GOOD / DROPS_WARN)
  const toneOf = (score) => (score == null ? 'neutral' : score >= data.dropsGood ? 'good' : score >= data.dropsWarn ? 'warn' : 'bad');
  const ringHtml = (score) => score == null
    ? '<span class="ring ring-sm tone-neutral" style="--p:0"><span>—</span></span>'
    : '<span class="ring ring-sm tone-' + toneOf(score) + '" style="--p:' + Math.round(score * 100) + '"><span>' + Math.round(score * 100) + '<small>%</small></span></span>';
  const inRange = (range, a, b) => !range || (b >= range[0] && a <= range[1]);

  // per player: their numbers in the stretch, and whether they were there at all
  function playersIn(battle, range) {
    const s = battle.series;
    const out = [];
    for (const p of battle.players) {
      if (!range || !s) { out.push(Object.assign({}, p, { m: p.metrics })); continue; }
      const first = Math.floor(range[0] / s.sliceSeconds), last = Math.floor(range[1] / s.sliceSeconds);
      const slices = new Set();
      for (let i = first; i <= last; i++) slices.add(i);
      const { m, active, seen } = metricsIn(battle, p.name, slices);
      // ours: anyone there; theirs: only who fought us in the stretch (analysis report.ts inFight)
      const fought = foughtIn(m)
        || battle.falls.some((f) => f.sec >= range[0] && f.sec <= range[1] && (f.victim === p.name || f.by === p.name));
      if (p.friendly ? active || seen : fought) out.push(Object.assign({}, p, { m }));
    }
    return out;
  }
  // a player's numbers in some slices of the series (a stretch, or the moments we fought one group of theirs):
  // the one recount from the per-slice series, its "visto" too; active: did something there; seen: seen there
  function metricsIn(battle, name, slices) {
    const s = battle.series;
    const m = { coverage: 0 };
    for (const c of COLS) m[c] = 0;
    let active = false;
    for (const row of s.players[name] || []) {
      if (!slices.has(row[0])) continue;
      active = true;
      // reports from before a column existed have shorter rows
      for (let i = 0; i < COLS.length; i++) m[COLS[i]] += row[i + 1] || 0;
    }
    let seen = 0;
    for (const slice of s.seen[name] || []) if (slices.has(slice)) seen++;
    m.coverage = seenIn(battle, name, slices);
    return { m, active, seen };
  }
  // "visto" in a stretch, slice by slice (analysis presence.ts seenShare): of the fighting slices in which the
  // player was alive (dead: breakdown.dead), the ones some recorder saw them in
  function seenIn(battle, name, slices) {
    const s = battle.series, sl = s.sliceSeconds, fs = fightSlicesOf(battle, sl);
    const bd = battle.breakdowns && battle.breakdowns[name];
    const dead = (bd && bd.dead) || [];
    const seen = new Set(s.seen[name] || []);
    let alive = 0, visible = 0;
    for (const i of slices) {
      if (fs.size && !fs.has(i)) continue;
      if (dead.some((x) => i * sl + sl / 2 >= x[0] && i * sl + sl / 2 <= x[1])) continue;
      alive++;
      if (seen.has(i)) visible++;
    }
    return alive ? Math.round(visible / alive * 100) / 100 : 1;
  }
  // took part in the fight (analysis report.ts inFight): hurt or was hurt by the other side, healed, controlled
  // or was controlled, killed, died or went down
  const foughtIn = (m) => (m.damageToPlayers || 0) + (m.damageFromOpponents || 0) + (m.healing || 0) + (m.overhealing || 0) + (m.ccTotalSeconds || 0) + (m.ccReceivedSeconds || 0) + (m.kills || 0) + (m.deaths || 0) + (m.knockdowns || 0) + (m.knockedDown || 0) > 0;
  // a group of the other side this big is a real part of it (analysis report.ts REAL_GROUP)
  const REAL_GROUP = data.realGroup;
  // this many allies with their hits out of view: our damage is undercounted (analysis breakdown.ts UNDERCOUNT_ALLIES)
  const UNDERCOUNT_ALLIES = data.undercountAllies;
  const phasesIn = (battle, range) => battle.phases.filter((p) => inRange(range, p.startSec, p.endSec));
  const fallsIn = (battle, range) => battle.falls.filter((f) => !range || (f.sec >= range[0] && f.sec <= range[1]));
  const sum = (list, key) => list.reduce((n, p) => n + (p.m[key] || 0), 0);

  // the score: the whole fight's as the analysis recorded it (totals.ts battleScore); a stretch, or one group
  // of theirs (focus), counted the same way from the falls in it
  function score(battle, range, players) {
    const falls = fallsIn(battle, range);
    const whole = !range && battle.score;
    const kills = whole ? battle.score.kills : battle.falls.length || !players ? falls.filter((f) => !f.ours && f.type === 'death').length : sum(players.filter((p) => !p.friendly), 'deaths');
    const deaths = whole ? battle.score.deaths : battle.falls.length || !players ? falls.filter((f) => f.ours && f.type === 'death').length : sum(players.filter((p) => p.friendly), 'deaths');
    const verdict = kills > deaths ? [SIDE ? h(SIDE.label) + L(' venceu a troca') : L('vencemos a troca'), 'good'] : kills === deaths ? [L('troca empatada'), 'warn'] : [SIDE ? h(SIDE.label) + L(' perdeu a troca') : L('perdemos a troca'), 'bad'];
    return { kills, deaths, verdict };
  }

  // The drop accuracy (analysis totals.ts battleDrops, evaluate.ts tally): each of our judged drops' players
  // right out of those who could. The whole fight as shown by default is the analysis' own number; a stretch,
  // or the reader's own setup of who played without a count, is counted the same way here.
  // how much of the fight a player has to be seen in (analysis presence.ts SEEN_*): barely (nothing counts against
  // them), partly (numbers not toned good or bad), well (nothing to say)
  const SEEN = data.seen;
  const NOT_GRADED = new Set(data.notGraded);
  // who is left out of a drop's accuracy: the statuses the analysis does not grade (evaluate NOT_GRADED), by their
  // labels (the anchor is graded as a use; "não precisou" is a defense's)
  const excusedLabels = () => [...NOT_GRADED].filter((k) => k !== 'anchor' && k !== 'calm' && data.status[k])
    .map((k) => data.status[k].label.toLowerCase()).join(', ');
  function dropTally(battle, range) {
    const own = settingsOf(battle);
    if (!range && battle.drops && !own.mode && !Object.keys(own.players).length) return battle.drops;
    const out = { drops: 0, judged: 0, good: 0, graded: 0, excused: 0 };
    for (const p of phasesIn(battle, range)) {
      if (!p.attack) continue;
      out.drops++;
      if (p.attack.otherGroup || p.attack.burst) continue;
      out.judged++;
      for (const r of p.attack.players) {
        if (lensOf(battle, r.name) === 'brawl') continue;
        if (NOT_GRADED.has(r.status)) { if (r.status !== 'anchor') out.excused++; continue; }
        out.graded++;
        if (r.status === 'ok' && !r.outlier && !r.wrongDirection) out.good++;
      }
    }
    return out;
  }

  function kpisView(battle, range, players) {
    const phases = phasesIn(battle, range);
    // of the comp's players who could drop (skill ready, within reach), how many did not: a fact beside the accuracy.
    // The analysis decided it ('notUsed'); the page never measures the distance again
    let missedChance = 0;
    for (const p of phases) if (p.attack) for (const r of p.attack.players) {
      if (lensOf(battle, r.name) === 'brawl') continue;
      if (r.castMs == null && r.status === 'notUsed') missedChance++;
    }
    const dt = dropTally(battle, range);
    const kinds = ['attack', 'counter', 'trade', 'defense'].map((k) => [k, phases.filter((p) => p.kind === k).length]).filter((x) => x[1] > 0)
      .map((x) => '<span class="kind-' + x[0] + '">' + x[1] + ' ' + KINDS[x[0]][x[1] === 1 ? 0 : 1] + '</span>').join('');
    const ours = players.filter((p) => p.friendly);
    // our side's "visto" on average: the analysis' own for the whole fight (totals.ts), else over the stretch's allies
    const whole = !range && battle.coverage && ours.length === battle.players.filter((p) => p.friendly).length;
    const coverage = whole ? battle.coverage.ours : ours.length ? ours.reduce((n, p) => n + p.m.coverage, 0) / ours.length : 0;
    // allies with no drop role (healers, supports) are not counted: say who
    const outside = ours.some((p) => p.role) ? ours.filter((p) => !p.role) : [];
    const outsideLine = outside.length ? '<br><span title="' + h(outside.map((p) => p.name).join(', ')) + '">' + plural(outside.length, L('aliado'), L('aliados')) + (L(' sem função de drop (cura, suporte; não contados)') + '</span>') : '';
    const mode = modeOf(battle);
    // a big alliance: most drops are other guilds' (other callers), judged in none: say how many were ours
    const groupLine = dt.judged < dt.drops
      ? '<br><span class="dim">' + L('{n} de {of} drops do nosso grupo de call: os outros, de outros callers, não são julgados', { n: dt.judged, of: dt.drops }) + '</span>'
      : '';
    const accuracy = dt.graded ? dt.good / dt.graded : null;
    const goodLine = dt.graded ? L('{n} de {of} certos', { n: dt.good, of: dt.graded }) : L('nenhum drop avaliável');
    const missedLine = missedChance ? '<br>' + missedChance + L(' podiam e não usaram') : '';
    const excused = L('Não entram na conta: {list}.', { list: excusedLabels() });
    // the players' table says the same of each one (players.ts coverage): alive, the whole fight, a light copy not
    const COVERAGE_TIP = [
      L('Quanto da luta vimos dos nossos: em média, a parte do tempo vivo em que algum gravador recebia o que cada aliado fazia.'),
      L('100% = vimos todos os nossos a luta inteira: dá para afirmar quem estava e o que cada um fez (dano, cura, skills, CC, quedas e mortes). Só um acerto num alvo longe de todos os gravadores pode escapar.'),
      L('Cobertura não é posição: o jogo só manda a posição de quem grava. Por isso pode haver julgamento sem dado mesmo com 100%.'),
      L('Abaixo de 100%, o que o jogador fez longe dos gravadores não aparece. Quem mandou só a cópia light conta só quando outro gravador o via. Mais gente gravando = mais cobertura.'),
    ].join('\n\n');
    // what had no data on our side (analysis totals.ts unseenOf), the whole fight: shown, with the nudge to record
    const un = !range && battle.unseen;
    // what each part means, said in the "i": a verdict with no data is mostly a position the game never sent
    const UNSEEN_TIP = un ? [
      un.verdicts ? L('Julgamento sem dado: drop ou defesa em que não dá para dizer se o jogador errou, porque faltou saber onde ele estava, se o golpe acertou, ou nenhum gravador o via. Não conta como erro.') : '',
      un.verdicts ? L('Por que falta posição com cobertura alta: o jogo não manda em tempo real a posição dos outros jogadores, só a de quem grava. A dos outros só aparece num evento que mostra onde ele estava: uma skill mirada nele (cura, ataque) ou um empurrão. Sem isso perto do drop, não dá para saber se estava no alcance.') : '',
      un.verdicts ? L('Um julgamento por função: quem tem duas defesas conta duas vezes.') : '',
      un.players ? L('Pouco vistos: aliados que os gravadores viram em menos de {p} da luta.', { p: pctOf(SEEN.partial) }) : '',
      L('Mais gente gravando diminui isso: quem grava tem a própria posição sempre.'),
    ].filter(Boolean).join('\n\n') : '';
    const unseenLine = un && (un.players || un.verdicts)
      ? '<br><span class="t-warn">' + [un.players ? L('{n} de {of} dos nossos pouco vistos', { n: un.players, of: un.of }) : '', un.verdicts ? (un.verdicts === 1 ? L('1 julgamento sem dado') : L('{n} julgamentos sem dado', { n: un.verdicts })) : ''].filter(Boolean).join(' · ')
        + '</span>' + tip(UNSEEN_TIP)
      : '';
    const coverageKpi = ('<div class="kpi"><span class="kpi-label">' + L('Cobertura')) + tip(COVERAGE_TIP) + '</span><b>' + pctOf(coverage) + '</b><span class="kpi-sub">' + plural(battle.recorderCount, L('gravador'), L('gravadores')) + unseenLine + '</span></div>';
    // the pressure as the Brawl tab reads it (its windows, the healing on the enemies we hit), for our whole
    // side or, narrowed to our guild, for it
    const pr = pressureIn(battle, range, ours.length === battle.players.filter((p) => p.friendly).length ? null : new Set(ours.map((p) => p.name)));
    const dealt = pr ? pr.dealt : 0, healedBack = pr ? pr.healedBack : 0;
    const pressureKpi = ('<div class="kpi"><span class="kpi-label">' + L('Dano × cura deles')) + tip(L('Nas janelas de luta (os dois lados trocando dano): o nosso dano nos inimigos dividido pela cura que esses mesmos inimigos receberam. Abaixo de 1×, a cura deles apagou o nosso dano: num brawl, é o primeiro número a olhar. A cura deles é só a vista pelos gravadores, então a real é maior.') + ' ' + (mode === 'mixed' ? L('A aba Brawl mostra o mesmo número para cada grupo que jogou sem contagem.') : L('É o mesmo número da aba Brawl.'))) + '</span><b class="' + (healedBack && dealt / healedBack >= 1 ? 't-good' : 't-warn') + '">' + (healedBack ? (dealt / healedBack).toLocaleString(LOCALE, { maximumFractionDigits: 1 }) + '×' : '—') + '</b><span class="kpi-sub">' + short(dealt) + L(' de dano · ') + short(healedBack) + (L(' de cura deles') + '</span></div>');
    if (mode === 'brawl') {
      const engages = phases.filter((p) => p.kind === 'defense' || p.kind === 'trade').length;
      return pressureKpi + ('<div class="kpi"><span class="kpi-label">' + L('Engages deles')) + tip(L('Os drops deles em nós (e as trocas, quando os dois lados dropam juntos). Num brawl, são o que a aba Defesas julga: quem foi pego e como reagiu.')) + '</span><b>' + engages + ('</b><span class="kpi-sub">' + L('na aba Defesas') + '</span></div>') + coverageKpi;
    }
    if (mode === 'mixed') return ('<div class="kpi"><span class="kpi-label">' + L('Acerto nos drops')) + tip(L('Só de quem jogava com contagem (aba Configuração): em cada drop nosso, dos jogadores com função de drop que podiam dropar, quantos droparam certo (na hora e no ponto do drop).') + ' ' + excused) + '</span><div class="kpi-row">' + ringHtml(accuracy) + '<span class="kpi-sub">' + goodLine + missedLine + groupLine + '</span></div></div>' + pressureKpi + coverageKpi;
    return ('<div class="kpi"><span class="kpi-label">' + L('Acerto nos drops')) + tip(L('Em cada drop nosso, dos jogadores com função de drop que podiam dropar, quantos droparam certo: na hora, no ponto do drop e na direção dele.') + ' ' + excused + ' ' + L('É o mesmo acerto da aba Drops, do documento para IA e da imagem do link.')) + '</span><div class="kpi-row">' + ringHtml(accuracy)
      + '<span class="kpi-sub">' + goodLine + missedLine + groupLine + outsideLine + '</span></div></div>'
      + ('<div class="kpi"><span class="kpi-label">' + L('Fases')) + tip(L('Cada momento em que um lado dropou no outro, achado por uma rajada de dano de vários jogadores juntos (e pelos sinais da sessão, quando há). Ataque: nosso drop. Contra-drop: nosso drop respondendo ao deles. Troca: os dois no mesmo instante. Defesa: eles dropam em nós.')) + '</span><b>' + phases.length + '</b><span class="kpi-sub kinds-line">' + kinds + '</span></div>'
      + coverageKpi;
  }

  function sides(battle, range) {
    // the effective ones (they took something off) when the report has them, as the side-by-side panel shows: per
    // player, so a focus on a guild or group reads them too (sideRows)
    const done = cleansDone(battle, range);
    if (done) return {
      ours: { purges: sum1(done.purge.ours), cleanses: sum1(done.cleanse.ours) },
      theirs: { purges: sum1(done.purge.theirs), cleanses: sum1(done.cleanse.theirs) },
    };
    // older reports: known per side, not per guild: against one group of the other side, not known
    if (battle.sidesUnknown) return null;
    const out = { ours: { purges: 0, cleanses: 0 }, theirs: { purges: 0, cleanses: 0 } };
    if (!range || !battle.series) return battle.sides ? battle.sides : null;
    const s = battle.series;
    for (const side of ['ours', 'theirs']) for (const row of s.sides[side]) {
      const at = row[0] * s.sliceSeconds;
      if (!inRange(range, at, at + s.sliceSeconds)) continue;
      out[side].purges += row[1];
      out[side].cleanses += row[2];
    }
    return out;
  }

`
