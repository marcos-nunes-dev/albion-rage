// The privacy policy and the terms of use (/privacidade, /termos). A legal text is translated as a whole
// document, not sentence by sentence through t(): both languages live here, side by side, so a change
// to one is made to the other in the same place. Facts come from docs/data-catalog.md (what is never
// collected) and docs/app-server-and-site.md (what is sent, kept and public).

import type { Lang } from '@ang/i18n'

export interface LegalSection {
  title: string
  paragraphs: string[]
}

export interface LegalDoc {
  title: string
  lead: string
  sections: LegalSection[]
}

/** When the texts last changed (shown on both pages). */
export const LEGAL_UPDATED = '2026-12-21'

export const PRIVACY: Record<Lang, LegalDoc> = {
  pt: {
    title: 'Política de privacidade',
    lead: 'O que o Albion Rage coleta, o que fica no seu PC, o que vai para o servidor e o que fica público.',
    sections: [
      {
        title: 'Quem somos',
        paragraphs: [
          'O Albion Rage (app para Windows e o site albionrage.com) é um projeto independente e de código aberto, feito por Marcos "Sabio" Nunes. Não é afiliado à Sandbox Interactive nem ao Discord.',
        ],
      },
      {
        title: 'O que o app lê',
        paragraphs: [
          'Só o tráfego de rede do Albion Online no seu PC, de forma passiva, como os damage meters. O app não lê a memória do jogo, não injeta nada e não envia nada ao jogo.',
          'Desse tráfego ele guarda os eventos de luta: nomes de personagens, guildas e alianças, equipamento, skills usadas, dano, cura, controle, mortes e a posição do seu próprio personagem.',
          'Nunca guarda: chat, prata, ouro e fama, correio, banco, mercado, conquistas, dados de hardware do PC nem o seu IP de conexão.',
        ],
      },
      {
        title: 'O que fica no seu PC',
        paragraphs: [
          'As gravações ficam numa pasta do seu PC por 7 dias (dá para mudar o prazo ou apagar tudo em Configs). Nada sai do PC sem você enviar uma luta.',
        ],
      },
      {
        title: 'O que vai para o servidor',
        paragraphs: [
          'Quando você envia uma luta: os eventos só da janela daquela luta e as suas respostas para "Como foi o call?" e "Quem callou".',
          'No login com o Discord: o id, o nome e o avatar da sua conta, e o e-mail que o Discord entrega no login (usado só para a conta, nunca mostrado nem usado para contato).',
          'Do próprio app: a versão, a versão do Windows e os erros que ele encontrar, para manter o app funcionando. Nunca as gravações nem nada do jogo por esse canal.',
        ],
      },
      {
        title: 'O que fica público',
        paragraphs: [
          'O relatório de cada luta enviada fica público no site, com os personagens, guildas e alianças que estavam nela e o que cada um fez. São os mesmos dados que o jogo mostra a quem está por perto e que o killboard oficial publica.',
          'O site nunca mostra quem enviou a luta nem quem deu o call. Os relatórios ficam no site e não são apagados.',
        ],
      },
      {
        title: 'Discord',
        paragraphs: [
          'O login usa o Discord (OAuth): o Albion Rage nunca vê a sua senha.',
          'Com o Discord aberto, o app mostra "Jogando Albion Rage" no seu perfil enquanto você joga, com o tempo e um link para o site; sem personagem, guilda nem mapa. O app fala só com o Discord do seu PC (pelo canal local dele); nada disso passa pelo nosso servidor. Vem ligado e dá para desligar nas Configs do app.',
        ],
      },
      {
        title: 'O site',
        paragraphs: [
          'Sem anúncios, sem rastreadores e sem analytics. O site guarda só o idioma escolhido (cookie), o tema claro/escuro (no navegador) e, para envios antigos com senha, a senha digitada (cookie, só nesse navegador).',
        ],
      },
      {
        title: 'Onde os dados ficam e por quanto tempo',
        paragraphs: [
          'Banco de dados e arquivos na Supabase; o site e a análise rodam na Railway.',
          'Os arquivos de gravação enviados são apagados do servidor 7 dias depois do envio; fica o relatório. Os registros técnicos do app são apagados periodicamente.',
          'Não vendemos nem repassamos dados a ninguém.',
        ],
      },
      {
        title: 'Seus pedidos',
        paragraphs: [
          'Para ver os dados da sua conta ou pedir que ela seja removida, fale no Discord: marcosnunes_. Os relatórios públicos não ligam ninguém a quem enviou a luta.',
        ],
      },
      {
        title: 'Mudanças',
        paragraphs: ['Quando esta política mudar, a data no topo muda junto.'],
      },
    ],
  },
  en: {
    title: 'Privacy policy',
    lead: 'What Albion Rage collects, what stays on your PC, what goes to the server and what is public.',
    sections: [
      {
        title: 'Who we are',
        paragraphs: [
          'Albion Rage (the Windows app and the site albionrage.com) is an independent, open source project made by Marcos "Sabio" Nunes. It is not affiliated with Sandbox Interactive or Discord.',
        ],
      },
      {
        title: 'What the app reads',
        paragraphs: [
          "Only Albion Online's network traffic on your PC, passively, like damage meters do. The app does not read the game's memory, injects nothing and sends nothing to the game.",
          'From that traffic it keeps fight events: character, guild and alliance names, gear, skills used, damage, healing, crowd control, deaths and the position of your own character.',
          "It never keeps: chat, silver, gold and fame, mail, bank, market, achievements, your PC's hardware data or your connection IP.",
        ],
      },
      {
        title: 'What stays on your PC',
        paragraphs: [
          'Recordings stay in a folder on your PC for 7 days (you can change that or clear everything in Settings). Nothing leaves your PC unless you send a fight.',
        ],
      },
      {
        title: 'What goes to the server',
        paragraphs: [
          'When you send a fight: the events of that fight\'s window only, and your answers to "How did the call go?" and "Who called".',
          "When you sign in with Discord: your account's id, name and avatar, and the e-mail Discord hands over at sign-in (used for the account only, never shown or used to contact you).",
          'From the app itself: its version, the Windows version and the errors it runs into, to keep the app working. Never the recordings or anything from the game through this channel.',
        ],
      },
      {
        title: 'What is public',
        paragraphs: [
          "Each sent fight's report is public on the site, with the characters, guilds and alliances that were in it and what each one did. It is the same data the game shows to anyone nearby and the official killboard publishes.",
          'The site never shows who sent the fight or who called it. Reports stay on the site and are not deleted.',
        ],
      },
      {
        title: 'Discord',
        paragraphs: [
          'Sign-in uses Discord (OAuth): Albion Rage never sees your password.',
          'With Discord open, the app shows "Playing Albion Rage" on your profile while you play, with the time and a link to the site; no character, guild or map. The app talks only to the Discord app on your PC (through its local channel); none of it passes through our server. It is on by default and you can turn it off in the app\'s Settings.',
        ],
      },
      {
        title: 'The site',
        paragraphs: [
          'No ads, no trackers and no analytics. The site keeps only your chosen language (a cookie), the light/dark theme (in the browser) and, for old password-protected sends, the password you typed (a cookie, in that browser only).',
        ],
      },
      {
        title: 'Where data lives and for how long',
        paragraphs: [
          'Database and files on Supabase; the site and the analysis run on Railway.',
          "Uploaded recording files are deleted from the server 7 days after the send; the report stays. The app's technical records are deleted periodically.",
          'We do not sell or hand data to anyone.',
        ],
      },
      {
        title: 'Your requests',
        paragraphs: [
          "To see your account's data or ask for it to be removed, reach out on Discord: marcosnunes_. Public reports do not link anyone to who sent the fight.",
        ],
      },
      {
        title: 'Changes',
        paragraphs: ['When this policy changes, the date at the top changes with it.'],
      },
    ],
  },
}

