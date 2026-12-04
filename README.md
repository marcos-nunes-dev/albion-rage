# Albion Rage

Análise de ZvZ do Albion Online a partir do tráfego de rede. Vários jogadores da guild gravam a mesma luta; as gravações são
**consolidadas** pelo relógio do servidor, e o resultado mostra:

- **métricas por jogador:** dano, cura, dano recebido, CC aplicado, pierce, puxões, kills/mortes, poções, cobertura;
- **fases da luta**, classificadas automaticamente: ataque, defesa, contra-ataque e troca;
- **avaliação de cada drop:**
  - ordem das funções (pierce, CC, burst, perma…);
  - timing contra a âncora: o primeiro CC abre o drop (clap); sem CC, a Perma que fecha o drop vira a âncora (kite);
  - ondas (re-drop depois de reset), defesas inimigas queimadas/ativas, e o placar de 5 s (derrubados e abates);
  - quem não usou a skill, quem usou e errou, quem estava fora da tela de todos;
  - **onde cada skill foi mirada** (distância do ponto do drop, direção errada, alvos em comum);
- **avaliação da defesa:** se as reações defensivas (Demon, Judicante, Guardião…) saíram na janela certa e juntas.

Funciona com qualquer composição, sem configurar nada: toda arma do jogo tem uma função de drop (cura e suporte não dropam), pela comp automática [`configs/comps/zvz-generica.json`](configs/comps/zvz-generica.json).

