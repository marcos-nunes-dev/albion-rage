# Review de caller: Albion Rage

> **Histórico (nov/2026):** review do app com sessões ao vivo e comps; as telas citadas (sessão, papéis, comps) não existem mais desde a 0.9.0.

Quem escreve é um shotcaller de ZvZ que chama kite e clap de 40 a 80 pessoas. O critério é um só: dois minutos depois da luta, eu preciso saber **o que deu errado, quem errou e o que treinar**.

Material avaliado:
- relatório de exemplo `out/demo.html` + `out/demo.report.json` (Kite SLICED, 2 gravadores, 6 fases);
- app em preview (`?view=caller|member|none|signin|join|comps|recordings|update|required`);
- site (lista de batalhas → página da batalha → relatório embutido);
- `docs/analise-por-comp.md`, `configs/comps/*.json` e `packages/analysis/src`.

---

## A) Veredito por superfície

### Relatório (`out/demo.html`)

**O que um caller adora**
- **Timeline do drop com a linha da âncora e a faixa "tarde demais".** Bate o olho e vê quem caiu depois da Perma. É o melhor gráfico do produto.
- **"Ordem real" por grupo** (Pierce › Clap › Cravada › Archa › Perma) com ✓/✕. Isso é exatamente o que eu pergunto no Discord depois da luta.
- **O status separa culpa de azar:** não usou (skill pronta), em recarga, derrubado, sem cobertura. Isso evita a briga "eu tava de CD" no pós-luta. O "último uso há 35 s (recarga 25 s)" fecha a discussão.
- **A call que não virou drop** (20:00:58, "finta, cancelamento ou drop que não saiu?"). Ótimo: é uma auditoria do próprio caller.
- **"Para conversar primeiro"** com clique para filtrar o jogador: o formato certo para o pós-luta.
- **Sobrevivência no engage** (poção, armadura, capacete, botas por jogador), boa para cobrar quem não apertou nada.
- **"Perma pegou N", "abate em 5s" e "80% das miras em X m"** no cabeçalho da fase: o tamanho certo de informação.

**O que confunde**
- **O "78%" no topo não diz o que é.** É a média simples das notas dos 5 drops, cada uma com denominador diferente (13, 12, 13, 11, 13 avaliados). Quem estava em recarga, derrubado ou sem cobertura sai da conta. A soma direta dá 49/62 = 79%. O 100% vai para a troca em que levamos o engage **sem nenhuma Demon**. Esse número não serve para decidir nada.
- **A contagem de problemas infla.** Socador aparece com "5", mas foram 3 incidentes: um único erro no drop 1 (errou, longe e na direção errada) conta 3 vezes. O ranking de "Para conversar" fica distorcido.
- **A culpa vai para quem foi pontual no drop 05.** O Golem e o HoJ caíram ~1 s mais tarde que nos outros drops (Clap a +1819 ms; o normal é ~850 ms). O relatório:
  - marca **5 jogadores da bomba como "Fora de ordem"**;
  - dá **"No tempo"** para Golemzin e Justiceiro.

  Quem quebrou a ordem foi o clap, mas o relatório culpa os outros.
- **"Fora do ponto" para quem acertou os mesmos alvos.** Archeiro (drop 01) mirou a 12,3 m do ponto e teve **83% de alvos em comum** com a Perma. Se ele pegou o mesmo bolo, o ponto não importa. Hoje o relatório marca "erro".
- **"1 demon armor separadas" no drop 06**, quando as duas Demon estavam **em recarga** e ninguém usou. O texto certo é "sem Demon: as 2 em recarga" (`html.ts:411` dispara porque os jogadores da função existem, sem checar o status).
- **A mesma armadura aparece verde e vermelha.** No engage 03, a Demon do Justiceiro está "✕ Atrasado (+2,00 s)" na tabela de reações e "✓ +2.00s" verde na sobrevivência. Duas cores para o mesmo fato.
- **"2ª onda" no drop 06 é ruído de limiar.** O intervalo para o drop anterior foi 9,97 s, e `waveGapSeconds` = 12. O drop 05 ficou como 1ª onda porque o intervalo foi **12,038 s**: 38 ms decidem se é re-drop. Não houve reset (nenhum ↻) e o drop 06 é só o próximo ciclo. Para um BR, "2ª onda" quer dizer "voltamos com reset": isso é falso aqui.
- **Spell crua na tabela:** ENFEEBLEBLADES, CLAYMORESLASH, SHOVEL, REFLECTAREA, IMPULSE_PUNCH. Ninguém fala assim. É "E da Carving", "Demon".
- **"18 outros"** no topo. São inimigos; diga "18 inimigos (RIVAIS)".
- **"Atrasado" mistura dois erros muito diferentes:**
  - Talhador (pierce) a −450 ms da Perma: perdeu a meta por 50 ms, mas caiu **depois da bomba**, e esse é o erro grave, porque pierce depois do dano é pierce jogado fora;
  - Socador (bomba) a +236 ms.

  Os dois ganham o mesmo rótulo.

