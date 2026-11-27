# App, servidor e site

Como o sistema funciona de ponta a ponta, para qualquer guilda e qualquer composição, e como rodar tudo localmente.

## Fluxo do jogador

1. **Instala o app:** baixa o instalador no site (`/baixar`). O único pré-requisito é o **Npcap** (npcap.com), que não pode vir embutido por licença; sem ele o app avisa "Captura parada".
2. **Entra com o Discord** uma única vez: o navegador abre, volta para o app e a conta fica salva.
3. **Abre o jogo.** O app lê do tráfego o personagem, a guilda e a aliança e vincula o personagem à conta.
   - O primeiro jogador de uma guilda vira **admin** dela.
   - Um personagem pertence a uma única conta.
4. **Fechar a janela não para a gravação:** o app continua na bandeja.
   - A captura bruta é gravada o tempo todo no PC.
   - No fim de cada luta (45 s sem dano entre jogadores) e a cada 5 min em lutas longas, os segmentos **sobem sozinhos**.
   - A fila fica no disco, então um envio que falhar por falta de internet é refeito depois.
5. **Atualizações:** ao abrir o app e a cada 30 min, ele consulta a versão publicada.
   - **Versão nova opcional:** aparece um aviso com "Atualizar agora". O app baixa, salva e envia tudo, e instala.
   - **Versão obrigatória** (o jogo mudou o protocolo): tela de bloqueio. As sessões e o envio param até atualizar; a captura bruta continua sendo salva.

## Fluxo do caller

1. **Abre a sessão** no app e escolhe:
   - **Para quem:** a guilda ou a aliança.
   - **Comp:** qualquer uma das que existem em `configs/comps/`. O app serve para qualquer composição: as funções, a ordem e a âncora vêm do arquivo da comp.
   - **Sinal de drop:**
     - **Skill:** um slot do jogo (Q, W, E, armadura, capacete ou botas), visto no tráfego.
     - **Tecla:** escuta global e passiva de uma única tecla; funciona mesmo silenciado.
     - Os dois são **forte indício, nunca verdade**:
       - uma call perto de uma rajada vira drop "confirmado por call";
       - uma call sem drop vira "conferir";
       - um drop sem call continua valendo como "automático".
2. **A guilda entra sozinha.**
   - Os membros da guilda entram automaticamente.
   - Numa sessão de aliança, jogadores de outras guildas confirmam antes.
   - Se alguém já tiver aberto uma sessão naquele escopo, quem tenta abrir outra entra como **sub-caller**.
3. **Painel de gravadores** (só para os callers):
   - **Quem está gravando**, com problemas primeiro:
     - caiu;
     - sem tráfego (ExitLag/VPN);
     - sem Npcap;
     - desatualizado;
     - fora do jogo;
     - outro mapa.
   - **Na luta sem o app**, com convite pronto para colar no Discord.
   - **Sugestões**, como "menos de 3 gravadores".
4. **Relatório:**
   - O analisador do servidor junta as gravações de todos da sessão e gera o relatório.
   - Gravações enviadas antes de o jogador entrar na sessão são anexadas a ela pelo horário.
   - O relatório aparece no site, em `/painel` → sessão.

## Site

| Página | O que tem |
|---|---|
| `/` | Apresentação e "Entrar com Discord" |
| `/painel` | Sessões recentes da guilda (gravadores e estado do relatório) e as guildas do jogador |
| `/sessoes/<id>` | O relatório da sessão (o mesmo HTML da CLI) |
| `/guildas/<slug>` | Membros com o nome no Discord e os personagens. O admin promove oficiais e bloqueia; o oficial bloqueia membros |
| `/baixar` | Versão atual, novidades, instalador e o passo a passo do Npcap |

## Servidor (Supabase, um para todas as guildas)

O app e o site trazem o endereço e a **chave pública**. Quem isola as guildas é o servidor: as políticas de acesso (RLS), os canais privados e o storage. O app não decide nada disso.

| Tabela | Para que serve |
|---|---|
| `profiles` | conta do Discord (nome, avatar) |
| `guilds`, `guild_members` | guildas, papel (`admin`/`officer`/`member`) e bloqueio |
| `characters` | personagem → conta (um dono por personagem) |
| `sessions` | histórico das sessões (a sessão ao vivo roda na presença em tempo real) |
| `recordings` + bucket `recordings` | segmentos enviados, em `<guilda>/<usuário>/<arquivo>` |
| `reports` | relatório gerado pelo analisador |
| `app_versions` + bucket público `releases` | versão publicada, mínima obrigatória, instalador e `latest.yml` |

- **Tempo real:** os canais `ang:guild:<slug>` e `ang:alliance:<slug>` são **privados**; só entra quem é membro ativo daquela guilda ou aliança.
- **Analisador** (`apps/worker`): roda ao lado do servidor com a chave `service_role` (nunca nos PCs dos jogadores). A cada 15 s ele:
  1. anexa as gravações que chegaram sem sessão;
  2. refaz os relatórios desatualizados.
- **Migrations:** ficam em `supabase/migrations/`.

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

O login com Discord usa o app do Discord da guilda. O segredo fica em `supabase/.env`, fora do git, e esse app precisa ter estes redirects cadastrados (Discord Developer Portal → OAuth2 → Redirects):

- `http://127.0.0.1:54321/auth/v1/callback` (servidor local);
- `https://<projeto>.supabase.co/auth/v1/callback` (servidor na nuvem, quando existir).

### Testes sem o jogo e sem o Discord (só em desenvolvimento)

- `ANG_CAPTURE_CMD="node scripts/replay.mjs ../../captures/demo-caller.pcap"`: o app reproduz uma captura em vez de capturar a rede.
- `ANG_PROFILE=<nome>` + `ANG_RECORDINGS_DIR=<pasta>`: vários apps lado a lado, um por jogador de teste.
- `ANG_DEV_LOGIN=email:senha`: entra com uma conta de teste local.
- `ANG_DEV_OPEN_SESSION=1`: abre a sessão sozinho.
- `ANG_SMOKE_MS=<ms>`: imprime o estado e fecha.
- Site: `ANG_DEV_LOGIN=1 pnpm web` e depois `/dev/entrar?email=<conta de teste>`.
- Nenhum desses atalhos existe no instalador nem no site em produção.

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
5. Gerar e publicar o instalador com a URL e a chave do projeto na nuvem.
6. Opcional: um certificado de assinatura de código, para o Windows não mostrar "editor desconhecido".
