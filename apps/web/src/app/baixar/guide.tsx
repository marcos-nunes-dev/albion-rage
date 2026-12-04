// The download page's guide: the Windows warning, then the app step by step with screenshots of the
// app itself (its preview mode, scripts/build.ts --preview: a simulated session, no real players).
// The steps are rich text (bold labels of the app's own buttons), so each language has its own copy
// and its own screenshots (/guia/en: the app in English, PT | EN since 0.8.2).

import { type Lang, translator } from '@ang/i18n'
import type { ReactNode } from 'react'
import { REPO_URL } from '../../components/open-source'

interface Step {
  title: string
  shot: { src: string; w: number; h: number; alt: string }
  body: ReactNode
}

const STEPS: Step[] = [
  {
    title: 'Entre com o Discord',
    shot: { src: '/guia/login.jpg', w: 2076, h: 752, alt: 'Tela inicial do app com o botão Entrar com Discord' },
    body: (
      <>
        <p>
          Na primeira vez, clique em <b>Entrar com Discord</b>. É uma vez só: é o que deixa você abrir sessões, entrar nelas e enviar as
          gravações.
        </p>
        <p>
          O app já grava sem login, mas as gravações ficam só no seu PC até você entrar numa sessão. Na lateral, <b>Gravações</b> mostra o
          que foi salvo.
        </p>
      </>
    ),
  },
  {
    title: 'Confira o diagnóstico',
    shot: {
      src: '/guia/diagnostico.jpg',
      w: 1440,
      h: 1120,
      alt: 'Diagnóstico do app: Npcap, captura, jogo, ExitLag/VPN, personagem, conta e servidor',
    },
    body: (
      <>
        <p>
          Na primeira vez o app abre o <b>Diagnóstico</b>: ele confere passo a passo o que precisa para gravar (Npcap, a captura, o jogo,
          ExitLag/NoPing/VPN, o personagem, a conta e o servidor) e diz o que fazer em cada problema.
        </p>
        <p>
          Sem o Npcap, o botão <b>Instalar o Npcap</b> baixa o instalador oficial e abre (feche o Albion antes: a instalação reinicia a
          rede). O diagnóstico fica sempre em <b>Diagnóstico</b>, no menu à esquerda, e se atualiza sozinho enquanto está aberto.
        </p>
      </>
    ),
  },
  {
    title: 'Abra a sessão (caller)',
    shot: {
      src: '/guia/abrir.jpg',
      w: 1716,
      h: 1286,
      alt: 'Formulário Abrir sessão: comp, Sou o caller desta luta, sinal de drop e senhas',
    },
    body: (
      <>
        <p>Quem chama a luta abre a sessão. O restante da guilda entra nela pelo link.</p>
        <dl className="guide-terms">
          <div>
            <dt>Comp</dt>
            <dd>
              Diz quais armas fazem qual função (pierce, perma, engage…), a ordem do drop e as reações de defesa. A análise usa isso para
              dizer se cada drop saiu na ordem certa e quem podia ter dropado e não dropou. Sem uma comp sua, use a <b>ZvZ genérica</b>: ela
              já conhece as armas e itens de ZvZ e acha os drops de qualquer comp. Em <b>Comps</b> você cria a sua, edita um modelo ou
              importa o arquivo que outro caller mandou.
            </dd>
          </div>
          <div>
            <dt>Sou o caller desta luta</dt>
            <dd>Marque se é você quem chama os drops. Se não for, veja o próximo passo.</dd>
          </div>
          <div>
            <dt>Seu sinal de drop</dt>
            <dd>
              Uma skill (com qualquer arma) ou uma tecla que você usa na hora do call. Cada vez que você usa, o app marca um{' '}
              <b>provável drop</b>: isso ajuda a análise a achar os drops certos, mas não aparece no relatório. A tecla funciona mesmo com o
              Discord silenciado.
            </dd>
          </div>
          <div>
            <dt>Senhas (opcional)</dt>
            <dd>
              A <b>senha da sessão</b> é pedida para entrar na sessão e para ver o relatório completo no site; vazia, a sessão é aberta. A{' '}
              <b>senha do caller</b> também libera o relatório e permite excluí-lo do site depois.
            </dd>
          </div>
        </dl>
      </>
    ),
  },
  {
    title: 'Não é você quem chama?',
    shot: { src: '/guia/abrir-sem-caller.jpg', w: 1716, h: 662, alt: 'Abrir sessão com Sou o caller desta luta desmarcado' },
    body: (
      <>
        <p>
          Desmarque <b>Sou o caller desta luta</b>. Você abre e gerencia a sessão, mas suas skills não contam como call.
        </p>
        <p>
          Depois de conectado, marque na lista de gravadores quem é o <b>Caller</b> (e quem faz a <b>Defesa</b>). Se quiser entregar a
          sessão de vez, use <b>Passar a sessão</b> na linha do jogador: ele passa a gerenciá-la.
        </p>
      </>
    ),
  },
  {
    title: 'A sessão aberta',
    shot: { src: '/guia/sessao.jpg', w: 2208, h: 1120, alt: 'Sessão aberta: código, botões, sinal de drop, encerrar e contadores' },
    body: (
      <>
        <ul className="guide-list">
          <li>
            <b>Código da sessão</b>: é com ele que os jogadores entram. <b>Copiar link</b> copia o convite para mandar no Discord; quem
            clica cai direto no app. <b>Novo código</b> troca o código se ele vazou (o antigo para de funcionar).
          </li>
          <li>
            <b>Relatório</b> abre no site o relatório desta sessão, que vai sendo atualizado conforme as gravações chegam.
          </li>
          <li>
            As etiquetas mostram os outros <b>callers</b> e quem está na <b>defesa</b>. <b>Não sou o caller</b> tira você dos callers sem
            fechar a sessão.
          </li>
          <li>
            <b>Seu sinal de drop</b> fica aqui para ajustar durante a luta; <b>Call registrada</b> pisca quando o app captou seu sinal.
          </li>
          <li>
            Os contadores mostram quantos estão <b>gravando na luta</b> (e em qual mapa), quantos estão <b>com problema</b> e quantos
            jogadores da luta estão <b>sem o app</b>. Logo abaixo vêm os avisos do que fazer.
          </li>
        </ul>
      </>
    ),
  },
  {
    title: 'Quem está gravando',
    shot: { src: '/guia/gravadores.jpg', w: 2076, h: 1088, alt: 'Lista de gravadores com status, papéis e ações' },
    body: (
      <>
        <p>A lista mostra cada jogador da sessão, com os problemas primeiro e o que pedir para ele fazer:</p>
        <ul className="guide-list">
          <li>
            <b>Gravando</b>: tudo certo. <b>Em outro mapa</b>: não conta na luta atual.
          </li>
          <li>
            <b>Gravando, sem saber o mapa</b>: abriu o app já dentro do mapa. Grava normalmente, mas peça para trocar de mapa uma vez.
          </li>
          <li>
            <b>Sem tráfego do jogo</b>: o app não vê o jogo, quase sempre por NoPing, WTFast ou VPN (o ExitLag funciona).{' '}
            <b>Captura não iniciou</b>: falta o Npcap ou a permissão do Windows.
          </li>
          <li>
            <b>App desatualizado</b>: peça para atualizar. <b>Caiu</b>: o app fechou ou perdeu a internet.
          </li>
          <li>
            Em <b>Papéis</b>, clique em <b>Caller</b> ou <b>Defesa</b> para marcar quem chama o drop e quem chama a defesa. <b>Remover</b>{' '}
            tira o jogador da sessão.
          </li>
        </ul>
        <p>
          Mais abaixo, <b>Na luta sem o app</b> lista quem estava lutando com vocês e não está gravando, com um botão para copiar o convite.
        </p>
      </>
    ),
  },
  {
    title: 'Entre numa sessão (jogador)',
    shot: { src: '/guia/convite.jpg', w: 1716, h: 476, alt: 'Convite aberto no app com o código da sessão' },
    body: (
      <>
        <p>
          Clique no link que o caller mandou: o app abre com o código preenchido. Ou cole o código (ou o link) em <b>Entrar numa sessão</b>,
          na tela inicial.
        </p>
        <p>
          Se a sessão tiver senha, o app pede a <b>senha da sessão</b>. Depois disso é só jogar: suas gravações sobem sozinhas no fim de
          cada luta.
        </p>
      </>
    ),
  },
  {
    title: 'Dentro da sessão (jogador)',
    shot: { src: '/guia/membro.jpg', w: 2208, h: 880, alt: 'Visão do jogador dentro da sessão: papel, sinais e botões' },
    body: (
      <>
        <ul className="guide-list">
          <li>
            O topo mostra de quem é a sessão, <b>seu papel</b> e quem são os callers e a defesa.
          </li>
          <li>
            Se o caller marcou você como <b>Caller</b>, aparece o seu sinal de drop. Se marcou como <b>Defesa</b>, aparece o{' '}
            <b>sinal de defesa</b>: a skill da sua reação (ex.: Demon Armor na armadura) ou uma tecla, para o app marcar o momento da
            defesa.
          </li>
          <li>
            <b>Abrir relatório</b> leva ao relatório da sessão no site. <b>Sair da sessão</b> para de enviar suas gravações para ela.
          </li>
          <li>
            <b>Você</b> mostra o personagem, a guilda e o mapa que o app está vendo: se estiver errado, troque de mapa para ele atualizar.
          </li>
        </ul>
      </>
    ),
  },
  {
    title: 'Abriu o app já dentro do mapa?',
    shot: { src: '/guia/mapa.jpg', w: 1716, h: 548, alt: 'Cartão Você com ATENÇÃO: troque de mapa e o jogo recebendo' },
    body: (
      <>
        <p>
          O jogo só diz em qual mapa você está quando você entra nele. Se o app abriu com você já no mapa da luta, ele grava normalmente,
          mas em <b>Mapa</b> aparece <b>ATENÇÃO: troque de mapa</b> e o app toca um aviso a cada 20 segundos até você trocar.
        </p>
        <p>
          Passe por um portal, entre numa casa ou ilha, e volte: o aviso some. O que já foi gravado não se perde: o site junta a luta com a
          dos outros que gravaram. Em <b>Jogo</b>, <b>recebendo</b> mostra que o app está vendo o jogo.
        </p>
      </>
    ),
  },
  {
    title: 'Encerre a sessão',
    shot: { src: '/guia/encerrar.jpg', w: 1022, h: 362, alt: 'Cartão Encerrar com os botões Encerrar sessão e Excluir do site' },
    body: (
      <>
        <p>
          No fim da noite, o caller clica em <b>Encerrar sessão</b>: ela para de receber gravações e o relatório continua no site.
        </p>
        <p>
          <b>Excluir do site</b> tira a sessão do site para todos (os dados ficam guardados). Os botões pedem uma confirmação: clique de
          novo em <b>Confirmar?</b>. O jogador que só quer sair usa <b>Sair da sessão</b>.
        </p>
      </>
    ),
  },
  {
    title: 'Esqueceu de abrir a sessão?',
    shot: {
      src: '/guia/esquecida.jpg',
      w: 1444,
      h: 1176,
      alt: 'Lutas gravadas sem sessão: a luta escolhida com comp, caller e o botão Enviar luta',
    },
    body: (
      <>
        <p>
          O app grava o tempo todo, mesmo sem sessão, e guarda as gravações dos últimos 7 dias no seu PC. Em <b>Gravações</b>,{' '}
          <b>Lutas gravadas sem sessão</b> lista as lutas achadas: escolha uma, marque quem chamou os drops e clique em <b>Enviar luta</b>.
        </p>
        <p>
          Só essa luta sobe, numa sessão criada para o horário dela, e o relatório sai igual. A luta que acabou de acontecer aparece sem
          fechar o jogo: clique em <b>Procurar de novo</b>.
        </p>
      </>
    ),
  },
  {
    title: 'Idioma e atualizações',
    shot: {
      src: '/guia/atualizacoes.jpg',
      w: 2208,
      h: 386,
      alt: 'O seletor PT/EN no menu, o ícone do app com o aviso de atualização perto do relógio e o aviso no app',
    },
    body: (
      <>
        <p>
          O app fala português e inglês: troque em <b>PT | EN</b>, no pé do menu à esquerda (na primeira vez ele segue o idioma do Windows).
        </p>
        <p>
          Quando sai uma versão nova, o ícone do app perto do relógio ganha um <b>!</b> amarelo, mesmo com a janela fechada. Abra o app e
          clique em <b>Atualizar agora</b>: ele salva e envia o que gravou antes de atualizar.
        </p>
      </>
    ),
  },
]