**O que falta**
- **Uma linha de veredito da luta:** "5 drops, 295 k de dano, **1 abate, 0 derrubados** → os drops não converteram". Os números estão espalhados em cada fase, mas ninguém soma. Esse é o achado nº 1 dessa luta e não aparece.
- **Seção do caller** (sobre mim, não sobre os jogadores):
  - calls que viraram drop;
  - drop **sem call**: 20:01:11 saiu sozinho, 13 s depois da call perdida das 20:00:58;
  - **drop chamado com peça em recarga** (20:01:46, Arpoador);
  - **troca com as 2 Demon em recarga** (20:01:58), porque **as duas foram queimadas num engage de 5 inimigos** às 20:01:28.

  Essa última cadeia é a lição tática da luta, e o relatório não liga os pontos.
- **"O que treinar":** de 3 a 5 bullets no topo. Exemplos: "clap atrasou 1 s no drop 05", "Demon gasta em engage pequeno", "Socador mirou 40 m fora no drop 01".
- **Defesas inimigas: o silêncio é ambíguo.** A lista vazia não aparece. Ninguém sabe se "eles não tinham defesa" ou se "não dá para ver". Ver o item crítico em B.

### App (preview)

**O que um caller adora**
- A tela do caller é um **painel de saúde da gravação**: "Sem tráfego do jogo → ExitLag/VPN", "Caiu", "App desatualizado", "Em outro mapa", **"Na luta sem o app: Lanceiro, Reinolino, Rotten + Copiar convite"**. Isso resolve o problema real: no dia da luta, metade não grava.
- **Sinal de drop por skill ou por tecla (F9)**, funcionando com o Discord mutado. Simples e certo.
- **A tela de atualização obrigatória** explica o porquê e garante que a captura bruta não se perde.

**O que confunde**
- **Os chips "Sub-caller" e "Defesa" aparecem em TODAS as linhas.** Não dá para saber se é estado ou botão. O cabeçalho diz "Defesa: Golemzin", mas a lista mostra todos com "Defesa".
- **"Gravadores 7", "3 gravando", "3 com problema" e "3 sem app":** os números não fecham de cabeça (7 = 3 + 3 + 1 do caller?). Falta uma frase: "6 de 16 da party gravando".
- **No member, "Seu papel: Sub-caller, Defesa"**, e o membro não sabe o que isso exige dele. Falta "o que fazer: aperte F9 quando o caller der o drop".

**O que falta**
- **Link para o relatório da última luta, dentro do app.** É o fluxo dos "2 minutos": a luta acabou e eu clico. Hoje preciso ir ao site, achar a batalha e achar a aba.
- **Contador ao vivo:** "drops detectados nesta sessão: 3 · calls: 4". Assim eu confirmo na hora que a minha tecla está sendo lida.
- **Comps:** a preview só mostra 1 modelo (Kite SLICED), mas o repo tem 6 (`clap`, `brawl-dive`, `small-scale`, `zvz-generica`, `kite`…). Os modelos têm de aparecer. "1 defesas" está com o plural errado.

### Site

**O que um caller adora**
- A lista de batalhas é limpa (guildas, jogadores, abates, duração, nº de relatórios), com busca por guilda e jogador.
- **Uma aba por sessão de caller**: a ideia é certa, porque cada caller vê com a comp dele.

