# Comps de ZvZ — meta, sequência do drop e o que medir

Referência das comps em `configs/comps/*.json`. Desde 2026-12-04 só a automática (`zvz-generica.json`) é usada nas lutas enviadas; as outras ficam para as sessões antigas e para o `--comp` da CLI. O documento separa três tipos de informação:

- **[dado]**: tirado do `spells.xml` do jogo (`packages/game-data/generated/raw/`) ou das batalhas reais da API oficial. É confiável.
- **[guia]**: tirado de guias e fóruns (fontes no fim).
- **[chute]**: inferência nossa, principalmente as janelas em ms. Precisa ser calibrada com o caller depois do primeiro teste real.

IDs de arma e item são nomes base, sem tier e sem encantamento (`T8_2H_AXE_AVALON@3` → `2H_AXE_AVALON`). Todos foram conferidos no `items.json`, e o teste `packages/analysis/test/comps.test.ts` falha se algum nome não existir.

---

## 1. O que as guildas estão usando (batalhas de 23 a 28/11/2026)

**Como foi feito:** listei as batalhas de maior fama da semana em `gameinfo.albiononline.com/api/gameinfo/battles?range=week&sort=totalfame`, que são as mesmas que aparecem no albionbb.com/battles. Depois baixei os eventos de kill de cada uma (`/events/battle/{id}`), que trazem o equipamento de quem matou, de quem morreu e dos participantes. A amostra tem **21 batalhas e 5.487 loadouts únicos por batalha**. Todas tinham entre 88 e 420 jogadores e entre 30 e 240 M de fama.

Batalhas inspecionadas: 1484754734 (TIMBA×CURE, 240M), 1483915344 (CURE×OOPS), 1485650631 (EAZYY×B0LA×MOZZY, 420 jog.), 1484364232 (EAZYY×B0LA), 1485648973 (CURE×TIMBA), 1484472155 (SIEG3×GDD), 1485288651 (OOPS×TIMBA), 1484342644, 1484495909, 1483635922, 1484481215 (P0TI/ROTA/TSV/GOOP), 1485391944, 1484852287, 1484481454 (11S×HORD4), 1484415893 (OOPS/NASTY/MOZZY), 1484801940 (MOZZY×NASTY), 1484425274 (HU3BR/GDD/DBLK), 1484078789, 1485352538 (GDD×Grngo), 1485722528 (NASTY/MOZZY/DBLK, aberta no albionbb), 1485750648 (KETA×TIMBA).

**Armas mais usadas (total da amostra):** Hallowfall 553, Longbow 403, Galatine Pair 280, Realmbreaker 198, Permafrost Prism 197, Oathkeepers 182, Spiked Gauntlets 177, Heavy Mace 175, Bloodletter 144, Wailing Bow 143, Earthrune (Golem) 127, Mace 126, Dawnsong 121, Damnation 109, Arcane Staff 104, Spirithunter 101, Witchwork 100, Polehammer 96, Bedrock Mace 96, Lifecurse 92.

**Elmos:** Assassin Hood 784 (bem à frente), Soldier 233, Cleric Cowl 182, Royal Hood 93, Guardian 77, Knight 70, Judicator 56.

**Armaduras:** Robe of Purity 210, Dragonslayer Jacket 209, Judicator 193, Assassin Jacket 158, Guardian Armor 124, Soldier Armor 108, Royal Armor 100, Mistwalker 88, Royal Jacket 84, Demon Armor 81, Cleric Robe 66.

**Dois estilos aparecem com clareza:**

