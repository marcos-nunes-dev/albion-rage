import Link from 'next/link'
import { redirect } from 'next/navigation'
import { fmtDate, myGuilds, ROLE_PT, recentSessions, type SessionListItem } from '../../lib/data'
import { currentUser } from '../../lib/supabase'

export const dynamic = 'force-dynamic'

function status(s: SessionListItem) {
  if (!s.recordings) return <span className="pill">Sem gravações</span>
  if (!s.report) return <span className="pill warn">Analisando…</span>
  if (s.report.error && !s.report.ready) return <span className="pill bad">Erro na análise</span>
  if (!s.report.fights) return <span className="pill">Sem combate</span>
  return (
    <span className="pill good">
      {s.report.phases} fase{s.report.phases === 1 ? '' : 's'}
    </span>
  )
}

export default async function Painel() {
  const { db, user } = await currentUser()
  if (!user) redirect('/')
  const [guilds, sessions] = await Promise.all([myGuilds(db, user.id), recentSessions(db)])

  return (
    <main>
      <div className="head">
        <div>
          <p className="eyebrow">Painel</p>
          <h1>Lutas da sua guilda</h1>
        </div>
      </div>
      <div className="grid-2">
        <section className="card">
          <h2>Sessões recentes</h2>
          {sessions.length ? (
            <table>
              <thead>
                <tr>
                  <th>Quando</th>
                  <th>Sessão</th>
                  <th>Caller</th>
                  <th className="num">Gravações</th>
                  <th>Relatório</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <Link className="row-link" href={`/sessoes/${s.id}`}>
                        {fmtDate(s.openedAt)}
                      </Link>
                    </td>
                    <td>
                      {s.comp}
                      <div className="dim">
                        {s.scopeKind === 'guild' ? 'Guilda' : 'Aliança'} {s.scopeName}
                      </div>
                    </td>
                    <td>{s.opener}</td>
                    <td className="num">{s.recordings}</td>
                    <td>{status(s)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="empty">
              Nenhuma sessão ainda. Quando o caller abrir uma sessão no app e a luta acontecer, ela aparece aqui sozinha.
            </p>
          )}
        </section>
        <aside className="stack">
          <section className="card">
            <h2>Suas guildas</h2>
            {guilds.length ? (
              <table>
                <tbody>
                  {guilds.map((g) => (
                    <tr key={g.slug}>
                      <td>
                        <Link className="row-link" href={`/guildas/${g.slug}`}>
                          {g.name}
                        </Link>
                        {g.allianceName ? <div className="dim">{g.allianceName}</div> : null}
                      </td>
                      <td className="num">
                        {g.status === 'blocked' ? (
                          <span className="pill bad">Bloqueado</span>
                        ) : (
                          <span className="pill accent">{ROLE_PT[g.role]}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="empty">
                Abra o app com o jogo aberto: ele liga seu personagem à sua conta e você entra na guilda automaticamente.
              </p>
            )}
          </section>
          <section className="card">
            <h2>O app</h2>
            <p className="dim">Cada jogador com o app na luta melhora o relatório. O ideal é 3 ou mais.</p>
            <a className="btn primary small" href="/baixar">
              Baixar o app
            </a>
          </section>
        </aside>
      </div>
    </main>
  )
}
