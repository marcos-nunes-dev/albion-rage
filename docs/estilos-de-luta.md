# Estilos de luta: com contagem, sem contagem (brawl) e misto

O relatório nasceu para lutas **com contagem**: o caller conta, o time dropa junto, e a análise julga cada
drop (quem usou, quando, onde, quem caiu). Muitas guildas jogam **sem contagem**: brawl, o time entra no
meio deles e bate em quem estiver mais frágil até matar. E lutas grandes misturam os dois: uma front de
brawl, um bomb squad e uma front de clap com contagem, de guildas diferentes da mesma aliança.

Julgar um brawl como drop é pior do que não julgar: na luta de 01/12 (Sandmount Ascent, 13 x 35, comp de
brawl) o relatório mostrou 25 "drops" e 65 "não usou", e a pergunta real ("por que não matamos?") só
apareceu numa análise feita à mão: o dano se espalhou por 32 alvos (15 por trecho de 5 s, o principal com
19% do dano), quase 2/3 em placa e couro, e a cura deles foi o dobro do nosso dano em todas as janelas.

## A ideia

1. O servidor calcula **sempre as duas leituras** para todos os jogadores: a de drops (a de hoje) e a de
   brawl (nova), e guarda as duas no relatório.
2. Ele **deduz o estilo** de cada aliado e da luta (com contagem, sem contagem ou misto) e diz por quê.
3. O relatório abre no estilo deduzido. Um seletor troca na hora (nada é recalculado no servidor).
4. No misto, uma aba **Configuração** diz quem jogava em cada estilo e em qual grupo, por guilda ou por
   jogador. Vem preenchida pela dedução; quem lê só corrige. A troca fica no navegador de quem mexeu e no
   link (para mandar a configuração certa para a guilda).

Nada muda no app gravador nem no banco: nenhuma flag no launcher, nenhuma migração.

## Como cada estilo é lido

| Modo | Abas | O que é julgado |
|---|---|---|
| Com contagem | Visão geral · Drops e defesas · Jogadores · Comps · Eventos | Como hoje: cada drop, cada defesa |
| Sem contagem | Visão geral · **Brawl** · **Defesas** · Jogadores · Comps · Eventos | Como atacamos (brawl) e como defendemos (os engages deles) |
| Misto | Visão geral · Drops e defesas · **Brawl** · Jogadores · Comps · Eventos · **Configuração** | Cada grupo pela sua lente |

A aba **Brawl**, por grupo (no sem contagem, um grupo só: todo o nosso lado):

- **Dano × cura**, janela a janela: o dano do grupo contra a cura de todo o lado deles e contra o dano que
  o grupo recebeu. Mostra onde viramos (dano acima da cura) e onde a cura venceu.
- **Foco**: quantos alvos apanhavam ao mesmo tempo (por trecho de 5 s), quanto do dano foi no alvo
  principal do trecho, dano por armadura (pano, couro, placa) e os alvos mais batidos: dano levado, cura
  recebida, se morreram.
- **Curadores deles**: quanto cada curador inimigo curou e quanto dano levou do grupo.
- **Quase-abates**: inimigos que o grupo levou abaixo de 30% de vida e que voltaram (curados) ou morreram.
  É onde faltou só mais um no mesmo alvo.
- **Presença**: para cada jogador, quanto da luta passou batendo, dano por minuto de luta, tempo longe da
  ação, quanto do dano foi em pano e em quantos alvos se espalhou.

Na **modal do jogador**, quem joga brawl perde os blocos e notas de drop (não existiam drops para ele) e
ganha os de brawl: presença, foco, dano em pano. A skill de drop (o E), que no modo de contagem é
"guardada para o call" e nunca conta como parada, passa a contar: no brawl ela é dano como qualquer outra.

## Como o estilo é deduzido

A análise já acha os nossos "drops" (rajadas de skills grandes). Num brawl longo ela também acha rajadas
de 4 jogadores por acaso, então contar drops não basta. O que separa os estilos é **onde o dano cai**:

- **drop junto**: uma rajada nossa em que vários jogadores de burst soltaram a skill (40% dos jogadores de
  dano da luta, no mínimo 3 e no máximo 4 exigidos) com as áreas concentradas (80% delas em até 12 m), ou
  confirmada pela call de quem chamou (a skill do call, marcada ao enviar a luta);
- **concentração**: a parte do nosso dano que caiu nos drops juntos, comparada com a parte do tempo de luta
  que esses drops ocupam.

Com contagem, o dano se empilha nos drops: 60%+ do dano, e pelo menos 1,9 vez a parte do tempo. Sem
contagem, a parte do dano nos drops fica perto da parte do tempo (abaixo de 1,8 vez) ou é pequena (menos de
35%). Calibrado nas lutas reais:

| Luta | Comp | Drops juntos ocupam | Dano neles | Resultado |
|---|---|---|---|---|
| Frostseep Crevasse, 35 jog. | Kite | 42% do tempo | 89% | com contagem |
| Frostseep Crevasse, 64 jog. | Kite | 36% | 85% | com contagem |
| Sandmount Strand, 107 jog. | brawl | 28% | 49% | sem contagem |
| Sandmount Ascent, 48 jog. | brawl | 18% | 25% | sem contagem |
| Skysand Ridge, 68 jog. | Demon (brawl 40) | 16% | 35% | sem contagem, **no limite** |
| luta sintética de drops (testes) | Kite | 29% | 93% | com contagem |

**Misto** é quando grupos jogaram de jeitos opostos: cada guilda com 3+ jogadores de dano é lida sozinha, e
duas guildas lidas ao contrário fazem a luta mista (os jogadores ficam com o estilo da sua guilda). Um bomb
squad dentro da mesma guilda não dá para separar sozinho: quem lê escolhe "Misto" e marca na Configuração.

**No limite** (entre os dois limiares) decide a metade maior (metade ou mais do dano em drops: com
contagem) e o seletor avisa "detectado, no limite". **Pouco para deduzir** (menos de 3 jogadores de dano, ou
menos de 20 mil de dano visto): fica com contagem, que é o comportamento de antes, sem o selo "detectado".

Quem cura e quem dá suporte (pela arma) é lido pelo que já é, nos dois estilos.

O seletor mostra o motivo, por exemplo: "10 de 25 drops nossos com 4+ jogadores juntos (média de 4,0 por
rajada); os drops juntos ocupam 18% do tempo de luta e concentram 25% do nosso dano".

## Detalhes da leitura

- **Abas**: no sem contagem a ordem é Visão geral, Brawl, Defesas; a aba de fases passa a se chamar
  Defesas e mostra só os engages deles (e as trocas, que têm o engage deles). O gráfico "Ritmo da luta" deixa
  de marcar os nossos "ataques". Trocar de modo volta o gráfico para a luta inteira.
- **Topo**: com contagem, skills de drop usadas, fases e cobertura (como antes); sem contagem, dano × cura
  deles, engages deles e cobertura; misto, skills de drop usadas (só de quem jogava com contagem), dano × cura
  deles e cobertura.
- **Aba Brawl**: conta só o que caiu nas janelas de luta (os dois lados trocando dano), por isso o total pode
  ser menor que o do topo; o texto diz isso.
- **Link**: `?modo=contagem|brawl|misto` escolhe o modo e `cfg0=...` (por luta da página) leva a
  configuração. O botão "Copiar link com esta configuração" monta os dois.

## Revisão adversária: onde isso pode dar errado

### Tamanho da luta

- **5x5, 7x7**: poucos jogadores de burst, então "4+ juntos" seria impossível. O mínimo é relativo (40%
  dos jogadores de burst, no mínimo 3). Com menos de 3 aliados de dano, nem tenta: abre em contagem e diz
  que a luta é pequena demais para deduzir. A aba Brawl continua disponível (num 5x5 o foco importa ainda
  mais).
- **20-40 (o normal)**: o caso calibrado (lutas reais com comp de drop e a de brawl de 01/12).
- **100-300, várias fronts**: cada guilda é lida sozinha, então uma guilda de bomb ao lado de uma guilda
  de brawl aparece como misto, cada uma com a sua lente. Grupos vêm por guilda e podem ser renomeados e
  redivididos por jogador na Configuração (front A, front B), inclusive um bomb squad dentro da mesma
  guilda. Cada front precisa de alguém gravando: a aba Brawl avisa quando só há um gravador.
- **Tamanho do relatório**: o dano por alvo é guardado por trecho de 5 s, só em trechos de luta, sem golpes
  pequenos (menos de 300). Medido nas lutas reais: 3 KB (35 jogadores, 10 min), 12 KB (64 jogadores,
  23 min), 19 KB (48 jogadores, 20 min). Uma de 300 jogadores deve ficar em algumas centenas de KB, pouco
  para uma página que já passa de 1 MB.

### Estilos e comps

- **Kite (engage/disengage)**: tem contagem (o engage é o drop). Deve sair como contagem; se o time kitar
  sem dropar junto, o relatório mostrará brawl, e é justamente o que aconteceu.
- **Clap (puxão + bomba)**: o puxão é setup, a bomba é o drop sincronizado. Contagem.
- **Brawl com um "drop" de abertura**: o primeiro engage pode ser sincronizado e o resto não. Um drop
  sincronizado só não basta (precisa de 2+), e a parte do dano em drops fica baixa: brawl.
- **Comp genérica, sem caller**: sem sinal da sessão, a dedução usa só o padrão do dano. Funciona (é o caso
  de 01/12).
- **Ataque de bomba isolado num brawl grande**: o bomb squad fica de contagem, o resto de brawl: misto.

### Gravação

- **Um gravador só, na retaguarda**: golpes de melee em inimigos fora da tela não entram, então o foco e a
  presença dos melees ficam subestimados. A aba Brawl mostra a cobertura e avisa quando só há um gravador.