| Estilo | Guildas/alianças | Assinatura de armas | Assinatura de armadura |
|---|---|---|---|
| **Kite / ranged + pierce** | NASTY, MOZZY, EAZYY, GDD, OOPS, B0LA, P0TI, HU3BR, HORD4, 11S, TSV | Longbow, Wailing Bow, Permafrost, Realmbreaker, Spirithunter, Lifecurse, Damnation, Witchwork, Occult, Earthrune, Bedrock, Polehammer, Energy Shaper | Robe of Purity, Dragonslayer, Judicator, Demon; Assassin Hood + Soldier/Knight Helmet |
| **Brawl / dive melee** | CURE, TIMBA, SIEG3, KETA | Galatine Pair (o mais usado nessas guildas: 16 a 23 por batalha), Hammer 1H, Heavy Mace, Mace, Demonfang, Bloodletter, Bridled Fury, Infernal Scythe, Dreadstorm, Nature Staff | Royal Armor, Soldier Armor, Guardian Armor, Mistwalker, Hellion; Assassin Hood |

Hallowfall é o healer padrão nos dois estilos (de 7 a 21 por aliança). As duas linhas de cima dizem respeito às guildas grandes e misturam alianças inteiras. Uma party específica pode jogar outra comp.

---

## 2. Mecânicas dos itens defensivos e de cooldown [dado]

Os valores abaixo vêm do `spells.xml` e corrigem algumas crenças comuns. A Demon Armor, por exemplo, **não dá invulnerabilidade**.

| Item (ID) | Spell | O que faz | Quando usar |
|---|---|---|---|
| Demon Armor (`ARMOR_PLATE_HELL`) | `REFLECTAREA` (CD 40s) | Canaliza por cerca de 6s uma aura de 7 m (até 9 aliados) que **reflete 50% do dano** recebido pelos aliados. O portador perde 37% de resistências. | Um pouco **antes** do drop inimigo cair. Vários Demons juntos punem a bomba deles. |
| Judicator Armor (`ARMOR_PLATE_KEEPER`) | `FORCESHIELD` (CD 50s) | Domo de 7 m por 8s (10 aliados) que aumenta a resistência e a cura recebida. | Quando a bomba inimiga começa ou logo antes. |
| Guardian Helmet (`HEAD_PLATE_SET3`) | `EMERGENCY_SHIELD` (CD 30s) | **Remove os DoTs** de até 10 aliados em 5 m e dá escudo, maior abaixo de 40% de vida. | **Depois** do impacto (limpa Damnation, Perma, fogo, etc.). |
| Knight Helmet (`HEAD_PLATE_SET2`) | `DISRUPTIONIMMUNITY` (CD 25s) | Imunidade a deslocamento e lentidão por 5s para 10 aliados em 5 m. | **Antes** do puxão inimigo (MdJ, Camlann, Witchwork). É o anti-clap. |
| Cleric Robe (`ARMOR_CLOTH_SET2`) | `LIFESAVIOR` (CD 45s) | Fica armado por 1,5s. Se tomar dano nesse tempo, ganha 3s de **invulnerabilidade** e +20% de dano/cura. | 0 a 1,5s antes do impacto. Muito sensível ao timing. |
| Robe of Purity (`ARMOR_CLOTH_AVALON`) | `CASTBUBBLE` (CD 40s) | Aura de 5s que empurra os inimigos 12 m. O portador fica imune a deslocamento. | Contra mergulho e contra clap. |
| Dragonslayer Jacket (`ARMOR_LEATHER_DRAGON`) | `IMMUNEAREA` (CD 40s, cast 0,6s) | Área de 5,5 m por 6s. Quem está dentro **só pode ser acertado por quem também está dentro**. | Contra drop ranged ou de longe, antes do impacto. |
| Mistwalker Jacket (`ARMOR_LEATHER_FEY`) | `MIST_WALKER` (CD 50s) | Invisibilidade e invencibilidade por 5s para os aliados em 7 m. Atacar quebra o efeito. | Para fugir de uma bomba ou resetar. |
| Knight Armor (`ARMOR_PLATE_SET2`) | `WINDWALL` (CD 40s) | Canaliza uma muralha que bloqueia projéteis por cerca de 7s. | Contra kite ranged. |
| Assassin Hood (`HEAD_LEATHER_SET3`) | `SUMMONER_CD_REDUCTION` (CD 40s) | **80% de redução de cooldown por 3s.** | Logo após a E, para **dropar de novo**. É o elmo mais usado do meta. |
| Royal Jacket (`ARMOR_LEATHER_ROYAL`) | `ROYAL_BANNER` (CD 50s) | +50% de redução de cooldown e +30% de velocidade de ataque por 7s para 10 aliados em 5 m. | Segunda onda de drop. |
| Locus (`2H_ENIGMATICORB_MORGANA`), E `VOID` | | +30% de resistências para os aliados desmontados, canalizado por 5s. | Quando o drop inimigo vai cair. |
| Enigmatic (`2H_ENIGMATICSTAFF`), E `INVULNERABILITY` | | Escudo de 240 por 2s em área de 6,5 m. | Imediatamente antes do impacto. |
| Oathkeepers (`2H_DUALMACE_AVALON`), E `BLESSED_MACES` | | Escudo de 400 por 5s nos aliados. | No engage do brawl ou na bomba inimiga. |
| Hallowfall (`MAIN_HOLYSTAFF_AVALON`), E `DIVINE_JUMP` | | Pulo com 1s de invencibilidade, empurrão, cura e buff para 3 aliados. | Para reposicionar e curar depois do impacto. |

