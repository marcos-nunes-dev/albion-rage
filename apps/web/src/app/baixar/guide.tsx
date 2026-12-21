// The download page's guide: the Windows warning, then the app step by step with screenshots of the
// app itself (its preview mode, scripts/build.ts --preview: a simulated recording, no real players).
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
    shot: { src: '/guia/login.jpg', w: 2076, h: 1000, alt: 'O topo do app gravando, com o botão Entrar com Discord' },
    body: (
      <>
        <p>
          Na primeira vez, clique em <b>Entrar com Discord</b>. É uma vez só: é com essa conta que você envia as lutas para o site.
        </p>
        <p>O app já grava sem login: as gravações ficam no seu PC até você enviar.</p>
      </>
    ),
  },
  {
    title: 'Confira o diagnóstico',
    shot: {
      src: '/guia/diagnostico.jpg',
      w: 1440,
      h: 1018,
      alt: 'Diagnóstico do app: Npcap, captura, jogo, ExitLag/NoPing/VPN e tráfego do jogo, tudo OK',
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
    title: 'Deixe o app aberto: ele grava sozinho',
    shot: {
      src: '/guia/gravando.jpg',
      w: 2076,
      h: 1000,
      alt: 'O topo do app: Gravando, o personagem, a guilda, o mapa e o jogo recebendo',
    },
    body: (
      <>
        <p>
          Não tem sessão para abrir: o app grava o tempo todo enquanto você joga. No topo ele mostra o personagem e a guilda que está vendo,
          o mapa e se o jogo está chegando (<b>recebendo</b>).
        </p>
        <p>Fechar a janela não para nada: o app continua gravando na bandeja, perto do relógio.</p>
      </>
    ),
  },
  {
    title: 'Envie a luta',
    shot: {
      src: '/guia/lutas.jpg',
      w: 2078,
      h: 1127,
      alt: 'Lutas gravadas: uma luta aberta para enviar, com como foi o call e quem callou; as outras enviando, enviadas ou recusadas',
    },
    body: (
      <>
        <p>
          Cada luta de verdade (4 ou mais jogadores de cada lado e 2 ou mais mortes) aparece sozinha em <b>Lutas gravadas</b> quando acaba.
          Em <b>Mortes</b>, todas as mortes que este PC viu, dos dois lados. O placar sai no relatório. Clique em <b>Enviar</b>, diga como
          foi o call (com contagem, sem contagem ou não sei) e, se quiser, quem callou: só ajuda a ler a luta, o relatório nunca diz quem
          marcou. Depois, <b>Enviar luta</b>.
        </p>
        <p>
          Só essa luta sobe. Em <b>Situação</b>: <b>Enviando…</b>, depois <b>Enviada</b>, e <b>Ver relatório</b> abre a luta no site. O app
          guarda os últimos 7 dias: dá para enviar depois.
        </p>
      </>
    ),
  },
  {
    title: 'Abriu o app já dentro do mapa?',
    shot: { src: '/guia/mapa.jpg', w: 2076, h: 1000, alt: 'O topo do app com ATENÇÃO: troque de mapa e o jogo recebendo' },
    body: (
      <>
        <p>
          O jogo só diz em qual mapa você está quando você entra nele. Se o app abriu com você já no mapa da luta, ele grava normalmente,
          mas em <b>Mapa</b> aparece <b>ATENÇÃO: troque de mapa</b> e o app toca um aviso a cada 20 segundos até você trocar.
        </p>
        <p>
          Passe por um portal, entre numa casa ou ilha, e volte: o aviso some. O que já foi gravado não se perde: o site junta a luta com a
          dos outros que gravaram.
        </p>
      </>
    ),
  },
  {
    title: 'Configs',
    shot: {
      src: '/guia/configs.jpg',
      w: 1536,
      h: 2020,
      alt: 'Configurações: pasta das gravações, espaço em disco, iniciar com o Windows, mostrar no Discord',
    },
    body: (
      <>
        <p>
          Em <b>Configs</b>, no menu à esquerda, você escolhe a pasta das gravações e vê quanto espaço o app ocupa: as lutas, a captura
          bruta, o que espera envio e o download de atualização.
        </p>
        <p>
          Se a pasta ficar dentro do OneDrive, o app avisa: o OneDrive pode travar o arquivo enquanto o app grava. Use uma pasta fora dele.
        </p>
        <p>
          Você decide por quanto tempo guardar as gravações (7 dias por padrão) e a captura bruta (1 dia; ela é só para investigar um
          problema e ocupa a maior parte do espaço), e um limite de espaço (3 GB). Passando do limite, o app apaga primeiro o mais antigo. O
          que ainda não subiu nunca é apagado.
        </p>
        <p>
          <b>Iniciar com o Windows</b> (ligado por padrão) abre o app junto com o PC, direto na bandeja e gravando. <b>Limpar tudo</b> apaga
          as gravações deste PC na hora; se algo enviado ainda não subiu, ele pergunta antes.
        </p>
        <p>
          <b>Mostrar no Discord que estou jogando</b> (ligado por padrão) põe "Jogando Albion Rage" no seu perfil do Discord enquanto você
          joga. Sem personagem, guilda nem mapa.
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
          clique em <b>Atualizar agora</b>: ele salva e envia o que estava subindo antes de atualizar.
        </p>
      </>
    ),
  },
]

