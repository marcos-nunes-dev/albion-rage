// Portuguese → English: the report page's script texts (packages/report/src/client.ts, see ../index.ts).
// Keys are the exact Portuguese text in the script's L('…') calls, spaces and punctuation included: many
// are parts of a sentence put together around a number or a name.

export const CLIENT: Record<string, string> = {
  'A função de cada um vem da arma: o que ela costuma fazer numa ZvZ (tanque, suporte, cura, dano); sem o equipamento visto, a arma sai da E que ele usou, e sem nenhum dos dois fica "arma não vista", fora das contas. Quem lutou numa montaria de batalha (carruagem, juggernaut, besouro…) fica como montaria de batalha, com o que ela usou. Build não vista: o jogador passou longe dos gravadores. "1 cura : N": quantos jogadores para cada curador da guilda. Trocas: equipamento trocado no mapa, antes, durante ou depois da luta.':
    'Each player\'s role comes from the weapon: what it usually does in a ZvZ (tank, support, healer, damage); with the gear not seen, the weapon comes from the E they used, and with neither it is "weapon not seen", left out of the counts. Whoever fought on a battle mount (chariot, juggernaut, beetle…) shows as a battle mount, with what it used. Build not seen: the player stayed far from the recorders. "1 healer : N": how many players per healer in the guild. Swaps: gear changed in the map, before, during or after the fight.',
  'Pouco visto: os números dele estão incompletos.': 'Barely seen: their numbers are incomplete.',
  // sides, score, verdicts
  Nós: 'Us',
  nós: 'us',
  Adversários: 'Opponents',
  Eles: 'Them',
  'Nosso lado': 'Our side',
  'nosso lado': 'our side',
  'lado deles': 'their side',
  'o nosso lado': 'our side',
  'o grupo': 'the group',
  'Do grupo': 'The group',
  'do grupo': 'of the group',
  'de nós': 'of us',
  ' venceu a troca': ' won the trade',
  'vencemos a troca': 'we won the trade',
  'troca empatada': 'even trade',
  ' perdeu a troca': ' lost the trade',
  'perdemos a troca': 'we lost the trade',
  'Abates: inimigos que morreram (não só derrubados) pelas mãos do nosso lado. Mortes: aliados que morreram. Só o que os gravadores viram; com um trecho escolhido no gráfico, só o trecho. A troca compara os dois.':
    'Kills: enemies who died (not just knocked down) at our side’s hands. Deaths: allies who died. Only what the recorders saw; with a stretch picked on the chart, only that stretch. The trade compares the two.',
  'Mortes por terceiros não entram: por isso pode ser menor que as mortes na luta.':
    'Third-party deaths are not counted: that is why it can be lower than the deaths in the fight.',
  ': o lado deste ponto de vista (mais de um lado gravou a luta)':
    ': the side of this point of view (more than one side recorded the fight)',
  'Nós: o lado de quem gravou (a aliança, ou a guilda, da maioria dos gravadores)':
    'Us: the side that recorded (the alliance, or the guild, of most recorders)',
  ', mais quem luta junto: lados que se curam e nunca se atacam. Conta todo jogador que algum gravador viu na luta.':
    ', plus whoever fights alongside: sides that heal each other and never attack each other. Counts every player some recorder saw in the fight.',
  ': todos os outros jogadores que algum gravador viu na luta, de qualquer guilda.':
    ': every other player some recorder saw in the fight, from any guild.',
  'sem aliança': 'no alliance',
  'sem guilda': 'no guild',
  'Sem guilda': 'No guild',
  '(sem guilda)': '(no guild)',
  jogador: 'player',
  jogadores: 'players',
  ' jogadores': ' players',
  aliado: 'ally',
  aliados: 'allies',
  ' aliados': ' allies',
  'Aliados ': 'Allies ',
  Inimigos: 'Enemies',
  'Inimigos ': 'Enemies ',
  Inimigo: 'Enemy',
  ' inimigo': ' enemy',
  gravador: 'recorder',
  gravadores: 'recorders',
  'Nenhum jogador neste filtro.': 'No player in this filter.',
  'Ninguém com "{q}" aqui. A busca no topo filtra o relatório inteiro.':
    'No one matching "{q}" here. The search at the top filters the whole report.',

  // fight timeline
  'clique para abrir o detalhe': 'click to open the details',
  'clique para ver o que aconteceu': 'click to see what happened',
  'fora de qualquer drop': 'outside any drop',
  derrubado: 'knocked down',
  'Derrubado ': 'Knocked down ',
  ' às ': ' at ',
  ' · por ': ' · by ',
  'em ': 'in ',
  ' em ': ' on ',
  'dano causado ': 'damage dealt ',
  'dano recebido ': 'damage taken ',
  'Dano causado': 'Damage dealt',
  'Dano recebido': 'Damage taken',
  'Resetar zoom': 'Reset zoom',
  'Engages deles': 'Their engages',
  Ataques: 'Attacks',
  Defesas: 'Defenses',
  Abates: 'Kills',
  Mortes: 'Deaths',
  'Voltar para a luta': 'Back to the fight',
  'Ver a zona inteira': 'See the whole zone',
  'Tela cheia': 'Full screen',
  ataque: 'attack',
  ataques: 'attacks',
  'contra-drop': 'counter-drop',
  'contra-drops': 'counter-drops',
  troca: 'trade',
  defesa: 'defense',
  defesas: 'defenses',

  // skill areas and drop charts
  'área: círculo de ': 'area: circle of ',
  'área desconhecida': 'unknown area',
  ' em volta de quem usou': ' around the caster',
  'área: cone de ': 'area: cone of ',
  'área: linha de ': 'area: line of ',
  '(sem a posição de quem usou: não desenhada)': '(caster’s position unknown: not drawn)',
  'Nenhuma skill de drop vista.': 'No drop skill seen.',
  ' · sem função de drop': ' · no drop role',
  ' de dano': ' damage',
  'nenhum acerto visto (errou, ou acertou fora da visão de quem gravava)': 'no hit seen (missed, or hit outside the recorders’ view)',
  'nenhum acerto visto': 'no hit seen',
  'usou ': 'used ',
  ' · tecla ': ' · key ',
  'queimada antes do drop': 'burned before the drop',
  'ativa quando o drop caiu': 'active when the drop landed',
  'skill pronta antes do engage (nenhum uso anterior visto)': 'skill ready before the engage (no earlier use seen)',
  'skill pronta antes do engage': 'skill ready before the engage',
  'skill pronta desde ': 'skill ready since ',
  'posição dele ou do aliado não vista': 'their position or the ally’s not seen',
  ' m (alcance ≈ ': ' m (reach ≈ ',
  ': fora do alcance': ': out of reach',
  'podia ter ajudado antes': 'could have helped earlier',
  'podia ajudar desde {t}': 'could help from {t}',
  'chegou {t} depois': 'came {t} later',
  ajudou: 'helped',
  Poção: 'Potion',
  Comida: 'Food',
  ' do engage': ' of the engage',
  ' · usou em si ': ' · used on self ',
  ' · curou ': ' · healed ',
  Engage: 'Engage',
  Pouso: 'Landed',
  'Sem dados do ataque inimigo.': 'No data on the enemy attack.',
  'Nenhuma posição vista neste engage (longe de quem gravava).': 'No position seen in this engage (far from the recorders).',
  ' Mortos: ': ' Dead: ',
  'posição aproximada: onde caíram as skills que o acertaram': 'approximate position: where the skills that hit them landed',
  ' de ': ' of ',
  'dano que matou fora da visão do gravador': 'killing damage outside the recorder’s view',
  'Não foi atingido · por perto do engage': 'Not hit · near the engage',
  'Atingido e sobreviveu': 'Hit and survived',
  'Ninguém nosso morreu neste engage': 'None of ours died in this engage',
  'Sem posição: ': 'No position: ',
  'Área das skills': 'Skill areas',
  'Acertos (skill → aliado)': 'Hits (skill → ally)',
  Puxões: 'Pulls',
  ' puxado/empurrado · ': ' pulled/pushed · ',
  'Inimigo · posição ao castar ': 'Enemy · position when casting ',
  'Skills inimigas (ordem)': 'Enemy skills (order)',
  'Mortos e derrubados': 'Dead and knocked down',
  'Atingidos que sobreviveram': 'Hit and survived',
  'Outros aliados': 'Other allies',
  Mapa: 'Map',
  'Sem posições de mira neste drop.': 'No aim positions in this drop.',
  ' m do centro': ' m from the center',
  'atingido por #': 'hit by #',
  'não foi atingido pelo drop': 'not hit by the drop',
  ' depois do drop': ' after the drop',
  'posição aproximada: onde caiu a skill que o acertou': 'approximate position: where the skill that hit them landed',
  'Ponto do drop': 'Drop point',

  // overview KPIs and the us × them table
  ' sem função de drop (cura, suporte; não contados)': ' with no drop role (healers, supports; not counted)',
  Cobertura: 'Coverage',
  'Quanto da luta vimos dos nossos: em média, a parte do tempo vivo em que algum gravador recebia o que cada aliado fazia.':
    'How much of the fight we saw of ours: on average, the share of time alive in which some recorder received what each ally did.',
  '100% = vimos todos os nossos a luta inteira: dá para afirmar quem estava e o que cada um fez (dano, cura, skills, CC, quedas e mortes). Só um acerto num alvo longe de todos os gravadores pode escapar.':
    '100% = we saw all of ours the whole fight: we can tell who was there and what each one did (damage, healing, skills, CC, knockdowns and deaths). Only a hit on a target far from every recorder can slip by.',
  'Cobertura não é posição: o jogo só manda a posição de quem grava. Por isso pode haver julgamento sem dado mesmo com 100%.':
    'Coverage is not position: the game only sends the position of whoever records. That is why there can be verdicts with no data even at 100%.',
  'Abaixo de 100%, o que o jogador fez longe dos gravadores não aparece. Quem mandou só a cópia light conta só quando outro gravador o via. Mais gente gravando = mais cobertura.':
    'Below 100%, what a player did far from the recorders does not show. Whoever sent only the light copy counts only when another recorder saw them. More people recording = more coverage.',
  'Dano × cura deles': 'Damage × their healing',
  'Nas janelas de luta (os dois lados trocando dano): o nosso dano nos inimigos dividido pela cura que esses mesmos inimigos receberam. Abaixo de 1×, a cura deles apagou o nosso dano: num brawl, é o primeiro número a olhar. A cura deles é só a vista pelos gravadores, então a real é maior.':
    'In the fight windows (both sides trading damage): our damage on the enemies divided by the healing those same enemies received. Below 1×, their healing erased our damage: in a brawl it is the first number to look at. Their healing is only what the recorders saw, so the real one is higher.',
  'A aba Brawl mostra o mesmo número para cada grupo que jogou sem contagem.':
    'The Brawl tab shows the same number for each group that played without a count.',
  'É o mesmo número da aba Brawl.': 'It is the same number as the Brawl tab.',
  ' de dano · ': ' damage · ',
  ' de cura deles': ' of their healing',
  'Os drops deles em nós (e as trocas, quando os dois lados dropam juntos). Num brawl, são o que a aba Defesas julga: quem foi pego e como reagiu.':
    'Their drops on us (and the trades, when both sides drop together). In a brawl, they are what the Defenses tab grades: who got caught and how they reacted.',
  'na aba Defesas': 'in the Defenses tab',
  'Skills de drop usadas': 'Drop skills used',
  'Acerto nos drops': 'Drop accuracy',
  '{n} de {of} certos': '{n} of {of} right',
  'nenhum drop avaliável': 'no drop to grade',
  'Só de quem jogava com contagem (aba Configuração): em cada drop nosso, dos jogadores com função de drop que podiam dropar, quantos droparam certo (na hora e no ponto do drop).':
    'Only those who played on a count (Setup tab): in each of our drops, of the players with a drop role who could drop, how many dropped right (on time and on the drop point).',
  'Em cada drop nosso, dos jogadores com função de drop que podiam dropar, quantos droparam certo: na hora, no ponto do drop e na direção dele.':
    'In each of our drops, of the players with a drop role who could drop, how many dropped right: on time, on the drop point and facing it.',
  'Não entram na conta: {list}.': 'Left out of the count: {list}.',
  'É o mesmo acerto da aba Drops, do documento para IA e da imagem do link.':
    "It is the same accuracy as the Drops tab, the AI document and the link's picture.",
  'Só de quem jogava com contagem (aba Configuração): dos jogadores com função de drop que podiam dropar em cada drop nosso, quantos usaram.':
    'Only for those who played on a count (Setup tab): of the players with a drop role who could drop in each of our drops, how many did.',
  ' usaram': ' used it',
  ' podiam e não usaram': ' could and did not',
  'Em cada drop nosso, dos jogadores com função de drop que podiam dropar (skill pronta e o alvo no alcance), quantos usaram. Quem estava em recarga, longe, derrubado ou fora da visão dos gravadores não entra na conta. É presença no drop, não nota.':
    'In each of our drops, of the players with a drop role who could drop (skill ready and the target in reach), how many did. Those on cooldown, far, knocked down or out of the recorders’ view are left out. It is presence in the drop, not a grade.',
  'Dos jogadores com função de drop que podiam dropar (skill pronta e no alcance), quantos usaram. Em recarga, longe, derrubado ou fora da visão não entram.':
    'Of the players with a drop role who could drop (skill ready and in reach), how many did. On cooldown, far, knocked down or out of view are left out.',
  Fases: 'Phases',
  'Cada momento em que um lado dropou no outro, achado por uma rajada de dano de vários jogadores juntos (e pelos sinais da sessão, quando há). Ataque: nosso drop. Contra-drop: nosso drop respondendo ao deles. Troca: os dois no mesmo instante. Defesa: eles dropam em nós.':
    'Each moment a side dropped on the other, found by a burst of damage from several players together (and by the session’s signals, when there are any). Attack: our drop. Counter-drop: our drop answering theirs. Trade: both at the same instant. Defense: they drop on us.',
  'inimigos que morreram pelas mãos do lado (derrubados não contam)': 'enemies who died at the side’s hands (knockdowns do not count)',
  'dano em jogadores do outro lado; mobs e reflexo de dano não contam':
    'damage on the other side’s players; mobs and reflected damage do not count',
  Cura: 'Healing',
  'cura efetiva (sem o que passou da vida cheia)': 'effective healing (without what went past full health)',
  'cura além da vida que faltava': 'healing beyond the missing health',
  'CC aplicado': 'CC applied',
  'segundos de controle nas skills (nominal)': 'seconds of control from skills (nominal)',
  Poções: 'Potions',
  'poções bebidas na luta, vistas pelos gravadores': 'potions drunk in the fight, seen by the recorders',
  'purges que tiraram algo de fato (buff, escudo, cura ou velocidade) de um inimigo; cada inimigo purgado conta um':
    'purges that actually took something off an enemy (a buff, shield, heal or speed); each enemy purged counts one',
  'Purges efetivos': 'Effective purges',
  'Inimigos que perderam um buff, escudo ou velocidade: só os purges que tiraram algo (as defensivas deles desligadas na hora).':
    'Enemies who lost a buff, shield or speed: only the purges that took something off (their defensives switched off on the spot).',
  'Aliados que tiveram CC ou debuff tirado: só as limpezas que tiraram algo.':
    'Allies who had CC or a debuff taken off: only the cleanses that took something off.',
  'Inimigos que perderam um buff, escudo ou velocidade para o lado inteiro (suportes e quem mais purgou), no trecho: só os purges que tiraram algo.':
    'Enemies who lost a buff, shield or speed to the whole side (supports and whoever else purged), in the stretch: only the purges that took something off.',
  'Aliados que tiveram CC ou debuff tirado pelo lado inteiro (suportes, curadores e quem mais limpou), no trecho: só as limpezas que tiraram algo.':
    'Allies who had CC or a debuff taken off by the whole side (supports, healers and whoever else cleansed), in the stretch: only the cleanses that took something off.',
  'Inimigos que perderam um buff, escudo ou velocidade por cada jogador. Purge que não achou nada para tirar não conta.':
    'Enemies who lost a buff, shield or speed to each player. A purge that found nothing to take off does not count.',
  'limpezas que tiraram algo de fato (CC ou debuff) de um aliado; cada aliado limpo conta um':
    'cleanses that actually took something off an ally (CC or a debuff); each ally cleansed counts one',
  'Limpezas efetivas': 'Effective cleanses',
  Silêncios: 'Silences',
  'Dano refletido': 'Reflected damage',
  'Demon não visto': 'Demon not seen',
  'Silêncios do lado': 'Side silences',
  'Inimigos silenciados pelo lado inteiro (Orbe Arcano, Urro de Batalha, Choque Mágico…), no trecho: cada inimigo conta um por uso, só quando o silêncio pegou.':
    'Enemies silenced by the whole side (Arcane Orb, Battle Howl, Magic Shock…), in the stretch: each enemy counts once per use, only when the silence landed.',
  'Dano refletido do lado': 'Side reflected damage',
  'Dano que as Armaduras Demoníacas do lado devolveram em quem bateu, no trecho, creditado a quem usou a Demoníaca (dois ou mais juntos: dividido igual).':
    "Damage the side's Demon Armors sent back to whoever hit, in the stretch, credited to whoever used the Demon Armor (two or more together: split evenly).",
  'Inimigos que cada jogador silenciou (Orbe Arcano, Urro de Batalha, Choque Mágico…): cada inimigo conta um por uso, só quando o silêncio pegou de fato.':
    'Enemies each player silenced (Arcane Orb, Battle Howl, Magic Shock…): each enemy counts once per use, only when the silence actually landed.',
  'Dano que a Armadura Demoníaca devolveu nos inimigos, creditado a quem usou a Demoníaca. Com dois ou mais canalizando ao mesmo tempo, o dano é dividido igual entre eles.':
    'Damage the Demon Armor sent back to the enemies, credited to whoever used the Demon Armor. With two or more channeling at once, it is split evenly among them.',
  'inimigos silenciados (cada um conta um por uso; só quando o silêncio pegou)':
    'enemies silenced (each counts once per use; only when the silence landed)',
  'dano que a Armadura Demoníaca devolveu em quem bateu': 'damage the Demon Armor sent back to whoever hit',
  'Aliados (ou ele mesmo) que tiveram CC ou debuff tirado por cada jogador. Limpeza usada sem nada para tirar não conta.':
    'Allies (or themselves) who had CC or a debuff taken off by each player. A cleanse used with nothing to take off does not count.',
  'buffs tirados do outro lado': 'buffs taken off the other side',
  'efeitos negativos (CC, slow, debuffs) tirados dos próprios aliados':
    'negative effects (CC, slow, debuffs) removed from one’s own allies',
  'Os dois lados lado a lado, contando só o que os gravadores viram. O lado de quem gravou costuma ser mais visto que o outro: a diferença de cobertura pesa a favor de quem tem mais gente gravando. Com um trecho escolhido no gráfico da luta, só o trecho.':
    'Both sides side by side, counting only what the recorders saw. The recording side is usually seen more than the other: the coverage gap favors whoever has more people recording. With a stretch picked on the fight chart, only that stretch.',
  'em destaque o lado que levou a melhor em cada linha · visto pelos gravadores':
    'highlighted: the side that did better on each line · seen by the recorders',

  // players tables
  'Média dos ': 'Average of the ',
  'Média simples entre todos os aliados da tabela, inclusive quem jogou pouco ou foi pouco visto. Serve de régua para ler cada linha.':
    'Plain average across every ally in the table, including those who played little or were barely seen. A yardstick to read each line.',
  'A função de drop do jogador, pela arma que usou. "—" = cura ou suporte (sem drop). Montaria de batalha: lutou na montaria (carruagem, juggernaut…), com as skills dela.':
    'The player’s drop role, by the weapon they used. "—" = healer or support (no drop). Battle mount: fought on the mount (chariot, juggernaut…), with its skills.',
  'Dano em jogadores do outro lado durante a luta. Dano em mobs e reflexo de dano não contam.':
    'Damage on the other side’s players during the fight. Damage on mobs and reflected damage do not count.',
  'Cura efetiva: só a vida que faltava, em qualquer aliado (inclusive em si). O que passou da vida cheia é overheal.':
    'Effective healing: only the missing health, on any ally (self included). What went past full health is overheal.',
  'Dano que o jogador recebeu de jogadores do outro lado (mobs não contam; o reflexo das armaduras deles conta).':
    "Damage the player took from the other side's players (mobs not counted; their armors' reflect counts).",
  'Quantas vezes acertou um inimigo com uma skill que tira resistência (pierce).':
    'How many times they hit an enemy with a skill that strips resistance (pierce).',
  'Inimigos que ele puxou ou empurrou (deslocamento forçado causado por skills dele).':
    'Enemies they pulled or pushed (forced movement from their skills).',
  'Inimigos que morreram com ele como matador, segundo o jogo. Derrubar sem finalizar não conta.':
    'Enemies who died with them as the killer, per the game. Knocking down without finishing does not count.',
  'Vezes que morreu (não só derrubado).': 'Times they died (not just knocked down).',
  'Poções bebidas na luta, vistas pelos gravadores.': 'Potions drunk in the fight, seen by the recorders.',
  'Parte da luta em que o jogador estava vivo e algum gravador recebia o que ele fazia (quem grava a luta inteira: 100%). Diz o que ele fez, não onde estava. Abaixo de {p} fica amarelo: o que ele fez fora da vista não aparece nos números, e as comparações dele não são julgadas.':
    'Share of the fight in which the player was alive and some recorder received what they did (whoever records the whole fight: 100%). It says what they did, not where they were. Below {p} it turns yellow: what they did out of view does not show in the numbers, and their comparisons are not judged.',
  'Guilda do jogador no jogo.': 'The player’s guild in the game.',
  Jogador: 'Player',
  Função: 'Role',
  Dano: 'Damage',
  'Cura além da vida que faltava (a vida já estava cheia). Entre parênteses: a parte da cura total que foi overheal.':
    'Healing beyond the missing health (health was already full). In parentheses: the share of all healing that was overheal.',
  Recebido: 'Taken',
  'CC causado': 'CC dealt',
  'Segundos de controle (stun, silêncio, root, slow…) aplicados no outro lado, pela duração nominal das skills: antes de redução por resistência e de cleanses.':
    'Seconds of control (stun, silence, root, slow…) applied to the other side, by the skills’ nominal duration: before resistance reduction and cleanses.',
  'CC recebido': 'CC taken',
  'Segundos de controle que o outro lado aplicou neste jogador, pela duração nominal das skills.':
    'Seconds of control the other side applied to this player, by the skills’ nominal duration.',
  'Comida usada durante a luta. Quem comeu antes de a luta começar não aparece aqui.':
    'Food used during the fight. Whoever ate before the fight started does not show here.',
  'Os inimigos costumam ser menos vistos que os aliados: os gravadores estão do nosso lado. Os números deles são o que deu para ver, não o total.':
    'Enemies are usually seen less than allies: the recorders are on our side. Their numbers are what could be seen, not the total.',
  'o que cada um fez, visto pelos gravadores · clique no cabeçalho para ordenar (3 cliques: volta ao original)':
    'what each one did, seen by the recorders · click a header to sort (3 clicks: back to the original)',
  Guilda: 'Guild',
  'Segundos de controle aplicados em nós, pela duração nominal das skills.':
    'Seconds of control applied to us, by the skills’ nominal duration.',
  'Segundos de controle que nós aplicamos neste jogador, pela duração nominal das skills.':
    'Seconds of control we applied to this player, by the skills’ nominal duration.',
  'Ver a luta de {name}': 'See {name}’s fight',
  Cabeça: 'Head',

  // a player's fight (dialog)
  'A luta do jogador': 'The player’s fight',
  'média de {name} nesta batalha': '{name}’s average in this battle',
  'média da guilda': 'guild average',
  'média dos {g} da guilda': 'guild {g} average',
  'média dos {g} aliados': 'allied {g} average',
  'mediana dos {g} aliados': 'allied {g} median',
  curadores: 'healers',
  tanques: 'tanks',
  suportes: 'supports',
  'média dos aliados': 'allies’ average',
  'na {avg}': 'at the {avg}',
  'acima da {avg}': 'above the {avg}',
  'abaixo da {avg}': 'below the {avg}',
  'Drops certos': 'Good drops',
  'outros {n} não contam': '{n} others do not count',
  'mais 1 não conta': '1 more does not count',
  'abriu {n}': 'opened {n}',
  Congelamento: 'Freeze',
  'Congelar Tempo deixa o alvo {word}: não anda, não usa skill nem toma dano, e limpeza não tira.':
    "Time Freeze leaves the target {word}: no walking, no skills, no damage taken, and a cleanse doesn't remove it.",
  'caiu {s} s depois': 'fell {s} s later',
  'Retirada montada': 'Mounted retreat',
  'A linha tracejada é uma retirada montada nossa; o balão diz quem ficou a pé e morreu depois, e o que o dado mostra até a queda. É fato, não erro.':
    'The dashed line is a mounted retreat of ours; its tooltip says who stayed on foot and died after it, and what the data shows up to the fall. A fact, not a mistake.',
  '{n} de {m} montaram juntos': '{n} of {m} mounted together',
  'Ficaram a pé e morreram depois:': 'Stayed on foot and died after it:',
  'a pé, {s} s depois da retirada das {c}': 'on foot, {s} s after the retreat at {c}',
  Retirada: 'Retreat',
  '{n} de {of} dos nossos pouco vistos': '{n} of {of} of ours barely seen',
  '{n} julgamentos sem dado': '{n} verdicts with no data',
  '1 julgamento sem dado': '1 verdict with no data',
  'Julgamento sem dado: drop ou defesa em que não dá para dizer se o jogador errou, porque faltou saber onde ele estava, se o golpe acertou, ou nenhum gravador o via. Não conta como erro.':
    'Verdict with no data: a drop or defense where we cannot tell whether the player got it wrong, because we did not know where they were, whether the hit landed, or no recorder saw them. It never counts as a mistake.',
  'Por que falta posição com cobertura alta: o jogo não manda em tempo real a posição dos outros jogadores, só a de quem grava. A dos outros só aparece num evento que mostra onde ele estava: uma skill mirada nele (cura, ataque) ou um empurrão. Sem isso perto do drop, não dá para saber se estava no alcance.':
    'Why position is missing with high coverage: the game does not send other players’ positions in real time, only the recorder’s own. Another player’s shows up only in an event that shows where they were: a skill aimed at them (a heal, an attack) or a push. Without one near the drop, we cannot tell whether they were in reach.',
  'Um julgamento por função: quem tem duas defesas conta duas vezes.': 'One verdict per role: a player with two defenses counts twice.',
  'Pouco vistos: aliados que os gravadores viram em menos de {p} da luta.':
    'Barely seen: allies the recorders saw in less than {p} of the fight.',
  'Mais gente gravando diminui isso: quem grava tem a própria posição sempre.':
    'More people recording shrinks this: whoever records always has their own position.',
  'só os avaliáveis': 'only the gradable ones',
  'Drops nossos em que ele usou a skill de drop na hora, acertou alguém e caiu no ponto do drop. Os drops que o CC dele abriu contam como certos (abrir é ser o CC que puxou o drop).':
    'Our drops in which they used the drop skill on time, hit someone and landed on the drop point. The drops their CC opened count as right (opening is being the CC that started the drop).',
  ' por minuto': ' per minute',
  'na mesma função': 'in the same role',
  'Posição entre os aliados da mesma função, pelo ritmo por minuto de luta efetiva. Só entra quem lutou {s} s ou mais, para comparar tempos parecidos.':
    'Rank among allies in the same role, by pace per minute of actual fighting. Only those who fought {s} s or more count, to compare similar times.',
  'Dano por drop': 'Damage per drop',
  ' inimigos/drop': ' enemies/drop',
  'Fora da conta: {n} drop(s) em que estava sob redução de dano do inimigo.':
    'Left out: {n} drop(s) in which they were under an enemy damage cut.',
  'Média do dano da skill de drop dele nos drops em que a usou. Mostrado a partir de {n} drops.':
    'Average damage of their drop skill in the drops where they used it. Shown from {n} drops.',
  'Inimigos por drop': 'Enemies per drop',
  'pegos pela skill de drop': 'caught by the drop skill',
  'Média de inimigos pegos pela skill de drop dele nos drops em que a usou. Mostrado a partir de {n} drops.':
    'Average enemies caught by their drop skill in the drops where they used it. Shown from {n} drops.',
  'Abates com participação': 'Kill participation',
  'acertou a vítima nos {s} s antes ou deu o golpe final': 'hit the victim in the {s} s before or dealt the killing blow',
  'Dos abates nossos enquanto ele estava na luta (vivo e à vista), em quantos ele participou: deu dano na vítima nos {s} s antes da morte, deu o golpe final ou matou. Mostrado a partir de {n} abates.':
    'Of our kills while they were in the fight (alive and in view), how many they took part in: damaged the victim in the {s} s before the death, dealt the killing blow or killed. Shown from {n} kills.',
  'Engages parados': 'Engages stopped',
  ' com CC pronto sem usar': ' with CC ready and unused',
  'com CC': 'with CC',
  'Engages inimigos em que ele pôs CC (stun, silêncio, root) em quem estava entrando, a tempo de atrapalhar. "Com CC pronto sem usar": tinha a skill pronta, estava no alcance e não usou.':
    'Enemy engages in which they put CC (stun, silence, root) on whoever was coming in, in time to disrupt it. "With CC ready and unused": had the skill ready, was in reach and did not use it.',
  'Linha de frente': 'Front line',
  ' de dano recebido/min': ' damage taken/min',
  'Posição entre os tanques pelo dano recebido por minuto de luta efetiva: quem segura a frente apanha mais. Só entra quem lutou {s} s ou mais.':
    'Rank among tanks by damage taken per minute of actual fighting: whoever holds the front takes more. Only those who fought {s} s or more count.',
  'Drops preparados': 'Drops set up',
  'Drops em que ele pôs CC ou tirou buffs dos inimigos em volta, logo antes ou logo depois do drop, com skills que não são a de drop. Mostrado a partir de {n}.':
    'Drops in which they put CC on the enemies around or stripped their buffs, right before or right after the drop, with skills other than the drop skill. Shown from {n}.',
  'Engages com suporte': 'Engages supported',
  'que pegaram {n}+ aliados': 'that caught {n}+ allies',
  'Engages inimigos que acertaram {n} ou mais aliados enquanto ele estava na luta, e em quantos ele ajudou (escudo, cleanse, cura, buff) algum aliado atingido.':
    'Enemy engages that hit {n} or more allies while they were in the fight, and in how many they helped (shield, cleanse, heal, buff) some ally who was hit.',
  ' s/min · nominal': ' s/min · nominal',
  nominal: 'nominal',
  'O que ele pegou do chão na batalha. Gravado a partir do app 0.9.8, por quem estava perto dele.':
    'What they picked up from the ground in the battle. Recorded from app 0.9.8 on, by whoever was near them.',
  'Nada visto: nenhum gravador que registra o loot estava perto dele.': 'Nothing seen: no recorder that keeps the loot was near them.',
  'Segundos de controle que ele aplicou nos inimigos na batalha, pela duração nominal das skills (antes de resistência e cleanses).':
    'Seconds of control they applied to enemies in the battle, by the skills’ nominal duration (before resistance and cleanses).',
  Presença: 'Presence',
  'dos trechos de luta batendo em alguém': 'of fighting stretches hitting someone',
  'Dos trechos de {s} s de luta em que ele estava vivo e à vista, em quantos deu dano em algum inimigo. Num brawl, o DPS precisa estar batendo quase o tempo todo.':
    'Of the {s} s fighting stretches in which they were alive and in view, in how many they damaged some enemy. In a brawl, DPS must be hitting almost all the time.',
  'Dano em pano': 'Damage on cloth',
  alvo: 'target',
  alvos: 'targets',
  'Parte do dano dele que foi em inimigos de pano (curadores, magos), que caem mais rápido que os de couro e placa. E em quantos inimigos diferentes ele espalhou o dano.':
    'Share of their damage that went into cloth enemies (healers, mages), who fall faster than leather and plate ones. And how many different enemies they spread it over.',
  'Dano em jogadores inimigos na batalha; por minuto, dividido só pelo tempo em que ele estava na luta.':
    'Damage on enemy players in the battle; per minute, divided only by the time they were in the fight.',
  'Cura efetiva': 'Effective healing',
  'Só a vida que faltava, na batalha. Overheal: cura que caiu em quem já estava de vida cheia (amarelo quando passa de {p}, acima de quem usa a mesma arma, com aliados morrendo enquanto ela sobrava).':
    'Only the missing health, in the battle. Overheal: healing that landed on someone already at full health (yellow past {p}, above those with the same weapon, with allies dying while it spilled over).',
  'Engages com cura': 'Engages healed',
  'Esteve {s} s sob redução de dano do inimigo: o dano por minuto conta {lost} s a menos.':
    'Spent {s} s under an enemy damage cut: damage per minute counts {lost} s less.',
  'Engages inimigos que acertaram {n} ou mais aliados enquanto ele estava na luta, e em quantos ele curou algum aliado atingido logo em seguida.':
    'Enemy engages that hit {n} or more allies while they were in the fight, and in how many they healed some ally who was hit right after.',
  'Na luta': 'In the fight',
  'Só o tempo de luta efetiva: segundos com {hits}+ acertos entre os dois lados (pausas de até {gap} s seguem valendo), enquanto ele estava vivo, à vista de um gravador e perto da própria ação ({near} s). Todos os números desta janela usam só esse tempo.':
    'Only actual fighting time: seconds with {hits}+ hits between the two sides (pauses of up to {gap} s still count), while they were alive, in a recorder’s view and near their own action ({near} s). Every number in this window uses only that time.',
  'Dano recebido do outro lado por minuto de luta efetiva (mobs não contam; o reflexo das armaduras deles conta).':
    "Damage taken from the other side per minute of actual fighting (mobs not counted; their armors' reflect counts).",
  'Poções bebidas na luta.': 'Potions drunk in the fight.',
  'Sob CC': 'Under CC',
  'Em forma': 'In form',
  'sob CC': 'under CC',
  'Tempo em que o CC inimigo o impedia de usar skill (stun, silêncio ou transformação; root e lentidão não contam) durante a luta, até uma limpeza tirar ou ele usar uma skill dele (o CC já tinha acabado). Esse tempo não conta como skill parada.':
    "Time the enemy's CC kept them from using skills (stun, silence or polymorph; roots and slows don't count) during the fight, until a cleanse took it off or they used a skill of their own (the CC had already ended). That time doesn't count as an idle skill.",
  'Comparado por minuto de luta com a média da mesma função.': "Compared per minute of fighting with the same role's average.",
  Silenciou: 'Silenced',
  '1 inimigo': '1 enemy',
  '{n} inimigos diferentes': '{n} different enemies',
  'Inimigos que ele silenciou na luta: cada um conta uma vez por uso, só quando o silêncio pegou.':
    'Enemies they silenced in the fight: each counts once per use, only when the silence landed.',
  'Demoníaca devolveu': 'Demon Armor sent back',
  Refletido: 'Reflected',
  'Inimigos que ele silenciou: cada um conta uma vez por uso, só quando o silêncio pegou.':
    'Enemies they silenced: each counts once per use, only when the silence landed.',
  'Dano que a Armadura Demoníaca dele devolveu em quem bateu (nele ou nos aliados na aura). Com outro Demon canalizando junto, dividido igual.':
    'Damage their Demon Armor sent back to whoever hit (them or the allies in the aura). With another Demon channeling together, split evenly.',
  '{p} com outro Demon junto': '{p} with another Demon on',
  'Dano que a Armadura Demoníaca dele devolveu em quem bateu (nele ou nos aliados na aura). Com outro Demon do lado canalizando ao mesmo tempo, o dano foi dividido igual (sem a posição dos dois, não dá para saber se as auras se cobriam).':
    "Damage their Demon Armor sent back to whoever hit (them or the allies in the aura). With another Demon of the side channeling at the same time, it was split evenly (without both positions, whether the auras overlapped can't be told).",
  'Tempo vivo, à vista e a pé durante a luta (montado não conta), mas a mais de {near} s de qualquer ação própria (sem usar skill, bater, apanhar ou curar). Mostrado a partir de {s} s e {p} do tempo na luta.':
    'Time alive, in view and on foot during the fight (not while mounted) but more than {near} s from any action of their own (no skill, hit, being hit or heal). Shown from {s} s and {p} of the time in the fight.',
  '{p}º': '#{p}',
  'números parciais': 'partial numbers',
  'Comparado com a média ': 'Compared with the average ',
  'da guilda ': 'of the guild ',
  'dos ': 'of the ',
  ' (a guilda tinha poucos jogadores aqui)': ' (the guild had few players here)',
  ' nesta batalha: ': ' in this battle: ',
  '; nos números da função, os ': '; in the role’s numbers, the ',
  ' da mesma função': ' in the same role',
  'Ver na linha do tempo': 'See on the timeline',
  'Pontos de atenção': 'Points to work on',
  'O que mais custou nesta luta, do mais grave ao menos: drops que dava para dar, mortes com defensivas prontas, vida baixa com poção pronta, skills paradas quando importava. Clique no horário para ver o momento.':
    'What cost the most in this fight, worst first: drops that could have been made, deaths with defensives ready, low health with a potion ready, skills idle when it mattered. Click the time to see the moment.',
  'Pontos fortes': 'Strengths',
  'O que ele fez acima da média da mesma função ou da mesma arma nesta luta.':
    'What they did above the average of the same role or the same weapon in this fight.',
  Contexto: 'Context',
  'Fatos que explicam os números sem serem erro: quanto tempo ficou fora de vista, sob CC, morto, e de onde vêm as recargas.':
    'Facts that explain the numbers without being mistakes: how long they were out of view, under CC, dead, and where the cooldowns come from.',
  'Nada a apontar.': 'Nothing to point out.',
  'Nada que se destaque.': 'Nothing that stands out.',
  ' dano': ' damage',
  ' cura': ' healing',
  'mediana de quem usou a mesma arma nesta luta': 'median of those who used the same weapon in this fight',
  'mesma arma ': 'same weapon ',
  'skill de drop: guardar para o call é o certo; julgada pelos drops': 'drop skill: holding it for the call is right; graded by the drops',
  'guardada p/ drop': 'held for the drop',
  ' da luta': ' of the fight',
  'situacional: usada quando a situação pede': 'situational: used when the situation calls for it',
  'utilidade / engage: importa o momento, não o ritmo': 'utility / engage: the moment matters, not the pace',
  ' · passiva': ' · passive',
  ' · recarga ': ' · cooldown ',
  'Lido como brawl (sem contagem): não há drops a julgar; contam a presença (quanto da luta passou batendo), onde foi o dano e a skill parada em contato com o inimigo, inclusive a de drop. ':
    'Read as a brawl (no count): there are no drops to grade; what counts is presence (how much of the fight they spent hitting), where the damage went and skills idle in contact with the enemy, the drop skill included. ',
  'Cura parada só conta enquanto os aliados tomavam muito dano.': 'Idle healing only counts while allies were taking heavy damage.',
  'Dano parado só conta em contato com o inimigo.': 'Idle damage only counts in contact with the enemy.',
  'Tanques e suportes são julgados pelos drops e pelos engages parados: suas skills são de momento, não de ritmo.':
    'Tanks and supports are graded by the drops and the engages they stopped: their skills are about the moment, not the pace.',
  uso: 'use',
  'pronta e parada (8 s ou mais, quando importava)': 'ready and idle (8 s or more, when it mattered)',
  morto: 'dead',
  'fora de vista': 'out of view',
  luta: 'fight',
  'Aliado anterior (←)': 'Previous ally (←)',
  'Aliado anterior': 'Previous ally',
  'Próximo aliado (→)': 'Next ally (→)',
  'Próximo aliado': 'Next ally',
  'Copia o link direto para a luta deste jogador': 'Copies the direct link to this player’s fight',
  'Copiar link': 'Copy link',
  'Voltar para a batalha': 'Back to the battle',
  'Voltar para a batalha (Esc)': 'Back to the battle (Esc)',
  'Dados individuais do jogador nesta batalha': "The player's own numbers in this battle",
  Batalha: 'Battle',
  vs: 'vs',
  'Linha do tempo': 'Timeline',
  'Uma linha por skill: cada uso, os trechos em que ela estava pronta e parada quando importava, e a situação do jogador (sob CC, morto, fora de vista, na montaria de batalha). Momentos: trocas de equipamento, montaria e loot. Embaixo, o dano e a cura dele. As faixas de luta marcam a luta efetiva: fora delas nada é julgado.':
    'One line per skill: each use, the stretches when it was ready and idle when it mattered, and the player’s state (under CC, dead, out of view, on a battle mount). Moments: gear swaps, mounts and loot. Below, their damage and healing. The fight bands mark actual fighting: nothing outside them is graded.',
  Momentos: 'Moments',
  'na montaria de batalha': 'on a battle mount',
  'troca de equipamento': 'gear swap',
  'Trocou equipamento': 'Swapped gear',
  montou: 'mounted',
  Montou: 'Mounted',
  desmontou: 'dismounted',
  Desmontou: 'Dismounted',
  loot: 'loot',
  Loot: 'Loot',
  'um mob': 'a mob',
  'do chão': 'from the ground',
  'só prata': 'silver only',
  'com a mesma arma': 'with the same weapon',
  Visto: 'Seen',
  'Parte da luta (vivo) em que algum gravador via o jogador. O que ele fez fora dessa parte não aparece: dano, cura e acertos podem estar abaixo do real, e abaixo de {p} as comparações não são julgadas.':
    'Part of the fight (alive) in which a recorder saw the player. What they did outside it does not show: damage, healing and hits may be below the real ones, and under {p} the comparisons are not judged.',
  'Usos por minuto de luta efetiva. Ao lado, a mediana de quem usou a mesma arma nesta luta.':
    'Uses per minute of actual fighting. Beside it, the median of those who used the same weapon in this fight.',
  'Tempo com a skill pronta e sem uso, só durante a luta efetiva e só quando havia o que fazer com ela: para quem cura, aliados apanhando forte; para quem dá dano, em contato com o inimigo (bateu ou apanhou nos últimos 3 s). Só contam trechos de 8 s ou mais. Não contam: sob CC inimigo, montado ou na montaria de batalha, fora da visão dos gravadores, morto, e a skill de drop, que é para guardar para o call. Tanques e suportes não são julgados aqui.':
    'Time with the skill ready and unused, only during actual fighting and only when there was something to do with it: for a healer, allies taking heavy damage; for a damage dealer, in contact with the enemy (hit or was hit in the last 3 s). Only stretches of 8 s or more count. Not counted: under enemy CC, mounted or on a battle mount, out of the recorders’ view, dead, and the drop skill, which is held for the call. Tanks and supports are not judged here.',
  'Dano em jogadores inimigos e a parte do total dele. Passe o mouse para ver acertos, alvos e o maior acerto.':
    'Damage on enemy players and its share of their total. Hover for hits, targets and the biggest hit.',
  'Cura efetiva e a parte do total dele. Passe o mouse para ver acertos, alvos e o overheal.':
    'Effective healing and its share of their total. Hover for hits, targets and the overheal.',
  'Segundos de CC (nominais) que a skill aplicou nos inimigos.': 'Seconds of CC (nominal) the skill put on enemies.',
  Situacionais: 'Situational',
  'Looteou {items} e morreu depois': 'Looted {items} and died after',
  'Looteou {items} e sobreviveu': 'Looted {items} and survived',
  pega: 'pick',
  pegas: 'picks',
  'corpo de {name}': "{name}'s body",
  prata: 'silver',
  item: 'item',
  itens: 'items',
  corpo: 'body',
  corpos: 'bodies',
  'O que ele pegou do chão na batalha: itens e prata de corpos de jogadores e de mobs, na ordem em que pegou. Pegas do mesmo corpo em poucos segundos aparecem juntas. Gravado a partir do app 0.9.8.':
    'What they picked up from the ground in the battle: items and silver from players’ bodies and from mobs, in the order they took them. Grabs from the same body a few seconds apart show together. Recorded from app 0.9.8 on.',
  'Não pegou nada do chão nesta batalha.': 'Picked up nothing from the ground in this battle.',
  'Role para dar zoom, arraste para mover · clique num horário dos destaques para ir até ele.':
    'Scroll to zoom, drag to move · click a time in the highlights to jump to it.',
  'Cada skill que ele usou na luta. Arma: as do Q, W, E e passiva. Situacionais: armadura, capacete, bota, poção e comida, que se usam quando a situação pede e por isso não contam como paradas. Sem skill: o ataque básico e o que não veio das skills de agora (passivas, procs de itens, skills de um loadout trocado antes).':
    'Each skill they used in the fight. Weapon: the Q, W, E and passive ones. Situational: armor, helmet, boots, potion and food, used when the situation calls for it and so never counted as idle. No skill: the basic attack and what did not come from the current skills (passives, item procs, skills of a loadout swapped earlier).',
  Tecla: 'Key',
  Skill: 'Skill',
  Usos: 'Uses',
  'Usos por minuto de luta efetiva. Embaixo, a mediana de quem usou a mesma arma nesta luta.':
    'Uses per minute of actual fighting. Below, the median of those who used the same weapon in this fight.',
  'Por min': 'Per min',
  'Tempo com a skill pronta e sem uso, só durante a luta efetiva e só quando havia o que fazer com ela: para quem cura, aliados apanhando forte; para quem dá dano, em contato com o inimigo (bateu ou apanhou nos últimos 3 s). Só contam trechos de 8 s ou mais. Não contam: sob CC inimigo, fora da visão dos gravadores, morto, e a skill de drop, que é para guardar para o call. Tanques e suportes não são julgados aqui.':
    'Time with the skill ready and unused, only during actual fighting and only when there was something to do with it: for healers, allies taking heavy damage; for damage dealers, in contact with the enemy (hit or were hit in the last 3 s). Only stretches of 8 s or more count. Not counted: under enemy CC, out of the recorders’ view, dead, and the drop skill, which is meant to be held for the call. Tanks and supports are not graded here.',
  'Pronta e parada': 'Ready and idle',
  'Dano, cura e segundos de CC (nominais) que a skill fez na luta, e a parte do dano ou da cura total dele. Embaixo: acertos, alvos diferentes, o maior acerto e o overheal.':
    'Damage, healing and seconds of CC (nominal) the skill did in the fight, and its share of their total damage or healing. Below: hits, different targets, the biggest hit and the overheal.',
  acerto: 'hit',
  acertos: 'hits',
  'maior ': 'biggest ',
  'Sem skill': 'No skill',
  'Ataque básico': 'Basic attack',
  'auto ataque': 'auto attack',
  Outros: 'Other',
  'passivas, procs e skills trocadas': 'passives, procs and swapped skills',
  'do total dele': 'of their total',
  'O que fez': 'What it did',
  Arma: 'Weapon',
  'Situacionais · usadas quando a situação pede': 'Situational · used when the situation calls for it',
  'Como ler': 'How to read',
  'Só contam os trechos de luta (os dois lados trocando dano) com o jogador vivo, à vista de um gravador e perto da ação. ':
    'Only fighting stretches count (both sides trading damage) with the player alive, in a recorder’s view and near the action. ',
  'Recargas pela base do jogo, sem redução, e desconhecidas depois de cada trecho fora de vista: "pronta" é sempre "vista pronta".':
    'Cooldowns from the game’s base values, no reduction, and unknown after each stretch out of view: "ready" always means "seen ready".',
  ' Comparações só com a mesma arma ou a mesma função, na mesma luta. São fatos para conversar, não uma nota.':
    ' Comparisons only with the same weapon or the same role, in the same fight. They are facts to talk about, not a grade.',
  Situação: 'State',
  'Afastado da luta': 'Away from the fight',
  'Fora da visão dos gravadores': 'Out of the recorders’ view',
  'Sob CC do inimigo': 'Under enemy CC',
  Morto: 'Dead',
  ' pronta e parada': ' ready and idle',
  'dano ': 'damage ',
  'cura ': 'healing ',
  'recebido ': 'taken ',

  // comps
  'Tanque / engage': 'Tank / engage',
  Suporte: 'Support',
  '+{n} outros': '+{n} more',
  '+{n} outro': '+{n} more',
  ' contra ': ' vs ',
  '" é ': '" is ',

  // fight style
  'Com contagem': 'With a count',
  'Sem contagem': 'No count',
  'Estilo da luta': 'Fight style',
  'Com contagem: julga cada drop nosso e cada defesa. Sem contagem: julga o brawl (dano contra a cura deles, foco, presença) e as defesas. Misto: as duas, com a aba Configuração para dizer quem jogava em cada estilo. Trocar aqui só muda o que você vê.':
    'With a count: grades each of our drops and each defense. No count: grades the brawl (damage against their healing, focus, presence) and the defenses. Mixed: both, with the Setup tab to say who played each style. Switching here only changes what you see.',
  'detectado, no limite': 'detected, borderline',

  // brawl tab
  'Janela a janela de luta: o dano do grupo nos inimigos contra a cura que esses mesmos inimigos receberam (o que os curadores deles devolveram do dano do grupo). Só conta o que caiu dentro das janelas de luta (os dois lados trocando dano), como o número do topo da página. Abaixo de 1×, a cura apagou o dano. "Cura vista": inimigos fora da visão dos gravadores curam sem aparecer, então a cura real é maior.':
    'Fight window by fight window: the group’s damage on the enemies against the healing those same enemies received (what their healers gave back of the group’s damage). Only what landed inside fight windows counts (both sides trading damage), as for the number at the top of the page. Below 1×, the healing erased the damage. "Healing seen": enemies out of the recorders’ view heal without showing, so the real healing is higher.',
  'Em cada trecho de 5 s com {min}+ de dano do grupo: em quantos inimigos o dano se dividiu e quanto foi no alvo mais batido. Num brawl, mata quem empilha dano num alvo mais rápido do que a cura chega; dano espalhado por muitos alvos é curado de volta. Golpes pequenos (menos de {cell} num trecho, num alvo) ficam de fora.':
    'In each 5 s stretch with {min}+ of the group’s damage: over how many enemies the damage split and how much went into the most-hit target. In a brawl, whoever stacks damage on a target faster than the heals arrive gets the kill; damage spread over many targets gets healed back. Small hits (under {cell} in a stretch, on a target) are left out.',
  'Onde foi o dano do grupo, pela armadura do peito do alvo. Pano (os curadores e os magos) cai rápido; placa (os tanques) aguenta e é curada com folga.':
    'Where the group’s damage went, by the target’s chest armor. Cloth (healers and mages) falls fast; plate (tanks) holds and is healed with ease.',
  'Os inimigos que mais levaram dano do grupo, a cura que receberam do lado deles no mesmo período (só a vida que faltava) e se caíram.':
    'The enemies who took the most damage from the group, the healing they got from their side in the same period (only the missing health) and whether they fell.',
  'Os curadores deles (pela arma): quanto curaram e quanto dano levaram do grupo. Pressionar quem cura é o que abre espaço para os abates.':
    'Their healers (by weapon): how much they healed and how much damage they took from the group. Pressuring the healers is what opens room for kills.',
  'Inimigos que o grupo levou abaixo de {low} de vida e que voltaram (curados acima de {back}) ou morreram. Os curados de volta são onde faltou só mais dano no mesmo alvo.':
    'Enemies the group took below {low} health who came back (healed above {back}) or died. The ones healed back are where only a bit more damage on the same target was missing.',
  'Por jogador do grupo: dos trechos de luta em que ele estava vivo e à vista, em quantos bateu em alguém; o dano por minuto desses trechos; em quantos alvos se espalhou e quanto do dano foi em pano.':
    'Per player of the group: of the fighting stretches in which they were alive and in view, in how many they hit someone; the damage per minute of those stretches; how many targets it spread over and how much of the damage went into cloth.',
  Silêncio: 'Silence',
  Polimorfo: 'Polymorph',
  'Virou bicho (Polimorfo): não usa skill nem bate, só anda.': 'Turned into a critter (Polymorph): no skills, no attacks, it only walks.',
  Empurrão: 'Knockback',
  Puxão: 'Pull',
  'Atordoado: não anda nem usa skill.': 'Stunned: cannot move or use skills.',
  'Silenciado: não usa skill (anda e bate normal). Num brawl, silêncio nos curadores deles corta a cura.':
    'Silenced: cannot use skills (moves and auto-attacks normally). In a brawl, silencing their healers cuts the healing.',
  'Preso no lugar: usa skill, mas não anda.': 'Rooted: can use skills but cannot move.',
  'Empurrado para longe: tira o alvo da luta e do alcance dos aliados.':
    'Knocked away: takes the target out of the fight and out of its allies’ reach.',
  'Puxado para perto: tira o alvo do grupo dele e o traz para o nosso.':
    'Pulled in: takes the target out of its group and brings it into ours.',
  'Deslocado à força (outros movimentos forçados).': 'Forcibly moved (other forced movements).',
  'Ver quem fez': 'See who did it',
  'CC total': 'Total CC',
  'Segundos de controle (pela duração nominal das skills que acertaram) que nós pusemos neles, contra o que eles puseram em nós. Quem fica preso não bate nem cura.':
    'Seconds of control (by the nominal duration of the skills that hit) we put on them, against what they put on us. Whoever is held neither hits nor heals.',
  'Segundos de controle (pela duração nominal das skills que acertaram) que o grupo pôs neles, contra o que eles puseram no grupo. Quem fica preso não bate nem cura.':
    'Seconds of control (by the nominal duration of the skills that hit) the group put on them, against what they put on the group. Whoever is held neither hits nor heals.',
  'Defensivas usadas': 'Defensives used',
  'Skills de armadura e de capacete usadas (escudos, imunidades, reflexos, cleanses próprios). Mais defensivas deles = mais burst absorvido.':
    'Armor and helmet skills used (shields, immunities, reflects, self cleanses). More of their defensives = more burst absorbed.',
  'Poções bebidas.': 'Potions drunk.',
  'Acertos com skills que tiram resistência: o dano entra mais no alvo.':
    'Hits with skills that strip resistance: damage goes deeper into the target.',
  ' (em todo o nosso lado)': ' (across our whole side)',
  'Quem ': 'Who ',
  ' mais ficou preso': ' was held the most',
  'eles nos deram mais ': 'they landed more ',
  'demos mais ': 'we landed more ',
  'eles usaram bem mais defensivas': 'they used far more defensives',
  'eles tiraram mais buffs nossos do que nós os deles': 'they stripped more of our buffs than we did of theirs',
  'Controle e defesas': 'Control and defenses',
  'O que mais pesa num brawl além do dano: quem prendeu quem (CC por tipo, em segundos nominais), quem se defendeu (armadura e capacete, cleanses, poções) e quem desligou as defesas do outro (purges). "':
    'What matters most in a brawl besides damage: who held whom (CC by type, in nominal seconds), who defended (armor and helmet, cleanses, potions) and who switched off the other’s defenses (purges). "',
  '", o lado todo deles. O ícone de pessoas ao lado de cada linha mostra quem fez, dos dois lados, e quanto. Só conta o que caiu nas janelas de luta.':
    '", their whole side. The people icon next to each line shows who did it, on both sides, and how much. Only what landed in fight windows counts.',
  'cada um de nós ficou em média ': 'each of us spent on average ',
  ' sob CC deles': ' under their CC',
  ' · o ícone de pessoas em cada linha mostra quem fez': ' · the people icon on each line shows who did it',
  'Relatório antigo, sem a leitura de brawl. Ele é refeito sozinho em alguns minutos.':
    'Old report, without the brawl reading. It rebuilds itself within a few minutes.',
  'Ninguém marcado como brawl. Diga quem jogava sem contagem na aba Configuração.':
    'No one marked as brawl. Say who played without a count in the Setup tab.',
  'Só um gravador nesta luta: golpes em inimigos fora da tela dele não entram, então o foco e a presença de quem joga na frente ficam subestimados.':
    'Only one recorder in this fight: hits on enemies off their screen do not count, so the focus and presence of those playing up front are underestimated.',
  'Janela ': 'Window ',
  'Quem mais bateu do nosso lado e quem mais curou do lado deles nesta janela.':
    'Who hit the most on our side and who healed the most on theirs in this window.',
  'Nosso dano': 'Our damage',
  'Cura deles': 'Their healing',
  'sem cura deles': 'no healing from them',
  'nas janelas de luta: {ratio} · {dmg} de dano contra {heal} de cura vista nos alvos do grupo':
    'in the fight windows: {ratio} · {dmg} damage against {heal} healing seen on the group’s targets',
  'Janela de luta': 'Fight window',
  'Cura nos alvos': 'Healing on targets',
  'Dano ÷ cura': 'Damage ÷ healing',
  'Nenhuma janela de luta com troca de verdade neste trecho.': 'No fight window with a real exchange in this stretch.',
  'trecho pequeno': 'small stretch',
  'trechos pequenos': 'small stretches',
  ' fora da tabela (': ' left out of the table (',
  ' somando dano e cura): um pick ou uma troca rápida, sem luta de verdade entre os grupos.':
    ' adding damage and healing): a pick or a quick exchange, no real fight between the groups.',
  'Quem do nosso lado bateu nele, e quanto. ': 'Who on our side hit them, and how much. ',
  'Chegou abaixo de {low} e foi curado de volta ': 'Dropped below {low} and was healed back ',
  'Quem bateu': 'Who hit',
  ' · cura recebida ': ' · healing received ',
  curador: 'healer',
  'quase-abate': 'near kill',
  'quase-abates': 'near kills',
  'Alvos ao mesmo tempo': 'Targets at once',
  'inimigos dividindo o dano, por trecho de {s} s': 'enemies splitting the damage, per {s} s stretch',
  'No alvo principal': 'On the main target',
  'do dano de cada trecho no inimigo mais batido': 'of each stretch’s damage on the most-hit enemy',
  'Dano por armadura': 'Damage by armor',
  'Alvos mais batidos': 'Most-hit targets',
  Armadura: 'Armor',
  'Cura recebida': 'Healing received',
  'Nenhum dano do grupo neste trecho.': 'No damage from the group in this stretch.',
  'Curadores deles': 'Their healers',
  Curador: 'Healer',
  'Cura vista': 'Healing seen',
  'Dano do grupo nele': 'Group damage on them',
  'Quem do nosso lado pressionou este curador. Quanto mais dano nele, menos ele cura os outros.':
    'Who on our side pressured this healer. The more damage on them, the less they heal the others.',
  'Quem bateu nele': 'Who hit them',
  'sem jogador (mobs)': 'no player (mobs)',
  'Quem bateu nele e quanto do dano que ele recebeu veio de cada um.': 'Who hit them, and how much of the damage they took came from each.',
  'Recebido (todas as fontes)': 'Taken (all sources)',
  'Todo o dano que o inimigo recebeu na luta, de todas as fontes (inclui reflexo, mobs e terceiros), visto pelos gravadores. Passe o mouse no número para ver quem bateu nele e quanto veio de cada um.':
    'All the damage the enemy took in the fight, from every source (reflect, mobs and third parties included), as the recorders saw it. Hover the number to see who hit them and how much came from each.',
  'cura vista ': 'healing seen ',
  'curado de volta': 'healed back',
  'Quase-abates': 'Near kills',
  'inimigo levado': 'enemy taken',
  'inimigos levados': 'enemies taken',
  ' abaixo de {low} · ': ' below {low} · ',
  ' morreram · ': ' died · ',
  ' curados de volta': ' healed back',
  Quando: 'When',
  'Menor vida': 'Lowest health',
  'Quem bateu ({s} s antes)': 'Who hit ({s} s before)',
  'Nenhum inimigo levado abaixo de {low} neste trecho.': 'No enemy taken below {low} in this stretch.',
  'Onde foi o dano dele nos inimigos, e quanto em cada um.': 'Where their damage on the enemies went, and how much on each.',
  Alvos: 'Targets',
  '% em pano · ': '% on cloth · ',
  'Ver onde foi o dano de ': 'See where the damage went for ',
  'Dos trechos de {s} s de luta em que ele estava vivo e à vista, em quantos deu dano em alguém.':
    'Of the {s} s fighting stretches in which they were alive and in view, in how many they damaged someone.',
  Batendo: 'Hitting',
  'Dano por minuto nos trechos de luta em que estava à vista.': 'Damage per minute in the fighting stretches in which they were in view.',
  'Dano/min': 'Damage/min',
  'Inimigos diferentes em que deu dano.': 'Different enemies they damaged.',
  'Parte do dano dele que foi em inimigos de pano.': 'Share of their damage that went into cloth enemies.',
  'Em pano': 'On cloth',
  'Tempo vivo, à vista e a pé durante a luta (montado não conta), mas a mais de {near} s de qualquer ação própria (a luta inteira). Amarelo: {s} s ou mais e {p} do tempo na luta, como na página do jogador.':
    "Time alive, in view and on foot during the fight (mounted doesn't count) but more than {near} s from any action of their own (the whole fight). Yellow: {s} s or more and {p} of the time in the fight, as on the player's page.",
  Afastado: 'Away',

  // setup tab (mixed fights)
  'Estilo de toda a guilda {guild}': 'Style of the whole guild {guild}',
  Vários: 'Mixed',
  'Grupo de toda a guilda': 'Group of the whole guild',
  'Grupo de toda a guilda {guild}': 'Group of the whole guild {guild}',
  ' (nas duas leituras)': ' (in both readings)',
  'Estilo de {name}': 'Style of {name}',
  'Grupo de {name}': 'Group of {name}',
  'drop junto': 'synced drop',
  'drops juntos': 'synced drops',
  '% do dano em drops': '% of the damage in drops',
  'Quem jogava em cada estilo': 'Who played each style',
  'Numa luta mista, cada grupo é lido pela sua lente: quem jogava com contagem pelos drops, quem brawlava pela pressão, pelo foco e pela presença. Vem preenchido pelo que a análise deduziu; mude a guilda inteira ou jogador a jogador, e dê nome aos grupos (front A, bomb…) para ver cada um na aba Brawl. Fica salvo neste navegador; o link leva a configuração para quem você mandar.':
    'In a mixed fight each group is read through its own lens: those who played on a count by the drops, those who brawled by pressure, focus and presence. It comes filled in with what the analysis deduced; change the whole guild or player by player, and name the groups (front A, bomb…) to see each one in the Brawl tab. It is saved in this browser; the link carries the setup to whoever you send it to.',
  'Voltar ao detectado': 'Back to detected',
  'Copiar link com esta configuração': 'Copy link with this setup',
  Estilo: 'Style',
  Grupo: 'Group',
  'O que a análise viu': 'What the analysis saw',
  'Luta mista': 'Mixed fight',
  ' · configuração conferida': ' · setup checked',
  'jogador ajustado': 'player adjusted',
  'jogadores ajustados': 'players adjusted',
  'Rever a Configuração': 'Review the Setup',
  'Luta mista: confira a Configuração antes de ler os números': 'Mixed fight: check the Setup before reading the numbers',
  'Os grupos do nosso lado jogaram de jeitos diferentes': 'The groups on our side played in different ways',
  ' com contagem (dropando no call)': ' on a count (dropping on the call)',
  ' sem contagem (brawl)': ' without a count (brawl)',
  '. Cada grupo precisa ser lido pela sua lente, e é a aba Configuração que diz qual é a de cada um.':
    '. Each group must be read through its own lens, and the Setup tab says which is which.',
  ' foi pouco vista': ' was barely seen',
  ' para a análise ler sozinha: confira essas com atenção.': ' for the analysis to read on its own: check them carefully.',
  'Por que configurar': 'Why set it up',
  'Quem brawlava e ficar marcado como "com contagem" é cobrado pelos drops que nunca fez: aparece como "não usou" e derruba a nota dos drops.':
    'Whoever brawled and stays marked as "with a count" is graded on drops they never made: shows as "did not use" and pulls down the drop grade.',
  'Quem dropava e ficar como brawl some das tabelas de drop, e o dano dele entra no foco e na presença do brawl.':
    'Whoever dropped and stays as brawl disappears from the drop tables, and their damage goes into the brawl’s focus and presence.',
  'A análise separa por guilda. Um bomb squad dentro de uma guilda de brawl, ou um front com gente de várias guildas, só fica certo se você marcar os jogadores e os grupos.':
    'The analysis splits by guild. A bomb squad inside a brawl guild, or a front with people from several guilds, is only right if you mark the players and the groups.',
  'Luta grande: a análise separou por arma, pelo grupo que soltou junto (mesmo ponto, mesmo segundo). Quem jogava diferente do grupo da própria arma só fica certo se você marcar.':
    'Big fight: the analysis split by weapon, by the group that landed together (same spot, same second). Whoever played differently from their weapon’s group is only right if you mark them.',
  '{n} de {of} drops do nosso grupo de call: os outros, de outros callers, não são julgados':
    "{n} of {of} drops were our call group's; other callers' drops are not judged",
  '{n} aliados tiveram os acertos fora da visão da gravação: o nosso dano aparece menor do que foi. Os abates dizem melhor quem levou a melhor.':
    "{n} allies had their hits out of the recording's view: our damage shows lower than it was. The kills tell better who came out ahead.",
  contagem: 'count',
  brawl: 'brawl',
  'Usou skills de dano, mas quase nenhum acerto dele chegou à gravação: os alvos estavam longe dela. O dano dele não aparece.':
    "Used damage skills, but almost none of their hits reached the recording: the targets were far from it. Their damage doesn't show.",
  'fora da visão': 'out of view',
  'nada visto: fora da visão da gravação': "nothing seen: out of the recording's view",
  'Usou skills de dano, mas quase nenhum acerto dele chegou à gravação: os alvos estavam longe dela. Não dá para julgar a presença dele.':
    "Used damage skills, but almost none of their hits reached the recording: the targets were far from it. Their presence can't be judged.",
  'acertos fora da visão': 'hits out of view',
  'mais {n} armas': '{n} more weapons',
  'Abra a Configuração e confira quem ficou com contagem e quem ficou no brawl.':
    'Open the Setup and check who was set on a count and who in the brawl.',
  'Mude, jogador a jogador, quem jogava diferente do grupo da própria arma.':
    "Change, player by player, whoever played differently from their weapon's group.",
  'arma não vista': 'weapon not seen',
  'lido pelo grupo {w}': 'read by the {w} group',
  'pelos próprios drops (o grupo {w} jogou diferente)': 'by their own drops (the {w} group played differently)',
  'mediana dos aliados, sem cura e suporte: {p}': 'median of our side, without healers and supports: {p}',
  'Verde ou amarelo (luta inteira): comparado com a mediana dos aliados, sem cura e suporte ({p}).':
    'Green or yellow (whole fight): against the median of our side, without healers and supports ({p}).',
  '1 cura : {n}': '1 healer : {n}',
  'sem cura': 'no healer',
  '{n} curadores à vista · {d} morreram · {p} do dano do grupo foi neles':
    '{n} healers in view · {d} died · {p} of the group’s damage went into them',
  '1 alvo para cada {n} do grupo que bateu': '1 target for every {n} of the group who hit',
  'quase um alvo por jogador: dano espalhado': 'about one target per player: damage spread',
  'O que fazer': 'What to do',
  'Abra a Configuração e confira o estilo de cada guilda.': 'Open the Setup and check each guild’s style.',
  'Mude, jogador a jogador, quem jogava diferente da própria guilda.':
    'Change, player by player, whoever played differently from their guild.',
  'Dê nome aos grupos (front A, bomb…): a aba Brawl mostra cada um separado.':
    'Name the groups (front A, bomb…): the Brawl tab shows each one separately.',
  'Copie o link com a configuração e mande para a guilda: quem abrir vê a luta já configurada.':
    'Copy the link with the setup and send it to the guild: whoever opens it sees the fight already set up.',
  'Abrir a Configuração': 'Open the Setup',
  'Já conferi': 'Already checked',
  'você já ajustou ': 'you already adjusted ',
  'Dedução fraca (': 'Weak deduction (',

  // tabs, stretch, misc
  'Drops e defesas': 'Drops and defenses',
  'Link copiado': 'Link copied',
  'Mostrando só ': 'Showing only ',
  ' da luta ': ' of the fight ',
  'tudo abaixo vale para este trecho': 'everything below is for this stretch',
  'só as fases seguem o trecho (relatório antigo: números da luta inteira)':
    'only the phases follow the stretch (old report: whole-fight numbers)',
  'Não foi possível carregar esta aba. ': 'Could not load this tab. ',
  'Não foi possível carregar esta fase. ': 'Could not load this phase. ',
  'Não foi possível carregar este evento. ': 'Could not load this event. ',
  'Não foi possível carregar a página do jogador. ': "Could not load the player's page. ",
  'Tentar de novo': 'Try again',
  'Pedido copiado: cole na sua IA': 'Prompt copied: paste it into your AI',
  // (found by the second coverage pass)
  efeito: 'effect',
  'acertou ': 'hit ',
  ' inimigos': ' enemies',
  '1ª skill': '1st skill',
  'clique para medir a partir desta skill': 'click to measure from this skill',
  'clique para voltar o 0 para a 1ª skill': 'click to move 0 back to the 1st skill',
  ' (estimado)': ' (estimated)',
  'estava a ': 'was ',
  'Morreu ': 'Died ',
  ' (aprox.)': ' (approx.)',
  trocas: 'trades',
  Peito: 'Chest',
  Bota: 'Shoes',
  Montado: 'Mounted',
  'Montaria de batalha': 'Battle mount',
  'Na montaria de batalha': 'On a battle mount',
  'Skills da montaria de batalha que ele usou na luta, com quantas vezes cada uma. Na montaria, as skills são as dela, não as da arma: nesse tempo ele não conta como montado nem é cobrado pela skill de drop.':
    "The battle mount's skills they used in the fight, with how many times each. On the mount the skills are the mount's, not the weapon's: that time never counts as mounted nor is the drop skill asked of them.",
  Misto: 'Mixed',
  pano: 'cloth',
  couro: 'leather',
  placa: 'plate',
  Deslocamento: 'Displacement',
  'Morreu.': 'Died.',
  vez: 'time',
  vezes: 'times',
  'Sobreviveu.': 'Survived.',
  Foco: 'Focus',
  sobreviveu: 'survived',
  ' foram pouco vistas': ' were barely seen',
  'Detectado: ': 'Detected: ',
  detectado: 'detected',
  // first-visit tour
  'Nesta luta o relatório não teve certeza do estilo: escolha você o certo.':
    'In this fight the report was not sure of the style: pick the right one yourself.',
  'Nesta luta, o palpite foi <b>{m}</b>.': 'In this fight, the guess was <b>{m}</b>.',
  'Bem-vindo ao relatório da luta': 'Welcome to the fight report',
  'Aqui está tudo o que as gravações viram desta luta: dano, cura, mortes, cada drop e quem fez o quê. É bastante coisa, então vamos por partes. Leva uns 2 minutos.':
    'Here is everything the recordings saw of this fight: damage, healing, deaths, every drop and who did what. It is a lot, so let us go one part at a time. It takes about 2 minutes.',
  'O jeito mais fácil: pergunte à IA': 'The easiest way: ask an AI',
  'Não quer ler tabela nenhuma? Clique em <b>Perguntar à IA</b>. Ele abre o ChatGPT ou o Claude com a luta inteira e um pedido pronto: quem levou a melhor e por quê, os nossos 3 erros e os 3 destaques.':
    'Do not feel like reading tables? Click <b>Ask an AI</b>. It opens ChatGPT or Claude with the whole fight and a ready request: who came out ahead and why, our 3 mistakes and the 3 highlights.',
  'Depois é só conversar, como com um analista: “por que o segundo drop não matou ninguém?”, “como foi o fulano?”.':
    'Then just talk to it like an analyst: “why did the second drop kill nobody?”, “how did so-and-so play?”.',
  'Procure um jogador': 'Find a player',
  'Digite um nome (ou aperte <b>/</b>) e a página mostra só o que envolve esse jogador: as linhas dele nas tabelas e os drops e mortes em que ele aparece.':
    'Type a name (or press <b>/</b>) and the page shows only what involves that player: their rows in the tables and the drops and deaths they are in.',
  'O resumo da luta': 'The fight at a glance',
  'Quem lutou contra quem, onde e quando, o placar de abates e os números que mais importam.':
    'Who fought whom, where and when, the kill score and the numbers that matter most.',
  'Viu um <b>i</b> do lado de um número? Passe o mouse nele: ele explica como aquele número é contado. Vale para a página inteira.':
    'See an <b>i</b> next to a number? Hover it: it explains how that number is counted. That goes for the whole page.',
  'Primeiro passo: confira o estilo da luta': 'First step: check the fight style',
  'Cada estilo de luta é analisado de um jeito. O relatório deduz qual foi pelo ritmo das skills (soltaram juntas ou cada um na sua hora), por onde caiu o nosso dano e pelo que foi marcado no envio, e marca a opção com <b>detectado</b>.':
    "Each fight style is analysed its own way. The report works out which it was from the skills' rhythm (fired together or each on their own time), where our damage landed and what was marked when the fight was sent, and marks that option <b>detected</b>.",
  '<b>Com contagem</b>: o caller conta e todo mundo solta as skills grandes juntas (o drop). O relatório olha cada drop nosso: quem usou, quem não usou e por quê.':
    '<b>With a count</b>: the caller counts and everyone fires their big skills together (the drop). The report looks at each of our drops: who used it, who did not and why.',
  '<b>Sem contagem</b> (brawl): sem drop combinado, cada um vai batendo. O relatório olha se o nosso dano venceu a cura deles, se o grupo bateu no mesmo alvo e quem ficou sem lutar.':
    '<b>No count</b> (brawl): no planned drop, everyone keeps hitting. The report looks at whether our damage beat their healing, whether the group hit the same target and who was not fighting.',
  '<b>Misto</b>: parte do grupo jogou na contagem e parte no brawl. Aparece a aba <b>Configuração</b> para dizer quem jogou em cada estilo.':
    '<b>Mixed</b>: part of the group played on the count and part brawled. A <b>Setup</b> tab appears to say who played each style.',
  'Se o palpite estiver errado, clique no certo. Isso só muda o que você vê: não apaga nem estraga nada.':
    'If the guess is wrong, click the right one. It only changes what you see: nothing is deleted or broken.',
  'O ritmo da luta também é um filtro': 'The fight rhythm is also a filter',
  'O gráfico mostra a luta do começo ao fim: para cima, o dano que causamos; para baixo, o que levamos. Em cima ficam os drops e engages, os inimigos abatidos (●) e os aliados mortos (✕).':
    'The chart shows the fight from start to end: up, the damage we dealt; down, what we took. On top are the drops and engages, the enemies killed (●) and the allies who died (✕).',
  '<b>Arraste as pontas da barrinha embaixo do gráfico</b> para escolher só um pedaço da luta (por exemplo, só a primeira briga). <b>Tudo o que está abaixo do gráfico</b> passa a contar só esse pedaço. Para voltar, clique em <b>ver a luta inteira</b>.':
    '<b>Drag the ends of the small bar under the chart</b> to pick just a piece of the fight (say, only the first clash). <b>Everything below the chart</b> then counts only that piece. To go back, click <b>see the whole fight</b>.',
  'As abas': 'The tabs',
  'Daqui para baixo, cada aba mostra a luta por um ângulo diferente. Vamos passar por elas.':
    'From here down, each tab shows the fight from a different angle. Let us go through them.',
  'Visão geral: nós contra eles': 'Overview: us against them',
  '<b>Quem estava na luta</b>, por aliança e guilda, com um filtro para comparar só contra uma delas. Depois os dois lados lado a lado: abates, dano, cura, CC, poções, os purges e cleanses <b>efetivos</b> (só os que tiraram algo), os silêncios que pegaram e o dano refletido pela Demoníaca, com quem fez cada um. A barra de cada linha mostra quem ficou com a maior parte.':
    '<b>Who was in the fight</b>, by alliance and guild, with a filter to compare against just one of them. Then both sides side by side: kills, damage, healing, CC, potions, the <b>effective</b> purges and cleanses (only the ones that took something off), the silences that landed and the damage reflected by the Demon Armor, with who made each. Each row bar shows who had the bigger share.',
  '<b>Função × função</b>: cada função nossa contra a mesma deles (tanques, suportes, curadores, DPS), por minuto na luta. Tudo aqui é o que os gravadores viram: quanto mais gente gravando, mais completo.':
    '<b>Role × role</b>: each of our roles against the same one of theirs (tanks, supports, healers, DPS), per minute in the fight. Everything here is what the recorders saw: the more people recording, the more complete.',
  'Brawl: a briga sem contagem': 'Brawl: the fight without a count',
  '<b>Dano × cura deles</b>: o nosso dano dividido pela cura deles. Acima de 1×, o dano venceu; abaixo, a cura deles apagou o nosso dano.':
    '<b>Damage × their healing</b>: our damage divided by their healing. Above 1×, the damage won; below, their healing erased our damage.',
  '<b>Foco</b>: se o grupo bateu no mesmo alvo. Dano junto num alvo mata; dano espalhado é curado de volta.':
    '<b>Focus</b>: whether the group hit the same target. Damage stacked on one target kills; spread damage gets healed back.',
  '<b>Curadores deles</b> e <b>Quase-abates</b>: quem os segurou vivos e os inimigos que quase morreram mas foram curados (faltou pouco dano).':
    '<b>Their healers</b> and <b>Near kills</b>: who kept them alive and the enemies who almost died but were healed (a little more damage was missing).',
  '<b>Presença</b>: quem passou a luta batendo em alguém e quem ficou parado.':
    '<b>Presence</b>: who spent the fight hitting someone and who stood still.',
  'Cada vez que um lado caiu em cima do outro vira um cartão. <b>Ataque</b>: nosso drop. <b>Defesa</b>: o drop deles em nós. <b>Contra-drop</b>: nosso drop respondendo ao deles. <b>Troca</b>: os dois ao mesmo tempo.':
    'Every time one side jumped on the other becomes a card. <b>Attack</b>: our drop. <b>Defense</b>: their drop on us. <b>Counter-drop</b>: our drop answering theirs. <b>Trade</b>: both at once.',
  'Clique num cartão para abrir. No nosso drop: quem usou a skill <b>na hora</b>, <b>atrasado</b>, <b>adiantado</b> ou <b>fora do ponto</b> (os três contam contra o acerto), quem não usou ou errou, e quem não conta e por quê ({why}). E quantos caíram logo depois. Quando um CC abriu sozinho antes do grosso, o cartão diz quem abriu e quanto antes: o tempo de cada um conta a partir do grosso. Na defesa: quem foi pego, quem se defendeu e quem morreu. Em cada fase, <b>Silêncio e reflexo</b>: quem silenciou quem e quanto a Demoníaca devolveu. Numa aliança, cada guilda com o próprio caller tem os drops dela (<b>Drops de</b>).':
    "Click a card to open it. In our drop: who used the skill <b>on time</b>, <b>late</b>, <b>early</b> or <b>off the point</b> (those three count against the accuracy), who did not use it or missed, and who does not count and why ({why}). And how many fell right after. When a CC opened alone before the bulk, the card says who opened and how much earlier: everyone's timing counts from the bulk. In a defense: who got caught, who defended and who died. In each phase, <b>Silence and reflect</b>: who silenced whom and how much the Demon Armor sent back. In an alliance, each guild on its own caller has its own drops (<b>Drops of</b>).",
  'As cores: <span class="t-good">verde-água</span> é bom, <span class="t-warn">amarelo</span> é atenção, <span class="t-bad">vermelho</span> é erro ou morte e cinza não conta contra ninguém.':
    'The colors: <span class="t-good">teal</span> is good, <span class="t-warn">yellow</span> is a warning, <span class="t-bad">red</span> is a mistake or a death and grey counts against no one.',
  'Cada aliado e cada inimigo numa tabela: dano, cura, dano recebido, CC, silêncios, dano refletido, abates, mortes, poções. Clique no título de uma coluna para ordenar.':
    'Each ally and each enemy in a table: damage, healing, damage taken, CC, silences, reflected damage, kills, deaths, potions. Click a column title to sort.',
  'O ícone ao lado do nome abre <b>a página do jogador</b>: os números dele, uma linha do tempo com cada skill que usou, o loot e o que dá para melhorar. A <b>bolsinha</b> ao lado do nome mostra quem pegou itens do chão (apagada: morreu depois). Cobertura em amarelo e sublinhada quer dizer que ele foi pouco visto: os números dele estão incompletos.':
    "The icon next to the name opens <b>the player's page</b>: their numbers, a timeline with every skill they used, their loot and what to improve. The <b>little bag</b> next to the name shows who picked items up from the ground (faded: died afterwards). Yellow, underlined coverage means they were barely seen: their numbers are incomplete.",
  'A comp de cada lado, por guilda: as armas por função (clique numa função para ver só ela), quantos jogadores para cada curador e a build de cada um (equipamento, skills, poção, comida) com as trocas de equipamento no mapa. Filtre por jogador ou guilda no topo.':
    "Each side's comp, by guild: the weapons by role (click a role to see only it), how many players per healer and everyone's build (gear, skills, potion, food) with the gear swaps in the map. Filter by player or guild at the top.",
  'Toda morte nossa e todo inimigo que derrubamos, em ordem, com o que aconteceu nos {s} s antes: quem bateu, que CC pegou e quem tentou ajudar. Use os filtros para ver só as nossas mortes, ou busque um nome.':
    'Every death of ours and every enemy we downed, in order, with what happened in the {s} s before: who hit, what CC landed and who tried to help. Use the filters to see only our deaths, or search a name.',
  'Só aparece em luta mista. Diga quem jogou na contagem e quem jogou no brawl: cada um passa a ser analisado do jeito certo.':
    'Only in a mixed fight. Say who played on the count and who brawled: each one is then analysed the right way.',
  'Sem contagem, esta aba mostra as <b>defesas</b>: cada vez que eles caíram em cima de nós vira um cartão. Clique num cartão para abrir: quem foi pego, quem se defendeu e quem morreu.':
    'Without a count, this tab shows the <b>defenses</b>: every time they jumped on us becomes a card. Click a card to open it: who got caught, who defended and who died.',
  'Pronto!': 'Done!',
  'Na dúvida, passe o mouse em qualquer <b>i</b>, ou pergunte à IA. Para ver este tour de novo, clique aqui.':
    'When in doubt, hover any <b>i</b>, or ask an AI. To see this tour again, click here.',
  '{i} de {n}': '{i} of {n}',
  'Sair do tour': 'Leave the tour',
  Voltar: 'Back',
  Concluir: 'Finish',
  Próximo: 'Next',
  'Tour do relatório': 'Report tour',
  'Primeira vez por aqui?': 'First time here?',
  Fechar: 'Close',
  'O relatório tem muitos dados. Quer um tour rápido mostrando como ler cada parte? Leva uns 2 minutos.':
    'The report has a lot of data. Want a quick tour showing how to read each part? It takes about 2 minutes.',
  'Não, obrigado': 'No, thanks',
  'Sim, me mostre': 'Yes, show me',
  // role against role (overview)
  'Função × função': 'Role × role',
  'Cada função nossa contra a mesma função deles, pela arma: por minuto na luta (vivo, à vista e perto da própria ação: o mesmo "Na luta" da página do jogador), igual para os dois lados, porque o lado de quem grava é visto a luta toda e o outro quase só lutando. A média da função soma os jogadores: quem passou pela luta sem trocar nada com o outro lado, ou com a arma não vista, fica de fora. Com um trecho escolhido no gráfico, só o trecho.':
    "Each of our roles against the same role on their side, by weapon: per minute in the fight (alive, in view and near their own action: the player's page \"In the fight\"), the same for both sides, because the recorders' side is seen the whole fight and the other mostly while fighting. A role's average pools its players: who passed by without exchanging anything with the other side, or whose weapon was not seen, is left out. With a stretch picked on the chart, only the stretch.",
  'Parte da cura que caiu em quem já estava cheio. Normal ficar alto numa luta grande com cura em área: é contexto, não placar.':
    'Share of the healing that landed on players already full. Normally high in a big fight with area heals: context, not a score.',
  'Mortes por curador': 'Deaths per healer',
  'Média de mortes por jogador da função.': 'Average deaths per player of the role.',
  'Mortes por tanque': 'Deaths per tank',
  'Dano por min na luta': 'Damage per min in the fight',
  'Dano em jogadores do outro lado por minuto na luta.': "Damage to the other side's players per minute in the fight.",
  'Mortes por suporte': 'Deaths per support',
  'Mortes por DPS': 'Deaths per DPS',
  Curadores: 'Healers',
  'sem rival do outro lado': 'none on the other side',
  'dano nosso fora da visão: sem vencedor': 'our damage out of view: no winner',
  parelho: 'even',
  'vantagem: {side} ({p}% a mais)': 'edge: {side} ({p}% more)',
  'Cura devolvida': 'Healing returned',
  'Mão secundária': 'Off hand',
  Peitoral: 'Chest',
  Montaria: 'Mount',
  vazio: 'empty',
  'antes da luta': 'before the fight',
  'depois da luta': 'after the fight',
  'durante a luta': 'during the fight',
  'build não vista (passou longe dos gravadores)': 'build not seen (stayed away from the recorders)',
  'trocou 1 item': 'changed 1 item',
  'trocou {n} itens': 'changed {n} items',
  '{n} de {of} builds vistas': '{n} of {of} builds seen',
  'trocou equipamento': 'changed gear',
  'trocaram equipamento': 'changed gear',
  'Arma · mão sec. · capacete · peitoral · botas · capa': 'Weapon · off hand · head · chest · shoes · cape',
  'Poção · comida · bolsa · montaria': 'Potion · food · bag · mount',
  'Outras guildas ({n})': 'Other guilds ({n})',
  'Filtrar jogador': 'Filter player',
  'Filtrar guilda': 'Filter guild',
  'Todas as guildas': 'All guilds',
  'Tirar o filtro': 'Clear the filter',
  'Luta analisada antes das builds completas: aqui só aparece a arma de cada jogador.':
    "Fight analyzed before full builds were kept: only each player's weapon shows here.",
  'Ninguém com esse filtro.': 'No one matches this filter.',
  '% do dano tomado': '% of damage taken',
  '% da cura': '% of healing',
  '% do combate deles': '% of their combat',
  '% dos abates': '% of kills',
  'Parte dos golpes finais': 'Share of the killing blows',
  '% das mortes deles': '% of their deaths',
  'A cura dos curadores dividida pelo dano que o próprio lado tomou do outro lado, no mesmo período. Um curador só cura o que o time toma: um lado que tomou pouco dano cura pouco. Esta é a medida justa entre os lados: quanto do dano recebido eles devolveram.':
    "The healers' healing divided by the damage their own side took from the other side, in the same stretch. A healer only heals what the team takes: a side that took little damage heals little. This is the fair measure between sides: how much of the damage taken they gave back.",
  'Dano que o lado tomou por min': 'Damage the side took per min',
  'O dano que o lado tomou do outro lado, por jogador e por minuto na luta: o trabalho que os curadores tiveram.':
    'The damage the side took from the other side, per player and per minute in the fight: the work the healers had.',
  'Carga por tanque': 'Load per tank',
  'Participação nos abates': 'Share of the kills',
  'Abates dos DPS divididos pelas mortes do outro lado: quanto dos abates do lado foi deles. Por jogador, cairia quanto mais DPS o time tivesse.':
    "The DPS' kills divided by the other side's deaths: how much of the side's kills were theirs. Per player, it would fall the more DPS the team had.",
  'vantagem: {side} ({p} pontos a mais)': 'edge: {side} ({p} points more)',
  'Dano nos curadores por min': 'Damage on the healers per min',
  'Dano que cada curador tomou do outro lado por minuto na luta. Alto: o inimigo mergulhou neles e a frente não protegeu.':
    'Damage each healer took from the other side per minute in the fight. High: the enemy dived them and the front did not protect them.',
  'Controle por tanque': 'Control per tank',
  'Quanto do tempo na luta do inimigo cada tanque manteve sob CC (os segundos de CC divididos pelo tempo na luta do outro lado). Não cresce com o tamanho da zerg inimiga, como o CC por minuto. Numa luta com contagem é o trabalho do tanque: abrir o engage prendendo.':
    "How much of the enemy's time in the fight each tank kept under CC (the CC seconds divided by the other side's time in the fight). It does not grow with the size of the enemy zerg, as CC per minute does. In a fight on a count it is the tank's job: opening the engage by locking enemies down.",
  'Quanto cada tanque tomou do dano do outro lado comparado a um jogador médio do próprio lado: 2× = o dobro. Frente segurando: o dano cai nos tanques, não na backline. Num brawl é o trabalho do tanque. Não depende do tamanho das zergs, de quantos tanques cada lado levou nem de quanto o inimigo bate.':
    "How much of the other side's damage each tank took compared with an average player of their own side: 2× = twice as much. A front that holds: the damage lands on the tanks, not on the backline. In a brawl it is the tank's job. It does not depend on the size of the zergs, how many tanks each side brought or how hard the enemy hits.",
  'Controle por suporte': 'Control per support',
  'Quanto do tempo na luta do inimigo cada suporte manteve sob CC. Suportes de escudo, limpeza e purge (Arcano, Juramentados) controlam pouco: a ajuda deles aparece nas Defesas e nas linhas de purge e limpeza.':
    "How much of the enemy's time in the fight each support kept under CC. Shield, cleanse and purge supports (Arcane, Oathkeepers) control little: their help shows in the Defenses and in the purge and cleanse lines.",
  'Debuffs por min': 'Debuffs per min',
  'Reduções de resistência aplicadas no outro lado por minuto na luta (o trabalho das curses e dos debuffers).':
    'Resistance reductions put on the other side per minute in the fight (the work of curses and debuffers).',
  'Purges do lado': "Side's purges",
  'Limpezas do lado': "Side's cleanses",
  '{side} na frente em:': '{side} ahead in:',
  'Parelho:': 'Even:',
  'tempo na luta': 'time in the fight',
  'média por jogador {v}': 'average per player {v}',
  'mesma arma {v}': 'same weapon {v}',
  'Ver os jogadores nesta métrica': 'See the players on this line',
  'Todos da função, quem mais morreu primeiro.': 'Everyone in the role, who died the most first.',
  'O lado inteiro, quem mais apanhou primeiro: quem foi focado.': 'The whole side, who was hit the most first: who was focused.',
  'Todos da função, do maior para o menor.': 'Everyone in the role, highest first.',
  'Todos da função, do melhor para o pior. Verde: os 3 melhores. Amarelo: menos de {p}% da média por jogador do próprio lado.':
    "Everyone in the role, best first. Green: the best 3. Yellow: under {p}% of their own side's average per player.",
  'Em cinza, no fim: menos de {s} s na luta (a taxa diz pouco).': 'Greyed, at the end: under {s} s in the fight (the rate says little).',
  'na luta': 'in the fight',
  'morreu 1 vez no trecho': 'died once in the stretch',
  'morreu {n} vezes no trecho': 'died {n} times in the stretch',
  'sem dados para comparar': 'no data to compare',
  // the overview by guild: who was in the fight, the matchup filter
  'vantagem: {side} (10× ou mais)': 'edge: {side} (10× or more)',
  '{name} inteira': 'all of {name}',
  'guilda de {group}': 'guild of {group}',
  'Escolha quem é "nós" e contra quem: os painéis abaixo comparam só esses dois. Contra um grupo do outro lado (aliança, ou guilda sem aliança): só os jogadores dele, os abates e mortes entre os dois, o nosso dano nele (exato, por jogador atingido) e os nossos números enquanto lutávamos com ele. Purges e limpezas, contados só por lado, ficam de fora.':
    'Pick who "we" are and who against: the panels below compare only those two. Against one group of the other side (an alliance, or a guild with no alliance): only its players, the kills and deaths between the two, our damage on it (exact, per player hit) and our numbers while we fought it. Purges and cleanses, counted only per side, are left out.',
  '+{n} guildas': '+{n} guilds',
  '+{n} guilda': '+{n} guild',
  'Quem estava na luta': 'Who was in the fight',
  'Cada lado por aliança (e as guildas dela), com o que os gravadores viram de cada uma. Para comparar só contra uma delas, use o filtro abaixo.':
    'Each side by alliance (and its guilds), with what the recorders saw of each. To compare against just one of them, use the filter below.',
  'Aliança / guilda': 'Alliance / guild',
  'Abates / mortes': 'Kills / deaths',
  'Abates: jogadores do outro lado que o grupo matou. Mortes: jogadores do grupo que morreram. Só o que os gravadores viram.':
    "Kills: players of the other side the group killed. Deaths: the group's players who died. Only what the recorders saw.",
  'Dano causado em jogadores do outro lado (mobs e reflexo não contam).':
    "Damage dealt to players of the other side (mobs and reflected damage don't count).",
  'Dano que o grupo recebeu de jogadores do outro lado (mobs não contam; o reflexo das armaduras deles conta).':
    "Damage the group took from the other side's players (mobs don't count; their armor's reflect does).",
  'Cura efetiva feita pelo grupo (sem o que passou da vida cheia).': 'Effective healing by the group (without what went past full health).',
  'Segundos de controle (stun, root, silence…) que o grupo aplicou no outro lado, pela duração nominal das skills.':
    "Seconds of crowd control (stun, root, silence…) the group put on the other side, by the skills' nominal duration.",
  'Segundos de controle que o grupo sofreu.': 'Seconds of crowd control the group took.',
  'Poções bebidas pelo grupo, vistas pelos gravadores.': 'Potions the group drank, as the recorders saw.',
  'Outro lado': 'Other side',
  '{n} grupos pequenos de passagem': '{n} small groups passing by',
  '{n} grupo pequeno de passagem': '{n} small group passing by',
  guilda: 'guild',
  guildas: 'guilds',
  aliança: 'alliance',
  Contra: 'Against',
  CC: 'CC',
}
