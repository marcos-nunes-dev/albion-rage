import { LOCALE } from '@ang/i18n'
import Link from 'next/link'
import { HeroBackdrop } from '../components/hero-bg'
import { FIG_ANALYZE, FIG_JOIN, FIG_RECORD, Iso } from '../components/iso'
import { PickBar, PickToggle } from '../components/multi-pick'
import { OpenSource } from '../components/open-source'
import { Showcase } from '../components/showcase'
import { LISTED_TIP, LISTED_VARS, Tip } from '../components/tip'
import { BattleHeader, BattleItem } from '../components/visual'
import { fmtAgo, listBattles, siteStats } from '../lib/battles'
import { i18n } from '../lib/i18n'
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
    text: 'Cada um envia a luta pelo app. Dez gravadores na mesma luta viram um relatório só, e mais completo: o que ninguém viu aparece como "sem dado".',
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
  ['Mapa', 'Miras e áreas sobre o mapa real da zona, girado como a câmera do jogo.'],
  ['Visão geral', 'Quem estava na luta, aliança por aliança e guilda por guilda, e cada função nossa contra a mesma função deles.'],
  ['Brawl', 'Luta sem contagem: nosso dano contra a cura deles, foco, curadores deles e quem ficou sem lutar.'],
  ['A luta de cada jogador', 'Uma página por jogador: o que trabalhar, pontos fortes, cada skill na linha do tempo e o loot que pegou.'],
  ['Comps', 'A build de cada jogador, guilda por guilda, com as trocas de equipamento na luta.'],
  ['Várias lutas juntas', 'Escolha as lutas da noite e leia um relatório só.'],
  ['Pergunte à IA', 'A luta inteira num arquivo para o ChatGPT ou o Claude responderem com os números.'],
]

export default async function Home() {
  const { lang, t } = await i18n()
  const [{ battles, total }, stats] = await Promise.all([listBattles({ size: 8 }), siteStats()])
  const backdrop = battles.find((b) => hasMinimap(b.cluster))?.cluster ?? (hasMinimap(BACKDROP_ZONE) ? BACKDROP_ZONE : null)

  return (
    <main>
      <div className="hero-stage">
        <HeroBackdrop cluster={backdrop} />
        <section className="wrap hero">
          <h1 className="blur-in">
            {t('A análise de ZvZ')}
            <br />
            {t('feita pela sua guilda')}
          </h1>
          <div className="hero-row blur-in d1">
            <p className="lead">
              {t('O Albion Rage junta as gravações de quem estava na luta num relatório só. Cada drop, cada defesa, cada morte.')}
            </p>
            <Link className="hero-new" href="#relatorio">
              <b>{t('Novo')}</b> {t('A página de cada jogador →')}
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
              {t('Batalhas recentes')}
              <span className="window-count">{total}</span>
              <Tip text={t(LISTED_TIP, LISTED_VARS)} below />
            </span>
            <form className="window-search" action="/batalhas">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <circle cx="10.5" cy="10.5" r="6.5" />
                <path d="m15.5 15.5 5 5" />
              </svg>
              <input name="q" type="search" placeholder={t('Guilda, aliança ou jogador')} aria-label={t('Buscar batalhas')} />
            </form>
            {stats.lastAt ? (
              <span className="window-live">
                <i /> {t('última luta {ago}', { ago: fmtAgo(stats.lastAt, lang) })}
              </span>
            ) : null}
            {battles.length > 1 ? <PickToggle lang={lang} /> : null}
          </div>
          {battles.length ? (
            <>
              <BattleHeader lang={lang} />
              <ol className="blist">
                {battles.map((b, i) => (
                  <BattleItem key={b.id} b={b} index={i} pickable lang={lang} />
                ))}
              </ol>
              <Link className="window-foot" href="/batalhas">
                {t('Ver todas as {n} batalhas', { n: total.toLocaleString(LOCALE[lang]) })} <span>→</span>
              </Link>
            </>
          ) : (
            <div className="empty">
              <b>{t('Nenhuma batalha ainda')}</b>
              <p>
                {t(
                  'Elas aparecem aqui quando alguém grava uma luta com o app. Só entram lutas de verdade, conferidas no killboard oficial do Albion.',
                )}
              </p>
            </div>
          )}
        </div>
        <PickBar lang={lang} />
      </section>

      <section className="wrap statement reveal">
        <p>
          {t('Um relatório por luta.')}{' '}
          <span>
            {t(
              'Todas as gravações da guilda juntas num lugar só, sem contar nada em dobro, para o caller ver o que funcionou e o que precisa mudar no próximo drop.',
            )}
          </span>
        </p>
      </section>

      <section className="wrap figs" id="como-funciona">
        {FIGS.map((f, i) => (
          <div key={f.title} className="fig reveal">
            <span className="fig-label">FIG 0.{i + 1}</span>
            <Iso boxes={f.fig} label={t(f.title)} />
            <h3>{t(f.title)}</h3>
            <p>{t(f.text)}</p>
          </div>
        ))}
      </section>

      <section className="wrap shots reveal" id="relatorio">
        <h2>
          {t('Veja cada drop.')}
          <br />
          <span>{t('Exatamente como no relatório.')}</span>
        </h2>
        <Showcase lang={lang} />
      </section>

      <section className="wrap split reveal">
        <h2>
          {t('O que tem')}
          <br />
          {t('no relatório')}
        </h2>
        <dl className="rows">
          {REPORT.map(([title, d]) => (
            <div key={title}>
              <dt>{t(title)}</dt>
              <dd>{t(d)}</dd>
            </div>
          ))}
        </dl>
      </section>

      <OpenSource lang={lang} />

      <section className="wrap cta reveal">
        <h2>
          {t('Grave a próxima luta.')}
          <br />
          <span>{t('Disponível hoje.')}</span>
        </h2>
        <div className="actions">
          <Link className="btn btn-light" href="/baixar">
            {t('Baixar para Windows')}
          </Link>
          <Link className="btn btn-dark" href="/batalhas">
            {t('Ver batalhas')}
          </Link>
        </div>
      </section>
    </main>
  )
}
