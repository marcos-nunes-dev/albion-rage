import Link from 'next/link'
import { type BattleRow, fmtDate, fmtDuration, recentBattles } from '../lib/battles'

export const dynamic = 'force-dynamic'

function Guilds({ b }: { b: BattleRow }) {
  const guilds = b.summary.guilds.slice(0, 4)
  if (!guilds.length) return <span className="dim">{b.summary.protectedSessions ? 'Protegida por senha' : '—'}</span>
  return (
    <span className="guilds">
      {guilds.map((g) => (
        <span key={g.name} className="guild">
          <b>{g.name}</b> <span className="dim">{g.players}</span>
        </span>
      ))}
      {b.summary.guilds.length > 4 ? <span className="dim">+{b.summary.guilds.length - 4}</span> : null}
    </span>
  )
}

export default async function Home({ searchParams }: { searchParams: Promise<{ q?: string; p?: string; excluida?: string }> }) {
  const { q = '', p = '0', excluida } = await searchParams
  const page = Math.max(0, Number.parseInt(p, 10) || 0)
  const { battles, more } = await recentBattles(q, page)

  return (
    <main>
      <div className="head">
        <div>
          <p className="eyebrow">Batalhas recentes</p>
          <h1>ZvZ gravadas pelas guildas</h1>
          <p className="dim">
            Cada batalha junta as gravações de quem estava com o Albion Recorder na luta. Quanto mais gente gravando, dos dois lados, mais
            completo o relatório.
          </p>
        </div>
        <form className="search-form" action="/">
          <input name="q" type="search" defaultValue={q} placeholder="Guilda, aliança ou jogador" aria-label="Buscar batalhas" />
          <button className="btn" type="submit">
            Buscar
          </button>
        </form>
      </div>

      {excluida ? <p className="pill good notice">Sessão excluída: ela não aparece mais para ninguém.</p> : null}
      <section className="card">
        {battles.length ? (
          <table>
            <thead>
              <tr>
                <th>Quando</th>
                <th>Mapa</th>
                <th>Guildas</th>
                <th className="num">Jogadores</th>
                <th className="num">Abates</th>
                <th className="num">Duração</th>
                <th className="num">Relatórios</th>
              </tr>
            </thead>
            <tbody>
              {battles.map((b) => (
                <tr key={b.id}>
                  <td>
                    <Link className="row-link" href={`/batalhas/${b.id}`}>
                      {fmtDate(b.startAt)}
                    </Link>
                  </td>
                  <td>{b.cluster ?? '—'}</td>
                  <td>
                    <Guilds b={b} />
                  </td>
                  <td className="num">{b.summary.players || '—'}</td>
                  <td className="num">{b.summary.kills || '—'}</td>
                  <td className="num">{fmtDuration(b.summary.durationSeconds)}</td>
                  <td className="num">
                    {b.summary.sessions}
                    {b.summary.protectedSessions ? <span className="dim"> · {b.summary.protectedSessions} 🔒</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="empty">
            {q ? `Nenhuma batalha com "${q}".` : 'Nenhuma batalha ainda. Elas aparecem aqui quando alguém grava uma luta com o app.'}
          </p>
        )}
        <div className="pager">
          {page > 0 ? (
            <Link className="btn small" href={`/?${new URLSearchParams({ q, p: String(page - 1) })}`}>
              Mais recentes
            </Link>
          ) : null}
          {more ? (
            <Link className="btn small" href={`/?${new URLSearchParams({ q, p: String(page + 1) })}`}>
              Mais antigas
            </Link>
          ) : null}
        </div>
      </section>
    </main>
  )
}
