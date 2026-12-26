import { type Lang, LOCALE } from '@ang/i18n'
import type { Metadata } from 'next'
import Link from 'next/link'
import { HeroBackdrop } from '../components/hero-bg'
import { BrawlDemo, DefenseDemo, DropDemo, MoreDemo, PlayerDemo, RhythmDemo, VersusDemo } from '../components/home-demo'
import { FIG_ANALYZE, FIG_JOIN, FIG_RECORD, Iso } from '../components/iso'
import { PickBar, PickToggle } from '../components/multi-pick'
import { OpenSource } from '../components/open-source'
import { RecordersNet } from '../components/recorders-net'
import { Spotlight } from '../components/spotlight'
import { LISTED_TIP, LISTED_VARS, Tip } from '../components/tip'
import { WorksWith } from '../components/ui'
import { BattleHeader, BattleItem } from '../components/visual'
import { fmtAgo, listBattles } from '../lib/battles'
import { DEFENSE, DROP } from '../lib/home-demo'
import { i18n } from '../lib/i18n'
import { MULTI_MAX } from '../lib/multi'
import { netCoverage } from '../lib/recorders-net'
import { HOME_MORE, HOME_SECTIONS, type HomeSection } from '../lib/site-copy'
import { HOME_LINE, siteMetadata } from '../lib/site-preview'
import { hasMinimap } from '../lib/zones'
import './home.css'

// a large open-world zone for the backdrop when no recent battle has a map
const BACKDROP_ZONE = '4347'

export const dynamic = 'force-dynamic'

/** The home's link preview (lib/site-preview.ts): the brand, its line, the battles listed. */
export async function generateMetadata({ searchParams }: { searchParams: Promise<{ lang?: string }> }): Promise<Metadata> {
  return siteMetadata('inicio', (await searchParams).lang)
}

const FIGS = [
  {
    fig: FIG_RECORD,
    title: 'Grave',
    text: 'Deixe o app aberto e jogue. Ele só lê o tráfego do jogo, como os damage meters, sem tocar no Albion.',
  },
  {
    fig: FIG_JOIN,
    title: 'Junte',
    text: 'Cada um envia a luta com um clique. Dez gravadores na mesma luta viram um relatório só, mais completo a cada um.',
  },
  {
    fig: FIG_ANALYZE,
    title: 'Analise',
    text: 'Cada drop, defesa e morte em ordem, segundo a segundo, sobre o mapa do jogo. Em minutos, não numa noite de VOD.',
  },
]