export const TERMS: Record<Lang, LegalDoc> = {
  pt: {
    title: 'Termos de uso',
    lead: 'As regras para usar o app e o site do Albion Rage.',
    sections: [
      {
        title: 'Aceite',
        paragraphs: ['Ao usar o app ou o site, você concorda com estes termos e com a política de privacidade. Se não concorda, não use.'],
      },
      {
        title: 'O que é o Albion Rage',
        paragraphs: [
          'Uma ferramenta gratuita e de código aberto que grava e analisa lutas do Albion Online. Não é afiliada à Sandbox Interactive nem ao Discord. Albion Online é marca da Sandbox Interactive.',
        ],
      },
      {
        title: 'Uso do app',
        paragraphs: [
          'O app só escuta o tráfego de rede do jogo: não lê memória, não injeta nada, não envia pacotes e não automatiza nada.',
          'Mesmo assim, as regras do Albion Online são da Sandbox Interactive e podem mudar. Seguir os termos do jogo é responsabilidade de quem joga.',
        ],
      },
      {
        title: 'Sua conta e o que você envia',
        paragraphs: [
          'A conta é a do seu Discord e cada envio fica ligado a ela.',
          'Ao enviar uma luta, você autoriza que o relatório dela seja publicado no site, sem prazo, e que os dados sejam usados para melhorar a análise.',
          'Não envie gravações alteradas ou falsas, não tente burlar os limites do servidor e não use o site ou o servidor de forma automatizada que atrapalhe outros jogadores.',
        ],
      },
      {
        title: 'Os relatórios',
        paragraphs: [
          'Os números e as leituras são calculados automaticamente a partir do que foi gravado e podem errar. Confira antes de cobrar alguém por eles.',
        ],
      },
      {
        title: 'Sem garantia',
        paragraphs: [
          'O app e o site são oferecidos como estão, sem garantia de funcionamento, disponibilidade ou exatidão. Na medida permitida pela lei, o Albion Rage não responde por danos causados pelo uso deles.',
        ],
      },
      {
        title: 'Suspensão e mudanças',
        paragraphs: [
          'Contas que abusem do serviço podem ser bloqueadas. O serviço pode mudar ou ser encerrado, e estes termos podem ser atualizados: a data no topo mostra a versão.',
        ],
      },
      {
        title: 'Código aberto',
        paragraphs: ['O código está no GitHub sob a licença GPL-3.0, que vale para o uso do código.'],
      },
      {
        title: 'Contato',
        paragraphs: ['Dúvidas sobre estes termos: Discord marcosnunes_.'],
      },
    ],
  },
  en: {
    title: 'Terms of use',
    lead: "The rules for using Albion Rage's app and site.",
    sections: [
      {
        title: 'Agreement',
        paragraphs: [
          'By using the app or the site, you agree to these terms and to the privacy policy. If you do not agree, do not use them.',
        ],
      },
      {
        title: 'What Albion Rage is',
        paragraphs: [
          'A free, open source tool that records and analyzes Albion Online fights. It is not affiliated with Sandbox Interactive or Discord. Albion Online is a trademark of Sandbox Interactive.',
        ],
      },
      {
        title: 'Using the app',
        paragraphs: [
          "The app only listens to the game's network traffic: it does not read memory, injects nothing, sends no packets and automates nothing.",
          "Even so, Albion Online's rules belong to Sandbox Interactive and may change. Following the game's terms is up to whoever plays.",
        ],
      },
      {
        title: 'Your account and what you send',
        paragraphs: [
          'Your account is your Discord account and each send is tied to it.',
          'By sending a fight, you allow its report to be published on the site, with no end date, and the data to be used to improve the analysis.',
          "Do not send altered or fake recordings, do not try to get around the server's limits and do not use the site or the server in automated ways that get in other players' way.",
        ],
      },
      {
        title: 'The reports',
        paragraphs: [
          'The numbers and readings are computed automatically from what was recorded and can be wrong. Check before holding someone to them.',
        ],
      },
      {
        title: 'No warranty',
        paragraphs: [
          'The app and the site are provided as is, with no warranty of working, availability or accuracy. To the extent the law allows, Albion Rage is not liable for damage caused by using them.',
        ],
      },
      {
        title: 'Suspension and changes',
        paragraphs: [
          'Accounts that abuse the service may be blocked. The service may change or end, and these terms may be updated: the date at the top shows the version.',
        ],
      },
      {
        title: 'Open source',
        paragraphs: ['The code is on GitHub under the GPL-3.0 license, which governs the use of the code.'],
      },
      {
        title: 'Contact',
        paragraphs: ['Questions about these terms: Discord marcosnunes_.'],
      },
    ],
  },
}
