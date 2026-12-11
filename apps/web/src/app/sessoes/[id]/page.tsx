import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { Reload } from '../../../components/reload'
import { Tip } from '../../../components/tip'
import { zoneLabel } from '../../../components/visual'
import { fmtDate } from '../../../lib/battles'
import { must } from '../../../lib/db'
import { i18n } from '../../../lib/i18n'
import { battlePath, isUuid } from '../../../lib/links'
import { pickSide, sideQuery, sidesOf } from '../../../lib/sides'
import { sessionMetadata } from '../../../lib/site-preview'
import { publicClient, sessionPublic, sessionReportRowPublic } from '../../../lib/supabase'
import { SessionReport } from '../../session-report'

export const dynamic = 'force-dynamic'

/** Its link preview: nothing of the session (lib/site-preview.ts sessionPreview); one battle: that battle's, by the redirect. */
export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ lang?: string }>
}): Promise<Metadata> {
  const { id } = await params
  if (!isUuid(id)) notFound()
  return sessionMetadata(id, (await searchParams).lang)
}

/** A battle the session is linked to (session_battles), with the side it recorded for. */
interface SessionBattle {
  battle_index: number
  id: string
  cluster: string | null
  start_at: string
  summary: { players?: number; guilds?: { name: string }[] } | null
  sides: unknown
  side_key: string | null
}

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
  searchParams: Promise<{ erro?: string; gerenciar?: string; lang?: string }>
}) {
  const { id } = await params
  const { erro, gerenciar, lang: linkLang } = await searchParams
  const { lang, t } = await i18n()
  // not a session's id: not found (the database would fail on it, read as an error)
  if (!isUuid(id)) notFound()
  // when it was sent, never who sent it (session_public)
  const s = await sessionPublic(id)
  if (!s) notFound()
  // by the session's id only (session_battles, session_report_row): the public lists no sessions
  const links = must(await publicClient().rpc('session_battles', { p_id: id }), 'Não foi possível ler as batalhas da sessão') as
    | SessionBattle[]
    | null
  const battles = (links ?? []).map((b) => {
    // several sides recorded: the session's own side's reading (side_key; none: the default side)
    const sides = sidesOf(b.sides)
    const summary = b.summary ?? {}
    return { ...b, summary, href: `${battlePath(b.id, summary.guilds ?? [])}${sideQuery(sides, pickSide(sides, b.side_key))}` }
  })
  // the link's language goes on with it (a chat app's preview has no cookie to know it)
  const en = (href: string) => (linkLang === 'en' ? `${href}${href.includes('?') ? '&' : '?'}lang=en` : href)
  if (battles.length === 1 && !erro && !gerenciar) redirect(en(battles[0]?.href ?? '/batalhas'))
  // no battle yet: the worker has not analyzed the fight (it reloads), or it was not a real fight
  const analysis = battles.length ? null : await sessionReportRowPublic(id)
  const analyzing = !battles.length && !analysis?.generated_at && !analysis?.error

  return (
    <main className="wrap page">
      <div className="head">
        <div>
          <p className="eyebrow">{fmtDate(s.opened_at, lang)}</p>
          <h1>{t('Luta enviada')}</h1>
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
