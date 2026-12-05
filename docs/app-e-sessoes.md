# App, servidor e site

Como o sistema funciona de ponta a ponta, para qualquer guilda e qualquer composição, e como rodar tudo localmente.

## Fluxo do jogador

1. **Instala o app:** baixa o instalador no site (`/baixar`). O único pré-requisito é o **Npcap** (npcap.com), que não pode vir embutido por licença; sem ele o app avisa "Captura parada".
2. **Entra com o Discord** uma única vez: o navegador abre, volta para o app e a conta fica salva.
3. **Abre o jogo.** O app lê do tráfego o personagem, a guilda e a aliança, e **grava o tempo todo** (desde a 0.9.0 não existe sessão ao vivo: ninguém abre, entra, põe senha ou marca papéis).
4. **Uma tela só:** no topo, quem está sendo gravado, o mapa e se o jogo está chegando; embaixo, **Lutas gravadas** dos últimos 7 dias neste PC (4+ jogadores de cada lado e 2+ mortes), que se atualiza sozinha quando uma luta acaba.
5. **Envia a luta** com um clique: marca quem chamou os drops (só uma dica para a análise, nunca aparece no relatório) e a skill do call. O app abre no servidor uma sessão para a janela daquela luta (`open_past_session`) e sobe só os trechos dela; a linha mostra **Enviando…**, **Enviada** (com **Ver relatório**) ou **Recusada** (**Enviar de novo**).
   - Fechar a janela não para a gravação: o app continua na bandeja.
   - A fila de envio fica no disco: um envio que falhou por falta de internet é refeito depois.
6. **Configs** (engrenagem acima do Diagnóstico): pasta das gravações, por quanto tempo guardar, limpar tudo.
7. **Atualizações:** ao abrir o app e a cada 30 min, ele consulta a versão publicada.
   - **Versão nova opcional:** aparece um aviso com "Atualizar agora". O app baixa, salva e envia o que estava subindo, e instala.
   - **Versão obrigatória** (o jogo mudou o protocolo): tela de bloqueio. O envio para até atualizar; a captura bruta continua sendo salva.

**Comp:** não existe escolha. Toda luta é lida com a comp automática (`configs/comps/zvz-generica.json`, a versão atual do servidor): toda arma tem uma função de drop, menos cura e suporte.

**Relatório:** o analisador do servidor gera o relatório de cada envio **só com as gravações daquela luta**; a página de cada batalha junta os envios de todo mundo que gravou a mesma luta.

As sessões ao vivo (link `/s/CÓDIGO`, papéis, senhas, presença) existiram até a 0.8.x: o servidor ainda aceita esses apps, e o link antigo leva para `/baixar`.

## Site (público, sem login)

| Página | O que tem |
|---|---|
| `/` | Batalhas recentes, com busca por guilda, aliança ou jogador |
| `/batalhas/<id>` | Guildas da batalha e **um relatório só**: os envios de todo mundo que mandou a luta, analisados juntos, com os callers marcados |
| `/sessoes/<id>` | O "Ver relatório" do app: leva à batalha da luta enviada; enquanto o servidor analisa, mostra "Analisando" e se atualiza. Com `?gerenciar=1`: o relatório só deste envio (e, nos envios antigos com senha, o formulário da senha) |
| `/s/<código>` | Convite das sessões ao vivo (até a 0.8.x): leva para `/baixar` |
| `/baixar` | Versão atual, novidades, instalador e o passo a passo do Npcap |

- Só aparecem **batalhas reais**: 4+ jogadores lutando de cada lado (gank, mist e PvE ficam de fora), 2+ mortes, e conferidas no **killboard oficial** do Albion. Como o killboard leva horas para mostrar uma luta, a batalha entra na lista na hora com o selo **"não confirmada"**; o servidor confere de tempos em tempos por ~24 h (as mortes gravadas, ou as batalhas oficiais das guildas na mesma hora com os mesmos jogadores). Confirmada com fama oficial de 300k+, ganha o selo; pequena demais ou nunca confirmada, sai da lista (o link continua abrindo).
- A mesma luta enviada por várias pessoas (aliados, ou os dois lados) é **uma batalha**: mesmo servidor, mesmo mapa e horários sobrepostos (±2 min).
- **Relatório da batalha:** uma batalha é uma só, não importa quantos enviaram. O servidor junta as gravações de todos os envios da luta (cada gravador conta uma vez por trecho de tempo) e os callers marcados do mesmo lado. O ponto de vista é o do lado com mais envios; se o inimigo também enviou, as gravações dele aumentam a cobertura e o caller dele marca os engages que tivemos de defender.
- **Uma luta enviada fica no site para sempre:** não existe excluir.
- **Envios antigos com senha** (apps até a 0.8.x): ficam fora do relatório público da batalha. Têm o próprio relatório, aberto com a senha; ela fica num cookie só daquele navegador.

## Servidor (Supabase, um para todas as guildas)

O app e o site trazem o endereço e a **chave pública**. Quem protege os dados é o servidor: políticas de acesso (RLS), funções com senha, canais privados e o storage.