**Pierce no código [dado].** "Resilience penetration" deixou de existir como atributo de arma: no `spells.xml` ele só aparece como trait de afinidade (`PASSIVE_TRAIT_RESILIENCE_PENETRATION`), e o wiki e as notas do Dragonfire confirmam que foi zerado nas armas. Por isso, aqui "pierce" significa a **E que reduz a defesa do alvo**:

- **Reduz resistência:** Shadowcaller −30% (`MAIN_CURSEDSTAFF_AVALON`), Carving Sword até −20% em stacks (`2H_CLEAVER_HELL`), Damnation −18% com **2s de cast** (`2H_CURSEDSTAFF_MORGANA`), Dreadstorm Monarch −18% (`MAIN_MACE_CRYSTAL`), Crossbow −15% com 2s de cast (`2H_CROSSBOW`), Spirithunter −12%/−16% (`2H_HARPOON_HELL`).
- **Reduz vida máxima:** Incubus −20% (`MAIN_MACE_HELL`), Realmbreaker −15% por 5s (`2H_AXE_AVALON`), Galatine −10% por 7s (`2H_DUALSCIMITAR_UNDEAD`), Tombhammer −10% com stun de 2,48s (`2H_HAMMER_UNDEAD`).
- **Remove defesas:** Lifecurse (`MAIN_CURSEDSTAFF_UNDEAD`) **purga os buffs e impede escudos** por 3,8s. É o anti-Guardian/Enigmatic. Heavy Mace (`2H_MACE`) e Arcane Staff (`MAIN_ARCANESTAFF`) purgam e silenciam.

**CC/puxão [dado]:**

- **Puxam:** Hand of Justice (puxão + stun de 0,8s, `2H_HAMMER_AVALON`), Camlann (puxão com 1,2s de atraso + stun, `2H_MACE_MORGANA`), Witchwork (buraco negro, `MAIN_ARCANESTAFF_UNDEAD`), Glaive (`2H_GLAIVE`) e Deathgivers.
- **Atordoam:** Grovekeeper 2,5s com 1s de invencibilidade (`2H_RAM_KEEPER`), Great Hammer 2,35s (`2H_HAMMER`), Polehammer 2,7s, Truebolt 3,2s, Great Arcane 2,5s (deixa o alvo **invulnerável**, então serve para congelar a bomba deles e não para dar dano), Mace 1H 1,8s e Permafrost 1s com dano grande (cast de 0,7s).
- **Empurram:** Bedrock joga quem mergulhou 18 m longe (é peel).

---

## 3. Arquétipos

### 3.1 Kite (engage/disengage, "hit and run") — `configs/comps/kite.json` e `kite-sliced.json`