- **Inimigos pouco vistos**: a cura deles fica subestimada (a comparação dano × cura fica a favor de nós).
  O texto diz "cura vista".
- **Duas sessões do mesmo lado na mesma batalha**: a batalha junta as gravações e calcula uma vez; a
  dedução usa tudo.
- **Os dois lados gravando**: cada sessão é do seu lado; a batalha pública é do lado da maioria dos
  gravadores, como hoje.

### Leitura

- **Trecho escolhido no gráfico**: a aba Brawl segue o trecho (os dados são por trecho de 5 s).
- **"Só problemas e avisos"**: no brawl, os "problemas" de drop não existem para quem jogava brawl; o
  filtro ignora os drops desses jogadores.
- **Relatórios antigos** (sem as duas leituras): nenhum seletor, tudo como hoje.
- **Sessões com senha**: nada muda (a parte pública continua de fora).
- **Configuração errada mandada por link**: só muda o que quem abriu o link vê; o relatório guardado não
  muda.

## Fora desta entrega

- Salvar a configuração como padrão para todos (precisaria de uma coluna e de permissão de caller). O link
  já leva a configuração.
- Separar fronts automaticamente pela posição no mapa: os grupos vêm por guilda e se ajustam à mão.

## Revisão independente do código (antes de pedir aprovação)

Um revisor separado leu a branch procurando defeitos. Encontrou 11; nenhum era travamento nem XSS (todo
nome de jogador, guilda, grupo digitado e parâmetro de link passa por escape). Todos foram corrigidos:

- uma guilda pequena ou que mal lutou fazia a luta inteira virar mista: agora uma guilda só decide com 3+
  jogadores de dano, 20 mil de dano e 15% do dano do lado, e precisa de 2+ drops juntos próprios para ser lida
  com contagem;
- quase-abate: um alvo curado só até a metade ficava "baixo" para sempre e herdava uma morte de minutos
  depois; agora ele conta como salvo depois de 15 s fora de perigo, e a morte só vale até 15 s depois do
  ponto mais baixo;
- quem bateu no alvo antes do quase-abate era procurado em todos os golpes da luta a cada caso (lento numa
  luta de 300): agora por alvo, em ordem de tempo;
- "Presença" contava o tempo morto de quem gravava: agora tira os trechos morto e fora de vista;
- "Dano × cura deles" no topo perdia a cura dos curadores inimigos que ninguém acertou no trecho;
- um filtro de fases escondido pela troca de modo continuava ativo; agora volta para "Todas";
- as setas do teclado abriam abas escondidas;
- "Só problemas e avisos" esvaziava a tabela de Configuração;
- digitar um nome de grupo redesenhava a tabela embaixo do cursor;
- configurações vindas do link ou do navegador agora são validadas (modo e estilo conhecidos, grupo curto);
- a skill de drop parada de um brawler agora gera a nota em "Pontos de atenção" (só na leitura de brawl),
  sem comparar com uma média que não a inclui.

## Luta mista: o alerta no topo

Quando a análise deduz uma luta mista, o relatório abre com um alerta no topo da batalha: quais guildas
foram lidas com contagem e quais sem contagem, quais foram pouco vistas para a análise ler sozinha, por que
a Configuração importa (quem brawlava marcado como contagem é cobrado por drops que nunca fez; quem dropava
marcado como brawl some das tabelas de drop; a análise separa por guilda, então um bomb squad dentro de
uma guilda ou um front de várias guildas só fica certo se for marcado) e o que fazer (abrir a
Configuração, conferir cada guilda, mudar os jogadores que jogavam diferente, dar nome aos grupos e mandar
o link com a configuração). "Já conferi" recolhe o alerta numa linha.

## O que a luta grande de 01/12 mostrou (255 jogadores, Battlebrae Plain)

- **Batalhas duplicadas**: o servidor do jogo só chega quando o gravador entra no mapa; as partes salvas
  depois, no mesmo mapa, vinham sem servidor, e sem servidor a luta nunca era juntada à batalha que já
  existia. Cada reanálise da sessão (as gravações chegam aos poucos) criava uma batalha nova, e as antigas
  ficavam listadas, vazias. Agora o servidor que falta vem das outras partes do mesmo gravador no mesmo
  mapa, a batalha em que a sessão já estava é reaproveitada, e uma batalha sem nenhuma sessão sai da lista.
- **Região do killboard**: o mesmo nome existe em outras regiões (outro jogador). A região só é aceita
  quando o jogador encontrado está na guilda que a gravação viu.
- **Guildas pouco vistas**: com um gravador só, a maior guilda do nosso lado foi vista 7% do tempo; ela não
  decide o estilo e o alerta diz que precisa ser conferida.
- **Tamanho**: o relatório dessa luta tem 2 MB de dados e a página 5,6 MB, mas vai comprimida (0,9 MB).