A captura é passiva: só lê o tráfego, como os damage meters. Não altera o jogo, não injeta pacotes e não usa MITM.
O parser do protocolo (Photon **Protocol18**) foi portado do
[StatisticsAnalysisTool](https://github.com/Triky313/AlbionOnline-StatisticsAnalysis). A ideia inicial veio do
[ao-loot-logger](https://github.com/matheussampaio/ao-loot-logger).

**Primeiro teste real:** siga [`docs/teste-real.md`](docs/teste-real.md).
**Para que cada comp funciona e o que o app detecta em cada estilo:** [`docs/analise-por-comp.md`](docs/analise-por-comp.md) · **comps de ZvZ:** [`docs/comps-zvz.md`](docs/comps-zvz.md) · **armas por função:** [`docs/armas-por-funcao.md`](docs/armas-por-funcao.md).

**App de gravação, sessões por link (caller, sub-callers, defesa, senhas), site público de batalhas:** [`docs/app-e-sessoes.md`](docs/app-e-sessoes.md).

## Como usar

Requisitos:
- para analisar: Node 22+ e [pnpm](https://pnpm.io) 10;
- para gravar: Python 3 e [Npcap](https://npcap.com) (Windows).

```bash
pnpm install
pnpm run game-data                       # dados do jogo (após patch: pnpm run game-data -- --force)

pnpm ang demo                            # luta sintética com 2 gravadores -> out/demo.html (offline)

python recorder-py/record.py --name SeuNick                # grava captures/luta-SeuNick-....pcap (Ctrl+C para parar)
pnpm ang validate captures/luta-A.pcap captures/luta-B.pcap  # confere captura e premissas
pnpm ang analyze  captures/luta-A.pcap captures/luta-B.pcap --name treino-01   # -> out/treino-01.html + .report.json
pnpm ang analyze  captures/luta-*.pcap --caller Fulano:E   # calls do caller (skill de drop E)
pnpm ang analyze  "Documentos/Albion Rage/2026-11-27"   # pasta do app (callers vêm do sessao-*.json)

pnpm app                                 # app de gravação (Electron) em desenvolvimento
pnpm --filter @ang/recorder run dist     # instalador Windows (ver docs/app-e-sessoes.md)
pnpm ang segment  captures/luta-A.pcap   # o que o app vai enviar (.ndjson.gz, só eventos de combate)
pnpm ang discover captures/luta-A.pcap   # recalibrar layouts após patch

pnpm test && pnpm typecheck && pnpm lint
```

Também funciona com `.pcapng` do Wireshark e com segmentos `.ndjson.gz`.

## A comp automática

Desde 2026-12-04 ninguém escolhe nem monta comp: toda sessão é lida com [`configs/comps/zvz-generica.json`](configs/comps/zvz-generica.json),
sempre a versão atual (o servidor ignora a cópia que o app manda). As outras comps de [`configs/comps/`](configs/comps) ficam para
as sessões antigas que as usaram e para a CLI (`--comp`). O formato (validado com zod):

- `attack.roles`: funções de ataque, com:
  - `match.weapons`: arma, pelo nome base do item, por exemplo `2H_AXE_AVALON`;
  - `drop`: skill de drop, por slot do loadout (`E`, `armor`, `head`…) ou por prefixo de nome;
  - `order`: ordem esperada.
- `attack.anchorRole` / `anchorMode`: a função âncora e se ela abre (`start`, clap) ou fecha (`end`, kite) o drop; `kiteAnchor`: a função que fecha um drop em que a âncora não acertou ninguém (a Perma).
- `defense.roles`: reações defensivas, com:
  - `match.items`: item que define a função, por exemplo `ARMOR_PLATE_HELL`;
  - `windowMs`: janela relativa ao engage inimigo;
  - `minTogether`: quantos precisam reagir juntos.
- `detection` / `spatial`: limiares de detecção (rajadas, troca, contra-ataque, cobertura) e de mira (distância, ângulo).

As janelas de defesa são um primeiro chute a partir do guia e serão calibradas com o caller após o teste real.

## O que é possível extrair

Ver [`docs/catalogo-de-dados.md`](docs/catalogo-de-dados.md): cada evento, parâmetro, nível de confiança e o que ainda falta validar.

Limitação importante: a posição contínua dos **jogadores** é ofuscada pelo jogo. Ainda assim:
- a mira de cada skill e os puxões vêm com posição;
- quem tem o app manda a própria posição contínua.

## Arquitetura

Monorepo pnpm em TypeScript. Os pacotes não fazem I/O, então rodam iguais na CLI, no app desktop e no backend.

```
packages/protocol    @ang/protocol   pcap/pcapng, Photon (comandos, fragmentos, retransmissões), Protocol18, encoder
packages/game-data   @ang/game-data  gerador dos dados do jogo (spells, itens, CC/pierce/mira por spell, versão) + lookups
packages/albion      @ang/albion     eventos tipados + validação, relógio, privacidade, segmentos (formato de upload)
packages/analysis    @ang/analysis   consolidação multi-gravador, mundo (jogadores/lados/funções/cobertura),
                                     engajamentos e fases, calls do caller,
                                     avaliação de ataque/defesa/mira, métricas, BattleReport
packages/session     @ang/session    sessões de luta ao vivo (presença): regras, painel de gravadores, transportes
apps/cli             @ang/cli        analyze | validate | segment | discover | demo, relatório HTML, luta sintética
apps/recorder        @ang/recorder   app desktop (Electron): captura, login, sessão por link, papéis, envio, atualização
apps/worker          @ang/worker     analisador no servidor: gravações de cada sessão -> relatório
apps/web             @ang/web        site público (Next.js): batalhas recentes, relatórios por sessão, convites, download
packages/server      @ang/server     acesso tipado ao servidor (personagem/guilda, sessões, envios, versões)
packages/report      @ang/report     relatório HTML (CLI e site)
packages/brand       @ang/brand      marca Albion Rage: cores (paleta estilo Blitz), fontes, logo, animações
configs/comps                        comps prontas (kite, clap, brawl, small, genérica) · configs/catalog: armas por função
supabase/                            servidor: migrations (tabelas, RLS, canais privados, storage) e config local
recorder-py/                         ajudante de captura (scapy + Npcap): CLI e, empacotado, ang-capture.exe do app
configs/comps/                       configurações de composição
docs/                                catálogo de dados e roteiro do teste real
```

Fluxo:

```
captura -> Photon -> eventos do Albion (validados) -> segmentos por mapa -> consolidação de N gravadores -> mundo
        -> engajamentos/rajadas -> fases (ataque/defesa/contra-ataque/troca) -> avaliação + métricas -> BattleReport (JSON)
```

## Próximas fases

1. **Teste real** com 2–3 gravadores ([roteiro](docs/teste-real.md)) e calibração.
2. **Nuvem:** subir o servidor no Supabase, o site na Vercel e o analisador ([passo a passo](docs/app-e-sessoes.md#ir-para-a-nuvem-quando-os-testes-com-jogos-reais-acabarem)).

Feito, rodando no Supabase local: app instalável com login Discord, sessão aberta pelo caller e compartilhada por link, papéis
(sub-callers, callers de defesa), senhas opcionais, envio automático e atualização; um
servidor para todas as guildas; analisador no servidor; site público com as batalhas recentes, um relatório por sessão e download.
Detalhes e como rodar: [`docs/app-e-sessoes.md`](docs/app-e-sessoes.md).

## Termos de uso

A ferramenta só **lê** o tráfego. Não modifica o jogo nem injeta pacotes. Não implementamos nem recomendamos MITM/descriptografia.

## Contribuindo

O código é aberto: veja, estude, abra issues e pull requests ([`CONTRIBUTING.md`](CONTRIBUTING.md)). O mantenedor revisa cada PR e é o único que faz merge e publica (site, analisador, app).

## Segurança

Encontrou uma falha? Não abra issue pública: fale em privado (veja [`SECURITY.md`](SECURITY.md)).

## Licença

[GPL-3.0](LICENSE).