**O que confunde**
- **As 4 abas se chamam "Caller"**, duas delas com subtítulo "Comp do caller". São indistinguíveis. Mostre o nome do caller, a guilda, a comp e o nº de gravadores.
- **O relatório embutido** fica num iframe de altura fixa com scroll interno e repete a marca "ALBION RAGE" dentro da página do Albion Rage. Há dois scrolls numa página só.
- **"Excluir esta sessão"** aparece solto na página pública (se aparecer para quem não é dono, é grave).
- O topo da batalha mostra "1 ABATES", mas não diz quem ganhou a troca nem as mortes de cada lado no card.

**O que falta**
- A comp e a nota de execução no card da batalha.
- **Lutas do mesmo caller em sequência** (noite de CTA), para comparar a evolução: "drop 05 de hoje vs semana passada".

---

## B) O relatório responde às perguntas por drop?

| Pergunta | Responde? | Comentário |
|---|---|---|
| Foi drop de verdade? | ✅ | Badge CALL/AUTO e "reação 0.9s após a call". O drop 02 é AUTO, e o relatório não liga isso à call perdida 13 s antes. |
| Caímos em ordem? | ⚠️ | "Ordem real" está ótimo. A **atribuição de culpa** está errada quando um grupo do meio atrasa (drop 05). |
| No tempo vs âncora? | ⚠️ | A faixa "tarde demais" é boa. A meta é a mesma para todos os grupos: o pierce deveria ter prazo contra a **bomba**, não contra a Perma. |
| Quem falhou e por quê? | ✅ | Status: não usou, em recarga, derrubado, sem cobertura, errou, atrasado. É a parte mais forte. |
| Converteu? | ⚠️ | Por fase há "1 abate em 5s" ou "nenhum derrubado". **Não há total nem veredito.** "Dano" por drop (65 k) sem abate passa batido. |
| Eles tinham defesa / a isca queimou? | ❌ na prática | **Bug de modelo:** `enemyDefenses` só reconhece inimigos que casam com as **nossas** funções de defesa (`world.ts:150`, `comp.defense.roles`). No Kite SLICED, isso é Demon, Fey, Purity e Guardian. **Hallowfall, Locus, Knight Helmet, Mistwalker e Judicator do inimigo nunca aparecem**, e o Knight é justamente o que anula o clap. Sem itens, a seção nem é renderizada (`html.ts:460`). |
| Nossa defesa contra o engage deles? | ⚠️ | A janela por função e o "juntos" funcionam. Faltam o **tamanho do engage** (5 inimigos não pedem Demon) e o **custo**: "queimou as 2 Demon → a próxima troca veio sem Demon". |

**Vocabulário (pt-BR de caller)**

Está certo: drop, âncora, pierce, clap, Perma, call, isca, onda, reset (↻ Capuz de Assassino), "derrubado", "fora de ordem".

Ajustar:
- **"Contra-ataque" → "Contra-drop"** (ou "Contra"). "Troca" pode ficar, mas com a explicação "drop dos dois lados juntos".
- **"Archa" e "Cravada":** ninguém na call fala assim. É **Glaive / Rift** e **Spiked**. Use o nome do meta, que é o que o caller grita.
- **Defesa:** é "Demon" e "Robe Feérico/Pureza/Elmo de Guardião", meio PT, meio EN. O caller fala **Demon, Fey, Purity, Guardian, Hallow, Locus, Knight**.
- **"Δ âncora" → "vs Perma"** (use o nome da âncora). "Sem cobertura" → "**fora da visão** (ninguém gravando perto)".
- **Spells:** mostre a **arma + slot** ("E · Damnation") no lugar do ID interno.

**Números conferidos no JSON**
- **78% do topo:** média simples de [84,6; 66,7; 92,3; 45,5; 100] = 77,8. Não é ponderado. A soma direta dá 49/62 = 79%. Quem está em recarga, derrubado ou sem cobertura **sai do denominador**, então um drop chamado com metade em CD pode dar 100%. O "ok" com `outlier` (fora do ponto) conta como erro, embora o status mostre "No tempo".
- **"Perma pegou 16/17/14":** é a união dos alvos das 2 Permas (cada uma 12). ✔ coerente.
- **"18 inimigos atingidos" em todos os drops:** são todos os 18 presentes. Correto, mas no sintético não diz nada.
- **Recarga estimada.** Arpoador no drop 05: "usou há 14s, volta em 16s". Ele usou a mesma skill de novo **12,5 s depois**, no drop 06.
  - Isso só fecha com redução de recarga (o código assume até 15%: 30 s × 0,85 = 25,5 s; 14,2 + 12,5 = 26,7 s).
  - O texto mostra só o pior caso, e o leitor atento acha que o relatório errou.
  - Mostre a faixa: "volta em 11–16 s".
