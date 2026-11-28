import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Guilds, hue, Stat } from '../../../components/ui'
import { battle, fmtDate, fmtDuration, fmtNumber } from '../../../lib/battles'
import { SessionReport } from '../../session-report'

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
  searchParams: Promise<{ s?: string; erro?: string }>
}) {
  const { id } = await params
  const { s, erro } = await searchParams
  const found = await battle(id)
  if (!found) notFound()
  const { battle: b, sessions } = found
  const current = sessions.find((x) => x.id === s) ?? sessions[0]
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
        <h2>Relatórios</h2>
        <p className="muted small">
          Cada aba é a sessão de um caller: as gravações de quem entrou pelo link dele, analisadas com a comp e as calls dele.
        </p>
      </div>
      <nav className="tabs" aria-label="Relatórios desta batalha">
        {sessions.map((x) => (
          <Link key={x.id} href={`/batalhas/${id}?s=${x.id}`} className={x.id === current?.id ? 'tab on' : 'tab'} scroll={false}>
            <b>
              {x.protected ? '🔒 ' : ''}
              {x.caller ?? x.openedBy}
            </b>
            <span>
              {[x.guild, x.comp, x.recordings != null ? `${x.recordings} gravaç${x.recordings === 1 ? 'ão' : 'ões'}` : null]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </Link>
        ))}
      </nav>

      {current ? <SessionReport id={current.id} back={`/batalhas/${id}?s=${current.id}`} error={erro} /> : null}
    </main>
  )
}