const STEPS_EN: Step[] = [
  {
    title: 'Sign in with Discord',
    shot: { src: '/guia/en/login.jpg', w: 2076, h: 752, alt: "The app's start screen with the Sign in with Discord button" },
    body: (
      <>
        <p>
          The first time, click <b>Sign in with Discord</b>. It's a one-time step: it lets you open sessions, join them and upload your
          recordings.
        </p>
        <p>
          The app records without signing in too, but the recordings stay on your PC until you join a session. In the sidebar,{' '}
          <b>Recordings</b> shows what was saved.
        </p>
      </>
    ),
  },
  {
    title: 'Check the checkup',
    shot: {
      src: '/guia/en/diagnostico.jpg',
      w: 1440,
      h: 1120,
      alt: "The app's checkup: Npcap, capture, game, ExitLag/VPN, character, account and server",
    },
    body: (
      <>
        <p>
          The first time, the app opens the <b>Checkup</b>: it goes step by step through what it needs to record (Npcap, the capture, the
          game, ExitLag/NoPing/VPN, the character, the account and the server) and says what to do about each problem.
        </p>
        <p>
          Without Npcap, the <b>Install Npcap</b> button downloads the official installer and opens it (close Albion first: the install
          restarts the network). The checkup is always under <b>Checkup</b> in the left menu, and it refreshes on its own while open.
        </p>
      </>
    ),
  },
  {
    title: 'Open the session (caller)',
    shot: {
      src: '/guia/en/abrir.jpg',
      w: 1716,
      h: 1286,
      alt: 'The Open session form: comp, I am the caller of this fight, drop signal and passwords',
    },
    body: (
      <>
        <p>Whoever calls the fight opens the session. The rest of the guild joins it through the link.</p>
        <dl className="guide-terms">
          <div>
            <dt>Comp</dt>
            <dd>
              Tells which weapons play which role (pierce, perma, engage…), the drop order and the defensive reactions. The analysis uses it
              to tell whether each drop went out in the right order and who could have dropped but didn't. Without a comp of your own, use{' '}
              <b>ZvZ genérica</b> (the generic ZvZ comp; templates keep their Portuguese names): it already knows the ZvZ weapons and items
              and finds the drops of any comp. Under <b>Comps</b> you create your own, edit a template or import the file another caller
              sent you.
            </dd>
          </div>
          <div>
            <dt>I am the caller of this fight</dt>
            <dd>Tick it if you are the one calling the drops. If not, see the next step.</dd>
          </div>
          <div>
            <dt>Your drop signal</dt>
            <dd>
              A skill (on any weapon) or a key you press when you call. Every time you use it, the app marks a <b>likely drop</b>: it helps
              the analysis find the right drops, but it doesn't show in the report. The key works even with Discord muted.
            </dd>
          </div>
          <div>
            <dt>Passwords (optional)</dt>
            <dd>
              The <b>session password</b> is asked to join the session and to see the full report on the site; empty, the session is open.
              The <b>caller password</b> also unlocks the report and lets you remove it from the site later.
            </dd>
          </div>
        </dl>
      </>
    ),
  },
  {
    title: "You're not the one calling?",
    shot: { src: '/guia/en/abrir-sem-caller.jpg', w: 1716, h: 662, alt: 'Open session with I am the caller of this fight unticked' },
    body: (
      <>
        <p>
          Untick <b>I am the caller of this fight</b>. You open and manage the session, but your skills don't count as calls.
        </p>
        <p>
          Once connected, mark in the recorder list who the <b>Caller</b> is (and who does <b>Defense</b>). To hand the session over for
          good, use <b>Hand over the session</b> on the player's row: they become its manager.
        </p>
      </>
    ),
  },
  {
    title: 'The open session',
    shot: { src: '/guia/en/sessao.jpg', w: 2208, h: 1120, alt: 'An open session: code, buttons, drop signal, close and counters' },
    body: (
      <>
        <ul className="guide-list">
          <li>
            <b>Session code</b>: players join with it. <b>Copy link</b> copies the invite to post on Discord; whoever clicks it lands
            straight in the app. <b>New code</b> changes the code if it leaked (the old one stops working).
          </li>
          <li>
            <b>Report</b> opens this session's report on the site, updated as the recordings arrive.
          </li>
          <li>
            The tags show the other <b>callers</b> and who is on <b>defense</b>. <b>I am not the caller</b> takes you off the callers
            without closing the session.
          </li>
          <li>
            <b>Your drop signal</b> stays here to adjust during the fight; <b>Call registered</b> flashes when the app caught your signal.
          </li>
          <li>
            The counters show how many are <b>recording the fight</b> (and on which map), how many <b>with a problem</b> and how many
            players in the fight are <b>without the app</b>. Right below come the tips on what to do.
          </li>
        </ul>
      </>
    ),
  },
  {
    title: "Who's recording",
    shot: { src: '/guia/en/gravadores.jpg', w: 2076, h: 1158, alt: 'Recorder list with status, roles and actions' },
    body: (
      <>
        <p>The list shows every player in the session, problems first, with what to ask them to do:</p>
        <ul className="guide-list">
          <li>
            <b>Recording</b>: all good. <b>On another map</b>: doesn't count in the current fight.
          </li>
          <li>
            <b>Recording, map unknown</b>: opened the app already inside the map. It records normally, but ask them to change map once.
          </li>
          <li>
            <b>No game traffic</b>: the app can't see the game, almost always because of NoPing, WTFast or a VPN (ExitLag works).{' '}
            <b>Capture did not start</b>: Npcap or the Windows permission is missing.
          </li>
          <li>
            <b>App outdated</b>: ask them to update. <b>Dropped</b>: the app closed or lost its connection.
          </li>
          <li>
            Under <b>Roles</b>, click <b>Caller</b> or <b>Defense</b> to mark who calls the drop and who calls the defense. <b>Remove</b>{' '}
            takes the player out of the session.
          </li>
        </ul>
        <p>
          Further down, <b>In the fight without the app</b> lists who was fighting with you and isn't recording, with a button to copy the
          invite.
        </p>
      </>
    ),
  },
  {
    title: 'Join a session (player)',
    shot: { src: '/guia/en/convite.jpg', w: 1716, h: 476, alt: 'An invite opened in the app with the session code' },
    body: (
      <>
        <p>
          Click the link the caller sent: the app opens with the code filled in. Or paste the code (or the link) into <b>Join a session</b>{' '}
          on the start screen.
        </p>
        <p>
          If the session has a password, the app asks for the <b>session password</b>. After that, just play: your recordings upload on
          their own at the end of each fight.
        </p>
      </>
    ),
  },
  {
    title: 'Inside the session (player)',
    shot: { src: '/guia/en/membro.jpg', w: 2208, h: 880, alt: "The player's view inside the session: role, signals and buttons" },
    body: (
      <>
        <ul className="guide-list">
          <li>
            The top shows whose session it is, <b>your role</b> and who the callers and the defense are.
          </li>
          <li>
            If the caller marked you as <b>Caller</b>, your drop signal shows up. If they marked you as <b>Defense</b>, the{' '}
            <b>defense signal</b> shows up: the skill of your reaction (e.g. Demon Armor on the chest) or a key, so the app marks the moment
            of the defense.
          </li>
          <li>
            <b>Open report</b> takes you to the session's report on the site. <b>Leave the session</b> stops sending your recordings to it.
          </li>
          <li>
            <b>You</b> shows the character, guild and map the app sees: if it's wrong, change maps so it updates.
          </li>
        </ul>
      </>
    ),
  },
  {
    title: 'Opened the app inside the map already?',
    shot: { src: '/guia/en/mapa.jpg', w: 1716, h: 512, alt: 'The You card with WARNING: change map and the game receiving' },
    body: (
      <>
        <p>
          The game only says which map you are on when you enter it. If the app opened with you already on the fight's map, it records
          normally, but <b>Map</b> shows <b>WARNING: change map</b> and the app beeps every 20 seconds until you do.
        </p>
        <p>
          Go through a portal, enter a house or island, and come back: the warning goes away. Nothing recorded is lost: the site joins the
          fight with the others who recorded it. Under <b>Game</b>, <b>receiving</b> shows the app is seeing the game.
        </p>
      </>
    ),
  },
  {
    title: 'Close the session',
    shot: { src: '/guia/en/encerrar.jpg', w: 1022, h: 362, alt: 'The End card with the End session and Delete from the site buttons' },
    body: (
      <>
        <p>
          At the end of the night, the caller clicks <b>End session</b>: it stops receiving recordings and the report stays on the site.
        </p>
        <p>
          <b>Delete from the site</b> takes the session off the site for everyone (the data is kept). The buttons ask for confirmation:
          click <b>Confirm?</b> again. A player who just wants to leave uses <b>Leave the session</b>.
        </p>
      </>
    ),
  },
  {
    title: 'Forgot to open the session?',
    shot: {
      src: '/guia/en/esquecida.jpg',
      w: 1444,
      h: 1176,
      alt: 'Fights recorded without a session: the chosen fight with comp, caller and the Send fight button',
    },
    body: (
      <>
        <p>
          The app records all the time, even without a session, and keeps the last 7 days of recordings on your PC. Under <b>Recordings</b>,{' '}
          <b>Fights recorded without a session</b> lists the fights it found: pick one, mark who called the drops and click{' '}
          <b>Send fight</b>.
        </p>
        <p>
          Only that fight is uploaded, in a session created for its time, and the report comes out the same. The fight that just ended shows
          up without closing the game: click <b>Search again</b>.
        </p>
      </>
    ),
  },
  {
    title: 'Language and updates',
    shot: {
      src: '/guia/en/atualizacoes.jpg',
      w: 2208,
      h: 386,
      alt: "The PT/EN switch in the menu, the app's icon with the update badge next to the clock, and the banner in the app",
    },
    body: (
      <>
        <p>
          The app speaks Portuguese and English: switch with <b>PT | EN</b> at the foot of the left menu (the first time it follows Windows'
          language).
        </p>
        <p>
          When a new version is out, the app's icon next to the clock gets a yellow <b>!</b>, even with the window closed. Open the app and
          click <b>Update now</b>: it saves and uploads what it recorded before updating.
        </p>
      </>
    ),
  },
]

