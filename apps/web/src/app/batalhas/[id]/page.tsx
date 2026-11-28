import Link from 'next/link'
import { notFound } from 'next/navigation'
import { battle, fmtDate, fmtDuration } from '../../../lib/battles'
import { SessionReport } from '../../session-report'

export const dynamic = 'force-dynamic'

export default async function Batalha({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ s?: string; erro?: string }>
}) {
  const { id } = await params
  const { s, erro } = await searchParams
  const found = await battle(id)
  if (!found) notFound()
  const { battle: b, sessions } = found
  const current = sessions.find((x) => x.id === s) ?? sessions[0]

  return (
    <main>
      <div className="head">
        <div>
          <p className="eyebrow">
            {fmtDate(b.startAt)} · {b.cluster ?? 'mapa desconhecido'} · {fmtDuration(b.summary.durationSeconds)}
          </p>
          <h1>
            {b.summary.guilds.length
              ? b.summary.guilds
                  .slice(0, 3)
                  .map((g) => g.name)
                  .join(' × ')
              : 'Batalha'}
          </h1>
          <p className="dim">
            {b.summary.players} jogadores · {b.summary.kills} abates · {b.summary.phases} fases de luta
          </p>
        </div>
        <Link className="btn" href="/">
          Todas as batalhas
        </Link>
      </div>

      {b.summary.guilds.length ? (
        <section className="card guild-table">
          <table>
            <thead>
              <tr>
                <th>Guilda</th>
                <th>Aliança</th>
                <th className="num">Jogadores</th>
                <th className="num">Abates</th>
                <th className="num">Mortes</th>
              </tr>
            </thead>
            <tbody>
              {b.summary.guilds.map((g) => (
                <tr key={g.name}>
                  <td>
                    <b>{g.name}</b>
                  </td>
                  <td className="dim">{g.alliance || '—'}</td>
                  <td className="num">{g.players}</td>
                  <td className="num">{g.kills}</td>
                  <td className="num">{g.deaths}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      <nav className="tabs" aria-label="Relatórios desta batalha">
        {sessions.map((x) => (
          <Link key={x.id} href={`/batalhas/${id}?s=${x.id}`} className={x.id === current?.id ? 'tab on' : 'tab'}>
            <b>{x.caller ?? x.openedBy}</b>
            <span className="dim">
              {x.comp}
              {x.protected ? ' · 🔒' : ''}
            </span>
          </Link>
        ))}
      </nav>
      <p className="dim small">
        Cada aba é a sessão de um caller: as gravações de quem entrou pelo link dele, analisadas com a comp e as calls dele.
      </p>

      {current ? <SessionReport id={current.id} back={`/batalhas/${id}?s=${current.id}`} error={erro} /> : null}
    </main>
  )
}
