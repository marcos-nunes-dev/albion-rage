# App de gravação e sessões de luta

Este documento descreve o app instalável, as sessões de luta abertas pelo caller e o servidor único que atende todas as guildas.

## Fluxo

### 1. Instalação (cada jogador, uma vez)

- O jogador baixa o `Albion Recorder Setup.exe` e instala. Não precisa de Python nem de nenhuma configuração.
- O único pré-requisito é o **Npcap** (npcap.com). Ele não pode vir embutido no instalador por causa da licença. Se faltar, o app avisa: "Captura parada: instale o Npcap".
- Login com **Discord**: _pendente, depende do servidor (ver "O que falta")._

### 2. Uso diário

- O jogador abre o app e entra no jogo. O app lê do próprio tráfego o personagem, a guilda, a aliança e o mapa. Ninguém digita nada.
- Fechar a janela não para a gravação: o app continua na bandeja, perto do relógio.
- A captura bruta é gravada continuamente em `Documentos\Albion Recorder\<data>\captura-*.pcap`. Ao sair, ou em "Salvar agora", o app grava também os segmentos (`*.ndjson.gz`) e o `sessao-<id>.json`.

### 3. O caller abre a sessão

O caller preenche um formulário com três campos:

1. **Para quem:**
   - **guilda** (detectada);
   - **aliança** (visão mais ampla).
2. **Comp:** Kite SLICED ou outra.
3. **Sinal de drop:**
   - **skill:** um slot (Q/W/E/armadura/capacete/botas), que funciona com qualquer arma. O app vê o cast no tráfego.
   - **tecla:** escuta global e passiva, só da tecla escolhida. Funciona mesmo com o caller silenciado, porque nada vai ao jogo.
   - Os dois são **forte indício, nunca verdade absoluta**. Na análise:
     - uma call casada com uma rajada vira "drop confirmado por call";
     - uma call sem rajada vira "conferir" (finta, cancelamento ou guild fora de vista);
     - uma rajada sem call continua valendo como "automático".

Se já existe sessão aberta para aquela guilda ou aliança, quem tenta abrir entra como **sub-caller** da sessão existente: só existe uma sessão por guilda ou aliança.

### 4. Os demais jogadores

- **Membros da guilda** entram na sessão sozinhos, basta estar com o app aberto.
- **Outras guildas da aliança** (em sessão de aliança) recebem um convite e confirmam antes, porque o que gravam vai para o relatório de outra guilda.

### 5. Painel do caller

O painel mostra:

- **Gravadores, com problemas primeiro:**
  - caiu (sem sinal há 30 s);
  - sem tráfego do jogo (ExitLag/VPN);
  - captura parada (Npcap);
  - app desatualizado;
  - fora do jogo;
  - em outro mapa;
  - gravando.

  Cada linha diz o que pedir ao jogador.
- **Contadores:** gravando na luta, com problema, na luta sem o app.
- **Sugestões:** menos de 3 gravadores, nenhum caller gravando, quantos estão sem o app.
- **Na luta sem o app:** membros que algum gravador vê na tela e que não estão com o app. O botão **Copiar convite** gera a mensagem pronta para o Discord.
- **Busca**, para sessões grandes, e indicação de **"Call registrada"** quando o sinal de drop dispara.

### 6. Fim e relatório

- A sessão fecha quando o caller encerra, ou sozinha após 30 min sem combate.
- **Hoje:** os arquivos ficam na pasta do app e alguém roda `pnpm ang analyze "<pasta do app>"`. O `sessao-*.json` traz os callers e o sinal de drop.
- **Com o servidor:** envio automático, análise no servidor e relatório no site (ver abaixo).

## Arquitetura

| Peça | Onde | O que faz |
|---|---|---|
| `recorder-py/record.py --stdout` → `ang-capture.exe` | ajudante de captura (scapy + Npcap, PyInstaller) | pcap contínuo na saída padrão e estado em JSON no stderr; encerra quando o app fecha |
| `@ang/protocol` `PcapStream` | app | lê o pcap em pedaços |
| `@ang/albion` `CaptureSession` | app | Photon → eventos → segmentos; `addLocal` grava a tecla do caller (`signal`) |
| `apps/recorder/src/main/live.ts` | app | identidade, mapa, combate, membros à vista e saúde da captura |
| `@ang/session` | app | regras puras da sessão (uma por escopo, sub-caller, auto-entrada e convite, fechamento por inatividade) e painel |
| Supabase Realtime (presença) | servidor único | transporta a presença de cada app; não guarda estado de sessão |
| `@ang/analysis` `calls.ts` | análise | casa as calls com as rajadas, calcula a confiança e "call sem drop" |

