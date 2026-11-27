# albion-network-guild (POC)

Captura o tráfego de rede do Albion Online durante uma luta e gera um relatório de **execução dos drops** da kite comp:
quem usou a skill de drop, **quando** (em relação à explosão do Prisma), **em que ordem** (Pierce → Clap → Cravada/Archa → Prisma),
**se deu dano**, em quantos inimigos, e quem tomou **reflect de Demon Armor**.

Inspirado no [ao-loot-logger](https://github.com/matheussampaio/ao-loot-logger), com o parser atualizado para o protocolo atual do jogo
(Photon **Protocol18**, portado do [StatisticsAnalysisTool](https://github.com/Triky313/AlbionOnline-StatisticsAnalysis)).

## Como usar

Requisitos: Node 20+, Python 3 e [Npcap](https://npcap.com) (Windows).

```bash
npm run setup                          # baixa códigos de evento, spells e itens (rodar de novo a cada patch: -- --force)
pip install -r recorder/requirements.txt

npm run demo                           # luta sintética -> out/demo-kite.html (não precisa do jogo)

npm run record                         # grava captures/luta-AAAAMMDD-HHMMSS.pcap (Ctrl+C para parar)
npm run analyze -- captures/luta-....pcap   # -> out/luta-....html + out/luta-....events.jsonl
npm run discover -- captures/luta-....pcap  # calibra os eventos de cast (ver abaixo)
npm test
```

> Comece a gravar **antes de entrar no mapa** da luta: é na entrada que o jogo manda quem é quem (nome, guilda, arma).

Também funciona com `.pcapng` gravado no Wireshark.

## Configuração da comp

`config/kite-comp.json` define as funções, as armas de cada uma e a ordem esperada (mesma `order` = caem juntas).
A skill de drop de cada arma é a **E** lida do `items.xml` (ex.: Prisma Geleterno → `FROST_ULTIMATE`); dá para sobrescrever com
`dropSpells`. `guilds`/`alliances` vazios = usa a guilda/aliança de quem gravou.

Regras aplicadas em cada drop (guia SLICED):
- **Âncora** = primeiro dano do Prisma (explosão). Todo o resto deve cair **≥ 500 ms antes** → senão "Atrasado".
- Ninguém deve cair antes da mediana do grupo anterior (ex.: Cravada antes do Clap) → "Fora de ordem".
- Jogador da comp que estava na luta (ativo ±20 s) mas não deu dano com a skill de drop → "Não dropou".

## O que a POC prova, e o que ainda falta

| Informação | Status | Como |
|---|---|---|
| Quem é quem (nome, guilda, aliança, arma) | ✅ confiável | `NewCharacter` (equipamento → item → função) |
| Quem deu dano, com qual skill, em quem, quando | ✅ confiável | `HealthUpdate(s)`: causador, alvo, spell, valor — mesmo layout que o damage meter do StatisticsAnalysis usa |
| Ordem e timing de cada jogador no drop | ✅ | derivado do primeiro hit de cada um |
| Quantos inimigos cada skill acertou / dano total | ✅ | alvos distintos por skill |
| Reflect de Demon Armor tomado | ✅ | `EffectOrigin = Reflected` |
| Skill usada que **errou** (não deu dano) | ✅ dado confirmado* | `CastSpell` (caster, spell, alvo) — calibrado numa captura real |
| **Onde** a skill foi jogada (ponto do drop) | ✅ dado confirmado* | `CastSpell` p2 = posição-alvo no mundo (bate com a mira enviada pelo cliente) |
| Quem/qual skill **atingiu** cada alvo, mesmo sem dano (puxão, stun, knockback) | ✅ dado confirmado* | `CastHit` / `CastHits` |
| Momento em que o Prisma **aparece** / poção, comida, buffs | ✅ dado confirmado* | `CastSpell` do perma; `ActiveSpellEffectsUpdate` (ex.: `POTION_MAXHP_P1`, `FOOD_BUFF_CASTSPEED_CDR_P1`) |
| Posição dos **jogadores** | 🟡 indireta | `Move` é ofuscado, mas cada `CastSpell` traz a posição do alvo/caster no momento do cast |

\* decodificado e calibrado em `config/protocol-layouts.json`; o relatório de drops ainda não usa esses dados (próximo passo).

**Ponto importante:** uma única pessoa gravando vê os eventos de todos os jogadores visíveis na tela dela (aliados e inimigos), então o caller
(ou um "observador") já captura a guilda inteira.

### "Onde dropou"
O servidor envia `CastSpell` com a posição-alvo também para casts de **outras entidades** (confirmado com mobs na captura de teste),
então um único gravador deve bastar. Falta confirmar numa captura com outros jogadores da guilda. Se não vier, o plano B é cada jogador
gravar: o `CastStart` que o próprio cliente envia traz a mira de quem está gravando.

## Estrutura

```
recorder/record.py          captura passiva (scapy + Npcap) -> .pcap
src/capture/pcap-reader.js  pcap/pcapng, Ethernet/raw/loopback, remontagem de fragmentos IPv4
src/photon/                 camada Photon (comandos, fragmentos) + deserializador Protocol18
src/albion/                 códigos de evento, spells/itens, decodificação dos eventos
src/analysis/               sessão (jogadores, lados, funções) e detecção/avaliação dos drops
src/report/html.js          relatório HTML (timeline por drop + resumo por jogador)
src/sim/                    encoder Protocol18 + luta sintética (demo e testes)
scripts/update-game-data.js baixa/gera data/*.json
```

## Termos de uso

A ferramenta só **lê** o tráfego (como damage meters e o próprio StatisticsAnalysisTool), não modifica o jogo nem injeta pacotes.
Não implementamos nem recomendamos MITM/descriptografia.
