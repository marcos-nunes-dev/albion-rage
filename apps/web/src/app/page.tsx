import Link from 'next/link'
import { HeroBackdrop } from '../components/hero-bg'
import { FIG_ANALYZE, FIG_JOIN, FIG_RECORD, Iso } from '../components/iso'
import { OpenSource } from '../components/open-source'
import { Showcase } from '../components/showcase'
import { LISTED_TIP, Tip } from '../components/tip'
import { Pill } from '../components/ui'
import { BattleHeader, BattleItem } from '../components/visual'
import { fmtAgo, listBattles, siteStats } from '../lib/battles'
import { hasMinimap } from '../lib/zones'

// a large open-world zone for the backdrop when no recent battle has a map
const BACKDROP_ZONE = '4347'

export const dynamic = 'force-dynamic'

const FIGS = [
  {
    fig: FIG_RECORD,
    title: 'Grave',
    text: 'Cada jogador deixa o app aberto. Ele lê o tráfego do jogo em silêncio, sem tocar no Albion.',
  },
  {
    fig: FIG_JOIN,
    title: 'Junte',
    text: 'O caller abre a sessão e manda o link. Dez gravadores na mesma luta viram um relatório só.',
  },
  {
    fig: FIG_ANALYZE,
    title: 'Analise',
    text: 'Cada drop, cada defesa e cada morte em ordem, segundo a segundo, sobre o mapa do jogo.',
  },
]

const REPORT: [string, string][] = [
  ['Drops', 'A ordem em que cada skill caiu, quem acertou quantos e quem podia dropar e não dropou.'],
  ['Defesas', 'O engage inimigo aliado a aliado: quem foi atingido, quem reagiu e quem estopou.'],
  ['Eventos', 'Cada morte e abate fora de drop, com quem deu o dano, a sequência e a ajuda recebida.'],
  ['Mapa', 'Miras, áreas e posições sobre o mapa real da zona, girado como a câmera do jogo.'],
]

export default async function Home({ searchParams }: { searchParams: Promise<{ excluida?: string }> }) {
  const { excluida } = await searchParams
  const [{ battles, total }, stats] = await Promise.all([listBattles({ size: 8 }), siteStats()])
  const backdrop = battles.find((b) => hasMinimap(b.cluster))?.cluster ?? (hasMinimap(BACKDROP_ZONE) ? BACKDROP_ZONE : null)

  return (
    <main>
      <div className="hero-stage">
        <HeroBackdrop cluster={backdrop} />
        <section className="wrap hero">
          <h1 className="blur-in">
            A análise de ZvZ
            <br />
            feita pela sua guilda
          </h1>
          <div className="hero-row blur-in d1">
            <p className="lead">
              O Albion Rage junta as gravações de quem estava na luta num relatório só. Cada drop, cada defesa, cada morte.
            </p>
            <Link className="hero-new" href="#relatorio">
              <b>Novo</b> Mapa real da zona em cada drop →
            </Link>
          </div>
        </section>
      </div>

      <section className="wrap" id="batalhas">
        <div className="window blur-in d2">
          <div className="window-bar">
            <span className="window-title">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M4 20 14 10m-2-6 8 8-3 1-4 4-1 3-8-8 3-1 4-4Z" />
              </svg>
              Batalhas recentes
              <span className="window-count">{total}</span>
              <Tip text={LISTED_TIP} below />
            </span>
            <form className="window-search" action="/batalhas">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <circle cx="10.5" cy="10.5" r="6.5" />
                <path d="m15.5 15.5 5 5" />
              </svg>
              <input name="q" type="search" placeholder="Guilda, aliança ou jogador" aria-label="Buscar batalhas" />
            </form>
            {stats.lastAt ? (
              <span className="window-live">
                <i /> última luta {fmtAgo(stats.lastAt)}
              </span>
            ) : null}
          </div>
          {excluida ? (
            <p className="notice">
              <Pill tone="good">Sessão excluída</Pill> ela não aparece mais para ninguém.
            </p>
          ) : null}
          {battles.length ? (
            <>
              <BattleHeader />
              <ol className="blist">
                {battles.map((b, i) => (
                  <BattleItem key={b.id} b={b} index={i} />
                ))}
              </ol>
              <Link className="window-foot" href="/batalhas">
                Ver todas as {total.toLocaleString('pt-BR')} batalhas <span>→</span>
              </Link>
            </>
          ) : (
            <div className="empty">
              <b>Nenhuma batalha ainda</b>
              <p>
                Elas aparecem aqui quando alguém grava uma luta com o app. Só entram lutas de verdade, conferidas no killboard oficial do
                Albion.
              </p>
            </div>
          )}
        </div>
      </section>

      <section className="wrap statement reveal">
        <p>
          Um relatório por luta.{' '}
          <span>
            Todas as gravações da guilda juntas num lugar só, sem contar nada em dobro, para o caller ver o que funcionou e o que precisa
            mudar no próximo drop.
          </span>
        </p>
      </section>

      <section className="wrap figs" id="como-funciona">
        {FIGS.map((f, i) => (
          <div key={f.title} className="fig reveal">
            <span className="fig-label">FIG 0.{i + 1}</span>
            <Iso boxes={f.fig} label={f.title} />
            <h3>{f.title}</h3>
            <p>{f.text}</p>
          </div>
        ))}
      </section>

      <section className="wrap shots reveal" id="relatorio">
        <h2>
          Veja cada drop.
          <br />
          <span>Exatamente como no relatório.</span>
        </h2>
        <Showcase />
      </section>

      <section className="wrap split reveal">
        <h2>
          O que tem
          <br />
          no relatório
        </h2>
        <dl className="rows">
          {REPORT.map(([t, d]) => (
            <div key={t}>
              <dt>{t}</dt>
              <dd>{d}</dd>
            </div>
          ))}
        </dl>
      </section>

      <OpenSource />

      <section className="wrap cta reveal">
        <h2>
          Grave a próxima luta.
          <br />
          <span>Disponível hoje.</span>
        </h2>
        <div className="actions">
          <Link className="btn btn-light" href="/baixar">
            Baixar para Windows
          </Link>
          <Link className="btn btn-dark" href="/batalhas">
            Ver batalhas
          </Link>
        </div>
      </section>
    </main>
  )
}
