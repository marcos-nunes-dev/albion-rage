import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { Guilds, hue, Stat } from '../../../components/ui'
import { battle, fmtDate, fmtDuration, fmtNumber } from '../../../lib/battles'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const found = await battle((await params).id)
  const names = found?.battle.summary.guilds.slice(0, 2).map((g) => g.name) ?? []
  return { title: names.length ? names.join(' × ') : 'Batalha' }
}

export default async function Batalha({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ sessoes?: string }>
}) {
  const { id } = await params
  const found = await battle(id)
  if (!found) notFound()
  const { battle: b, sessions, report } = found
  // the report is the battle: open it directly (this page remains for who recorded it, or while it is prepared)
  if (report.ready && !(await searchParams).sessoes) redirect(`/batalhas/${id}/relatorio`)
  const open = sessions.filter((x) => !x.protected)
  const locked = sessions.filter((x) => x.protected)
  const [first, second] = b.summary.guilds

  return (
    <main>
      <Link className="back" href="/">
        ← Todas as batalhas
      </Link>
      <section className="battle-hero">
        <p className="eyebrow">
          {fmtDate(b.startAt)} · {b.cluster ? `mapa ${b.cluster}` : 'mapa desconhecido'}
        </p>
        {first ? (
          <h1 className="versus">
            <span style={{ ['--h' as string]: hue(first.name) }}>{first.name}</span>
            {second ? (
              <>
                <i>×</i>
                <span style={{ ['--h' as string]: hue(second.name) }}>{second.name}</span>
              </>
            ) : null}
            {b.summary.guilds.length > 2 ? <small>+{b.summary.guilds.length - 2}</small> : null}
          </h1>
        ) : (
          <h1>Batalha protegida</h1>
        )}
        <div className="stats">
          <Stat value={fmtNumber(b.summary.players)} label="jogadores" />
          <Stat value={fmtNumber(b.summary.kills)} label="abates" tone="primary" />
          <Stat value={fmtDuration(b.summary.durationSeconds)} label="duração" />
          <Stat value={b.summary.phases} label="fases de luta" />
        </div>
      </section>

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
                    <Guilds guilds={[g]} />
                  </td>
                  <td className="muted">{g.alliance || '—'}</td>
                  <td className="num">{g.players}</td>
                  <td className="num">{g.kills}</td>
                  <td className="num">{g.deaths}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      <div className="tabs-head">
        <h2>Relatório da batalha</h2>
        <p className="muted small">
          {open.length
            ? `Uma análise só, com as gravações de ${open.length === 1 ? '1 sessão' : `${open.length} sessões`}.`
            : 'Só sessões protegidas gravaram esta batalha.'}
        </p>
      </div>

      {report.ready ? (
        <p>
          <Link className="btn btn-primary" href={`/batalhas/${id}/relatorio`}>
            Abrir o relatório da batalha
          </Link>
        </p>
      ) : (
        <div className="empty">
          <h3>{report.error ? 'Não foi possível montar o relatório' : 'Relatório em preparo'}</h3>
          <p>{report.error ?? 'O servidor junta as gravações de todas as sessões desta luta. Atualize em instantes.'}</p>
        </div>
      )}

      <details className="who-recorded" open>
        <summary>
          Quem gravou esta batalha{' '}
          <span className="muted">
            · {sessions.length} {sessions.length === 1 ? 'sessão' : 'sessões'}
          </span>
        </summary>
        <ul>
          {sessions.map((x) => (
            <li key={x.id}>
              <b>
                {x.protected ? '🔒 ' : ''}
                {x.caller ?? x.openedBy}
              </b>
              <span className="muted">
                {[x.guild, x.comp, x.recordings != null ? `${x.recordings} gravaç${x.recordings === 1 ? 'ão' : 'ões'}` : null]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              <Link className="small" href={`/sessoes/${x.id}?gerenciar=1`}>
                {x.protected ? 'relatório próprio (senha)' : 'gerenciar'}
              </Link>
            </li>
          ))}
        </ul>
        {locked.length ? (
          <p className="muted small">Sessões com senha não entram no relatório público: cada uma tem o seu, aberto com a senha.</p>
        ) : null}
      </details>
    </main>
  )
}
