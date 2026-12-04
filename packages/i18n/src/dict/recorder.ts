// The recorder app in English: Portuguese text (the key, as written in apps/recorder and
// packages/session) → English. {name} placeholders are filled by t(). The app's test checks that every
// text it shows has its English here (apps/recorder/test/i18n.test.ts).

export const RECORDER: Record<string, string> = {
  // --- tray, dialogs, the login page (main process) ---
  'gravando em segundo plano': 'recording in the background',
  Abrir: 'Open',
  'Salvar gravação agora': 'Save recording now',
  'Abrir pasta das gravações': 'Open recordings folder',
  Sair: 'Quit',
  'Limpar tudo': 'Clear all',
  'Apagar todas as gravações deste PC?': 'Delete every recording on this PC?',
  'Apagar só o que já subiu': 'Delete only what was uploaded',
  'Apagar tudo, até o que não subiu': 'Delete everything, even what was not uploaded',
  Cancelar: 'Cancel',
  'Apagar tudo': 'Delete all',
  'Pasta das gravações': 'Recordings folder',
  'O app não consegue gravar nessa pasta: escolha outra.': 'The app cannot write to that folder: pick another one.',
  'Login feito. Pode fechar esta aba e voltar ao Albion Rage.': 'Signed in. You can close this tab and go back to Albion Rage.',
  'O login não foi concluído. Volte ao app e tente de novo.': 'Sign-in was not completed. Go back to the app and try again.',
  'Atualizar o {app}': 'Update {app}',
  'Atualização disponível: abra o app para atualizar': 'Update available: open the app to update',

  // --- toasts and notes (window) ---
  'Gravações apagadas: {files} arquivos, {mb} MB liberados.': 'Recordings deleted: {files} files, {mb} MB freed.',
  'Nada para apagar.': 'Nothing to delete.',
  'O instalador do Npcap abriu (aceite o aviso do Windows). Siga as telas com as opções padrão: esta checagem atualiza sozinha quando terminar.':
    'The Npcap installer opened (accept the Windows prompt). Go through it with the default options: this check updates by itself when it is done.',
  'Não deu para baixar o instalador aqui: abrimos a página do Npcap no navegador. Baixe "Npcap installer", instale com as opções padrão e volte.':
    'The installer could not be downloaded here: the Npcap page opened in your browser. Download "Npcap installer", install it with the default options and come back.',
  'Luta enviada: o relatório fica pronto em alguns minutos.': 'Fight sent: the report will be ready in a few minutes.',
  '1 arquivo salvo.': '1 file saved.',
  '{n} arquivos salvos.': '{n} files saved.',
  'Nada gravado ainda.': 'Nothing recorded yet.',
  'Limpeza: {files} arquivos apagados ({mb} MB liberados).': 'Cleanup: {files} files deleted ({mb} MB freed).',
  'Confirmar?': 'Confirm?',
  agora: 'now',

  // --- frame ---
  Navegação: 'Navigation',
  'Confere o Npcap, o jogo, ExitLag/VPN e a conta': 'Checks Npcap, the game, ExitLag/VPN and your account',
  Diagnóstico: 'Checkup',
  'Clique de novo para sair': 'Click again to sign out',
  'Sair da conta': 'Sign out',
  'Versão {version} disponível': 'Version {version} available',
  'Atualizar agora': 'Update now',
  'Atualização obrigatória': 'Update required',
  'Atualize o {app} para continuar': 'Update {app} to continue',
  'O jogo mudou e a sua versão ({current}) não entende mais os dados. A versão {latest} corrige isso. Até atualizar, as sessões e o envio ficam parados; a captura bruta continua salva no seu PC.':
    'The game changed and your version ({current}) no longer understands its data. Version {latest} fixes that. Until you update, sessions and uploads are paused; the raw capture keeps being saved on your PC.',
  Idioma: 'Language',
  '(notas da versão em português)': '(release notes in Portuguese)',

  // --- capture status (top bar) ---
  Gravando: 'Recording',
  'Sem tráfego do jogo': 'No game traffic',
  'O jogo está aberto, mas o app não vê os pacotes. Desligue NoPing, WTFast ou VPN (o ExitLag funciona).':
    'The game is open, but the app cannot see its traffic. Turn off NoPing, WTFast or your VPN (ExitLag works).',
  'Jogo fechado': 'Game closed',
  'Abra o Albion: o app começa a gravar sozinho.': 'Open Albion: the app starts recording by itself.',
  'Captura parada': 'Capture stopped',
  'Instale o Npcap (npcap.com) com as opções padrão e reabra o app.':
    'Install Npcap (npcap.com) with the default options and reopen the app.',
  Desatualizado: 'Outdated',
  'O jogo mudou e os dados não batem mais. Atualize o app antes de gravar.':
    'The game changed and its data no longer matches. Update the app before recording.',

  // --- skill slots ---
  Nenhuma: 'None',
  Armadura: 'Armor',
  Capacete: 'Helmet',
  Botas: 'Boots',

  // --- checkup screen ---
  'Verificando o seu PC…': 'Checking your PC…',
  'Primeira vez no {app}': 'First time in {app}',
  'Vamos conferir se está tudo pronto para gravar': "Let's check that everything is ready to record",
  'Checagem do app': 'App checkup',
  'Conferindo o Npcap, o jogo e a rede…': 'Checking Npcap, the game and the network…',
  'Verificar de novo': 'Check again',
  'Continuar para o app': 'Go to the app',
  'Continuar mesmo assim': 'Continue anyway',
  Fechar: 'Close',
  'A checagem se atualiza sozinha enquanto esta tela está aberta. Ela fica sempre em <b>Diagnóstico</b>, no menu à esquerda.':
    'The checkup updates by itself while this screen is open. It is always under <b>Checkup</b>, in the menu on the left.',
  'Baixando o Npcap…': 'Downloading Npcap…',
  ok: 'ok',
  atenção: 'attention',
  resolver: 'fix',
  aguardando: 'waiting',
  info: 'info',
  'Feche o Albion antes: a instalação reinicia a rede por alguns segundos e derrubaria o jogo. O botão libera quando o jogo fechar.':
    'Close Albion first: the install restarts the network for a few seconds and would drop the game. The button unlocks when the game is closed.',
  'Feche o Albion para instalar': 'Close Albion to install',
  'A captura só funciona no Windows.': 'Capture only works on Windows.',
  'Npcap {version} instalado e ativo.': 'Npcap {version} installed and running.',
  'Npcap instalado e ativo.': 'Npcap installed and running.',
  'O Npcap não está instalado. Sem ele o app não enxerga o jogo.': 'Npcap is not installed. Without it the app cannot see the game.',
  'O Npcap é o programa gratuito que deixa o app escutar o tráfego do jogo (o mesmo que os damage meters usam). O app só escuta: não mexe no jogo nem envia nada a ele.':
    'Npcap is the free program that lets the app listen to the game traffic (the same one damage meters use). The app only listens: it never touches the game or sends it anything.',
  'O app baixa o instalador oficial (npcap.com), confere a assinatura e abre. Aceite o aviso do Windows e mantenha as opções padrão.':
    'The app downloads the official installer (npcap.com), checks its signature and opens it. Accept the Windows prompt and keep the default options.',
  'Não marque "Restrict Npcap driver\'s access to Administrators only".':
    'Do not tick "Restrict Npcap driver\'s access to Administrators only".',
  'Instalar o Npcap': 'Install Npcap',
  'O Npcap foi instalado só para administradores: o app não consegue usar.':
    'Npcap was installed for administrators only: the app cannot use it.',
  'Reinstale o Npcap e, na tela de opções, desmarque "Restrict Npcap driver\'s access to Administrators only".':
    'Reinstall Npcap and, on the options screen, untick "Restrict Npcap driver\'s access to Administrators only".',
  'Reinstalar o Npcap': 'Reinstall Npcap',
  'O Npcap está instalado, mas parado.': 'Npcap is installed, but stopped.',
  'Reinicie o PC. Se continuar parado, reinstale o Npcap.': 'Restart the PC. If it is still stopped, reinstall Npcap.',
  Captura: 'Capture',
  'Espera o Npcap: começa sozinha depois de instalado.': 'Waiting for Npcap: starts by itself once it is installed.',
  'A captura não iniciou.': 'The capture did not start.',
  'Feche o app pela bandeja (Sair) e abra de novo. Se continuar, reinstale o Npcap.':
    'Quit the app from the tray (Quit) and open it again. If it persists, reinstall Npcap.',
  'Escutando a placa {iface}.': 'Listening on adapter {iface}.',
  'Escutando a rede.': 'Listening to the network.',
  'Procurando o jogo nas placas de rede…': 'Looking for the game on the network adapters…',
  'Pronta: começa sozinha quando o jogo abrir.': 'Ready: starts by itself when the game opens.',
  'Iniciando…': 'Starting…',
  'O jogo está aberto.': 'The game is open.',
  'O jogo está fechado.': 'The game is closed.',
  'Abra o Albion e entre no personagem: os próximos passos dependem do jogo aberto.':
    'Open Albion and log in to your character: the next steps need the game open.',
  'ExitLag, NoPing e VPN': 'ExitLag, NoPing and VPN',
  '{names} está aberto: o app ainda não lê o jogo por dentro dele.': '{names} is open: the app cannot read the game through it yet.',
  '{names} estão abertos: o app ainda não lê o jogo por dentro deles.': '{names} are open: the app cannot read the game through them yet.',
  'Feche {names} durante as lutas (pela bandeja do Windows também) e abra o Albion de novo.':
    'Close {names} during fights (from the Windows tray too) and open Albion again.',
  'O ExitLag funciona com o app: se precisa de um, use ele.': 'ExitLag works with the app: if you need one, use it.',
  'Há uma VPN ligada ({name}).': 'A VPN is on ({name}).',
  'Se o jogo passa por ela, o app não vê a luta. Se o passo "Tráfego do jogo" falhar, desligue a VPN e abra o Albion de novo.':
    'If the game goes through it, the app cannot see the fight. If the "Game traffic" step fails, turn off the VPN and open Albion again.',
  'ExitLag aberto: funciona com o app.': 'ExitLag open: it works with the app.',
  'Ative a rota do Albion no ExitLag ANTES de abrir o jogo.': 'Turn on the Albion route in ExitLag BEFORE opening the game.',
  'Se ligar o ExitLag com o jogo aberto, feche e abra o Albion de novo.':
    'If you turn ExitLag on with the game already open, close and reopen Albion.',
  'Nenhum aberto: conexão direta.': 'None open: direct connection.',
  'Tráfego do jogo': 'Game traffic',
  'Esperando o jogo abrir.': 'Waiting for the game to open.',
  'O app está vendo o jogo e recebendo os dados da luta.': 'The app sees the game and is receiving the fight data.',
  'O jogo mudou e o app não entende mais os dados.': 'The game changed and the app no longer understands its data.',
  'Atualize o app (passo "Versão do app").': 'Update the app ("App version" step).',
  'Espera o Npcap.': 'Waiting for Npcap.',
  'O app não consegue escutar a rede.': 'The app cannot listen to the network.',
  'Resolva o passo "Captura".': 'Fix the "Capture" step.',
  'Procurando o jogo na rede…': 'Looking for the game on the network…',
  'O jogo está aberto, mas o app não vê os pacotes.': 'The game is open, but the app cannot see its traffic.',
  'Feche {names} e abra o Albion de novo.': 'Close {names} and open Albion again.',
  'ExitLag ligado com o jogo já aberto não passa a luta pelo caminho certo: feche e abra o Albion de novo.':
    'ExitLag turned on with the game already open does not route the fight the right way: close and reopen Albion.',
  'Desligue a VPN e abra o Albion de novo.': 'Turn off the VPN and open Albion again.',
  'Entre no personagem (na tela de login ainda não há jogo para ver).':
    'Log in to your character (the login screen has no game to see yet).',
  'Se nada resolver, feche o app pela bandeja (Sair) e abra de novo.':
    'If nothing works, quit the app from the tray (Quit) and open it again.',
  Personagem: 'Character',
  'O app ainda não sabe qual é o seu personagem.': 'The app does not know your character yet.',
  'O jogo só diz quem você é ao entrar num mapa: troque de mapa (passe por um portal, entre numa casa ou ilha) ou relogue o personagem.':
    'The game only says who you are when you enter a map: change map (go through a portal, enter a house or island) or relog your character.',
  'Aparece quando o app vir o jogo.': 'Shows up once the app sees the game.',
  'Conta do Discord': 'Discord account',
  'Conectado como {name}.': 'Signed in as {name}.',
  'Você não entrou com o Discord.': 'You are not signed in with Discord.',
  'Sem login a gravação fica só neste PC: entre para abrir sessões e enviar as lutas.':
    'Without signing in, recordings stay on this PC only: sign in to open sessions and send fights.',
  Servidor: 'Server',
  'Versão de desenvolvimento, sem servidor.': 'Development build, no server.',
  'Sem conexão com o servidor.': 'No connection to the server.',
  'Confira a internet. A gravação continua salva no PC e sobe quando a conexão voltar.':
    'Check your internet. Recording keeps being saved on the PC and uploads when the connection is back.',
  'Conectado.': 'Connected.',
  'Versão do app': 'App version',
  'A versão {current} não grava mais: atualize para a {latest}.': 'Version {current} no longer records: update to {latest}.',
  'Versão {latest} disponível (você tem a {current}).': 'Version {latest} available (you have {current}).',
  'Versão {current}.': 'Version {current}.',
  '1 problema impede a gravação': '1 problem blocks recording',
  '{n} problemas impedem a gravação': '{n} problems block recording',
  'Tudo pronto: abra o Albion para terminar a checagem': 'All set: open Albion to finish the checkup',
  'Gravando, com 1 ponto de atenção': 'Recording, with 1 thing to look at',
  'Gravando, com {n} pontos de atenção': 'Recording, with {n} things to look at',
  'Quase lá…': 'Almost there…',
  'Tudo certo: o app está gravando': 'All good: the app is recording',

  Dano: 'Damage',
  Defesa: 'Defense',
  'Falha no login: {x}': 'Sign-in failed: {x}',
  '(sem guilda)': '(no guild)',

  'Dê um nome à comp.': 'Give the comp a name.',
  'Crie ao menos uma função de ataque.': 'Create at least one attack role.',
  'Escolha a âncora entre as funções de ataque.': 'Pick the anchor among the attack roles.',
  'Duas funções têm o mesmo id.': 'Two roles have the same id.',

  // --- recordings ---
  'Enviando para o servidor…': 'Uploading to the server…',
  'Envio pendente ({n}): {error}': 'Upload pending ({n}): {error}',
  '1 arquivo esperando envio.': '1 file waiting to upload.',
  '{n} arquivos esperando envio.': '{n} files waiting to upload.',
  'Tudo enviado · {time}': 'All uploaded · {time}',
  Pasta: 'Folder',
  'Segmentos salvos': 'Saved segments',
  'Placa de rede': 'Network adapter',
  'Abrir pasta': 'Open folder',
  'Espaço usado': 'Space used',
  '1 dia': '1 day',
  '{n} dias': '{n} days',
  'A pasta escolhida ({dir}) não estava disponível quando o app abriu (disco desconectado?): gravando na pasta padrão. Conecte o disco e reinicie o app, ou escolha outra pasta.':
    'The chosen folder ({dir}) was not available when the app opened (disconnected drive?): recording to the default folder. Connect the drive and restart the app, or pick another folder.',
  'A nova pasta ({dir}) passa a valer quando o app reiniciar. As gravações antigas continuam na pasta atual.':
    'The new folder ({dir}) takes effect when the app restarts. Old recordings stay in the current folder.',
  'Reiniciar agora': 'Restart now',
  'Trocar pasta': 'Change folder',
  'Usar a pasta padrão': 'Use the default folder',
  'Guardar gravações por': 'Keep recordings for',
  '1 dia (pouco espaço)': '1 day (little space)',
  '3 dias': '3 days',
  '7 dias (padrão)': '7 days (default)',
  '14 dias': '14 days',
  '30 dias': '30 days',
  'Sempre (nunca apagar)': 'Forever (never delete)',
  'Depois desse prazo o app apaga sozinho as gravações deste PC. O que ainda não subiu para o servidor nunca é apagado. A captura bruta (<span class="mono">captura-*.pcap</span>, a maior parte do espaço) fica no máximo 2 dias.':
    'After that, the app deletes the recordings on this PC by itself. Anything not yet uploaded is never deleted. The raw capture (<span class="mono">captura-*.pcap</span>, most of the space) is kept 2 days at most.',
  'Nada é apagado: a pasta cresce uns 100 MB por dia de jogo.': 'Nothing is deleted: the folder grows about 100 MB per day of play.',
  'Salvando a gravação em andamento e procurando as lutas…': 'Saving the recording in progress and looking for fights…',
  'Procurando…': 'Searching…',
  'Procurar de novo': 'Search again',
  'Entre com o Discord para enviar.': 'Sign in with Discord to send.',
  'mapa {id}': 'map {id}',
  'mapa desconhecido': 'unknown map',
  Enviada: 'Sent',
  Enviar: 'Send',
  'Quem chamou os drops': 'Who called the drops',
  'Ninguém marcado': 'Nobody marked',
  'Nosso lado': 'Our side',
  Outros: 'Others',
  'Skill do call': 'Call skill',
  'Enviando…': 'Sending…',
  'Enviar luta': 'Send fight',

  // --- roster (caller) ---
  Caller: 'Caller',
  '(entrando no jogo)': '(entering the game)',
  'Gravando, sem saber o mapa': 'Recording, map unknown',
  'Em outro mapa': 'On another map',
  'App aberto, fora do jogo': 'App open, not in game',
  'Captura não iniciou': 'Capture did not start',
  'App desatualizado': 'App outdated',
  Caiu: 'Dropped',
  'Dono da sessão': 'Session owner',
  'Abriu o app já dentro do mapa: grava normalmente, mas peça para trocar de mapa uma vez.':
    'Opened the app already inside the map: records normally, but ask them to change map once.',
  'Está em outro mapa: não conta na luta atual.': 'On another map: does not count for the current fight.',
  'Peça para entrar no jogo.': 'Ask them to log into the game.',
  'O app não vê o jogo: peça para desligar NoPing, WTFast ou VPN.':
    'The app cannot see the game: ask them to turn off NoPing, WTFast or their VPN.',
  'Falta o Npcap ou permissão: peça para abrir o app e seguir o aviso.':
    'Npcap or a permission is missing: ask them to open the app and follow the warning.',
  'Versão diferente dos dados do jogo: peça para atualizar o app.': 'Version does not match the game data: ask them to update the app.',
  'Sem sinal do app: pode ter fechado ou perdido a internet.': 'No signal from the app: it may have closed or lost internet.',
  'Só {n} gravador na luta: se cair, perdemos a luta. O ideal é 3 ou mais.':
    'Only {n} recorder in the fight: if it drops, we lose the fight. 3 or more is ideal.',
  '{n} gravadores na luta: o ideal é 3 ou mais (menos jogadores "sem cobertura").':
    '{n} recorders in the fight: 3 or more is ideal (fewer players "without coverage").',
  'Nenhum caller de defesa: escolha um jogador experiente para marcar as defesas.':
    'No defense caller: pick an experienced player to mark the defenses.',
  '{n} com o app aberto sem ver o jogo: quase sempre é NoPing, WTFast ou VPN.':
    '{n} with the app open but not seeing the game: it is almost always NoPing, WTFast or a VPN.',
  '1 jogador na luta sem o app.': '1 player in the fight without the app.',
  '{n} jogadores na luta sem o app.': '{n} players in the fight without the app.',
  'entra na sessão de gravação: {link} (código {code}). Precisa do Albion Rage aberto com o jogo.':
    'join the recording session: {link} (code {code}). You need Albion Rage open with the game.',

  // --- session page ---
  'Sem conexão com o servidor: {error}. A gravação continua.': 'No connection to the server: {error}. Recording continues.',
  'Sem conexão com o servidor. A gravação continua.': 'No connection to the server. Recording continues.',
  'Continue no navegador…': 'Continue in your browser…',
  'Entrar com Discord': 'Sign in with Discord',
  'aguardando o jogo': 'waiting for the game',
  recebendo: 'receiving',
  parado: 'stopped',
  'Procurando o tráfego do jogo nas placas de rede…': 'Looking for the game traffic on the network adapters…',
  'personagem não detectado': 'character not detected',
  Mapa: 'Map',
  'ATENÇÃO: troque de mapa': 'WARNING: change map',
  Jogo: 'Game',
  'Abrir diagnóstico': 'Open checkup',

  // --- messages from the main process and the server (translated when shown) ---
  'Falha ao atualizar: {x}': 'Update failed: {x}',
  'A captura parou (código {x}). Reiniciando…': 'The capture stopped (code {x}). Restarting…',
  'Não foi possível iniciar a captura ({x}).': 'Could not start the capture ({x}).',
  'Não foi possível iniciar o login: {x}': 'Could not start sign-in: {x}',
  'assinatura inválida: {x}': 'invalid signature: {x}',
  'Npcap não encontrado ou sem permissão.': 'Npcap not found or no permission.',
  'Npcap não encontrado.': 'Npcap not found.',
  'versão do Npcap não encontrada': 'Npcap version not found',
  'Feche o Albion antes de instalar o Npcap: a instalação reinicia a rede e derrubaria o jogo.':
    'Close Albion before installing Npcap: the install restarts the network and would drop the game.',
  'Prazo inválido.': 'Invalid period.',
  'Esta versão não tem servidor.': 'This build has no server.',
  'Luta não encontrada: procure as lutas de novo.': 'Fight not found: search for fights again.',
  'nenhuma versão nova publicada': 'no new version published',
  'O login não foi concluído a tempo. Tente de novo.': 'Sign-in did not finish in time. Try again.',
  'Login indisponível.': 'Sign-in unavailable.',
  'Entre com o Discord para enviar as gravações.': 'Sign in with Discord to upload recordings.',
  'Código de sessão inválido.': 'Invalid session code.',
  'Esta sessão já foi encerrada pelo caller.': 'The caller already ended this session.',
  'O caller removeu você desta sessão.': 'The caller removed you from this session.',
  'Muitas senhas erradas: espere alguns minutos e tente de novo.': 'Too many wrong passwords: wait a few minutes and try again.',
  'Esse personagem já está na sessão com outra conta do Discord.': 'This character is already in the session with another Discord account.',
  'Esse jogador não está na sessão.': 'This player is not in the session.',
  'Senha longa demais (máximo 72 caracteres).': 'Password too long (72 characters max).',
  'Entre com o Discord primeiro.': 'Sign in with Discord first.',
  'Sem conexão com o servidor': 'No connection to the server',
  'Senha da sessão incorreta.': 'Wrong session password.',
  'Senha incorreta.': 'Wrong password.',
  'Senha do caller incorreta.': 'Wrong caller password.',
  'sessão não criada': 'session not created',
  // --- the one screen (no live sessions, 2026-12-04) ---
  'A gravação em andamento fica. As lutas que você não enviou também somem.':
    'The recording in progress stays. The fights you did not send are gone too.',
  'São {size} em {days} dia(s). {pending} trecho(s) de luta enviada ainda não subiram para o servidor (sem internet?): se apagar, essas lutas não chegam ao relatório.':
    "That is {size} over {days} day(s). {pending} part(s) of fights you sent have not reached the server yet (no internet?): if you delete them, those fights won't make it to the report.",
  'São {size} em {days} dia(s). Tudo o que você enviou já subiu para o servidor.':
    'That is {size} over {days} day(s). Everything you sent has reached the server.',
  'Versão de desenvolvimento, sem servidor: a gravação funciona, o envio não.':
    'Development build, no server: recording works, sending does not.',
  'Só para enviar lutas: a gravação funciona sem login.': 'Only to send fights: recording works without signing in.',
  'sem guilda': 'no guild',
  'Procurando as lutas…': 'Looking for fights…',
  'Nenhuma luta nos últimos 7 dias. Uma luta aparece aqui sozinha quando acaba (4+ jogadores de cada lado e 2+ mortes).':
    'No fights in the last 7 days. A fight shows up here by itself when it ends (4+ players on each side and 2+ deaths).',
  Quando: 'When',
  Guildas: 'Guilds',
  Abates: 'Kills',
  'Mortes nossas': 'Our deaths',
  Situação: 'Status',
  'Neste PC · últimos 7 dias': 'On this PC · last 7 days',
  'Lutas gravadas': 'Recorded fights',
  'atualizada às {time}': 'updated at {time}',
  'A lista se atualiza sozinha quando uma luta acaba. Enviar sobe só aquela luta: o relatório fica pronto em alguns minutos e, se for uma luta de verdade, aparece no site.':
    'The list updates by itself when a fight ends. Sending uploads only that fight: the report is ready in a few minutes and, if it was a real fight, it shows up on the site.',
  'Ver relatório': 'View report',
  'Enviar de novo': 'Send again',
  'Enviar esta luta': 'Send this fight',
  'Sobe só esta luta. Quem chamou é só uma dica para achar os drops: nunca aparece no relatório.':
    'Only this fight goes up. Who called is only a hint to find the drops: it never shows in the report.',
  Configurações: 'Settings',
  'Com menos de 7 dias, uma luta pode sumir antes de você enviar (o servidor aceita até 7 dias).':
    'With less than 7 days, a fight may be gone before you send it (the server takes fights up to 7 days old).',
  '"Limpar tudo" apaga as gravações deste PC na hora (a gravação em andamento fica). Se algo enviado ainda não subiu para o servidor, ele pergunta antes.':
    '"Clear everything" deletes this PC\'s recordings right away (the recording in progress stays). If something you sent has not reached the server yet, it asks first.',
  'Este PC': 'This PC',
  Conta: 'Account',
  'Pasta das gravações, por quanto tempo guardar e idioma': 'Recordings folder, how long to keep them and language',
  'Só neste PC': 'Only on this PC',
  Recusada: 'Refused',
  'Essa luta já foi enviada.': 'This fight was already sent.',
  'O app abriu com o jogo já rodando e ainda não sabe qual é o seu personagem. Troque de mapa (passe por um portal, entre numa casa ou ilha) ou relogue o personagem.':
    "The app opened with the game already running and doesn't know your character yet. Change map (go through a portal, enter a house or island) or log your character in again.",
  'O app abriu com você já dentro do mapa: está gravando, mas não sabe em qual mapa está. Troque de mapa uma vez (passe por um portal, entre numa casa ou ilha) para o relatório mostrar o mapa.':
    "The app opened with you already inside the map: it is recording, but doesn't know which map. Change map once (go through a portal, enter a house or island) so the report shows the map.",
  // the server's messages when sending a fight (supabase/migrations: open_past_session, uploads)
  'Senha da sessão incorreta': 'Wrong session password',
  'sessão encerrada': 'session ended',
  'removido da sessão pelo caller': 'removed from the session by the caller',
  'janela da luta inválida': 'invalid fight window',
  'gravação antiga demais (mais de 7 dias)': 'recording too old (more than 7 days)',
  'a janela termina no futuro': 'the window ends in the future',
  'a janela passa de 6 horas: escolha só a luta': 'the window is longer than 6 hours: pick only the fight',
  'limite de gravações da sessão atingido': "the session's recording limit was reached",
  'limite de envios atingido: tente de novo mais tarde': 'upload limit reached: try again later',
  Configs: 'Settings',
}
