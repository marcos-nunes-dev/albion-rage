// Part of the report's browser script (client.ts): role against role (our healers against theirs…), per minute in combat.
// It runs in the script's one scope, after the parts before it (client.ts lists the order). Plain JavaScript
// in a string: no backticks.

import { damageLostIn } from '@ang/analysis'

// the analysis' own stretch reading (damage-down.ts damageLostIn), its source put in the script: never rewritten here
const DAMAGE_LOST_IN_JS = `
  const damageLostIn = (${damageLostIn.toString()});
`

export const OVERVIEW_DUEL_JS =
  DAMAGE_LOST_IN_JS +
  String.raw`
  // --- role against role: our healers against theirs, our tanks against theirs… Rates per minute IN COMBAT
  // (the 5 s slices in which the player dealt, took, healed or controlled), the same for both sides: the
  // recorders' side is seen the whole fight (regrouping too), theirs mostly while fighting us, so totals
  // and "per minute seen" would favor one side. A role's rate pools its players (sum / summed combat
  // time): a player who hit once in one slice does not pull it.
  // the same minimum as the player's page (analysis breakdown.ts MIN_ACTIVE_S)
  const DUEL_MIN_ACTIVE_S = data.minActiveS;
  // Cards built when opened, not with the page: a big fight's lines (every player of each role, both
  // sides) held over 1 MB of cards, built again at every stretch picked on the chart.
  const lazyTips = new Map();
  const lazyCardBtn = (key, build, label) => {
    lazyTips.set(key, build);
    return '<button type="button" class="card-btn" aria-label="' + h(label) + '" data-tip-lazy="' + h(key) + '">' + ICON_PEOPLE + '</button>';
  };
  const DUEL_BELOW = 0.7;
  const DUEL_EVEN = 0.1;
  // What each role is judged by, fair across sides and sizes. Raw output follows the fight, not the player:
  // healers heal what their side takes (a side that takes little heals little), tanks take what the enemy
  // deals, CC is summed per target (more enemies, more seconds per skill), kills per DPS fall with more
  // DPS. So the main line of each role is a share of its own side's fight where it can be; raw rates stay
  // as context (no winner) or rank the players inside the role.
  //   rate: role sum / role minutes in combat · of: role sum / the side's sum of another number
  //   killShare: role kills / the other side's deaths · sideRate: the side's sum / the side's minutes in combat
  // under 1%, two decimals (a big fight spreads a tank's control over 200 enemies)
  const pct1 = (v) => (v * 100).toLocaleString(LOCALE, { maximumFractionDigits: v < 0.01 ? 2 : 1 }) + '%';
  const DEATHS = (label) => ({ kind: 'perPlayer', key: 'deaths', label, tip: L('Média de mortes por jogador da função.'), better: 'less' });
  // control: the role's CC seconds over the other side's time in combat, per player of the role: how much of
  // the enemy's fighting each one kept under CC. CC per minute grows with the size of the other side (an
  // area skill catches more targets); this does not.
  const CONTROL = (label, tipText) => ({ kind: 'control', key: 'ccTotalSeconds', label, unit: L('% do combate deles'), tip: tipText, better: 'more', fmt: pct1 });
  // What decides each role is what does not follow the fight itself, and it depends on the style: a
  // tank on a count opens (control), in a brawl holds the front (load). The rest of each role's lines are
  // context (no winner).
  function duelMetrics(role, mode) {
    if (role === 'Cura') return {
      rows: [
        { kind: 'of', key: 'healing', of: 'damageFromOpponents', label: L('Cura devolvida'), unit: L('% do dano tomado'), tip: L('A cura dos curadores dividida pelo dano que o próprio lado tomou do outro lado, no mesmo período. Um curador só cura o que o time toma: um lado que tomou pouco dano cura pouco. Esta é a medida justa entre os lados: quanto do dano recebido eles devolveram.'), better: 'more', fmt: pctOf },
        { kind: 'sideRate', key: 'damageFromOpponents', label: L('Dano que o lado tomou por min'), tip: L('O dano que o lado tomou do outro lado, por jogador e por minuto na luta: o trabalho que os curadores tiveram.'), better: 'none' },
        { kind: 'rate', key: 'damageFromOpponents', label: L('Dano nos curadores por min'), tip: L('Dano que cada curador tomou do outro lado por minuto na luta. Alto: o inimigo mergulhou neles e a frente não protegeu.'), better: 'none' },
        { kind: 'overheal', label: 'Overheal', unit: L('% da cura'), tip: L('Parte da cura que caiu em quem já estava cheio. Normal ficar alto numa luta grande com cura em área: é contexto, não placar.'), better: 'none', fmt: pctOf },
        DEATHS(L('Mortes por curador')),
      ],
    };
    if (role === 'Tanque / engage') {
      const control = CONTROL(L('Controle por tanque'), L('Quanto do tempo na luta do inimigo cada tanque manteve sob CC (os segundos de CC divididos pelo tempo na luta do outro lado). Não cresce com o tamanho da zerg inimiga, como o CC por minuto. Numa luta com contagem é o trabalho do tanque: abrir o engage prendendo.'));
      const load = { kind: 'load', key: 'damageFromOpponents', label: L('Carga por tanque'), tip: L('Quanto cada tanque tomou do dano do outro lado comparado a um jogador médio do próprio lado: 2× = o dobro. Frente segurando: o dano cai nos tanques, não na backline. Num brawl é o trabalho do tanque. Não depende do tamanho das zergs, de quantos tanques cada lado levou nem de quanto o inimigo bate.'), better: 'more', fmt: (v) => v.toLocaleString(LOCALE, { maximumFractionDigits: 1 }) + '×' };
      const brawl = mode === 'brawl';
      return {
        rows: [
          ...(brawl ? [load, control] : [control, load]),
          { kind: 'side', key: 'reflected', label: L('Dano refletido do lado'), tip: L('Dano que as Armaduras Demoníacas do lado devolveram em quem bateu, no trecho, creditado a quem usou a Demoníaca (dois ou mais juntos: dividido igual).'), better: 'none', fmt: (v) => short(v) },
          DEATHS(L('Mortes por tanque')),
        ],
      };
    }
    if (role === 'Suporte') return {
      rows: [
        CONTROL(L('Controle por suporte'), L('Quanto do tempo na luta do inimigo cada suporte manteve sob CC. Suportes de escudo, limpeza e purge (Arcano, Juramentados) controlam pouco: a ajuda deles aparece nas Defesas e nas linhas de purge e limpeza.')),
        { kind: 'rate', key: 'pierceApplications', label: L('Debuffs por min'), tip: L('Reduções de resistência aplicadas no outro lado por minuto na luta (o trabalho das curses e dos debuffers).'), better: 'none', fmt: (v) => v.toLocaleString(LOCALE, { maximumFractionDigits: 1 }) },
        { kind: 'side', key: 'purges', label: L('Purges do lado'), tip: L('Inimigos que perderam um buff, escudo ou velocidade para o lado inteiro (suportes e quem mais purgou), no trecho: só os purges que tiraram algo.'), better: 'none', fmt: (v) => num(v) },
        { kind: 'side', key: 'cleanses', label: L('Limpezas do lado'), tip: L('Aliados que tiveram CC ou debuff tirado pelo lado inteiro (suportes, curadores e quem mais limpou), no trecho: só as limpezas que tiraram algo.'), better: 'none', fmt: (v) => num(v) },
        { kind: 'side', key: 'silenced', label: L('Silêncios do lado'), tip: L('Inimigos silenciados pelo lado inteiro (Orbe Arcano, Urro de Batalha, Choque Mágico…), no trecho: cada inimigo conta um por uso, só quando o silêncio pegou.'), better: 'none', fmt: (v) => num(v) },
        DEATHS(L('Mortes por suporte')),
      ],
    };
    return {
      rows: [
        { kind: 'rate', key: 'damageToPlayers', label: L('Dano por min na luta'), tip: L('Dano em jogadores do outro lado por minuto na luta.'), better: 'more' },
        { kind: 'killShare', key: 'kills', label: L('Parte dos golpes finais'), unit: L('% das mortes deles'), tip: L('Abates dos DPS divididos pelas mortes do outro lado: quanto dos abates do lado foi deles. Por jogador, cairia quanto mais DPS o time tivesse.'), better: 'more', fmt: pctOf },
        DEATHS(L('Mortes por DPS')),
      ],
    };
  }
  // each role's players, as every surface names them (analysis weapon-roles.ts ROLE_PLURAL)
  const DUEL_ROLE_NAME = data.rolePlural;
  // each player's seconds in combat in the stretch: "na luta" as the analysis reads it (breakdown.ts inFightOf,
  // series.active: alive, seen, near their own action), the player's page "Na luta"; older reports, the slices
  // in which they dealt, took from the other side, healed or controlled
  function combatSeconds(battle, range, name) {
    const s = battle.series;
    if (!s) return null;
    if (s.active) {
      let secs = 0;
      for (const w of s.active[name] || []) {
        const a = range ? Math.max(w[0], range[0]) : w[0], b = range ? Math.min(w[1], range[1]) : w[1];
        if (b > a) secs += b - a;
      }
      return secs;
    }
    let slices = 0;
    for (const row of s.players[name] || []) {
      const at = row[0] * s.sliceSeconds;
      if (!inRange(range, at, at + s.sliceSeconds)) continue;
      const v = (i) => row[COLS.indexOf(i) + 1] || 0;
      if (v('damageToPlayers') + v('healing') + v('damageFromOpponents') + v('ccTotalSeconds') > 0) slices++;
    }
    return slices * s.sliceSeconds;
  }
  // the seconds a player's damage per minute divides by, as the player's page, the rank and the averages (analysis
  // breakdown/types.ts damageSeconds, decision 19): the time in combat without what an enemy's damage cut took, read
  // the same for both sides (series.damageCut, analysis damage-down.ts fightDamageCut). The whole fight: its lostS; a
  // stretch: the cut's stretches inside it (damageLostIn, the analysis' own function); both at most
  // data.damageCutMaxShare of the time. An older report without it: no cut on either side (only ours had one)
  function damageSecs(battle, range, name, secs) {
    const cuts = battle.series && battle.series.damageCut;
    const cut = cuts && cuts[name];
    if (!cut) return secs;
    const lost = range ? damageLostIn(cut.lost || [], range, secs, data.damageCutMaxShare) : Math.min(cut.lostS || 0, secs * data.damageCutMaxShare);
    return Math.max(0, secs - lost);
  }
  function duelSide(battle, range, list, role) {
    const out = { players: [], unseen: 0 };
    for (const p of list) {
      // role null: the whole side (who its damage fell on), whatever the weapon
      if (role && (!p.weaponId || roleOf(p) !== role)) continue;
      const m = p.m;
      const secs = combatSeconds(battle, range, p.name);
      // passed by: nothing exchanged with the other side
      if (!foughtIn(m) || !secs) continue;
      // their hits never reached the recordings (a big fight): their damage is not known
      const blind = battle.breakdowns && battle.breakdowns[p.name] && battle.breakdowns[p.name].hitsUnseen;
      if (blind) out.unseen++;
      out.players.push({ p, m, secs, damageSecs: damageSecs(battle, range, p.name, secs), blind });
    }
    return out;
  }
  // a side's totals in the stretch (everyone on it, whatever their role): the denominators of the shares
  function duelTotals(battle, range, list) {
    const out = { damageFromOpponents: 0, damageTaken: 0, deaths: 0, secs: 0, n: 0 };
    for (const p of list) {
      if (foughtIn(p.m)) out.n++;
      out.damageFromOpponents += p.m.damageFromOpponents || 0;
      out.damageTaken += p.m.damageTaken || 0;
      out.deaths += p.m.deaths || 0;
      out.secs += combatSeconds(battle, range, p.name) || 0;
    }
    return out;
  }
  // a rate's time: damage per minute without what an enemy's damage cut took (damageSecs), the rest the time in combat
  const rateSecs = (metric, x) => (metric.key === 'damageToPlayers' ? x.damageSecs : x.secs);
  // the role's value of a row (see DUEL_METRICS)
  function duelValue(side, metric, mine, other) {
    const list = side.players.filter((x) => !(metric.key === 'damageToPlayers' && x.blind));
    if (!list.length) return null;
    const sum = (k) => list.reduce((n, x) => n + (x.m[k] || 0), 0);
    if (metric.kind === 'rate') return sum(metric.key) / Math.max(1 / 60, list.reduce((n, x) => n + rateSecs(metric, x), 0) / 60);
    if (metric.kind === 'of') return mine && mine[metric.of] ? sum(metric.key) / mine[metric.of] : null;
    // kills on a third party can pass the other side's deaths: at most all of them
    if (metric.kind === 'killShare') return other && other.deaths ? Math.min(1, sum('kills') / other.deaths) : null;
    // the role's share of the side's damage taken over its share of the side's players
    if (metric.kind === 'load') return mine && mine[metric.key] && mine.n ? sum(metric.key) / mine[metric.key] / (list.length / mine.n) : null;
    if (metric.kind === 'sideRate') return mine && mine.secs ? mine[metric.key] / (mine.secs / 60) : null;
    if (metric.kind === 'side') return mine && mine[metric.key] != null ? mine[metric.key] : null;
    if (metric.kind === 'control') return other && other.secs ? sum(metric.key) / other.secs / list.length : null;
    if (metric.kind === 'overheal') return overhealShare(sum('healing'), sum('overhealing'));
    return sum(metric.key) / list.length;
  }
  const duelFmt = (metric, v) => (v == null ? '—' : metric.fmt ? metric.fmt(v) : metric.kind === 'perPlayer' ? v.toLocaleString(LOCALE, { maximumFractionDigits: 1 }) : short(v));
  // one player's value of a row: the row's number for them alone (a share of the same totals, their rate)
  function personValue(metric, x, mine, other) {
    const m = x.m;
    if (metric.kind === 'rate' || metric.kind === 'sideRate') return (m[metric.key] || 0) / Math.max(1 / 60, rateSecs(metric, x) / 60);
    if (metric.kind === 'of') return mine && mine[metric.of] ? (m[metric.key] || 0) / mine[metric.of] : null;
    if (metric.kind === 'killShare') return other && other.deaths ? (m.kills || 0) / other.deaths : null;
    if (metric.kind === 'load') return mine && mine[metric.key] && mine.n ? (m[metric.key] || 0) / mine[metric.key] * mine.n : null;
    if (metric.kind === 'control') return other && other.secs ? (m[metric.key] || 0) / other.secs : null;
    if (metric.kind === 'overheal') return overhealShare(m.healing, m.overhealing);
    return m[metric.key] || 0;
  }
  // died in the stretch: a skull before the time in combat (it explains a short one). The time already
  // counts every stretch they fought, the ones after coming back too.
  const SKULL = '<svg viewBox="0 0 24 24" width="11" height="11" fill="currentColor" aria-hidden="true"><path d="M12 2C6.5 2 3 5.6 3 10.2c0 2.6 1.2 4.6 3 5.9V19a1 1 0 0 0 1 1h1.5v1.5a.5.5 0 0 0 .5.5h1a.5.5 0 0 0 .5-.5V20h3v1.5a.5.5 0 0 0 .5.5h1a.5.5 0 0 0 .5-.5V20H17a1 1 0 0 0 1-1v-2.9c1.8-1.3 3-3.3 3-5.9C21 5.6 17.5 2 12 2zM8.5 14a2 2 0 1 1 0-4 2 2 0 0 1 0 4zm7 0a2 2 0 1 1 0-4 2 2 0 0 1 0 4z"/></svg>';
  const deathMark = (n) => (n > 0 ? '<span class="tc-dead" title="' + h(n === 1 ? L('morreu 1 vez no trecho') : L('morreu {n} vezes no trecho', { n })) + '">' + SKULL + (n > 1 ? '<b>' + n + 'x</b>' : '') + '</span>' : '');
  // per-minute numbers need time in combat to mean something; totals and shares do not
  const PER_MINUTE = new Set(['rate', 'sideRate', 'overheal']);
  // one side's players on one row, every one of them (the list scrolls): best first (deaths: most first);
  // the best 3 and who fell under the side's average marked; who was in combat under a minute last, greyed (a
  // rate over a few seconds means little)
  function duelPeople(battle, side, metric, avg, mine, other, label, cls) {
    const timed = PER_MINUTE.has(metric.kind);
    const pool = side.players.filter((x) => !(metric.key === 'damageToPlayers' && x.blind));
    const all = pool.map((x) => ({ x, v: personValue(metric, x, mine, other), brief: timed && x.secs < DUEL_MIN_ACTIVE_S }))
      .filter((r) => r.v != null)
      .sort((a, b) => Number(a.brief) - Number(b.brief) || b.v - a.v);
    const unit = timed && metric.kind !== 'overheal' ? '<small>/min</small>' : '';
    const judged = all.filter((r) => !r.brief);
    const best = metric.better === 'more' ? new Set(judged.slice(0, 3)) : new Set();
    const tagOf = (r) => (r.brief ? 'brief' : best.has(r) ? 'best'
      : metric.better === 'more' && avg && r.v < avg * DUEL_BELOW ? 'low'
      : metric.better === 'less' && r.v > 0 ? 'low' : '');
    const row = (r) => '<div class="tc-row' + (tagOf(r) ? ' tc-' + tagOf(r) : '') + '"><span class="tc-who">' + personIcon(battle, r.x.p.name, 22) + '<span><b>' + h(r.x.p.name) + '</b><small>' + h((r.x.p.weapon || '').replace(/ \d\.\d$/, '')) + '</small></span></span>'
      + '<span class="tc-val">' + duelFmt(metric, r.v) + unit + '</span><span class="tc-time">' + deathMark(r.x.m.deaths || 0) + '<small title="' + L('tempo na luta') + '">' + Math.floor(r.x.secs / 60) + ':' + String(Math.round(r.x.secs % 60)).padStart(2, '0') + '</small></span></div>';
    // the side's head and what each column is, kept on top while the list goes by
    return '<div class="tc-sec"><div class="tc-stick"><div class="tc-sec-head"><span class="tc-dot tc-' + cls + '"></span>' + h(label) + ' <span class="dim">' + all.length + '</span>'
      + (avg != null ? '<span class="tc-total">' + L('média por jogador {v}', { v: duelFmt(metric, avg) + (unit ? '/min' : '') }) + '</span>' : '') + '</div>'
      + (all.length ? '<div class="tc-row tc-cols"><span></span><span>' + h(metric.label) + '</span><span>' + L('na luta') + '</span></div>' : '') + '</div>'
      + (all.length ? '<div class="tc-list">' + all.map(row).join('') + '</div>' : '<p class="tc-empty">' + L('ninguém') + '</p>') + '</div>';
  }
  // a row's average for one player: the role's number, or its share split among the role's players
  function personAverage(side, metric, value) {
    if (value == null) return null;
    const n = side.players.length;
    return (metric.kind === 'of' || metric.kind === 'killShare') && n ? value / n : value;
  }
  function rowCard(battle, roleName, metric, a, b, va, vb, totA, totB, allA, allB) {
    // the side's damage: who it fell on, everyone on the side
    const sa = metric.kind === 'sideRate' ? allA : a, sb = metric.kind === 'sideRate' ? allB : b;
    const avgA = metric.kind === 'sideRate' ? va : personAverage(a, metric, va), avgB = metric.kind === 'sideRate' ? vb : personAverage(b, metric, vb);
    const desc = metric.tip + ' ' + (metric.better === 'less' ? L('Todos da função, quem mais morreu primeiro.')
      : metric.kind === 'sideRate' ? L('O lado inteiro, quem mais apanhou primeiro: quem foi focado.')
      : metric.better === 'none' ? L('Todos da função, do maior para o menor.')
      : L('Todos da função, do melhor para o pior. Verde: os 3 melhores. Amarelo: menos de 70% da média por jogador do próprio lado.'))
      + (PER_MINUTE.has(metric.kind) ? ' ' + L('Em cinza, no fim: menos de {s} s na luta (a taxa diz pouco).', { s: DUEL_MIN_ACTIVE_S }) : '');
    return richCard(roleName + ' · ' + metric.label, desc,
      duelPeople(battle, sa, metric, avgA, totA, totB, US, 'ours') + duelPeople(battle, sb, metric, avgB, totB, totA, THEM, 'theirs'));
  }
  // too close to call: 10% apart for a rate, 5 points for a share
  const isEven = (metric, va, vb) => (metric.fmt === pctOf ? Math.abs(Math.round(va * 100) - Math.round(vb * 100)) <= 5 : Math.abs(va - vb) <= DUEL_EVEN * Math.max(va, vb));
  function roleDuel(battle, range, players) {
    // an older report without the per-slice series has no time in combat: rates over the time seen would
    // favor the recorders' side, so no duel rather than a misleading one
    if (!battle.series) return '';
    const ours = players.filter((p) => p.friendly), theirs = players.filter((p) => !p.friendly);
    const totA = duelTotals(battle, range, ours), totB = duelTotals(battle, range, theirs);
    // purges and cleanses: the side's (who on each side made them is the line's card)
    const fx = sides(battle, range);
    if (fx) { Object.assign(totA, fx.ours); Object.assign(totB, fx.theirs); }
    // silences and the Demon Armors' reflect, per side (the overview's: sideFeats); older reports: no line
    const feats = sideFeats(battle, range);
    for (const k of ['silenced', 'reflected']) if (feats[k]) { totA[k] = sum1(feats[k].ours); totB[k] = sum1(feats[k].theirs); }
    const mode = battle.style ? modeOf(battle) : 'count';
    const allA = duelSide(battle, range, ours, null), allB = duelSide(battle, range, theirs, null);
    const blocks = [];
    const read = { ours: [], theirs: [], even: [] };
    for (const role of ['Cura', 'Tanque / engage', 'Suporte', 'Dano']) {
      const a = duelSide(battle, range, ours, role), b = duelSide(battle, range, theirs, role);
      if (!a.players.length && !b.players.length) continue;
      const spec = duelMetrics(role, mode);
      // a side line with nothing behind it on either side (an older report, no Demon in the fight): left out
      const metrics = spec.rows.filter((m) => m.kind !== 'side' || (m.key !== 'silenced' && m.key !== 'reflected') || totA[m.key] || totB[m.key]);
      const main = metrics[0];
      // a big fight with our hits out of view: the damage names no winner
      const blindDamage = (m) => m.key === 'damageToPlayers' && a.unseen >= UNDERCOUNT_ALLIES;
      const rows = metrics.map((m) => {
        const va = duelValue(a, m, totA, totB), vb = duelValue(b, m, totB, totA);
        const both = va != null && vb != null;
        const even = both && isEven(m, va, vb);
        const win = !both || m.better === 'none' || even || blindDamage(m) || va === vb ? 'none' : (va > vb) === (m.better === 'more') ? 'ours' : 'theirs';
        const total = Math.max(1e-9, (va || 0) + (vb || 0));
        // a context line (no winner) still shows how the two sides split it, faded
        const bars = !both || (!va && !vb) ? '<span class="vb vb-zero"></span>'
          : '<span class="vb vb-ours' + (m.better === 'none' ? ' vb-muted' : '') + '" style="--w:' + ((va || 0) / total * 100).toFixed(1) + '%"></span><span class="vb vb-theirs' + (m.better === 'none' ? ' vb-muted' : '') + '" style="--w:' + ((vb || 0) / total * 100).toFixed(1) + '%"></span>';
        // each row's own players; purges and cleanses are the whole side's: who on each side made them
        const btn = m.kind === 'side' ? sideCardBtn(battle, range, m)
          : lazyCardBtn('duel|' + battle.id + '|' + role + '|' + m.label,
            () => rowCard(battle, DUEL_ROLE_NAME[role], m, a, b, va, vb, totA, totB, allA, allB), L('Ver os jogadores nesta métrica'));
        return '<tr class="win-' + win + '"><th scope="row"><span class="with-card"><span class="has-tip" data-tip="' + h(m.tip) + '">' + h(m.label) + '</span>' + (m.unit ? '<span class="duel-unit">' + h(m.unit) + '</span>' : '') + btn + '</span></th><td class="num v-ours">' + duelFmt(m, va) + '</td><td class="vs-bar">' + bars + '</td><td class="num v-theirs">' + duelFmt(m, vb) + '</td></tr>';
      }).join('');
      // the verdict: the role's main number
      const va = duelValue(a, main, totA, totB), vb = duelValue(b, main, totB, totA);
      const verdict = !a.players.length || !b.players.length ? L('sem rival do outro lado')
        : va == null || vb == null ? L('sem dados para comparar')
        : blindDamage(main) ? L('dano nosso fora da visão: sem vencedor')
        : isEven(main, va, vb) ? L('parelho')
        // a share is compared in points ("+20 pts"), a rate in percent of the other's
        : main.fmt === pctOf ? L('vantagem: {side} ({p} pontos a mais)', { side: va > vb ? US : THEM, p: Math.abs(Math.round(va * 100) - Math.round(vb * 100)) })
        // the other near zero: "10× ou mais" (one tank of ours against 27 read 2000970774%)
        : (va > vb ? va / Math.max(1e-9, vb) : vb / Math.max(1e-9, va)) >= 10 ? L('vantagem: {side} (10× ou mais)', { side: va > vb ? US : THEM })
        : va > vb ? L('vantagem: {side} ({p}% a mais)', { side: US, p: Math.round((va / Math.max(1e-9, vb) - 1) * 100) })
        : L('vantagem: {side} ({p}% a mais)', { side: THEM, p: Math.round((vb / Math.max(1e-9, va) - 1) * 100) });
      const tone = va == null || vb == null || blindDamage(main) || isEven(main, va, vb) ? 'neutral' : va > vb ? 'ours' : 'theirs';
      if (va != null && vb != null && !blindDamage(main)) read[tone === 'neutral' ? 'even' : tone].push(DUEL_ROLE_NAME[role]);
      blocks.push('<tbody class="duel-role"><tr class="duel-head"><th scope="rowgroup" colspan="4"><span class="duel-name">' + h(DUEL_ROLE_NAME[role]) + '</span>'
        + '<span class="duel-count"><span class="v-ours">' + a.players.length + '</span> × <span class="v-theirs">' + b.players.length + '</span></span>'
        + '<span class="duel-verdict tone-' + tone + '">' + h(verdict) + '</span></th></tr>' + rows + '</tbody>');
    }
    if (!blocks.length) return '';
    return '<div class="panel versus-panel duel-panel"><div class="panel-head"><h2>' + L('Função × função') + tip(L('Cada função nossa contra a mesma função deles, pela arma: por minuto na luta (vivo, à vista e perto da própria ação: o mesmo "Na luta" da página do jogador), igual para os dois lados, porque o lado de quem grava é visto a luta toda e o outro quase só lutando. A média da função soma os jogadores: quem passou pela luta sem trocar nada com o outro lado, ou com a arma não vista, fica de fora. Com um trecho escolhido no gráfico, só o trecho.')) + '</h2>'
      + '</div>'
      // the reading in one line: where each side was ahead
      + ((read.ours.length || read.theirs.length || read.even.length) ? '<p class="duel-read">' + [
        read.ours.length && '<span class="v-ours">' + L('{side} na frente em:', { side: h(US) }) + '</span> ' + read.ours.join(', '),
        read.theirs.length && '<span class="v-theirs">' + L('{side} na frente em:', { side: THEM }) + '</span> ' + read.theirs.join(', '),
        read.even.length && '<span class="dim">' + L('Parelho:') + '</span> ' + read.even.join(', '),
      ].filter(Boolean).join('<i class="dot-sep"></i>') + '</p>' : '')
      + '<table class="versus-table duel-table"><thead><tr><th></th><th class="num">' + h(US) + '</th><th></th><th class="num">' + THEM + '</th></tr></thead>' + blocks.join('') + '</table></div>';
  }

`