export default async function Home() {
  const { lang, t } = await i18n()
  // "última luta há X" is the list's own first card: the same battles as the list (never battle_stats, which counts
  // every listed one, under MIN_LISTED_KILLS too)
  const { battles, total, lastAt } = await listBattles({ size: 8 })
  const backdrop = battles.find((b) => hasMinimap(b.cluster))?.cluster ?? (hasMinimap(BACKDROP_ZONE) ? BACKDROP_ZONE : null)

  return (
    <main>
      <Spotlight />
      <div className="hero-stage">
        <HeroBackdrop cluster={backdrop} />
        <section className="wrap hero">
          <h1 className="blur-in">
            {t('A ZvZ inteira,')}
            <br />
            <span>{t('sem abrir um VOD.')}</span>
          </h1>
          <div className="hero-row blur-in d1">
            <p className="lead">{t(HOME_LINE)}</p>
            <Link className="hero-new" href="#luta">
              <b>{t('Novo')}</b> {t('Retirada montada no relatório →')}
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
            {lastAt ? (
              <span className="window-live">
                <i /> {t('última luta {ago}', { ago: fmtAgo(lastAt, lang) })}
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

      <section className="recorders" id="gravadores">
        <div className="wrap recorders-head reveal">
          <span className="fig-label">{t('Gravadores')}</span>
          <h2>
            {t('Um gravador vê a parte dele.')}
            <br />
            <span>{t('A guilda vê a luta toda.')}</span>
          </h2>
          <p>
            {t('O app lê o que o jogo já mostra para quem joga: quem está em volta, cada skill, cada dano, cada morte.')}{' '}
            {t('O site junta as gravações de todos no relatório da batalha, sem contar nada em dobro.')}{' '}
            <b>{t('Cada gravador a mais tira um pedaço da luta do escuro.')}</b>
          </p>
        </div>
        <RecordersNet
          you={t('você, gravando')}
          intro={NET_INTRO.map(([name, weaponId, said, n]) => ({ name, weaponId, said: t(said, { n }) }))}
          weapons={[...new Set([...DROP.skills.map((s) => s.weaponId), ...DEFENSE.allies.map((a) => a.weaponId)])].filter(Boolean)}
          counter={netCoverage().map((c) =>
            c.recorders === 1
              ? t('1 gravador · {p}% da luta vista', { p: c.share })
              : t('{n} gravadores · {p}% da luta vista', { n: c.recorders, p: c.share }),
          )}
          legend={[t('nossos'), t('deles'), t('ninguém viu: sem dado')]}
        />
      </section>

      <section className="wrap statement reveal">
        <p>
          {t('Chega de “acho que alguém atrasou”.')}{' '}
          <span>
            {t(
              'O relatório diz quem foi, por quantos segundos e onde a skill caiu no mapa. Nenhum killboard e nenhum damage meter mostram isso.',
            )}
          </span>
        </p>
      </section>

      <div id="relatorio">
        {HOME_SECTIONS.map((section) => (
          <Feature key={section.id} section={section} t={t}>
            {DEMOS[section.id]?.({ t, lang })}
          </Feature>
        ))}
      </div>

      <section className="wrap more reveal" id="mais">
        <h2>
          {t('Vai além do drop.')}
          <br />
          <span>{t('Do perma ao brawl, ou só pergunte à IA quem foi o melhor.')}</span>
        </h2>
        <div className="bento">
          {HOME_MORE.map(([title, text], i) => (
            <div key={title} className={`bento-card${i === 0 ? ' bento-wide' : i === 2 ? ' bento-accent' : ''}`}>
              <span className="fig-label">0{i + 1}</span>
              <h3>{t(title)}</h3>
              <p>{t(text, { n: MULTI_MAX })}</p>
              {i === 0 ? <BrawlDemo t={t} lang={lang} /> : <MoreDemo i={i} t={t} />}
            </div>
          ))}
        </div>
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

      <OpenSource lang={lang} />

      <section className="wrap cta reveal">
        <h2>
          {t('Grave a próxima luta.')}
          <br />
          <span>{t('O review sai sozinho.')}</span>
        </h2>
        <div className="actions">
          <Link className="btn btn-light" href="/baixar">
            {t('Baixar para Windows')}
          </Link>
          <Link className="btn btn-dark" href="/batalhas">
            {t('Ver batalhas')}
          </Link>
        </div>
        <WorksWith lead={t('Funciona com')} />
      </section>
    </main>
  )
}

type T = Awaited<ReturnType<typeof i18n>>['t']

/** Each section's live piece of the report (components/home-demo.tsx). */
const DEMOS: Record<string, (c: { t: T; lang: Lang }) => React.ReactNode> = {
  drops: (c) => <DropDemo {...c} />,
  defesas: (c) => <DefenseDemo {...c} />,
  luta: (c) => (
    <div className="rx-stack">
      <RhythmDemo {...c} />
      <VersusDemo {...c} />
    </div>
  ),
  jogador: (c) => <PlayerDemo {...c} />,
}

/** A section: its number and name, the question, its line, the live piece, and three points under it. */
function Feature({ section, t, children }: { section: HomeSection; t: T; children: React.ReactNode }) {
  return (
    <section className="wrap feature" id={section.id}>
      <div className="feature-head reveal">
        <span className="fig-label">
          {section.n} · {t(section.label)}
        </span>
        <h2>{t(section.title)}</h2>
        <p>{t(section.lead)}</p>
      </div>
      <div className="feature-demo window reveal">{children}</div>
      <div className="feature-points reveal">
        {section.points.map(([title, text]) => (
          <div key={title}>
            <h3>{t(title)}</h3>
            <p>{t(text)}</p>
          </div>
        ))}
      </div>
    </section>
  )
}

/** The recorders' picture's first three players: a name, a real weapon, what the app read from them. */
const NET_INTRO: [string, string, string, number][] = [
  ['Corvo', 'T8_2H_ICECRYSTAL_UNDEAD@1', 'Prisma em {n} inimigos', 5],
  ['Brasa', 'T8_MAIN_HOLYSTAFF@2', 'Purificação em {n} aliados', 4],
  ['Nevasca', 'T8_2H_HAMMER_UNDEAD@1', 'Stun de {n} s em 3 de nós', 2],
]
