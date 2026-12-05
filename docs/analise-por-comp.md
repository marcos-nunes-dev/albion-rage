# O Albion Rage funciona para cada estilo de comp?

Para cada estilo: como ele joga, como se defende, o que o app detecta e com que confiança, e o que ainda escapa. A pesquisa das comps está em [comps-zvz.md](comps-zvz.md) e as funções das armas em [armas-por-funcao.md](armas-por-funcao.md).

> **Atualização (revisão do caller especialista, `review-caller.md`):**
> - o relatório agora abre com um **resumo da luta** (o drop converteu?), **o que treinar** e a auditoria das **calls**;
> - quando um grupo do meio atrasa, a culpa vai para **ele**, não para quem caiu no tempo de sempre;
> - as defesas inimigas usam um **catálogo próprio** (Demon, Judicator, Knight, Hallowfall, Locus…), não a nossa comp;
> - "2ª onda" só com reset (Assassin Hood/Royal); "fora do ponto" só se também errou o bolo da âncora.

## Como o app enxerga uma luta (resumo)

1. **Rajada** = vários jogadores do mesmo lado usando a skill de drop da função deles (a E, ou o slot definido na comp) **com efeito em inimigos** dentro de `burstWindowSeconds` (3 s).
   - Mínimo de `burstMinPlayers` jogadores, ou 2 quando há call do caller por perto.
   - Skill que não acertou ninguém não forma rajada sozinha; ela entra como "usou e errou" na rajada do lado dela.
2. **Fase:**
   - nossa rajada = **ataque**;
   - nossa rajada logo depois de uma deles = **contra-ataque**;
   - as duas rajadas juntas = **troca**;
   - só a deles = **defesa**.
   - Nossas rajadas em sequência (até `waveGapSeconds`, 12 s) viram **ondas** (2ª onda = re-drop depois de reset).
3. **Avaliação do drop:** cada jogador das funções da comp que estava na luta recebe um status: no tempo, atrasado, fora de ordem, usou e errou, não usou, em recarga, derrubado ou sem cobertura.
   - O tempo é medido contra a **âncora**:
     - **fecha** o drop (kite): o resto cai antes;
     - **abre** o drop (clap/brawl): o resto cai logo depois.
   - Também conta onde cada um mirou e quantos alvos em comum acertou.
4. **Placar do drop:**
   - inimigos atingidos;
   - quantos a âncora pegou;
   - derrubados e abates até 5 s depois;
   - defesas inimigas **queimadas antes** (a isca funcionou) ou **ativas** quando o drop caiu.
5. **Defesa:**
   - cada jogador com função defensiva (pode ter mais de uma: Demon + Guardian) reage dentro da janela da função, junto com os colegas (`minTogether`);
   - para todos, a tabela de sobrevivência mostra poção, armadura e botas usadas, quem foi derrubado e quem morreu.
6. **Calls:**
   - a skill do call de quem chamou (marcado ao enviar a luta) confirma um drop: "Confirmado" no relatório;
   - a dos callers de defesa marca o engage inimigo.
   - São indício forte, nunca verdade: drop sem call continua valendo como "Auto".

## Kite (Permafrost fecha) — `kite.json`, `kite-sliced.json`

**Como joga:**
- pierce em cast (Damnation ~2 s) → Golem/Grovekeeper travam → ranged + bomba melee → Perma fecha;
- depois sai e repete quando os cooldowns voltam.

**Como defende:**
- Demon, Dragonslayer e Locus antes do drop deles;
- Judicator e Purity no impacto;
- Guardian depois, para limpar DoT;
- Knight Helmet antes do puxão deles.

**O que o app pega:**

| Pergunta do caller | Detecta? | Como |
|---|---|---|
| Foi um drop nosso? | ✅ alta | Rajada de E com efeito + a call de quem chamou (a skill do call). Com call, 2 jogadores bastam. |
| A ordem foi certa? | ✅ | "Ordem real" por mediana de cada grupo; quem caiu antes do grupo anterior fica **fora de ordem**. |
| Alguém caiu tarde? | ✅ | Δ âncora por jogador; a faixa "tarde demais" fica nos 500 ms antes da Perma. |
| A Perma sincronizou? | ✅ (novo) | Perma que cai > 700 ms depois da primeira fica **atrasada**. |
| Mirou no ponto? | ✅ | Distância até a mira da Perma (ou o centro das miras); direção só para skills direcionais e só de quem tem o app. |
| Converteu? | ✅ (novo) | Inimigos atingidos, quantos a Perma pegou, derrubados e abates em 5 s. |
| Eles tinham defesa? | ✅ (novo) | Defesas inimigas queimadas antes do drop ou ativas no impacto. |
| Re-drop depois de reset? | ✅ (novo) | "2ª onda" e o selo ↻ de reset (Assassin Hood ou Royal) no jogador. |
| Defesa contra o drop deles | ✅ | Janela por função, os "juntos" e a sobrevivência. |

**Limites:**
- O disengage (sair sem perder ninguém) só aparece pelas mortes e knockdowns na tabela de sobrevivência; não há uma métrica de "saída limpa".
- Kite com 2 grupos (dois Perma em pontos diferentes) só vira drop dividido se o caller marcar dois pontos (correções, hoje fora da tela).

## Clap (o puxão abre) — `clap.json`