- **Objetivo:** entrar, gastar as E num pacote só, sair antes do contra-ataque e repetir quando os cooldowns voltarem. O guia do Wardergrip descreve assim: um lado engaja, queima os cooldowns e recua, e o outro lado contra-engaja enquanto o primeiro recua [guia].
- **Tamanho:** 20 a 60 por zerg. É o estilo dominante das alianças grandes nos dados de novembro [dado].
- **Funções e armas:**
  - Engage: Earthrune (Golem), Grovekeeper, Hand of Justice, Polehammer.
  - Pierce: Lifecurse, Damnation, Spirithunter, Realmbreaker, Shadowcaller, Carving.
  - Ranged: Wailing Bow, Longbow, Energy Shaper, Mistpiercer, Dawnsong, Siegebow.
  - Bomba melee: Spiked, Rift Glaive.
  - Âncora: Permafrost.
  - Peel: Bedrock e Occult.
  - Suporte: Witchwork, Rootbound, Great Arcane, Locus.
  - Cura: Hallowfall, Blight, Fallen.
- **Sequência do drop:** o grupo de 20 descrito no albiononlinegrind engaja com Earthrune + Grovekeeper + Perma + pierce, e os Knight Helmets protegem esse engage [guia]. Sequência sugerida:
  1. pierce: o cast de 2s da Damnation começa cerca de 1,5s antes;
  2. Golem/Guardião travam;
  3. ranged e bomba melee entram juntos;
  4. a Perma fecha, ≥ 400–500 ms depois de todos [chute].
- **Âncora:** Permafrost (1 a 4 jogadores).
- **Defesa:** depois do drop vem o disengage e as defesas seguram o contra-ataque.
  - Demon / Dragonslayer / Locus: antes do drop deles.
  - Judicator / Purity: no impacto.
  - Guardian Helmet: 0 a 2,5s depois, para limpar DoT.
  - Knight Helmet: antes do puxão deles.
- **Contra:** clap com Knight Helmet negado, ou brawl numeroso que alcança o kite e não deixa resetar. Em lutas de 70v70 ou mais, o brawl tende a ganhar porque prende o kite [guia, fórum].
- **Como o caller avalia o sucesso:** quantos inimigos o drop acertou (`enemiesHit`), quantas kills vieram até 5s depois, se o grupo saiu sem perder ninguém no contra-ataque e se as E voltaram juntas para o próximo ciclo.

### 3.2 Clap ("clump and dump") — `configs/comps/clap.json`

- **Objetivo:** o puxão junta o inimigo num ponto e **todo** o dano cai ali [guia].
- **Tamanho:** 10 a 40.
- **Funções:**
  - Clap: Hand of Justice, Grovekeeper, Golem, Camlann, Witchwork, Great Hammer.
  - Pierce: Lifecurse, Damnation, Shadowcaller, Spirithunter.
  - Bomba: Realmbreaker, Carving, Spiked, Rift Glaive, Dawnsong, Carrioncaller, Hellfire, Galatine, Infernal Scythe.
  - Âncora: Perma.
- **Sequência:** o clap vem primeiro e define o ponto. O pierce cai no ponto; a Damnation já está em cast. A bomba entra em seguida e a Perma por último [chute, com base no guia da MdJ].
- **Isca [guia]:** o MdJ usa W ou as botas para fingir o engage e fazer o inimigo gastar as defesas. Só depois entra de verdade com botas + E. Em seguida usa o Assassin Hood para resetar a E e fazer um **segundo clap**.
- **Defesa:** mesma lógica do kite. A defesa específica contra clap é o **Knight Helmet antes** do puxão e a **Purity** para expulsar quem mergulhou.
- **Contra:** Knight Helmet, Purity e Locus, ou um clap que puxa pouca gente.
- **Sinais para a ferramenta medir:**
  - quantos alvos o clap pegou;
  - se o clap pegou os mesmos alvos que a bomba depois (`targetOverlap`, que já existe);
  - distância de cada bomba ao ponto do clap;
  - tempo entre o clap e a bomba (hoje só se mede "depois do grupo anterior");
  - uso de Assassin Hood seguido de um segundo clap.

