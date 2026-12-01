import type { Metadata } from 'next'
import { Logo } from '../../components/ui'
import { fmtDate } from '../../lib/battles'
import { publicClient } from '../../lib/supabase'
import { Guide, SmartScreen } from './guide'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Baixar o app' }

const STEPS: [string, string][] = [
  ['Instale o Npcap', 'O leitor de rede que o Windows não traz. Use as opções padrão do instalador.'],
  [
    'Instale o Albion Rage',
    'Se o Windows disser "aplicativo não reconhecido": Mais informações → Executar assim mesmo (veja abaixo por quê).',
  ],
  ['Entre com o Discord', 'Uma vez só. É com essa conta que você entra nas sessões do caller.'],
  ['Abra e jogue', 'O app acha seu personagem e sua guilda sozinho e grava enquanto você joga.'],
]

const FEATURES: [string, string][] = [
  ['Captura passiva', 'Só lê o tráfego de rede do jogo, como os damage meters. Nada é enviado ao Albion.'],
  ['Sessão do caller', 'Um link do caller coloca todo mundo na mesma sessão, com papéis e sinal de drop.'],
  ['Envio automático', 'As gravações sobem no fim de cada luta. Caiu a internet? Elas esperam e sobem depois.'],
  ['Atualiza sozinho', 'Quando sai uma versão nova, o app avisa e se atualiza com um clique.'],
]

const FAQ: [string, string][] = [
  [
    'É seguro? Pode dar ban?',
    'O app não lê a memória do jogo, não injeta nada, não envia pacotes e não automatiza nada: ele só escuta o tráfego de rede, do mesmo jeito que os damage meters e as ferramentas de mercado da comunidade.',
  ],
  [
    'Funciona com ExitLag, NoPing ou VPN?',
    'Não durante as lutas: eles passam o tráfego por um túnel que o app não consegue ler. Desligue para gravar.',
  ],
  [
    'O que é enviado para o servidor?',
    'Só os eventos da luta decodificados (dano, cura, skills, mortes) dos trechos em que você estava numa sessão. Nada do seu PC além disso.',
  ],
  ['Preciso deixar aberto o tempo todo?', 'Só enquanto joga. Ele fica quietinho e grava quando há combate; o envio é automático.'],
]

export default async function Baixar() {
  const db = publicClient()
  const { data: v } = await db.from('app_versions').select('latest, notes, download_url, updated_at').eq('channel', 'stable').maybeSingle()

  return (
    <main>
      <section className="wrap hero hero-s">
        <h1 className="blur-in">
          Grave suas lutas.
          <br />
          <span>Entenda cada drop.</span>
        </h1>
        <div className="hero-row blur-in d1">
          <p className="lead">Instale, entre com o Discord e deixe aberto enquanto joga. O app grava e envia as lutas sozinho.</p>
          <a className="hero-new" href="#como-usar">
            <b>Guia</b> Como usar o app →
          </a>
        </div>
      </section>

      <section className="wrap dl blur-in d2">
        <div className="window dl-card">
          <div className="app-id">
            <span className="app-icon" aria-hidden="true">
              <Logo size={26} />
            </span>
            <div>
              <b>Albion Rage para Windows</b>
              <span className="mono muted">v{v?.latest ?? '—'} · Windows 10 e 11</span>
            </div>
          </div>
          <div className="actions">
            {v?.download_url ? (
              <a className="btn btn-light" href={v.download_url}>
                Baixar instalador
              </a>
            ) : (
              <span className="pill tone-warn">Instalador ainda não publicado</span>
            )}
            <a className="btn btn-dark" href="https://npcap.com/#download" target="_blank" rel="noreferrer">
              Npcap (necessário) ↗
            </a>
          </div>
          {v?.notes ? (
            <div className="dl-notes">
              <span className="mono">Novidades{v.updated_at ? ` · ${fmtDate(v.updated_at)}` : ''}</span>
              <p>{v.notes}</p>
            </div>
          ) : null}
        </div>
        <ol className="steps">
          {STEPS.map(([t, d], i) => (
            <li key={t}>
              <span className="mono">0{i + 1}</span>
              <div>
                <b>{t}</b>
                <p>{d}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <SmartScreen />
      <Guide />

      <section className="wrap cols4 reveal">
        {FEATURES.map(([t, d], i) => (
          <div key={t}>
            <span className="fig-label">0.{i + 1}</span>
            <h3>{t}</h3>
            <p>{d}</p>
          </div>
        ))}
      </section>

      <section className="wrap split reveal">
        <h2>Perguntas</h2>
        <div className="faq">
          {FAQ.map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </section>
    </main>
  )
}