const STEPS_EN: Step[] = [
  {
    title: 'Sign in with Discord',
    shot: { src: '/guia/en/login.jpg', w: 2076, h: 1000, alt: 'The top of the app, recording, with the Sign in with Discord button' },
    body: (
      <>
        <p>
          The first time, click <b>Sign in with Discord</b>. Only once: this is the account you send fights to the site with.
        </p>
        <p>The app already records without signing in: the recordings stay on your PC until you send them.</p>
      </>
    ),
  },
  {
    title: 'Check the checkup',
    shot: {
      src: '/guia/en/diagnostico.jpg',
      w: 1440,
      h: 1018,
      alt: "The app's checkup: Npcap, capture, game, ExitLag/NoPing/VPN and game traffic, all OK",
    },
    body: (
      <>
        <p>
          The first time, the app opens the <b>Checkup</b>: it checks step by step what it needs to record (Npcap, the capture, the game,
          ExitLag/NoPing/VPN, the character, the account and the server) and tells you what to do about each problem.
        </p>
        <p>
          Without Npcap, the <b>Install Npcap</b> button downloads the official installer and opens it (close Albion first: the install
          restarts the network). The checkup is always under <b>Checkup</b>, in the menu on the left, and updates by itself while open.
        </p>
      </>
    ),
  },
  {
    title: 'Keep the app open: it records by itself',
    shot: {
      src: '/guia/en/gravando.jpg',
      w: 2076,
      h: 1000,
      alt: 'The top of the app: Recording, the character, the guild, the map and the game receiving',
    },
    body: (
      <>
        <p>
          There is no session to open: the app records all the time while you play. On top it shows the character and guild it sees, the map
          and whether the game is coming in (<b>receiving</b>).
        </p>
        <p>Closing the window stops nothing: the app keeps recording in the tray, next to the clock.</p>
      </>
    ),
  },
  {
    title: 'Send the fight',
    shot: {
      src: '/guia/en/lutas.jpg',
      w: 2078,
      h: 1127,
      alt: 'Recorded fights: one fight open to send, with how the call went and who called; the others sending, sent or refused',
    },
    body: (
      <>
        <p>
          Every real fight (4 or more players on each side and 2 or more deaths) shows up by itself in <b>Recorded fights</b> when it ends.
          <b>Deaths</b> is every death this PC saw, both sides. The score is in the report. Click <b>Send</b>, say how the call went (with a
          count, no count or don't know) and, if you want, who called: it only helps read the fight, the report never says who marked it.
          Then <b>Send fight</b>.
        </p>
        <p>
          Only that fight goes up. Under <b>Status</b>: <b>Sending…</b>, then <b>Sent</b>, and <b>View report</b> opens the fight on the
          site. The app keeps the last 7 days: you can send later.
        </p>
      </>
    ),
  },
  {
    title: 'Opened the app inside the map already?',
    shot: { src: '/guia/en/mapa.jpg', w: 2076, h: 1000, alt: 'The top of the app with WARNING: change map and the game receiving' },
    body: (
      <>
        <p>
          The game only says which map you are in when you enter it. If the app opened with you already in the fight's map, it records
          normally, but <b>Map</b> shows <b>WARNING: change map</b> and the app plays a sound every 20 seconds until you do.
        </p>
        <p>
          Go through a portal, enter a house or island, and come back: the warning goes away. Nothing recorded is lost: the site joins the
          fight with the others who recorded it.
        </p>
      </>
    ),
  },
  {
    title: 'Settings',
    shot: {
      src: '/guia/en/configs.jpg',
      w: 1536,
      h: 1982,
      alt: 'Settings: recordings folder, disk space, start with Windows, show on Discord',
    },
    body: (
      <>
        <p>
          In <b>Settings</b>, in the menu on the left, you pick the recordings folder and see how much space the app takes: the fights, the
          raw capture, what waits to upload and the update download.
        </p>
        <p>
          If the folder is inside OneDrive, the app warns you: OneDrive can lock the file while the app writes it. Use a folder outside it.
        </p>
        <p>
          You decide how long to keep the recordings (7 days by default) and the raw capture (1 day; it is only for looking into a problem
          and takes most of the space), and a space limit (3 GB). Past the limit, the app deletes the oldest first. What has not gone up yet
          is never deleted.
        </p>
        <p>
          <b>Start with Windows</b> (on by default) opens the app with the PC, straight to the tray and recording. <b>Clear all</b> deletes
          this PC's recordings right away; if something you sent has not gone up yet, it asks first.
        </p>
        <p>
          <b>Show on Discord that I'm playing</b> (on by default) puts "Playing Albion Rage" on your Discord profile while you play. No
          character, guild or map.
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
      alt: "The PT/EN switch in the menu, the app's icon with the update badge next to the clock, and the notice in the app",
    },
    body: (
      <>
        <p>
          The app speaks Portuguese and English: switch at <b>PT | EN</b>, at the bottom of the menu on the left (the first time it follows
          the Windows language).
        </p>
        <p>
          When a new version is out, the app's icon next to the clock gets a yellow <b>!</b>, even with the window closed. Open the app and
          click <b>Update now</b>: it saves and sends what was going up before updating.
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