- **Wave:** o intervalo de 12,038 s ficou como onda 1 e o de 9,97 s como onda 2. O limiar é rígido e o nome sugere reset.
- **Pierce:** `pierceApplications` dá 0 para Rotten (Lifecurse), Talhador (Carving) e Reinolino (Realmbreaker), que têm a função "Pierce" na comp. Ou a métrica, ou a função está errada. A tabela mostra "—" na coluna PIERCE para 3 dos 5 pierces.
- **Viés contra quem grava.** A direção da mira só existe para quem tem o app. Socador, que é o gravador, leva "Direção errada" e os outros não podem levar. Os 40,6 m e 180° do drop 01 vêm justamente do gravador: **vale conferir se não é artefato de posição do próprio personagem** antes de expor o jogador.

---

## C) Top 10 mudanças (por prioridade)

1. **Faixa "Resumo da luta" no topo do relatório.**
   - Problema: não há veredito. O caller precisa somar 6 fases de cabeça.
   - Mudança: uma faixa com 3 linhas, tudo vindo do JSON (`followUp`, `damage`, `calls`, `phases`):
     - "**5 drops · 1 abate · 0 derrubados · 295 k de dano → não converteu**";
     - "Nossas mortes: 0 · derrubados: 1 (Cravadinho)";
     - "Calls: 5 · 4 viraram drop · 1 drop sem call".
   - Arquivo: `packages/report/src/html.ts` (cabeçalho, perto da l.196–204).

2. **"O que treinar" (3 a 5 bullets gerados).**
   - Problema: a lista de jogadores não diz o padrão.
   - Mudança: regras simples sobre o JSON:
     - grupo cujo offset mediano desvia > 500 ms do próprio normal na luta: "Clap atrasou ~1,0 s no drop 05: a bomba caiu antes";
     - defesa em recarga numa fase de defesa ou troca: "Troca às 20:01:58 sem Demon: as 2 gastas no engage de 5 inimigos às 20:01:28";
     - `notUsed` repetido;
     - `missed`.
   - Arquivos: `packages/report/src/html.ts`, com as regras em `packages/analysis/src/report.ts`.

3. **Culpa certa quando um grupo do meio atrasa.**
   - Problema: no drop 05, 5 jogadores pontuais levam "Fora de ordem" e o Golem e o HoJ atrasados levam "No tempo".
   - Mudança: em `roleOrder`, compare a mediana de cada grupo com a sua mediana típica na luta (ou com o offset esperado do grupo anterior). Quando o grupo **anterior** está fora do normal, marque **ele** como `late` ("clap 1,0 s atrasado") e os seguidores como `ok` com a nota "caiu antes do clap (clap atrasou)".
   - Arquivo: `packages/analysis/src/evaluate.ts` (`gradeTiming`/`roleOrder`).

4. **Defesas inimigas com catálogo próprio, não com a nossa comp.**
   - Problema: Hallow, Locus, Knight e Mistwalker do inimigo nunca são vistos, e "isca queimou?" fica sem resposta.
   - Mudança:
     - `enemyDefenses` usa uma lista fixa de defesas de ZvZ (itens e slots de `armas-por-funcao.md`), independente de `comp.defense.roles`;
     - sem achados, renderizar "**Nenhuma defesa inimiga vista** (N inimigos com o item)", e não omitir a seção;
     - para clap: "Clap pegou N; X tinham Knight ativo".
   - Arquivos: `packages/analysis/src/evaluate.ts` (`enemyDefenses`), `world.ts:150`, `html.ts:460`.

5. **Seção "Suas calls" (auditoria do caller).**
   - Problema: o caller só vê erros dos outros.
   - Mudança: para cada call, mostre o drop resultante, a reação e **quem estava em recarga ou derrubado no momento da call** (vem de `players[].status` = cooldown/down). Inclua o drop sem call, ligando "call perdida às 20:00:58 → drop saiu sozinho às 20:01:11". Assim, "em recarga" vira lição para o **caller**, e não some do placar.
   - Arquivo: `packages/report/src/html.ts` (bloco das calls).

