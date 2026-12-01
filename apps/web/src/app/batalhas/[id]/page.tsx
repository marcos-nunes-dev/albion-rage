import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { CSSProperties } from 'react'
import { STAT_TIPS, Tip } from '../../../components/tip'
import { hue } from '../../../components/ui'
import { ZoneMap, zoneLabel } from '../../../components/visual'
import { type BattleCheck, battle, fmtDate, fmtDuration, fmtNumber } from '../../../lib/battles'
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
  const { battle: b, check, report } = found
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
              <dt>
                Jogadores
                <Tip text={STAT_TIPS.players} />
              </dt>
              <dd>{fmtNumber(b.summary.players)}</dd>
            </div>
            <div>
              <dt>
                Abates
                <Tip text={STAT_TIPS.kills} />
              </dt>
              <dd className="hot">{fmtNumber(b.summary.kills)}</dd>
            </div>
            <div>
              <dt>
                Duração
                <Tip text={STAT_TIPS.duration} />
              </dt>
              <dd>{fmtDuration(b.summary.durationSeconds)}</dd>
            </div>
            <div>
              <dt>
                Fases
                <Tip text={STAT_TIPS.phases} />
              </dt>
              <dd>{b.summary.phases}</dd>
            </div>
          </dl>
          <KillboardCheck check={check} />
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

const CHECK_TEXT: Record<BattleCheck['state'], [string, string]> = {
  confirmed: ['Confirmada no killboard oficial', 'A luta aparece no killboard do Albion com os mesmos jogadores, na mesma hora.'],
  small: ['Confirmada, mas fora da lista', 'O killboard confirma a luta, mas ela foi pequena demais para a lista de batalhas.'],
  pending: [
    'Ainda não confirmada',
    'O killboard oficial do Albion costuma levar horas para mostrar uma luta. Conferimos de tempos em tempos até ele confirmar.',
  ],
  unconfirmed: [
    'Não confirmada no killboard oficial',
    'A luta não apareceu no killboard do Albion em um dia: ela saiu da lista de batalhas.',
  ],
}

/** The seal: whether the game's own killboard confirmed this fight (made-up recordings never are). */
function KillboardCheck({ check }: { check: BattleCheck }) {
  const [title, text] = CHECK_TEXT[check.state]
  const ok = check.state === 'confirmed' || check.state === 'small'
  return (
    <p className={`kb-check ${ok ? 'ok' : check.state}`}>
      {ok ? (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden="true">
          <path d="m5 12 5 5L20 7" />
        </svg>
      ) : (
        <i aria-hidden="true" />
      )}
      <b>{title}</b>
      <span>
        {text}
        {ok && check.fame ? ` Fama oficial ${fmtNumber(check.fame)} · ${fmtNumber(check.kills)} abates.` : ''}
      </span>
    </p>
  )
}
