import type { Metadata } from 'next'
import { Logo } from '../../components/ui'
import { fmtDate } from '../../lib/battles'
import { i18n } from '../../lib/i18n'
import { publicClient } from '../../lib/supabase'
import { Guide, SmartScreen } from './guide'

export const dynamic = 'force-dynamic'
export async function generateMetadata(): Promise<Metadata> {
  const { t } = await i18n()
  return { title: t('Baixar o app') }
}

const STEPS: [string, string][] = [
  [
    'Instale o Albion Rage',
    'Se o Windows disser "aplicativo não reconhecido": Mais informações → Executar assim mesmo (veja abaixo por quê).',
  ],
  ['Siga o diagnóstico', 'Na primeira vez o app confere o PC e instala o Npcap, o leitor de rede que o Windows não traz.'],
  ['Entre com o Discord', 'Uma vez só. É com essa conta que você entra nas sessões do caller.'],
  [
    'Abra antes de entrar no mapa',
    'O app acha seu personagem e sua guilda sozinho e grava enquanto você joga. Abriu já no mapa? Ele avisa para trocar de mapa uma vez.',
  ],
]

const FEATURES: [string, string][] = [
  ['Captura passiva', 'Só lê o tráfego de rede do jogo, como os damage meters. Nada é enviado ao Albion.'],
  ['Sessão do caller', 'Um link do caller coloca todo mundo na mesma sessão, com papéis e sinal de drop.'],
  ['Envio automático', 'As gravações sobem no fim de cada luta. Caiu a internet? Elas esperam e sobem depois.'],
  ['Luta esquecida', 'Esqueceu de abrir a sessão? O app guarda os últimos 7 dias no PC: escolha a luta e envie só ela.'],
  ['Diagnóstico', 'Confere o Npcap, o jogo, ExitLag/VPN e a conta, e diz o que fazer em cada problema.'],
  ['Aviso de mapa', 'Abriu o app já dentro do mapa da luta? Ele mostra e toca um aviso até você trocar de mapa.'],
  ['Português e inglês', 'O app inteiro nos dois idiomas, com a troca no menu.'],
  ['Atualiza sozinho', 'Versão nova? O ícone perto do relógio ganha um aviso, e o app se atualiza com um clique.'],
]

const FAQ: [string, string][] = [
  [
    'É seguro? Pode dar ban?',
    'O app não lê a memória do jogo, não injeta nada, não envia pacotes e não automatiza nada: ele só escuta o tráfego de rede, do mesmo jeito que os damage meters e as ferramentas de mercado da comunidade.',
  ],
  [
    'Funciona com ExitLag, NoPing ou VPN?',
    'O ExitLag funciona: o app lê o jogo dentro do túnel dele. NoPing, WTFast e VPNs ainda não: desligue durante a luta para gravar.',
  ],
  [
    'O que é enviado para o servidor?',
    'Só os eventos da luta decodificados (dano, cura, skills, mortes) dos trechos em que você estava numa sessão. Nada do seu PC além disso.',
  ],
  ['Preciso deixar aberto o tempo todo?', 'Só enquanto joga. Ele fica quietinho e grava quando há combate; o envio é automático.'],
  [
    'Esqueci de abrir a sessão. Perdi a luta?',
    'Não. O app grava o tempo todo e guarda os últimos 7 dias no seu PC. Em Gravações, Lutas gravadas sem sessão, escolha a luta, marque quem chamou e envie: o relatório sai igual.',
  ],
  [
    'Abri o app com o jogo já no mapa da luta. E agora?',
    'Ele grava normalmente, mas o jogo só diz o mapa quando você entra nele: troque de mapa uma vez (portal, casa ou ilha) e o aviso some. O que já foi gravado não se perde.',
  ],
  [
    'Por quanto tempo as gravações ficam guardadas?',
    'No seu PC, 7 dias por padrão (dá para mudar em Gravações). No servidor, 7 dias: nesse prazo uma análise nova refaz o relatório. O relatório fica no site para sempre.',
  ],
]

export default async function Baixar() {
  const { lang, t } = await i18n()
  const db = publicClient()
  const { data: v } = await db.from('app_versions').select('latest, notes, download_url, updated_at').eq('channel', 'stable').maybeSingle()

  return (
    <main>
      <section className="wrap hero hero-s">
        <h1 className="blur-in">
          {t('Grave suas lutas.')}
          <br />
          <span>{t('Entenda cada drop.')}</span>
        </h1>
        <div className="hero-row blur-in d1">
          <p className="lead">{t('Instale, entre com o Discord e deixe aberto enquanto joga. O app grava e envia as lutas sozinho.')}</p>
          <a className="hero-new" href="#como-usar">
            <b>{t('Guia')}</b> {t('Como usar o app →')}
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
              <b>{t('Albion Rage para Windows')}</b>
              <span className="mono muted">
                v{v?.latest ?? '—'} · {t('Windows 10 e 11')}
              </span>
            </div>
          </div>
          <div className="actions">
            {v?.download_url ? (
              <a className="btn btn-light" href={v.download_url}>
                {t('Baixar instalador')}
              </a>
            ) : (
              <span className="pill tone-warn">{t('Instalador ainda não publicado')}</span>
            )}
            <a className="btn btn-dark" href="https://npcap.com/#download" target="_blank" rel="noreferrer">
              {t('Npcap (necessário) ↗')}
            </a>
          </div>
          {v?.notes ? (
            <div className="dl-notes">
              <span className="mono">
                {t('Novidades')}
                {v.updated_at ? ` · ${fmtDate(v.updated_at, lang)}` : ''}
              </span>
              {/* the release notes are written in Portuguese when the version is published */}
              <p lang="pt-BR">{v.notes}</p>
              {lang === 'en' ? <p className="muted small">{t('(notas da versão em português)')}</p> : null}
            </div>
          ) : null}
        </div>
        <ol className="steps">
          {STEPS.map(([title, d], i) => (
            <li key={title}>
              <span className="mono">0{i + 1}</span>
              <div>
                <b>{t(title)}</b>
                <p>{t(d)}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <SmartScreen lang={lang} />
      <Guide lang={lang} />

      <section className="wrap cols4 reveal">
        {FEATURES.map(([title, d], i) => (
          <div key={title}>
            <span className="fig-label">0.{i + 1}</span>
            <h3>{t(title)}</h3>
            <p>{t(d)}</p>
          </div>
        ))}
      </section>

      <section className="wrap split reveal">
        <h2>{t('Perguntas')}</h2>
        <div className="faq">
          {FAQ.map(([q, a]) => (
            <details key={q}>
              <summary>{t(q)}</summary>
              <p>{t(a)}</p>
            </details>
          ))}
        </div>
      </section>
    </main>
  )
}