### 3.3 Brawl / dive melee — `configs/comps/brawl-dive.json`

- **Objetivo:** pressão constante. Tanques travam, os melee entram juntos e rodam dano. O objetivo nem sempre é matar na hora, mas forçar o inimigo a gastar defesas, dividir o zerg e negar espaço [fórum].
- **Tamanho:** 40 ou mais, até 150 por lado nos dados (CURE e TIMBA).
- **Funções:**
  - Engage: Mace, Heavy Mace, Hammer 1H, Great Hammer, Polehammer, Camlann, Great Arcane.
  - Pierce melee: Dreadstorm, Incubus, Carving, Realmbreaker.
  - Mergulho: Demonfang, Bloodletter, Bridled Fury, Infernal Scythe, Ursine, Bear Paws.
  - Galatine.
  - Suporte: Oathkeepers (escudo).
  - Cura: Hallowfall e Nature Staff.
- **Sequência:**
  1. tanques (stun, silêncio e purge do Heavy Mace);
  2. pierce melee;
  3. mergulhadores;
  4. Galatine, que tem 0,9s de cast e lâminas que caem com atraso [chute].
- **Âncora:** Galatine. Veja a limitação em 5.1.
- **Defesa:** Mistwalker (sair), Judicator e Oathkeepers no engage, Guardian depois e a montaria de CC (Morgana Nightmare) [fórum].
- **Contra:** kite disciplinado em número igual [fórum].
- **Sinais para a ferramenta medir:** trocas (`trade`) e contra-ataques (`counter`) em vez de drops limpos, kills por minuto, mortes do lado de cá logo após o engage dos nossos tanques e quanto as defesas do inimigo foram gastas antes da Galatine.

### 3.4 Small scale (5 a 20) — `configs/comps/small-scale.json`

- **Base:** os grupos "Clap comp - 10P" e "Imperial Decree Clap Kite", com Earthrune, MdJ, Bedrock, Perma, Realmbreaker, Dawnsong, Mistpiercer, Wailing, Spirithunter, Hallowfall e Rootbound [guia].
- **Funções:** 1 a 2 jogadores por função. Rajada mínima de 2 jogadores e janela de 2,5s.
- **Peel:** o Bedrock aparece como reação defensiva (E empurra 18 m) na janela de 0 a 2s após o mergulho inimigo.

### 3.5 Bomb squad (flanco) — sem arquivo próprio

São de 2 a 5 jogadores, montados, que contornam a luta e caem juntos num aglomerado inimigo: healers, backline ou a linha melee [guia bananatools]. As armas são as da bomba (Realmbreaker, Carving, Galatine, Carrioncaller, Infernal Scythe, Perma, Dawnsong, Damnation). No meta de novembro, os squads do lado brawl usam Galatine/Scythe e os do lado kite usam Realmbreaker/Carving.

Hoje a comp não tem como dizer "este grupo é a party do flanco". Eles entram na mesma rajada e nas mesmas funções da comp principal (veja 5.4).

### 3.6 Armas citadas no pedido que não são um arquétipo próprio

- **Hellfire Hands** (`2H_KNUCKLES_HELL`): bomba melee ocasional, com 2 a 3 por aliança.
- **Rotcaller** (`MAIN_CURSEDSTAFF_CRYSTAL`): suporte de CC e empurrão.
- **Shadowcaller** (`MAIN_CURSEDSTAFF_AVALON`): o maior pierce de resistência (−30%).
- **Siegebow** (`2H_CROSSBOWLARGE_MORGANA`): ranged que tira 3% da vida atual por tick, ignorando armadura. Aparece com 8 a 12 jogadores na CURE.
- **Icicle** (`2H_ICEGAUNTLETS_HELL`): área com −50% de velocidade.

