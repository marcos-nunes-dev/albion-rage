// The download page's guide: the Windows warning, then the app step by step with screenshots of the
// app itself (its preview mode, scripts/build.ts --preview: a simulated session, no real players).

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
    shot: { src: '/guia/login.jpg', w: 2360, h: 960, alt: 'Tela inicial do app com o botão Entrar com Discord' },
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
    title: 'Abra a sessão (caller)',
    shot: {
      src: '/guia/abrir.jpg',
      w: 1444,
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
    shot: { src: '/guia/abrir-sem-caller.jpg', w: 1444, h: 700, alt: 'Abrir sessão com Sou o caller desta luta desmarcado' },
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
            <b>Sem tráfego do jogo</b>: o app não vê o jogo, quase sempre por ExitLag ou VPN. <b>Captura não iniciou</b>: falta o Npcap ou a
            permissão do Windows.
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
    shot: { src: '/guia/convite.jpg', w: 1444, h: 628, alt: 'Convite aberto no app com código e senha da sessão' },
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
]

export function SmartScreen() {
  return (
    <section className="wrap smartscreen reveal">
      <div className="ss-art" aria-hidden="true">
        <div className="ss-dialog">
          <b>O Windows protegeu o computador</b>
          <p>O Microsoft Defender SmartScreen impediu a inicialização de um aplicativo não reconhecido…</p>
          <span className="ss-more">Mais informações</span>
          <div className="ss-buttons">
            <span className="ss-run">Executar assim mesmo</span>
            <span>Não executar</span>
          </div>
        </div>
      </div>
      <div className="ss-copy">
        <span className="fig-label">Antes de instalar</span>
        <h2>&quot;Aplicativo não reconhecido&quot;?</h2>
        <p>
          O Windows mostra esse aviso para programas que não pagaram por um certificado de assinatura, o que a Microsoft cobra todo ano para
          um app ser &quot;reconhecido&quot;. O Albion Rage é gratuito e não vamos pagar esse valor, então o aviso aparece.
        </p>
        <p>
          Clique em <b>Mais informações</b> e depois em <b>Executar assim mesmo</b>. E não precisa confiar no escuro: o código é{' '}
          <a href={REPO_URL} target="_blank" rel="noreferrer">
            aberto no GitHub
          </a>
          , qualquer um pode conferir o que o app faz. Ele só lê o tráfego de rede do jogo, como os damage meters.
        </p>
      </div>
    </section>
  )
}

export function Guide() {
  return (
    <section className="wrap guide" id="como-usar">
      <h2 className="reveal">
        Como usar.
        <br />
        <span>Da instalação à primeira luta gravada.</span>
      </h2>
      <ol className="guide-steps">
        {STEPS.map((s, i) => (
          <li key={s.title} className={s.shot.w / s.shot.h > 1.9 && s.shot.w > 1800 ? 'reveal wide' : 'reveal'}>
            <div className="guide-copy">
              <span className="fig-label">Passo {String(i + 1).padStart(2, '0')}</span>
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
