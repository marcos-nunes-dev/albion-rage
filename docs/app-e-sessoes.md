# App, servidor e site

Como o sistema funciona de ponta a ponta, para qualquer guilda e qualquer composição, e como rodar tudo localmente.

## Fluxo do jogador

1. **Instala o app:** baixa o instalador no site (`/baixar`). O único pré-requisito é o **Npcap** (npcap.com), que não pode vir embutido por licença; sem ele o app avisa "Captura parada".
2. **Entra com o Discord** uma única vez: o navegador abre, volta para o app e a conta fica salva.
3. **Abre o jogo.** O app lê do tráfego o personagem, a guilda e a aliança.
4. **Entra numa sessão** pelo link do caller (`/s/CÓDIGO` no site → "Abrir no Albion Rage") ou colando o código no app. Se a sessão tiver senha, o app pede.
5. **Fechar a janela não para a gravação:** o app continua na bandeja.
   - A captura bruta é gravada o tempo todo no PC.
   - Dentro de uma sessão, no fim de cada luta (45 s sem dano entre jogadores) e a cada 5 min em lutas longas, os segmentos **sobem sozinhos**.
   - A fila fica no disco, então um envio que falhar por falta de internet é refeito depois.
6. **Atualizações:** ao abrir o app e a cada 30 min, ele consulta a versão publicada.
   - **Versão nova opcional:** aparece um aviso com "Atualizar agora". O app baixa, salva e envia tudo, e instala.
   - **Versão obrigatória** (o jogo mudou o protocolo): tela de bloqueio. O envio para até atualizar; a captura bruta continua sendo salva.

## Fluxo do caller

1. **Abre a sessão** no app. Quem abre vira o **caller** e escolhe:
   - **Comp:** uma das comps do app ou uma criada por ele (abaixo). As funções, a ordem e a âncora vêm da comp.
   - **Sinal de drop:**
     - **Skill:** um slot do jogo (Q, W, E, armadura, capacete ou botas), visto no tráfego.
     - **Tecla:** escuta global e passiva de uma única tecla; funciona mesmo silenciado.
     - Os dois são **forte indício, nunca verdade**: uma call perto de uma rajada vira drop "confirmado por call"; uma call sem drop vira "conferir"; um drop sem call continua valendo como "automático".
   - **Senhas (opcionais):**
     - **senha da sessão:** pedida para entrar na sessão e para ver o relatório no site;
     - **senha do caller:** também abre o relatório e permite **excluir** a sessão no site.
2. **Compartilha o link** (ou o código `XXXX-XXX`) no Discord. O código pode ser renovado; o antigo deixa de funcionar.
3. **Painel da sessão** (só o caller):
   - quem está gravando, com problemas primeiro (caiu, sem tráfego/ExitLag, sem Npcap, desatualizado, fora do jogo, outro mapa);
   - quem está na luta sem o app, com convite pronto;
   - **papéis**: passar o papel de caller, marcar **sub-callers** (o sinal de drop deles também conta) e **callers de defesa** (a skill ou tecla de um jogador experiente, como a Demon Armor, marca as defesas);
   - remover alguém da sessão; fechar ou excluir a sessão.
   - Se o caller some por 60 s, o próximo sub-caller assume.
4. **Comps:** o caller cria e edita comps no app (funções, armas e itens, ordem, âncora, janelas de defesa). Cada comp é um arquivo JSON no PC dele; **exportar/importar** serve para mandar a comp para outros callers.
5. **Relatório:** o analisador do servidor gera o relatório **só com as gravações daquela sessão**, com a comp e as calls dela. Sessões diferentes, de guildas diferentes ao mesmo tempo, nunca se misturam.

## Site (público, sem login)

| Página | O que tem |
|---|---|
| `/` | Batalhas recentes, com busca por guilda, aliança ou jogador |
| `/batalhas/<id>` | Guildas da batalha e **um relatório só**: as gravações de todas as sessões abertas da luta, analisadas juntas, com as calls de todos os callers |
| `/sessoes/<id>` | Leva à batalha da sessão. Com `?gerenciar=1` (ou sem batalha listada): o relatório só desta sessão, a senha e o "Excluir" |
| `/s/<código>` | Convite: abre o app na sessão |
| `/baixar` | Versão atual, novidades, instalador e o passo a passo do Npcap |