**Como joga:**
- Hand of Justice, Grovekeeper ou Golem puxam e juntam o inimigo;
- pierce e bomba caem **no ponto do clap** logo depois; a Perma fecha.
- Com isca: W ou botas para queimar as defesas, depois o clap de verdade; Assassin Hood para um 2º clap.

**Como defende:** Knight Helmet **antes** do puxão inimigo e Purity para expulsar quem mergulhou.

**O que o app pega:**
- ✅ **Âncora = clap, modo "abre":**
  - o resto precisa cair entre o clap e +2,5 s;
  - quem cai **antes** do clap fica "fora de ordem" ("caiu antes da âncora: o drop começa por ela");
  - quem cai depois da janela fica "atrasado".
- ✅ **Clap sincronizado:** os puxadores precisam cair juntos (700 ms).
- ✅ **"Clap pegou N"** e **alvos em comum** de cada bomba com os alvos do clap: a bomba caiu no aglomerado?
- ✅ **Isca:** as defesas inimigas queimadas aparecem em verde antes do drop.
- ✅ **2º clap:** vira "2ª onda".
- ✅ **Sem clap** (o puxão falhou ou estava em recarga): o drop abre na primeira skill e o relatório avisa "primeira skill (sem âncora)".

**Limites:**
- O **Golem** transformado usa outra spell (`ROCK_ELEMENTAL_SPLITTING_EARTH` em `drop.spells`) e precisa ser **confirmado numa captura real**.
- A isca por **W ou botas** sem E não vira fase própria: aparece só pelo efeito, nas defesas inimigas queimadas.
- O **Knight Helmet inimigo** que anula o clap aparece como defesa ativa. O app ainda não diz "o clap pegou 0 porque eles tinham Knight".

## Brawl / dive (os tanques abrem) — `brawl-dive.json`

**Como joga:**
- tanques engajam (stun, silêncio, purge do Heavy Mace) → pierce melee → mergulhadores → Galatine;
- pressão constante: muitas **trocas** e contra-ataques, poucos drops limpos.

**Como defende:** Mistwalker para sair; Judicator e Oathkeepers no engage; Guardian depois.

**O que o app pega:**
- ✅ **Âncora = engage, modo "abre"** (janela de 3,5 s): avalia os ~20 que antes ficavam sem nota quando a âncora era a Galatine.
- ✅ **Trocas e contra-ataques** classificados.
- ✅ **Ondas:** o brawl encadeia rajadas, e a sequência aparece como 1ª, 2ª, 3ª onda.
- ✅ **Placar** e defesas inimigas gastas antes da Galatine.

**Limites:**
- Em brawl longo, rajadas a até 3 s umas das outras viram **uma** rajada grande. Ajuste `burstWindowSeconds` para 2 nessa comp se o caller quiser drops separados.
- Com 100+ jogadores e poucos gravadores, a **cobertura** cai: muita gente fica "sem cobertura" em vez de "não usou". É o comportamento certo (não acusa quem não foi visto), mas o caller precisa de mais gravadores.

## Small scale (5 a 20) — `small-scale.json`

- **Como joga:** clap de 1 ou 2 jogadores, mais pierce e dano; Bedrock como peel.
- ✅ **Rajada mínima de 2:** um drop de 4 pessoas é detectado.
- ✅ **Bedrock como reação defensiva:** a E empurra o mergulho inimigo, avaliada na janela de 0 a 2 s.
- **Lista pública:** entra toda luta de verdade, inclusive 5v5: 4+ jogadores lutando de cada lado, 2+ mortes. Entra na hora como "não confirmada" e é conferida no killboard oficial, que demora horas (mortes gravadas ou batalhas oficiais das guildas batendo; fama oficial de 300k+).

## ZvZ genérica — `zvz-generica.json`

- **Para que serve:** analisar sem saber a comp, ou analisar o inimigo.
- ✅ **Modo "abre" com âncora = CC:** o pierce tem janela própria de −2,5 s a +1,5 s, porque no kite ele vem antes e no clap junto.
- ⚠️ **Ordem genérica:** é uma suposição. Para nota de execução de verdade, o caller deve usar a comp do grupo dele. A genérica serve bem para **detectar** drops, defesas e o placar.

## Bomb squad (flanco)

- ❌ **Sem party ou sub-grupo na comp:** os 3 a 5 do flanco entram na mesma rajada do zerg. Quando caem separados (> 3 s), viram uma rajada própria de poucos jogadores e só são detectados se houver call ou se forem ≥ `burstMinPlayers`.
- **Próximo passo:** `role.party` ou `match.players` (nomes dos jogadores do squad).

## O que vale para todas

**Funciona bem:**
- drop com efeito;
- ordem;
- tempo contra a âncora;
- mira;
- quem não usou ou estava em recarga, separado de quem estava derrubado ou fora da visão;
- placar;
- defesas próprias e inimigas;
- ondas.

**Depende de quantos gravam:**
- cobertura;
- direção da mira (só de quem tem o app);
- dano de quem só um lado viu.

Com gravadores **dos dois lados**, as batalhas se juntam numa só e o relatório fica completo.

**Precisa de calibração com lutas reais:**
- janelas de defesa (os números do modelo são primeiros chutes);
- `followWindowMs` do clap e do brawl;
- a spell do Golem;
- o tempo que uma defesa inimiga fica ativa (hoje 4 s para todas; a Demon dura 6 s e a invulnerabilidade da Hallowfall dura 1 s).
