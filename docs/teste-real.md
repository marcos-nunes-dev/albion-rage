# Roteiro do primeiro teste real (2–3 gravadores)

> **Histórico (nov/2026):** roteiro do primeiro teste, com o gravador em Python e comps calibradas à mão. Hoje o app grava sempre e cada um envia a luta com um clique; a comp é a automática.


Objetivo: gravar um treino ou luta da guild com **2 ou 3 pessoas gravando ao mesmo tempo**. Com essas gravações vamos:
- confirmar o que ainda falta confirmar no protocolo;
- calibrar as regras da comp;
- ver o relatório consolidado da luta.

## 1. Quem grava

Escolham 2 ou 3 pessoas **em posições diferentes da zerg**, para cobrir o máximo de jogadores:
- o caller (ou um healer no meio da zerg);
- um DPS da linha da frente;
- alguém da retaguarda (ex.: um healer).

Se der, em parties diferentes. O app junta tudo pelo relógio do servidor; party não importa.

O ideal é ter de 6 a 15 jogadores e, na luta, pelo menos **um drop de ataque e uma defesa** (o inimigo dropando na gente).

## 2. Preparação (cada gravador, uma vez)

1. Instale o [Npcap](https://npcap.com). Deixe a opção padrão; não precisa do modo WinPcap.
2. Instale o [Python 3](https://www.python.org/downloads/) e rode: `pip install scapy`.
3. Pegue o arquivo `recorder-py/record.py` deste repositório.
4. **Desligue NoPing, WTFast ou VPN** durante o teste. Eles passam o tráfego por um túnel e o gravador não vê nada. O ExitLag funciona: o gravador lê o jogo dentro do túnel dele.

## 3. No dia

1. Abra o Albion e entre no personagem, **mas ainda fora do mapa da luta**.
2. Comece a gravar com o seu nick:
   ```
   python record.py --name SeuNick
   ```
   Ele procura a placa de rede sozinho por 8 segundos. Se disser que não achou tráfego, veja a seção de problemas abaixo.
3. **Só depois entre no mapa da luta.** É na entrada que o jogo informa quem é quem (nome, guilda, arma, skills).
4. Joguem normalmente. **Alguém anote os horários aproximados** dos drops (ataque e defesa) e o que aconteceu, por exemplo:
   - "21:14 drop no choke, a linha da frente atrasou"
   - "21:16 tomamos engage, 2 Demons abriram"

   Esse é o gabarito para conferir o relatório.

   **Calibração do Capuz de Assassino (1 minuto, fora da luta):** um gravador com Capuz de Assassino usa o E, espera ~5 s, usa o Capuz até o fim e anota quando o E voltou. Repita uma vez com o estandarte do Casaco Real de um aliado por perto. Isso mostra no `SpellCooldownUpdate` quanto o reset realmente adianta a recarga.
5. Ao terminar, aperte **Ctrl+C**. O arquivo fica em `captures/luta-SeuNick-AAAAMMDD-HHMMSS.pcap`.

> ⚠️ O `.pcap` bruto contém **todo** o tráfego do seu jogo naquela sessão, inclusive chat e dados da sua conta.
> Envie só para quem vai analisar. O app final (Fase 3) não manda o bruto: ele converte localmente e envia só os eventos de combate (`pnpm ang segment` mostra exatamente o que seria enviado).

## 4. Análise (quem tem o repositório)

```bash
pnpm install && pnpm run game-data          # uma vez (ou após patch do jogo: pnpm run game-data -- --force)

pnpm ang validate captures/luta-A.pcap captures/luta-B.pcap captures/luta-C.pcap
pnpm ang analyze  captures/luta-A.pcap captures/luta-B.pcap captures/luta-C.pcap --name treino-01
# -> out/treino-01.html (abra no navegador) e out/treino-01.report.json
```

### Como ler o `validate`

| Checagem | Esperado | Se falhar |
|---|---|---|
| Erros de decodificação | 0 | O protocolo mudou (patch?). Mande a saída. |
| Eventos rejeitados pela validação | nenhum ou poucos | O layout de algum evento mudou. Rode `pnpm ang discover <arquivo>` e mande a saída. |
| Segmento com gravador identificado | o nick aparece | A gravação começou depois de entrar no mapa. |
| Relógio ±N ms | < 100 ms | Rede instável. A análise funciona, mas com menos precisão. |
| Ticks do servidor consistentes | ✅ | Algum campo que tratamos como "tempo atual" não é. Me avise. |
| CastHit ligado ao CastSpell | ≥ 80% | A chave de deduplicação dos acertos precisa de ajuste. |
| **CastSpell de OUTROS jogadores com posição da mira** | ≥ 80% | Sem isso não há mapa de miras dos outros (só de quem tem o app). Esta é a pergunta mais importante do teste. |
| Skills usadas que estão no loadout | ≥ 70% | Mapeamento dos slots do loadout errado. |
| Mortes/abates/knockdowns | > 0 se houve mortes | Os layouts desses eventos precisam de calibração. |
| Entre gravações: consolidados | ✅ e vários % vistos por 2+ | Se não consolidou: gravações em instâncias diferentes, ou o id de objeto difere entre gravadores (me avise). |

### Como conferir o relatório

Para cada drop anotado no gabarito:
1. O drop aparece? Classificado como ataque/defesa/contra-ataque/troca certo?
2. Os jogadores apontados como "atrasado", "fora de ordem", "não usou" ou "usou e errou" batem com o que o caller viu?
3. O mapa das miras faz sentido? Quem mirou fora aparece marcado?
4. Na defesa: as reações defensivas da comp aparecem no tempo certo?
5. Jogadores "sem cobertura": nenhum gravador os via. Mais gravadores reduzem isso.
6. Use a busca no topo (atalho `/`) para ver só um jogador em todas as fases; "Só problemas e avisos" esconde quem foi bem. O selo ↻ mostra quem resetou com o Capuz antes do drop.

## 5. O que mandar de volta

- A saída completa do `pnpm ang validate`.
- `out/treino-01.report.json` (e, se possível, os `.pcap`).
- O gabarito anotado e o que ficou estranho no relatório.

Com isso calibramos:
- as janelas de defesa e as regras da comp em `configs/comps/<sua comp>.json`;
- a Runa Guarda e o Paratempo, ainda pendentes;
- os layouts ainda não confirmados.

Depois disso seguimos para o app instalável e o site.

## Problemas comuns

| Sintoma | O que fazer |
|---|---|
| "Nenhum tráfego do Albion encontrado" | Entre no personagem antes de iniciar. Desligue NoPing/WTFast/VPN. Ou rode `python record.py --list` e depois `--iface "Wi-Fi"`. |
| "nenhum pacote do Albion há 30 s" durante a gravação | O jogo fechou ou caiu, ou um túnel (NoPing, WTFast, VPN) foi ligado. |
| Relatório sem drops | Confira se os jogadores aparecem como aliados. Se a guilda não for detectada, preencha `guilds` / `alliances` no arquivo da comp em `configs/comps/`. |
| Funções erradas (ex.: Golem não reconhecido) | Ajuste `match.weapons` / `drop` da função na config da comp. |
