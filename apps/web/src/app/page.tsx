import Link from 'next/link'
import { Guilds, Pill } from '../components/ui'
import { fmtDate, fmtDuration, fmtNumber, recentBattles } from '../lib/battles'

export const dynamic = 'force-dynamic'

export default async function Home({ searchParams }: { searchParams: Promise<{ q?: string; p?: string; excluida?: string }> }) {
  const { q = '', p = '0', excluida } = await searchParams
  const page = Math.max(0, Number.parseInt(p, 10) || 0)
  const { battles, more } = await recentBattles(q, page)
  const pageLink = (n: number) => `/?${new URLSearchParams({ ...(q ? { q } : {}), ...(n ? { p: String(n) } : {}) })}`

  return (
    <main>
      <section className="intro">
        <div className="intro-glow" />
        <p className="eyebrow">Batalhas recentes</p>
        <h1>O relatório de cada ZvZ, drop por drop</h1>
        <p className="lead">
          Cada batalha junta as gravações de quem estava com o Albion Rage na luta. Quanto mais gente gravando, dos dois lados, mais
          completo o relatório.
        </p>
        <form className="search" action="/">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <circle cx="10.5" cy="10.5" r="6.5" />
            <path d="m15.5 15.5 5 5" />
          </svg>
          <input name="q" type="search" defaultValue={q} placeholder="Buscar guilda, aliança ou jogador" aria-label="Buscar batalhas" />
          <button className="btn btn-primary" type="submit">
            Buscar
          </button>
        </form>
      </section>

      {excluida ? (
        <p className="notice">
          <Pill tone="good">Sessão excluída</Pill> ela não aparece mais para ninguém.
        </p>
      ) : null}

      {battles.length ? (
        <ol className="battles">
          {battles.map((b, i) => (
            <li key={b.id} style={{ ['--i' as string]: i }}>
              <Link className="battle-row" href={`/batalhas/${b.id}`}>
                <span className="battle-when">
                  <b>{fmtDate(b.startAt)}</b>
                  <span className="muted">{b.cluster ? `mapa ${b.cluster}` : 'mapa ?'}</span>
                </span>
                <span className="battle-guilds">
                  {b.summary.guilds.length ? <Guilds guilds={b.summary.guilds} /> : <span className="muted">Protegida por senha</span>}
                </span>
                <span className="battle-num">
                  <b>{fmtNumber(b.summary.players)}</b>
                  <span>jogadores</span>
                </span>
                <span className="battle-num">
                  <b>{fmtNumber(b.summary.kills)}</b>
                  <span>abates</span>
                </span>
                <span className="battle-num">
                  <b>{fmtDuration(b.summary.durationSeconds)}</b>
                  <span>duração</span>
                </span>
                <span className="battle-num">
                  <b>
                    {b.summary.sessions}
                    {b.summary.protectedSessions ? <small> · {b.summary.protectedSessions}🔒</small> : null}
                  </b>
                  <span>relatórios</span>
                </span>
                <span className="battle-go" aria-hidden="true">
                  →
                </span>
              </Link>
            </li>
          ))}
        </ol>
      ) : (
        <div className="empty">
          <h3>{q ? `Nenhuma batalha com "${q}"` : 'Nenhuma batalha ainda'}</h3>
          <p>
            {q
              ? 'Tente o nome da guilda, da aliança ou de um jogador.'
              : 'Elas aparecem aqui quando alguém grava uma luta com o app. Só entram batalhas de verdade: 10 jogadores ou mais.'}
          </p>
          {q ? null : (
            <Link className="btn btn-primary" href="/baixar">
              Baixar o app
            </Link>
          )}
        </div>
      )}

      {page > 0 || more ? (
        <nav className="pager" aria-label="Páginas">
          {page > 0 ? (
            <Link className="btn btn-ghost btn-s" href={pageLink(page - 1)}>
              ← Mais recentes
            </Link>
          ) : null}
          {more ? (
            <Link className="btn btn-ghost btn-s" href={pageLink(page + 1)}>
              Mais antigas →
            </Link>
          ) : null}
        </nav>
      ) : null}
    </main>
  )
}