A sessão vive na presença dos callers: cada caller carrega uma cópia. Por isso ela sobrevive à queda de um deles e ao reinício do app do caller, que guarda a sessão em `settings.json`.

## Servidor único, multi-guilda (a implementar com o projeto Supabase)

Um único projeto atende **todas** as guildas. O app traz o endereço e a chave pública embutidos (`resources/server.json`, gerado no build a partir de `ANG_SUPABASE_URL` e `ANG_SUPABASE_ANON_KEY`). A chave pública é pública por definição: **quem garante o isolamento são as políticas do servidor**, nunca o app.

### Identidade

- **Login com Discord** (Supabase Auth), uma vez no app, por link no navegador com retorno ao app.
- **Personagem:** o app vê o `Join` do servidor do jogo (nome, guilda, aliança) e registra o vínculo conta ↔ personagem. Contas com alts têm vários personagens.

### Tabelas propostas

| Tabela | Campos | Uso |
|---|---|---|
| `characters` | name (PK), user_id, guild, alliance, last_seen | vínculo conta ↔ personagem |
| `guilds` | slug (PK), name, alliance, created_at | uma linha por guilda que já usou o app |
| `guild_members` | guild_slug, user_id, role (`admin`/`officer`/`member`), status (`active`/`blocked`) | quem vê o quê |
| `sessions` | id, scope_kind, scope_name, opened_by, callers jsonb, opened_at, closed_at | histórico; a sessão ao vivo continua na presença |
| `recordings` | id, session_id, user_id, character, storage_path, meta jsonb, uploaded_at | segmentos enviados (Storage) |
| `reports` | session_id, report jsonb, corrections jsonb, generated_at | resultado da análise e correções do caller |

### Políticas (RLS)

- `guild_members`, `sessions`, `recordings`, `reports`: lê quem é membro ativo da guilda, ou de uma guilda da aliança no caso de sessão de aliança.
- Correções e rótulos: só callers da sessão, officers e admins.
- Realtime: os canais `ang:guild:<slug>` e `ang:alliance:<slug>` são **privados**. A política em `realtime.messages` só deixa entrar membro ativo daquela guilda ou aliança.
- Storage: cada um envia apenas para `recordings/<session>/<user>/`, e só a análise no servidor lê tudo.

### Confiança na guilda declarada

A guilda vem do tráfego, lida pelo app, e um cliente modificado poderia mentir. Mitigações:

- O primeiro membro de uma guilda vira admin.
- Admins e officers podem bloquear membros.
- A "corroboração" (o personagem foi visto por outros gravadores daquela guilda) marca as gravações confiáveis.
- Em disputa, o dono do app reatribui o admin.

### Análise no servidor

- Uma função de banco (ou worker) roda `@ang/analysis` quando a sessão fecha ou chega uma gravação nova.
- O relatório fica em `reports`, e o site mostra o relatório com o editor de correções que já existe no HTML.

## O que falta e o que preciso de você

1. **Projeto Supabase do app:** conectar o MCP do Supabase a este projeto (ou me passar o ref do projeto), para eu criar tabelas e políticas. A regra deste repositório é aplicar as migrations no remoto antes de criar os arquivos locais.
2. **App do Discord** (discord.com/developers): Client ID e Client Secret. Eles vão no painel do Supabase (Auth → Providers → Discord), com o redirect do Supabase cadastrado no app do Discord.
3. **Opcional, para o instalador não assustar:** um certificado de assinatura de código Windows. Sem ele, o SmartScreen mostra "editor desconhecido".
4. **Site:** onde hospedar (Vercel sugerido) e o domínio.

## Comandos

```bash
pnpm app                                   # app em desenvolvimento (captura via python recorder-py/record.py)
pnpm --filter @ang/recorder run preview    # só a janela, com uma guild simulada (?view=caller|member|invite|none|offline|ingame)
ANG_CAPTURE_CMD="node scripts/replay.mjs ../../captures/demo-caller.pcap" pnpm app   # sem o jogo
ANG_SMOKE_MS=8000 pnpm app                 # sobe, imprime o estado e fecha (teste rápido)
powershell recorder-py/build-helper.ps1    # gera resources/bin/ang-capture.exe
pnpm --filter @ang/recorder run dist       # instalador em apps/recorder/release/
pnpm ang analyze "<Documentos>/Albion Recorder/<data>"   # analisa a pasta do app (callers vêm do sessao-*.json)
```
