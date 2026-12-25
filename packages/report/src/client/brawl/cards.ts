// Part of the report's browser script (client.ts): the Brawl tab's tips and hover cards.
// It runs in the script's one scope, after the parts before it (client.ts lists the order). Plain JavaScript
// in a string: no backticks.

export const BRAWL_CARDS_JS = String.raw`
  const BRAWL_TIPS = {
    pressure: L('Janela a janela de luta: o dano do grupo nos inimigos contra a cura que esses mesmos inimigos receberam (o que os curadores deles devolveram do dano do grupo). Só conta o que caiu dentro das janelas de luta (os dois lados trocando dano), como o número do topo da página. Abaixo de 1×, a cura apagou o dano. "Cura vista": inimigos fora da visão dos gravadores curam sem aparecer, então a cura real é maior.'),
    focus: L('Em cada trecho de 5 s com {min}+ de dano do grupo: em quantos inimigos o dano se dividiu e quanto foi no alvo mais batido. Num brawl, mata quem empilha dano num alvo mais rápido do que a cura chega; dano espalhado por muitos alvos é curado de volta. Golpes pequenos (menos de {cell} num trecho, num alvo) ficam de fora.', { min: num(data.focusSliceMin), cell: num(data.minCell) }),
    armor: L('Onde foi o dano do grupo, pela armadura do peito do alvo. Pano (os curadores e os magos) cai rápido; placa (os tanques) aguenta e é curada com folga.'),
    targets: L('Os inimigos que mais levaram dano do grupo, a cura que receberam do lado deles no mesmo período (só a vida que faltava) e se caíram.'),
    healers: L('Os curadores deles (pela arma): quanto curaram e quanto dano levaram do grupo. Pressionar quem cura é o que abre espaço para os abates.'),
    near: L('Inimigos que o grupo levou abaixo de {low} de vida e que voltaram (curados acima de {back}) ou morreram. Os curados de volta são onde faltou só mais dano no mesmo alvo.', { low: Math.round(data.lowHp * 100) + '%', back: Math.round(data.recoveredHp * 100) + '%' }),
    presence: L('Por jogador do grupo: dos trechos de luta em que ele estava vivo e à vista, em quantos bateu em alguém; o dano por minuto desses trechos; em quantos alvos se espalhou e quanto do dano foi em pano.'),
  };
  // a freeze (Time Freeze) is its own kind, never a stun (analysis control.ts ccKindOf); its word is ccWord's, sent ready
  const CC_LABEL = { freeze: L('Congelamento'), stun: 'Stun', silence: L('Silêncio'), polymorph: L('Polimorfo'), root: 'Root', knockback: L('Empurrão'), pull: L('Puxão'), forcedmovement: L('Deslocamento') };
  const CC_TIP = {
    freeze: L('Congelar Tempo deixa o alvo {word}: não anda, não usa skill nem toma dano, e limpeza não tira.', { word: data.ccWords.freeze }),
    stun: L('Atordoado: não anda nem usa skill.'),
    silence: L('Silenciado: não usa skill (anda e bate normal). Num brawl, silêncio nos curadores deles corta a cura.'),
    polymorph: L('Virou bicho (Polimorfo): não usa skill nem bate, só anda.'),
    root: L('Preso no lugar: usa skill, mas não anda.'),
    knockback: L('Empurrado para longe: tira o alvo da luta e do alcance dos aliados.'),
    pull: L('Puxado para perto: tira o alvo do grupo dele e o traz para o nosso.'),
    forcedmovement: L('Deslocado à força (outros movimentos forçados).'),
  };
  // the group's control and survival over the stretch: CC both ways by kind, defensives, purges, potions
  // --- hover cards: a title, what it counts, then who did it (weapon icon, guild, how much, their share)
  const peopleOf = new Map();
  function personOf(battle, name) {
    let m = peopleOf.get(battle.id);
    if (!m) { m = new Map(battle.players.map((p) => [p.name, p])); peopleOf.set(battle.id, m); }
    return m.get(name);
  }
  const personIcon = (battle, name, size) => {
    const p = personOf(battle, name);
    return p && p.weaponId ? img('item', p.weaponId, size) : '<i class="tc-noicon" style="width:' + size + 'px;height:' + size + 'px"></i>';
  };
  // who hit an enemy: a big fight puts 30+ names on one line; the first few, the rest on hover
  const CHIPS_SHOWN = 8;
  const chipsOf = (battle, names) => names.slice(0, CHIPS_SHOWN).map((x) => '<span class="who-chip" title="' + h(x) + '">' + personIcon(battle, x, 18) + h(x) + '</span>').join('')
    + (names.length > CHIPS_SHOWN ? '<span class="who-chip more" title="' + h(names.slice(CHIPS_SHOWN).join(', ')) + '">+' + (names.length - CHIPS_SHOWN) + '</span>' : '');
  /** One side of a card: its players, most first. side: 'ours' | 'theirs' | 'neutral'. */
  /** skip: names in the map that are no player (a Demon not seen), left out of the players count. */
  function cardList(battle, title, side, map, fmt, max, skip) {
    const list = [...map].filter((e) => e[1] > 0).sort((a, b) => b[1] - a[1]);
    const total = list.reduce((n, e) => n + e[1], 0);
    const shown = max || 10;
    const rows = list.slice(0, shown).map((e) => {
      const p = personOf(battle, e[0]);
      const share = total ? e[1] / total : 0;
      return '<div class="tc-row"><span class="tc-who">' + personIcon(battle, e[0], 22) + '<span><b>' + h(e[0]) + '</b>' + (p ? '<small>' + h(p.weapon || p.guild || '') + '</small>' : '') + '</span></span>'
        + '<span class="tc-val">' + fmt(e[1]) + '</span>'
        + '<span class="tc-share"><i class="tc-bar tc-' + side + '" style="--w:' + Math.round(share * 100) + '%"></i><small>' + Math.round(share * 100) + '%</small></span></div>';
    }).join('');
    return '<div class="tc-sec"><div class="tc-sec-head"><span class="tc-dot tc-' + side + '"></span>' + h(title)
      + (list.length ? '<span class="tc-total">' + fmt(total) + ' · ' + plural(list.filter((e) => !(skip && skip.has(e[0]))).length, L('jogador'), L('jogadores')) + '</span>' : '') + '</div>'
      + (rows || ('<p class="tc-empty">' + L('ninguém') + '</p>')) + (list.length > shown ? '<p class="tc-more">' + (list.length - shown === 1 ? L('+{n} outro', { n: 1 }) : L('+{n} outros', { n: list.length - shown })) + '</p>' : '') + '</div>';
  }
  const richCard = (title, desc, body, sub) => '<div class="tc"><div class="tc-head"><b>' + h(title) + '</b>' + (sub ? '<span>' + sub + '</span>' : '') + '</div>'
    + (desc ? '<p class="tc-desc">' + h(desc) + '</p>' : '') + body + '</div>';
  // the only way to open a card: a small "who did it" button next to what it explains
  const ICON_PEOPLE = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>';
  const cardBtn = (html, label) => '<button type="button" class="card-btn" aria-label="' + h(label || L('Ver quem fez')) + '" data-tip-html="' + h(html) + '">' + ICON_PEOPLE + '</button>';
  /** A player in a table cell: weapon icon, name, and a line under it. */
  const personCell = (battle, name, line) => '<span class="who">' + personIcon(battle, name, 20) + '<span><b title="' + h(name) + '">' + h(name) + '</b>' + (line ? '<span class="sub">' + line + '</span>' : '') + '</span></span>';
  const ARMOR_DOT = (k) => '<span class="armor-tag"><i class="armor-' + (k || 'other') + '"></i>' + ARMOR_LABEL[k || 'other'] + '</span>';

`