6. **Trocar o "78%" por um número que se explica.**
   - Problema: média de percentuais com denominadores diferentes, sem rótulo.
   - Mudança: "**49 de 62 execuções certas** (79%) · 6 em recarga/derrubado/fora da visão (não contam)", com tooltip da regra. Por drop: "11/13" em vez de "85%".
   - Arquivos: `html.ts:204` e o chip da fase.

7. **Contar incidentes, não etiquetas.**
   - Problema: Socador "5" (um erro conta 3 vezes) e o ranking distorce.
   - Mudança: em `tally`, um item por jogador por fase com o pior status e os detalhes como subtítulo ("Drop 01: errou tudo, 40 m fora"). Ordene por gravidade (não usou / errou > atrasado > fora de ordem > fora do ponto).
   - Arquivo: `packages/report/src/html.ts:290–320`.

8. **Corrigir as mensagens que mentem.**
   - "Demon Armor separadas" só quando ≥ 1 usou e o "juntos" falhou. Se todos estão em CD: "**Sem Demon (2 em recarga)**", em vermelho (`html.ts:411`).
   - Na sobrevivência, a armadura fora da janela fica âmbar, não ✓ verde.
   - "Fora do ponto" só quando `targetOverlap < 0,5` (quem pegou o mesmo bolo não errou o ponto).
   - Recarga com faixa "volta em 11–16 s".
   - Arquivos: `html.ts`, `evaluate.ts` (outlier), `cooldown.ts` (texto do `readyInMs`).

9. **Vocabulário de call.**
   - Mudança:
     - spell crua → "**E · Damnation**", "**Armadura · Demon**";
     - "Contra-ataque" → "Contra-drop";
     - "outros" → "inimigos";
     - "Δ âncora" → "vs Perma";
     - "Sem cobertura" → "Fora da visão";
     - rótulos de função curtos no meta nos templates ("Glaive", "Spiked", "Demon", "Fey", "Purity", "Guardian").
   - Pierce: dividir "Atrasado" em "**pierce depois da bomba**" (prazo do grupo 1 contra o 1º efeito do grupo 3, não contra a Perma) e "caiu depois da âncora".
   - Arquivos: `html.ts` (STATUS/labels), `configs/comps/*.json` (labels), `evaluate.ts` (prazo por grupo).

10. **Do app ao relatório em 1 clique; abas legíveis no site.**
    - App: card "**Última luta** · 20:00 vs RIVAIS · 5 drops · 1 abate → Abrir relatório" na tela do caller, mais um contador ao vivo de drops e calls detectados. Arquivo: `apps/recorder/src/renderer/views/session.ts`.
    - Site: abas com "Caller · guilda · comp · N gravadores". Relatório em altura total (sem iframe com scroll interno ou com auto-resize) e sem a marca repetida. "Excluir" só para o dono. Arquivo: `apps/web/src/app/batalhas/[id]/page.tsx`.
    - **Wave:** só marque "2ª onda" quando houver reset (↻) ou quando o intervalo for menor que a recarga mínima das peças. Senão é "próximo drop" (`packages/analysis/src/phases.ts:assignWaves`).

---

## D) Confiança por estilo de comp

**Kite (Perma fecha): confio em ~70%.**
- Em ordem, tempo vs Perma, sincronia das Permas e "quem não usou" eu confio.
- Calibrar primeiro:
  1. **prazo por grupo**: pierce contra a bomba, bomba contra a Perma;
  2. culpa quando um grupo do meio atrasa (drop 05);
  3. "fora do ponto" condicionado aos alvos em comum;
  4. uma **métrica de saída limpa** (o kite vive do disengage: mortes e derrubados nos 5 s depois do drop deles).
- **Wave/2ª onda:** desligar até ter reset de verdade.

**Clap (o puxão abre): confio em ~50%.**
- O modelo é certo (âncora "abre", "clap pegou N", alvos em comum da bomba).
- Calibrar primeiro: **a defesa inimiga** (Knight Helmet), que hoje é invisível, e é ela que explica um "clap pegou 0".
- Depois: confirmar a spell do Golem transformado numa captura real e calibrar `followWindowMs` (2,5 s é generoso para bomba de clap; eu cobraria 1,5 s).
- **Isca por W ou botas** sem fase própria: o caller de clap vai pedir isso logo.