- Só aparecem **batalhas reais**: 4+ jogadores lutando de cada lado (gank, mist e PvE ficam de fora), 2+ mortes, e conferidas no **killboard oficial** do Albion. Como o killboard leva horas para mostrar uma luta, a batalha entra na lista na hora com o selo **"não confirmada"**; o servidor confere de tempos em tempos por ~24 h (as mortes gravadas, ou as batalhas oficiais das guildas na mesma hora com os mesmos jogadores). Confirmada com fama oficial de 300k+, ganha o selo; pequena demais ou nunca confirmada, sai da lista (o link continua abrindo).
- A mesma luta gravada por várias sessões (aliados, ou os dois lados) é **uma batalha**: mesmo servidor, mesmo mapa e horários sobrepostos (±2 min).
- **Relatório da batalha:** uma batalha é uma só, não importa quantos callers. O servidor junta as gravações de todas as sessões abertas da luta (cada gravador conta uma vez por trecho de tempo) e as calls de todos os callers do mesmo lado. O ponto de vista é o do lado com mais sessões; se o inimigo também gravou, as gravações dele aumentam a cobertura e as calls do caller dele marcam os engages que tivemos de defender.
- **Sessão com senha:** fica fora do relatório público da batalha (os dados são dela). Tem o próprio relatório, aberto com a senha na lista "Quem gravou esta batalha"; a senha fica num cookie só daquele navegador.
- **Excluir** (senha do caller): a sessão some para todos (soft delete). Os dados ficam guardados para análises futuras.

## Servidor (Supabase, um para todas as guildas)

O app e o site trazem o endereço e a **chave pública**. Quem protege os dados é o servidor: políticas de acesso (RLS), funções com senha, canais privados e o storage.

| Tabela | Para que serve |
|---|---|
| `profiles` | conta do Discord (nome, avatar) |
| `sessions` | sessão: comp (com a configuração), caller, sub-callers, callers de defesa, senha?, excluída? |
| `session_codes`, `session_members` | código do convite e quem entrou (e quem foi removido) |
| `session_secrets` | hashes (bcrypt) das senhas; nunca legíveis pelo app nem pelo site |
| `recordings` + bucket `recordings` | segmentos enviados, em `<sessão>/<usuário>/<arquivo>` |
| `reports` | relatório gerado pelo analisador (público se a sessão não tem senha) |
| `battles`, `battle_sessions` | batalhas públicas e as sessões de cada uma |
| `app_versions` + bucket público `releases` | versão publicada, mínima obrigatória, instalador e `latest.yml` |

- **Tempo real:** o canal `ang:session:<id>` é **privado**; só entra quem é membro da sessão.
- **Segurança:**
  - o caller é uma **conta** (`caller_user_id`), não um nome de personagem; um personagem entra numa sessão uma única vez;
  - a comp e os sinais (teclas, slots) de uma sessão só são lidos pelos membros (`session_info()`); o público vê só o resumo;
  - 8 senhas erradas travam a sessão por 10 min; senhas têm no máximo 72 caracteres;
  - o horário de envio é do servidor (trigger), e o relatório no site roda num iframe isolado com CSP.
- **O que sobe:** só o trecho da gravação feito **enquanto** o jogador estava na sessão; a gravação completa fica no PC. Um trecho que não mudou não é reenviado.
- **Reanálise:** quando a análise muda, `ANALYSIS_VERSION` (`packages/analysis/src/report.ts`) é incrementada e o servidor refaz todos os relatórios.
- **Analisador** (`apps/worker`): roda ao lado do servidor com a chave `service_role` (nunca nos PCs dos jogadores). A cada 15 s ele refaz os relatórios desatualizados, liga as lutas às batalhas públicas e atualiza as batalhas que tiveram sessões excluídas.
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
- `ANG_DEV_OPEN_SESSION=<arquivo>`: abre a sessão sozinho e grava o código no arquivo; `ANG_DEV_JOIN=<arquivo>`: espera o arquivo e entra com o código.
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

## Ir para a nuvem (quando os testes com jogos reais acabarem)

1. Criar o projeto Supabase e aplicar as migrations: `supabase link` + `supabase db push`.
2. No painel do Supabase:
   - Auth → Providers → **Discord** (Client ID e Secret);
   - Auth → URL Configuration: a URL do site e `http://127.0.0.1:*/**` (o login do app usa uma porta livre escolhida na hora).
3. Discord Developer Portal: cadastrar `https://<projeto>.supabase.co/auth/v1/callback`.
4. Hospedar:
   - o site (Vercel), com `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY`;
   - o analisador, em qualquer serviço Node sempre ligado, com `ANG_SUPABASE_URL` e `ANG_SUPABASE_SERVICE_KEY`.
5. Gerar e publicar o instalador com a URL e a chave do projeto na nuvem, e o endereço do site (`ANG_SITE_URL`, usado nos links de convite).
6. Opcional: um certificado de assinatura de código, para o Windows não mostrar "editor desconhecido".