export function SmartScreen({ lang = 'pt' }: { lang?: Lang }) {
  const t = translator(lang)
  return (
    <section className="wrap smartscreen reveal">
      <div className="ss-art" aria-hidden="true">
        <div className="ss-dialog">
          <b>{t('O Windows protegeu o computador')}</b>
          <p>{t('O Microsoft Defender SmartScreen impediu a inicialização de um aplicativo não reconhecido…')}</p>
          <span className="ss-more">{t('Mais informações')}</span>
          <div className="ss-buttons">
            <span className="ss-run">{t('Executar assim mesmo')}</span>
            <span>{t('Não executar')}</span>
          </div>
        </div>
      </div>
      <div className="ss-copy">
        <span className="fig-label">{t('Antes de instalar')}</span>
        <h2>{t('"Aplicativo não reconhecido"?')}</h2>
        {lang === 'en' ? (
          <>
            <p>
              Windows shows this warning for programs that haven't paid for a code-signing certificate, which Microsoft charges for every
              year for an app to be &quot;recognized&quot;. Albion Rage is free and we won't pay that fee, so the warning shows up.
            </p>
            <p>
              Click <b>More info</b> and then <b>Run anyway</b>. And you don't have to trust it blindly: the code is{' '}
              <a href={REPO_URL} target="_blank" rel="noreferrer">
                open on GitHub
              </a>
              , anyone can check what the app does. It only reads the game's network traffic, like damage meters do.
            </p>
          </>
        ) : (
          <>
            <p>
              O Windows mostra esse aviso para programas que não pagaram por um certificado de assinatura, o que a Microsoft cobra todo ano
              para um app ser &quot;reconhecido&quot;. O Albion Rage é gratuito e não vamos pagar esse valor, então o aviso aparece.
            </p>
            <p>
              Clique em <b>Mais informações</b> e depois em <b>Executar assim mesmo</b>. E não precisa confiar no escuro: o código é{' '}
              <a href={REPO_URL} target="_blank" rel="noreferrer">
                aberto no GitHub
              </a>
              , qualquer um pode conferir o que o app faz. Ele só lê o tráfego de rede do jogo, como os damage meters.
            </p>
          </>
        )}
      </div>
    </section>
  )
}

export function Guide({ lang = 'pt' }: { lang?: Lang }) {
  const t = translator(lang)
  const steps = lang === 'en' ? STEPS_EN : STEPS
  return (
    <section className="wrap guide" id="como-usar">
      <h2 className="reveal">
        {t('Como usar.')}
        <br />
        <span>{t('Da instalação à primeira luta gravada.')}</span>
      </h2>
      <ol className="guide-steps">
        {steps.map((s, i) => (
          <li key={s.shot.src} className={s.shot.w / s.shot.h > 1.9 && s.shot.w > 1800 ? 'reveal wide' : 'reveal'}>
            <div className="guide-copy">
              <span className="fig-label">{t('Passo {n}', { n: String(i + 1).padStart(2, '0') })}</span>
              <h3>{s.title}</h3>
              {s.body}
            </div>
            <figure className="window guide-shot">
              {/* biome-ignore lint/performance/noImgElement: static screenshots served as they are */}
              <img src={s.shot.src} width={s.shot.w} height={s.shot.h} alt={s.shot.alt} loading="lazy" style={{ maxWidth: s.shot.w / 2 }} />
            </figure>
          </li>
        ))}
      </ol>
    </section>
  )
}