**Brawl / dive: confio em ~35% para culpa individual, ~70% para o "quem não apertou".**
- As rajadas de 3 s fundem engages. Com 60+ na tela e poucos gravadores, "sem cobertura" domina.
- Calibrar primeiro:
  1. `burstWindowSeconds` em 2;
  2. a âncora no engage dos tanques;
  3. as janelas de Mistwalker/Judicator.

  Num brawl, eu leria trocas e contra-drops, defesas e sobrevivência, e não a "ordem".

**Small scale (5–20): confio em ~40%.**
- Com 4 ou 5 pessoas, a mediana por grupo é 1 jogador, então "ordem" vira ruído.
- O que importa ali é **foco** (todos no mesmo alvo?) e **peel**, e o relatório não mede foco. Calibrar primeiro: um "alvo do drop" e "% do dano no alvo principal".
- O limite de 10 jogadores para a lista pública esconde exatamente essas lutas.

**Resumo de caller:** a base é melhor que qualquer ferramenta que eu já usei (o "estava em recarga / não usou com skill pronta" vale o app sozinho). Mas hoje o relatório **lista**, e eu preciso que ele **conclua**: um veredito da luta, a lição do caller e a culpa no grupo certo. Com os itens 1–5 de C, eu usaria isso todo CTA.

---

## Segunda rodada (após as mudanças)

Reconferi `out/demo.html` contra `out/demo.report.json` (gerado em 28/11 00:01), a página da batalha no site e a preview do app (`?view=caller`). Resumo: **o relatório agora conclui**. A culpa do drop 05 foi para o grupo certo, o número do topo se explica e a "2ª onda" falsa sumiu. O que falta é a cadeia tática da luta (Demon queimada → troca sem Demon), que continua sem conexão nos três lugares em que deveria aparecer.

### O que foi corrigido (conferido no JSON)

- **Resumo da luta.** "1 de 5 drops converteram · 5 drops · 0 derrubados · 1 abate em 5 s · 295 k de dano · Nossas perdas: 0 mortes, 1 derrubado (Cravadinho) · 5 calls, 4 viraram drop, 1 drop sem call". Tudo bate: o dano soma 65 061 + 49 388 + 57 093 + 58 224 + 64 776 = 294 542, há 1 abate (no drop 01), e as calls batem com `calls[].matched`.
- **Execução: "53 de 62 execuções certas em 5 drops · 3 dispensadas"** (85%). Os números fecham: good 12 + 8 + 12 + 8 + 13 = 53, graded 13 + 12 + 13 + 11 + 13 = 62, dispensados 0 + 1 + 0 + 2 + 0 = 3 (Cravadinho derrubado, Arpoador em recarga, Lanceiro fora da visão). Agora tem rótulo e regra.
- **Culpa no drop 05.** Golemzin e Justiceiro levam "Atrasado: Clap atrasou ~961ms em relação ao normal desta luta". Os 5 da Cravada e da Archa levam "No tempo" com a nota "caiu antes de Clap… (não é erro seu)". É exatamente isso que eu pedi.
- **"Fora do ponto" com alvos em comum.** O Archeiro do drop 01 (12,3 m, 83% de alvos em comum) não é mais marcado. Só o Socador (40,6 m, 180°) continua com a marca, e com razão.
- **Contagem por incidente.** O Socador caiu de "5" para "2" (drop 01 errou, drop 02 atrasado). O ranking ficou honesto.
- **"2ª onda".** Todas as fases saem com `wave: 1`. O `report.ts:261` rebaixa para onda 1 quando não há reset. Não aparece "onda" nenhuma no HTML.
- **Mensagem da troca.** Drop 06: "sem demon armor (2 em recarga)", e não mais "separadas".
- **Vocabulário.** "Contra-drop", "18 inimigos", "Fora da visão". A tabela de ataque mostra a arma ("Elder's Spiked Gauntlets") no lugar do ID da spell.
- **Catálogo de defesas inimigas** independente da nossa comp (`packages/analysis/src/defense-catalog.ts`, com Knight Helmet, Hallowfall, Locus, Mistwalker, Judicator…). O modelo agora está certo.
- **Site.** O iframe redimensiona sozinho (sem scroll interno). A tabela de guildas mostra abates e mortes de cada lado. As abas novas mostram "SLICED · Kite SLICED · 2 gravações".
- **App.** Os chips Sub-caller/Defesa viraram toggle com `aria-pressed`, e só Socador e Golemzin estão "on".

