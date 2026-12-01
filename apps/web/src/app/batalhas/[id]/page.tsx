import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { CSSProperties } from 'react'
import { hue } from '../../../components/ui'
import { ZoneMap, zoneLabel } from '../../../components/visual'
import { battle, fmtDate, fmtDuration, fmtNumber } from '../../../lib/battles'
import { OpenReport } from './open-report'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const found = await battle((await params).id)
  const names = found?.battle.summary.guilds.slice(0, 2).map((g) => g.name) ?? []
  return { title: names.length ? names.join(' × ') : 'Batalha' }
}

/** The battle: a loading screen with its numbers while the report opens (or while it is prepared). */
export default async function Batalha({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const found = await battle(id)
  if (!found) notFound()
  const { battle: b, report } = found
  const [first, second] = b.summary.guilds
  const failed = !report.ready && report.error

  const label = zoneLabel(b.cluster)
  return (
    <main className="wrap page">
      <nav className="crumbs" aria-label="Caminho">
        <Link href="/batalhas">Batalhas</Link>
        <span>/</span>
        <span>{label}</span>
      </nav>
      <section className="window opening">
        <ZoneMap cluster={b.cluster} size={132} />
        <div className="opening-info">
          <p className="muted small">
            {fmtDate(b.startAt)} · {label}
          </p>
          {first ? (
            <h1 className="versus">
              <span style={{ ['--h' as string]: hue(first.name) } as CSSProperties}>{first.name}</span>
              {second ? (
                <>
                  <i>vs</i>
                  <span style={{ ['--h' as string]: hue(second.name) } as CSSProperties}>{second.name}</span>
                </>
              ) : null}
              {b.summary.guilds.length > 2 ? <small>+{b.summary.guilds.length - 2}</small> : null}
            </h1>
          ) : (
            <h1>Batalha protegida</h1>
          )}
          <dl className="opening-stats">
            <div>
              <dt>Jogadores</dt>
              <dd>{fmtNumber(b.summary.players)}</dd>
            </div>
            <div>
              <dt>Abates</dt>
              <dd className="hot">{fmtNumber(b.summary.kills)}</dd>
            </div>
            <div>
              <dt>Duração</dt>
              <dd>{fmtDuration(b.summary.durationSeconds)}</dd>
            </div>
            <div>
              <dt>Fases</dt>
              <dd>{b.summary.phases}</dd>
            </div>
          </dl>
        </div>
        <div className="opening-status">
          {report.ready ? (
            <OpenReport href={`/batalhas/${id}/relatorio`} ready />
          ) : (
            <>
              <b>{failed ? 'Não foi possível montar o relatório' : 'Relatório em preparo'}</b>
              <p className="muted small">
                {failed ?? 'O servidor está juntando as gravações de todas as sessões desta luta. Esta tela se atualiza sozinha.'}
              </p>
              {failed ? null : <div className="progress indeterminate" />}
              <OpenReport href={`/batalhas/${id}/relatorio`} ready={false} />
            </>
          )}
        </div>
      </section>
    </main>
  )
}
