import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { Reload } from '../../../components/reload'
import { Tip } from '../../../components/tip'
import { zoneLabel } from '../../../components/visual'
import { fmtDate } from '../../../lib/battles'
import { must } from '../../../lib/db'
import { i18n } from '../../../lib/i18n'
import { battlePath, isUuid } from '../../../lib/links'
import { sideOfSession, sideQuery, sidesOf } from '../../../lib/sides'
import { publicClient } from '../../../lib/supabase'
import { SessionReport } from '../../session-report'

export const dynamic = 'force-dynamic'

/**
 * A sent fight's own page (the app's "Ver relatório"). Its public battle ready: go to it. Still being
 * analyzed: say so and reload. A session of an older app that crossed several fights: list them, with
 * its full report below. ?gerenciar shows the session alone (its password form).
 */
export default async function Sessao({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ erro?: string; gerenciar?: string }>
}) {
  const { id } = await params
  const { erro, gerenciar } = await searchParams
  const { lang, t } = await i18n()
  // not a session's id: not found (the database would fail on it, read as an error)
  if (!isUuid(id)) notFound()
  const db = publicClient()
  const s = must(
    await db.from('sessions').select('id, caller, opener_character, opened_at').eq('id', id).maybeSingle(),
    'Não foi possível ler a sessão',
  )
  if (!s) notFound()
  const links = must(
    await db
      .from('battle_sessions')
      .select('battle_index, battles(id, cluster, start_at, summary, sides)')
      .eq('session_id', id)
      .order('battle_index'),
    'Não foi possível ler as batalhas da sessão',
  )
  const battles = (links ?? []).flatMap((l) => {
    const b = l.battles as unknown as {
      id: string
      cluster: string | null
      start_at: string
      summary: { players?: number; guilds?: { name: string }[] }
      sides: unknown
    } | null
    if (!b) return []
    // several sides recorded: the session's own side's reading
    const sides = sidesOf(b.sides)
    return [{ ...b, href: `${battlePath(b.id, b.summary.guilds ?? [])}${sideQuery(sides, sideOfSession(sides, id))}` }]
  })
  if (battles.length === 1 && !erro && !gerenciar) redirect(battles[0]?.href ?? '/batalhas')
  // no battle yet: the worker has not analyzed the fight (it reloads), or it was not a real fight
  const analysis = battles.length
    ? null
    : must(
        await db.from('reports').select('generated_at, error').eq('session_id', id).maybeSingle(),
        'Não foi possível ler a análise da sessão',
      )
  const analyzing = !battles.length && !analysis?.generated_at && !analysis?.error

  return (
    <main className="wrap page">
      <div className="head">
        <div>
          <p className="eyebrow">{fmtDate(s.opened_at, lang)}</p>
          <h1>{t('Luta enviada por {name}', { name: s.caller ?? s.opener_character })}</h1>
          {battles.length ? (
            <ul className="session-battles">
              {battles.map((b) => (
                <li key={b.id}>
                  <Link href={b.href}>
                    {t('Batalha das {when}', { when: fmtDate(b.start_at, lang) })} · {zoneLabel(b.cluster, lang)}
                    {b.summary.players ? ` · ${t('{n} jogadores', { n: b.summary.players })}` : ''} →
                  </Link>
                </li>
              ))}
            </ul>
          ) : analyzing ? (
            <p className="muted">
              {t('Analisando a luta: esta página se atualiza sozinha e abre a batalha quando ela estiver pronta.')}
              <Reload />
            </p>
          ) : (
            <p className="muted">{t('Não deu uma luta de verdade para o site: os dois lados lutando (4+ jogadores de cada) e mortes.')}</p>
          )}
          <p className="muted small">
            {t('Abaixo, o relatório só com as gravações deste envio.')}
            <Tip
              text={t(
                'Este relatório usa só as gravações deste envio, até as lutas pequenas. A página de cada batalha junta as gravações de todos que enviaram a mesma luta.',
              )}
            />
          </p>
        </div>
      </div>
      <SessionReport id={id} back={`/sessoes/${id}?gerenciar=1`} error={erro} />
    </main>
  )
}