### O que ainda está errado ou confunde

1. **"Suas calls" diz o contrário da lição principal.** A linha da troca (20:01:58) diz "**todos com a skill pronta**", mas as 2 Demon estavam em recarga (`phases[5].defense.players[].status = cooldown`). O `callsPanel` só olha `attack.players`. Ele precisa incluir `defense.players` em troca e contra-drop: "troca chamada sem Demon (Golemzin volta em 10 s, Justiceiro em 12 s)". → `packages/report/src/html.ts` (`callsPanel`).
2. **A call perdida está fora de ordem e não se liga ao drop AUTO.** A call de 20:00:58 aparece no fim da lista. Deveria estar entre 20:00:36 e 20:01:11, na forma "call às 20:00:58 sem drop → drop saiu sozinho às 20:01:11 (13 s depois)". Também está errado o "1 sem a skill pronta: Cravadinho (derrubado)": derrubado não é "skill não pronta". Separe em "pronto / em recarga / derrubado / fora da visão". → `html.ts` (`callsPanel`, junte `rows` e `loose` por tempo).
3. **"O que treinar" acerta a parte, mas não ensina.**
   - "Clap atrasou ~961ms no drop das 20:01:46: **quem veio depois caiu 'antes' dele**." Essa frase confunde. O certo é: "Clap (Golemzin, Justiceiro) caiu ~1,0 s atrasado no drop das 20:01:46: Cravada e Archa bateram antes da bomba. Treinar: clap sai logo depois do pierce."
   - "Demon indisponível… **(gastas antes)**" esconde o porquê. O certo é: "as 2 Demon foram gastas no engage de **5 inimigos** às 20:01:28 (Justiceiro ainda +2,0 s atrasado) → a troca das 20:01:58 veio sem Demon. Engage pequeno não pede Demon."
   - Faltam: **pierce depois da bomba** (Talhador no drop 02, a −450 ms, caiu depois da Cravada e da Archa; Danado no drop 05, a **+121 ms depois da Perma**); a Demon atrasada do Justiceiro; e "**1 de 5 converteu**" como lição. A regra de "não converteu" só dispara quando há **zero** conversões. Com 1 abate em 295 k de dano, isso também é lição.
   - → `html.ts` (`lessons`).
4. **Pierce continua só como "Atrasado".** Danado (pierce caindo **depois** da Perma) tem o mesmo rótulo do Golem a −610 ms. Pierce depois do dano é o erro mais grave do drop e precisa de rótulo próprio ("Pierce depois da bomba") com prazo contra o 1º efeito da bomba. → `packages/analysis/src/evaluate.ts` (prazo por grupo), `html.ts` (STATUS).
5. **Defesas inimigas: o silêncio continua ambíguo.** Todos os drops têm `enemyDefenses: []` e a seção não aparece (`html.ts:598`: `if (!a.enemyDefenses.length) return ''`). É preciso mostrar "Nenhuma defesa inimiga vista" e, se possível, "0 de 18 inimigos com Knight/Hallow/Locus no set". Sem isso, ninguém sabe se eles não tinham defesa ou se o app não viu.
6. **A sobrevivência ainda pinta de verde a armadura atrasada.** Justiceiro tem "✓ +2.00s" em verde no engage 03, enquanto a tabela de reações diz "Atrasado". → `html.ts:650` (o `cell` do `survivalTable` ignora a janela).
7. **A troca com 100%.** O drop 06 aparece verde, "100%", no ritmo e no chip, mas foi a troca **sem Demon nenhuma**. O lado de defesa da troca não pesa no tom. Pinte de âmbar quando `defense.groups` falha. → `html.ts` (`railItem`/`defenseTone`).
8. **Recarga sem faixa.** "Arpoador… volta em 16s", e ele usou de novo 12,5 s depois. Ainda falta "volta em 11–16 s". → `packages/analysis/src/cooldown.ts`.
9. **"Para conversar" ordena só pela contagem.** Com 1 incidente cada, Archeiro ("Fora de ordem") vem antes de Reinolino e Lanceiro ("Não usou"). O desempate deveria ser a gravidade. → `html.ts` (`offenders`).
10. **A coluna PROBLEMAS da tabela de aliados** cola o badge vermelho e o cinza: em texto, o Justiceiro aparece como "21" e o Lanceiro como "11". Ponha separador ou ícone. → `html.ts:684`.
11. **Vocabulário ainda cru.**
    - `REFLECTAREA` na tabela de reações de defesa (a de ataque foi corrigida).
    - "VS ÂNCORA" em vez de "vs Perma".
    - "Archa", "Cravada", "Demon Armor", "Robe Feérico" nas labels da comp. O catálogo inimigo já usa os nomes certos e a nossa comp não.
    - "1 demon armor separadas", "1 sem demon armor", "3 atrasado": plural e caixa errados.
    - "~961ms", "0.9s" e "5 s" misturam formatos. Escolha "~1,0 s".
    - → `configs/comps/*.json` (labels) e `html.ts` (`problemChips`, defesa).