| Tabela | Para que serve |
|---|---|
| `profiles` | conta do Discord (nome, avatar) |
| `sessions` | um envio (a janela de uma luta, `past`): comp, quem chamou; nas sessões ao vivo antigas também sub-callers, callers de defesa, senha?, excluída? |
| `session_codes`, `session_members`, `session_presence` | só das sessões ao vivo (até a 0.8.x): código do convite, quem entrou, presença |
| `session_secrets` | hashes (bcrypt) das senhas das sessões antigas; nunca legíveis pelo app nem pelo site |
| `recordings` + bucket `recordings` | segmentos enviados, em `<sessão>/<usuário>/<arquivo>` |
| `reports` | relatório gerado pelo analisador (público se a sessão não tem senha) |
| `battles`, `battle_sessions` | batalhas públicas e as sessões de cada uma |
| `app_versions` + bucket público `releases` | versão publicada, mínima obrigatória, instalador e `latest.yml` |

- **Envio de uma luta:** `open_past_session` abre a sessão da janela da luta (máx. 6 h, até 7 dias atrás, nunca no futuro), `update_session_roles` marca quem chamou e o app sobe os trechos daquela janela.
- **Segurança:**
  - só quem enviou sobe gravações para o envio, e só na própria pasta; o horário de envio é do servidor (trigger);
  - a comp e os callers de um envio não são públicos; o público vê só o resumo;
  - o relatório no site roda num iframe isolado com CSP.
- **Sessões ao vivo (até a 0.8.x):** as funções de entrar, papéis, presença (canal privado `ang:session:<id>`) e senhas continuam no servidor para os apps antigos; 8 senhas erradas travam a sessão por 10 min.
- **O que sobe:** só a janela da luta enviada; a gravação completa fica no PC. Um trecho que não mudou não é reenviado.
- **Reanálise:** quando a análise muda, `ANALYSIS_VERSION` (`packages/analysis/src/report.ts`) é incrementada e o servidor refaz todos os relatórios.
- **Analisador** (`apps/worker`): roda ao lado do servidor com a chave `service_role` (nunca nos PCs dos jogadores). A cada 15 s ele refaz os relatórios desatualizados, liga as lutas às batalhas públicas e atualiza as batalhas que tiveram sessões excluídas (só as sessões antigas podiam ser excluídas).
- **Migrations:** ficam em `supabase/migrations/`. As tabelas de guilda do primeiro desenho (`guilds`, `guild_members`, `characters`) não são mais usadas.

## Rodar tudo localmente

Pré-requisitos: Docker Desktop aberto, Node 22+ e pnpm.

```bash
pnpm install
pnpm exec supabase start            # servidor local (API 54321, Studio 54323); aplica as migrations
pnpm exec supabase status           # mostra as chaves locais (anon e service_role)

# analisador do servidor
ANG_SUPABASE_URL=http://127.0.0.1:54321 ANG_SUPABASE_SERVICE_KEY=<service_role> pnpm worker

# site em http://127.0.0.1:3100 (apps/web/.env.local: ver .env.local.example)
pnpm web

# app em desenvolvimento ligado ao servidor local
ANG_SUPABASE_URL=http://127.0.0.1:54321 ANG_SUPABASE_ANON_KEY=<anon> pnpm app
```

O login com Discord usa o app do Discord do projeto. O segredo fica em `supabase/.env`, fora do git, e esse app precisa ter estes redirects cadastrados (Discord Developer Portal → OAuth2 → Redirects):

- `http://127.0.0.1:54321/auth/v1/callback` (servidor local);
- `https://<projeto>.supabase.co/auth/v1/callback` (servidor na nuvem, quando existir).

### Testes sem o jogo e sem o Discord (só em desenvolvimento)

- `ANG_CAPTURE_CMD="node scripts/replay.mjs ../../captures/demo-caller.pcap"`: o app reproduz uma captura em vez de capturar a rede (os horários dos pacotes são trazidos para agora + 15 s, como numa captura ao vivo).
- `ANG_PROFILE=<nome>` + `ANG_RECORDINGS_DIR=<pasta>`: vários apps lado a lado, um por jogador de teste.
- `ANG_DEV_LOGIN=email:senha`: entra com uma conta de teste local.
- `ANG_SMOKE_MS=<ms>`: imprime o estado e fecha.
- Nenhum desses atalhos existe no instalador.

## Publicar uma versão do app

```bash
powershell recorder-py/build-helper.ps1            # ajudante de captura (ang-capture.exe), uma vez por mudança no record.py
# suba o "version" de apps/recorder/package.json
ANG_SUPABASE_URL=<url> ANG_SUPABASE_ANON_KEY=<anon> pnpm --filter @ang/recorder run dist
ANG_SUPABASE_URL=<url> ANG_SUPABASE_SERVICE_KEY=<service_role> pnpm --filter @ang/recorder run publish-release -- --notes "o que mudou" [--required]
```

Os apps abertos mostram o aviso em até 30 min, ou na próxima vez que abrirem. Use `--required` quando um patch do jogo mudar o protocolo.

## Na nuvem

- **Servidor:** projeto Supabase (migrations aplicadas pelo MCP/CLI, `supabase/migrations/`), login Discord em Auth → Providers e `http://127.0.0.1:*/**` em Auth → URL Configuration (o login do app usa uma porta livre escolhida na hora).
- **Site e analisador:** serviços `web` e `worker` no Railway (`railway up --service <web|worker> --detach`); o site com `NEXT_PUBLIC_SUPABASE_URL`/`ANON_KEY`, o analisador com `ANG_SUPABASE_URL`/`ANG_SUPABASE_SERVICE_KEY`.
- **Instalador:** gerado com a URL e a chave pública do projeto e o endereço do site (`ANG_SITE_URL`, usado no "Ver relatório"), e publicado nos releases do GitHub (ver acima).