Todas estão na `zvz-generica.json`.

### 3.7 "Monkey push"

**Não achei como arquétipo.** A busca encontra apenas uma **guilda** chamada "Monkey Push", fundada em jan/2023 (albiononline2d). Bear Paws (`2H_DUALAXE_KEEPER`) e Ursine Maulers (`2H_KNUCKLES_KEEPER`) aparecem como DPS de brawl/full push, e Bear Paws está com 64% de win-rate em 31–50 jogadores na NA nesta semana (albionzvz). Por isso os dois estão na função "mergulho" do brawl e no "burst" da genérica. Se a guilda usa "monkey push" como gíria interna para algum push, vale perguntar ao caller e criar a comp a partir da descrição dele.

### 3.8 ZvZ genérica — `configs/comps/zvz-generica.json`

Mapeia todas as armas de pierce, CC/puxão, burst e ranged listadas acima, além de 13 reações defensivas. Serve para analisar sem saber a comp, ou para o inimigo.

---

## 4. Sinais que a ferramenta deveria medir

**Já mede:**
- ordem por grupo;
- prazo antes da âncora;
- E não usada ou em cooldown;
- dispersão do alvo;
- defesas dentro da janela e juntas;
- reset do Assassin Hood e do Royal.

**Valeria adicionar** (1 a 4 e 6 já foram implementados: alvos da âncora, janela depois do clap, ondas, defesas inimigas queimadas e o placar de 5 s; veja [analise-por-comp.md](analise-por-comp.md)):
1. **Alvos por clap** e **sobreposição entre os alvos do clap e os da bomba**. É o critério de sucesso do clap.
2. **Tempo entre o clap e a bomba** (por exemplo, a bomba cair 200 a 1500 ms depois do clap). Hoje só existe "não cair antes do grupo anterior".
3. **Segunda onda:** a mesma função dropando de novo em até cerca de 6s, depois de um Assassin Hood ou Royal.
4. **Defesas inimigas queimadas pela isca:** Demon, Judicator e Purity inimigos usados até cerca de 3s antes do nosso drop real.
5. **Dano refletido pela Demon inimiga** sobre o nosso drop. O `reflected` já existe no resultado.
6. **Kills até 5s depois do drop** e **mortes nossas até 5s depois do disengage**. É o placar que o caller usa.
7. **Cobertura das defesas:** quantos aliados estavam dentro do raio da Demon (7 m), do Judicator (7 m), do Guardian (5 m) e do Knight (5 m) no impacto.

---

## 5. O que o modelo atual (funções ordenadas + âncora + defesas) NÃO consegue expressar

> Atualização: os itens 1 (âncora que inicia, `anchorMode` e `windowMs` por função), 2 (ondas), 3 (defesas inimigas queimadas) e 5 (várias defesas por jogador) foram implementados. Os demais continuam em aberto.

1. **Âncora que INICIA o drop.** No código, a âncora é o *prazo*: todo o resto precisa cair ≥ `deadlineBeforeAnchorMs` antes dela, e **os jogadores da âncora não são avaliados**. Isso serve para a Perma no kite, mas no clap (o puxão começa tudo) e no brawl (o maior grupo fecha) não serve.
   - *Sugestão:* `anchorMode: "end" | "start"` e janelas por função relativas à âncora (`windowMs: [200, 1500]`). Avaliar também os jogadores da âncora contra a mediana do próprio grupo.
2. **Duas ondas.** Um drop, reset com Assassin Hood ou Royal, e outro drop em cerca de 3 a 6s. Hoje viram duas rajadas independentes, ou uma só se caírem dentro de `burstWindowSeconds`.
   - *Sugestão:* `waves: [{roles…}, {roles…, afterMs}]`, ou marcar a rajada seguinte como "2ª onda" quando vier logo depois de um reset.