12. **Tom do veredito.** "1 de 5 drops converteram" está em âmbar. Para mim, 295 k de dano com 1 abate é vermelho. Ajustaria o limiar (≤ 1/3 = vermelho) e escreveria "converteu" no singular.
13. **Site.**
    - A marca "ALBION RAGE / KITE SLICED" continua repetida dentro do relatório embutido.
    - As abas antigas ainda dizem "Comp do caller".
    - "Excluir esta sessão" aparece para qualquer visitante. Pede senha, mas polui a página pública: mostre só com `canDelete`.
    - O card da lista ainda não tem comp, nota de execução nem quem levou a troca.
    - → `apps/web/src/app/session-report.tsx`, `apps/web/src/app/batalhas/[id]/page.tsx`.
14. **App.** Nada do item 10 do top-10 entrou:
    - não há card "Última luta → Abrir relatório";
    - não há contador ao vivo de drops e calls (só o selo "Call registrada");
    - "Gravadores 7" contra 3/3/3 continua sem a frase que fecha a conta.

    → `apps/recorder/src/renderer/views/session.ts`.

### Notas por superfície (1–10)

| Superfície | Antes | Agora | Por quê |
|---|---|---|---|
| Resumo / veredito | 2 | **8** | Existe, bate com o JSON e tem calls. Falta tom vermelho para conversão baixa. |
| Número de execução (X de Y) | 3 | **9** | "53 de 62 · 3 dispensadas" é coerente e explicado. O chip por drop ainda é %. |
| O que treinar | — | **6** | Os bullets são verdadeiros, mas o 1º é confuso, o 3º não liga a causa e faltam pierce depois da bomba e conversão. |
| Culpa no drop 05 | 3 | **9** | Clap culpado, seguidores absolvidos com nota. |
| Suas calls | — | **5** | Existe e marca a call perdida, mas diz "todos prontos" na troca sem Demon e não liga a call perdida ao drop AUTO. |
| Defesas inimigas | 1 | **4** | O modelo foi corrigido. A UI continua muda quando não há nada. |
| 2ª onda | 3 | **10** | Só com reset. Sumiu do demo. |
| Vocabulário | 4 | **6** | Contra-drop, inimigos e fora da visão entraram. REFLECTAREA, Archa/Cravada, "vs âncora" e plurais continuam. |
| **Relatório (geral)** | 6 | **8** | Já uso no pós-CTA. Falta fechar a cadeia da Demon. |
| **Site** | 5 | **6** | Iframe resolvido e tabela por guilda. Marca repetida, Excluir público e card sem comp ou nota continuam. |
| **App (caller)** | 6 | **6** | Toggles claros, mas nada do "2 minutos": sem link para o último relatório e sem contador. |

**Veredito de caller:** a mudança de "lista" para "conclui" aconteceu. Se eu fizesse a call de novo hoje, o relatório me mostraria o drop 05 certo e o placar certo. O que ainda me faria perder a próxima troca não aparece em lugar nenhum de forma direta: queimei as 2 Demon num engage de 5 inimigos e entrei na troca sem elas. Os itens 1, 3 e 5 acima são a próxima rodada.
