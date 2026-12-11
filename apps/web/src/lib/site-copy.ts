// The site's own copy that more than one place shows: the home's list of what a report has and the download
// page's list of what the app does, also drawn on their link previews' pictures (app/imagem). Portuguese keys:
// each place translates them with t().

/** What a report has ("O que tem no relatório", the home), the first ones on the home's link preview. */
export const REPORT: [string, string][] = [
  ['Drops', 'A ordem em que cada skill caiu, quem acertou quantos e quem podia dropar e não dropou.'],
  ['Defesas', 'O engage inimigo aliado a aliado: quem foi atingido, quem reagiu e quem estopou.'],
  ['Eventos', 'Cada morte e abate fora de drop, com quem deu o dano, a sequência e a ajuda recebida.'],
  ['Mapa', 'Miras e áreas sobre o mapa real da zona, girado como a câmera do jogo.'],
  ['Visão geral', 'Quem estava na luta, aliança por aliança e guilda por guilda, e cada função nossa contra a mesma função deles.'],
  ['Brawl', 'Luta sem contagem: nosso dano contra a cura deles, foco, curadores deles e quem ficou sem lutar.'],
  ['A luta de cada jogador', 'Uma página por jogador: o que trabalhar, pontos fortes, cada skill na linha do tempo e o loot que pegou.'],
  ['Comps', 'A build de cada jogador, guilda por guilda, com as trocas de equipamento na luta.'],
  ['Várias lutas juntas', 'Escolha as lutas da noite e leia um relatório só.'],
  ['Pergunte à IA', 'A luta inteira num arquivo para o ChatGPT ou o Claude responderem com os números.'],
]

/** What the app does (the download page), the first ones on its link preview. */
export const FEATURES: [string, string][] = [
  ['Captura passiva', 'Só lê o tráfego de rede do jogo, como os damage meters. Nada é enviado ao Albion.'],
  ['Grava sempre', 'Não tem sessão para abrir nem link para mandar: o app grava o tempo todo enquanto você joga.'],
  ['Envio com um clique', 'Cada luta aparece na lista quando acaba. Clique em Enviar e o relatório sai no site em minutos.'],
  [
    'Últimos 7 dias',
    'O app guarda as lutas dos últimos 7 dias no PC: dá para enviar depois. Caiu a internet? O envio espera e sobe depois.',
  ],
  ['Diagnóstico', 'Confere o Npcap, o jogo, ExitLag/VPN e a conta, e diz o que fazer em cada problema.'],
  ['Aviso de mapa', 'Abriu o app já dentro do mapa da luta? Ele mostra e toca um aviso até você trocar de mapa.'],
  ['Abre com o Windows', 'Liga junto com o PC, direto na bandeja e gravando. Dá para desligar em Configs.'],
  ['Português e inglês', 'O app inteiro nos dois idiomas, com a troca no menu.'],
  ['Atualiza sozinho', 'Versão nova? O ícone perto do relógio ganha um aviso, e o app se atualiza com um clique.'],
]
