# albion-network-guild

Captura o tráfego de rede do Albion Online durante uma luta e gera um relatório de **execução dos drops** da kite comp:
quem usou a skill de drop, **quando** (em relação à explosão do Prisma), **em que ordem** (Pierce → Clap → Cravada/Archa → Prisma),
**se deu dano**, em quantos inimigos, e quem tomou **reflect de Demon Armor**.

Inspirado no [ao-loot-logger](https://github.com/matheussampaio/ao-loot-logger), com o parser atualizado para o protocolo atual do jogo
(Photon **Protocol18**, portado do [StatisticsAnalysisTool](https://github.com/Triky313/AlbionOnline-StatisticsAnalysis)).

## Como usar

Requisitos: Node 22+, [pnpm](https://pnpm.io) 10, Python 3 e [Npcap](https://npcap.com) (Windows).

```bash
pnpm install
pnpm run game-data                     # baixa códigos de evento, spells e itens (a cada patch: pnpm run game-data -- --force)
pip install -r recorder-py/requirements.txt

pnpm ang demo                          # luta sintética -> out/demo-kite.html (não precisa do jogo nem dos dados)

pnpm run record                        # grava captures/luta-AAAAMMDD-HHMMSS.pcap (Ctrl+C para parar)
pnpm ang analyze captures/luta-....pcap    # -> out/luta-....html + out/luta-....events.jsonl
pnpm ang discover captures/luta-....pcap   # confere/calibra os layouts dos eventos de cast

pnpm test        # vitest
pnpm typecheck   # tsc -b
pnpm lint        # biome
```

> Comece a gravar **antes de entrar no mapa** da luta: é na entrada que o jogo manda quem é quem (nome, guilda, arma).

Também funciona com `.pcapng` gravado no Wireshark.

## Configuração da comp

`configs/comps/kite-sliced.json` define as funções, as armas de cada uma e a ordem esperada (mesma `order` = caem juntas).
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

\* decodificado e calibrado em `packages/albion/src/layouts.ts`; o relatório de drops ainda não usa esses dados (próximo passo).

**Ponto importante:** uma única pessoa gravando vê os eventos de todos os jogadores visíveis na tela dela (aliados e inimigos), então o caller
(ou um "observador") já captura a guilda inteira.

### "Onde dropou"
O servidor envia `CastSpell` com a posição-alvo também para casts de **outras entidades** (confirmado com mobs na captura de teste),
então um único gravador deve bastar. Falta confirmar numa captura com outros jogadores da guilda. Se não vier, o plano B é cada jogador
gravar: o `CastStart` que o próprio cliente envia traz a mira de quem está gravando.

## Estrutura

Monorepo pnpm em TypeScript. Os pacotes não fazem I/O (recebem Buffers/JSON), para rodar igual na CLI, no app desktop e no backend.

```
packages/protocol    @ang/protocol   pcap/pcapng, Photon (comandos, fragmentos), Protocol18, encoder (testes/simulação)
packages/game-data   @ang/game-data  gerador dos dados do jogo (generated/, gitignored) + lookups; fixtures/mini para testes offline
packages/albion      @ang/albion     decodificação tipada dos eventos do Albion + layouts calibrados dos casts
packages/analysis    @ang/analysis   sessão (jogadores, lados, funções) e detecção/avaliação dos drops
apps/cli             @ang/cli        comandos analyze | discover | demo, relatório HTML, luta sintética
recorder-py/                         gravador passivo (scapy + Npcap) -> .pcap
configs/comps/                       configurações de composição
docs/                                catálogo de dados do protocolo
```

## Termos de uso

A ferramenta só **lê** o tráfego (como damage meters e o próprio StatisticsAnalysisTool), não modifica o jogo nem injeta pacotes.
Não implementamos nem recomendamos MITM/descriptografia.
