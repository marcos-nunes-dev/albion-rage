// The site's own copy: the home's sections and grid, and the download page's list of what the app does.
// Portuguese keys: each place translates them with t().

/**
 * The home's sections, one per question a caller asks after a fight (each with a live piece of the report,
 * components/home-demo.tsx): its number, its anchor, its question, its line and three points.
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
    lead: 'Cada skill na ordem em que caiu e onde caiu no mapa. O atraso que custou a luta aparece com nome e segundos.',
    points: [
      ['Na hora, atrasado ou fora do ponto', 'Cada skill do drop contada a partir da primeira, jogador por jogador.'],
      ['Quantos caíram depois', 'Os abates nos 5 s depois do drop: matou ou só fez barulho?'],
      ['Quem não conta, e por quê', 'Em recarga, fora da visão, sem função de drop: dito, não cobrado.'],
    ],
  },
  {
    id: 'defesas',
    n: '2.0',
    label: 'Defesas',
    title: 'Eles entraram. Quem segurou?',
    lead: 'O engage deles aliado a aliado: quem foi pego, quem soltou a defensiva e em quanto tempo.',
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
    lead: 'O ritmo a cada 5 s e cada aliança dos dois lados: dá para ver o minuto em que a luta virou. E quando o grupo montou e saiu sob pressão, quem ficou a pé e morreu depois.',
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
    title: 'E você, jogou bem?',
    lead: 'Uma página só sua: seus números contra a guilda e contra quem jogou a mesma função. Você sabe o que melhorar antes da próxima luta.',
    points: [
      ['Pontos fortes e de atenção', 'O que você fez acima da média e o que pesou, em frases curtas.'],
      ['Cada skill na linha do tempo', 'Quando usou cada skill, em cada drop e em cada engage.'],
      ['Um link para mandar', 'Cada jogador tem o seu link: o feedback vai no privado, não no canal da guilda.'],
    ],
  },
]

/** The rest of what the site does, in a grid under the sections (the first one holds the brawl's live piece). */
export const HOME_MORE: [string, string][] = [
  ['Brawl também', 'Sem drop contado? O nosso dano contra a cura deles, quem foi focado e quem estava de fato na luta.'],
  ['Várias lutas juntas', 'Junte até {n} lutas da noite e leia como uma só.'],
  ['Perguntar à IA', 'Mande a luta para o ChatGPT ou o Claude e pergunte. A resposta vem com os números, não com achismo.'],
  ['Um relatório por lado', 'Os dois lados gravaram? Cada um lê a luta do seu ponto de vista.'],
  ['Conferidas no killboard', 'Cada luta é conferida no killboard oficial do Albion; a que não bateu aparece como não confirmada.'],
  ['Sem dado não é erro', 'O que nenhum gravador viu aparece como sem dado. Ninguém leva culpa por falta de gravação.'],
]

/** What the app does (the download page). */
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
  ['Card no Discord', 'Enquanto grava, seu perfil do Discord mostra "Jogando Albion Rage". Dá para desligar em Configs.'],
  ['Português e inglês', 'O app inteiro nos dois idiomas, com a troca no menu.'],
  ['Atualiza sozinho', 'Versão nova? O ícone perto do relógio ganha um aviso, e o app se atualiza com um clique.'],
]