3. **Isca seguida de contra-ataque.** O fake engage para queimar as defesas inimigas e o drop que vem depois. O `counter` atual só olha para uma rajada **inimiga** antes da nossa.
   - *Sugestão:* uma fase "isca" (uso de W ou botas do engage sem E) e a medição das defesas inimigas gastas.
4. **Drop defensivo.** Locus, Enigmatic, Oathkeepers e Purity usados juntos como pacote, com ordem e quantidade mínima. Hoje cada defesa é avaliada sozinha, com `minTogether` dentro da própria função. Não existe "pacote de defesas na ordem X" nem "pelo menos N defesas diferentes".
5. **Uma função de defesa por jogador.** O jogador fica com a primeira função que casar. Quem usa Demon Armor + Guardian Helmet só tem a Demon avaliada.
   - *Sugestão:* `defenseRole` como lista, ou funções por slot.
6. **Party/sub-grupo.** O bomb squad de flanco e o "grupo 2 do kite" não têm como ser separados.
   - *Sugestão:* `role.party` ou `match.players`.
7. **Condição de alvo e de posição.** "Bomba no aglomerado puxado" ou "Demons a menos de 7 m dos aliados" não existem. O `outlierMeters` é global.
8. **A mesma arma em funções diferentes conforme o build.** Spiked como bomba ou como pierce, Bedrock como peel ou como engage. Não dá para distinguir pela build de skills (Q/W) nem pelo item.
9. **Golem:** o clap transformado deve ser `ROCK_ELEMENTAL_SPLITTING_EARTH`, que deixei em `drop.spells` junto com `SHAPESHIFT`. **Precisa ser confirmado numa captura.**

---

## Fontes

- API oficial (dados das batalhas): `https://gameinfo.albiononline.com/api/gameinfo/battles?range=week&sort=totalfame` e `/events/battle/{id}`
- Lista de batalhas: https://albionbb.com/battles e https://albionbb.com/battles/1485722528
- Arquivo de spells do jogo: `packages/game-data/generated/raw/spells.xml` (REFLECTAREA, FORCESHIELD, EMERGENCY_SHIELD, DISRUPTIONIMMUNITY, LIFESAVIOR, CASTBUBBLE, IMMUNEAREA, MIST_WALKER, SUMMONER_CD_REDUCTION, ROYAL_BANNER e as E das armas)
- https://albiononlinegrind.com/group-builds/20-man-kite-open-world-formation (sequência do engage do kite)
- https://albiononlinegrind.com/group-builds/clap-comp-10p-kod-e
- https://albiononlinegrind.com/group-builds/imperial-decree-clap-kite
- https://albiononlinegrind.com/group-builds/10-man-zvz-op-burst-clap-target
- https://albiononlinegrind.com/group-builds/zvz-brawl-open
- https://albiononlinegrind.com/group-builds/dive-static
- https://albiononlinegrind.com/build/hand-of-justice-build-clap-pull-zvz-build (isca, puxão e segundo clap com o Assassin Hood)
- https://albionoracle.com/en/codex/builds/zvz
- https://steamcommunity.com/sharedfiles/filedetails/?id=2596485599 (guia de ZvZ do Wardergrip: E só na call, engage/disengage, Knight Helmet e Cleric Robe)
- https://buildsforge.com/en/guides/zvz-roles/
- https://guildorder.com/games/albion/guides/zvz-shotcalling-and-battle-review
- https://forum.albiononline.com/index.php/Thread/204172-Brawl-teams-are-overpower-please-nerf-it/ (clump and dump, brawl e hit and run)
- https://bananatools.net/guides/albion-online-bomb-squad-guide
- https://www.albionzvz.com/battles/meta/europe e https://www.albionzvz.com/battles/meta/americas (win-rate por arma, 31–50 jogadores)
- https://wiki.albiononline.com/wiki/Resilience_Penetration (via busca; a página bloqueia fetch direto)
- https://albiononline2d.com/es/scoreboard/guilds/_hJvooUYRG2O9fyDzu7EEA (guilda "Monkey Push")
