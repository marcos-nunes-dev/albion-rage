// The site's own copy that more than one place shows: the home's sections and the download page's list of
// what the app does, also drawn on their link previews' pictures (app/imagem). Portuguese keys: each place
// translates them with t().

/**
 * The home's sections, one per question a caller asks after a fight (each with a live piece of the report,
 * components/home-demo.tsx): its number, its anchor, its question, its line and three points. The home's
 * link preview shows the first four.
 */
export interface HomeSection {
  id: string
  n: string
  label: string
  title: string
  lead: string
  points: [string, string][]
}

export const HOME_SECTIONS: HomeSection[] = [
  {
    id: 'drops',
    n: '1.0',
    label: 'Drops',
    title: 'O drop entrou?',
    lead: 'Cada skill na ordem em que caiu, a partir da primeira, e onde caiu no mapa.',
    points: [
      ['Na hora, atrasado ou fora do ponto', 'Cada skill do drop contada a partir da primeira, jogador por jogador.'],
      ['Quantos caíram depois', 'Os inimigos abatidos nos 5 s depois do drop.'],
      ['Quem não conta, e por quê', 'Em recarga, fora da visão, sem função de drop: dito, não cobrado.'],
    ],
  },
  {
    id: 'defesas',
    n: '2.0',
    label: 'Defesas',
    title: 'Quando eles entraram, quem respondeu?',
    lead: 'O engage deles aliado a aliado: quem foi pego, quem usou a defensiva e quando.',
    points: [
      ['Quem foi pego', 'Cada golpe do engage em cada aliado, na ordem em que caiu.'],
      ['Quem reagiu a tempo', 'A defensiva de cada um contada a partir do engage: no tempo ou atrasada.'],
      ['Quem podia ajudar', 'Purge, cleanse e cura: quem estava ao alcance, quando a posição foi vista.'],
    ],
  },
  {
    id: 'luta',
    n: '3.0',
    label: 'A luta inteira',
    title: 'Quem levou a luta?',
    lead: 'O ritmo da luta a cada 5 s e quem estava nela, aliança por aliança.',
    points: [
      ['Aliança por aliança', 'Abates, dano, cura e CC de cada lado, e o nosso contra cada um deles.'],
      ['Um trecho da luta', 'Escolha um trecho no gráfico: o resto da página passa a contar só ele.'],
      ['Função × função', 'Cada função nossa contra a mesma função deles, por minuto na luta.'],
    ],
  },
  {
    id: 'jogador',
    n: '4.0',
    label: 'A página de cada jogador',
    title: 'Como foi cada um?',
    lead: 'Uma página por jogador: os números dele contra a guilda e contra quem jogou a mesma função.',
    points: [
      ['Pontos fortes e de atenção', 'O que ele fez acima da média e o que pesou, em frases curtas.'],
      ['Cada skill na linha do tempo', 'Quando usou cada skill, em cada drop e em cada engage.'],
      ['Um link para mandar', 'Cada jogador tem o seu endereço: mande no privado.'],
    ],
  },
]

/** The rest of what the site does, in a grid under the sections (the first one holds the brawl's live piece). */
export const HOME_MORE: [string, string][] = [
  ['Sem contagem também', 'Na luta sem drop contado: o nosso dano contra a cura deles, o foco e a presença de cada um.'],
  ['Várias lutas juntas', 'Escolha até {n} lutas da noite e leia um relatório só.'],
  ['Perguntar à IA', 'A luta inteira num arquivo para o ChatGPT ou o Claude responderem com os números.'],
  ['Um relatório por lado', 'Os dois lados gravaram? Cada um lê a luta do seu ponto de vista.'],
  ['Conferidas no killboard', 'Cada luta é conferida no killboard oficial do Albion; a que não bateu aparece como não confirmada.'],
  ['Sem dado não é erro', 'O que nenhum gravador viu aparece como sem dado e não pesa contra ninguém.'],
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
