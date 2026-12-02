import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { Tip } from '../../../components/tip'
import { zoneLabel } from '../../../components/visual'
import { fmtDate } from '../../../lib/battles'
import { i18n } from '../../../lib/i18n'
import { battlePath } from '../../../lib/links'
import { sideOfSession, sideQuery, sidesOf } from '../../../lib/sides'
import { publicClient } from '../../../lib/supabase'
import { SessionReport } from '../../session-report'

export const dynamic = 'force-dynamic'

/**
 * A session's own page (linked from the app). One public battle: go to its single report. Several (a
 * session that crossed many fights): list them, with the session's full report below. ?gerenciar shows
 * this session alone (password, delete).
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
  const db = publicClient()
  const { data: s } = await db.from('sessions').select('id, comp, caller, opener_character, opened_at').eq('id', id).maybeSingle()
  if (!s) notFound()
  const { data: links } = await db
    .from('battle_sessions')
    .select('battle_index, battles(id, cluster, start_at, summary, sides)')
    .eq('session_id', id)
    .order('battle_index')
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

  return (
    <main className="wrap page">
      <div className="head">
        <div>
          <p className="eyebrow">
            {s.comp} · {fmtDate(s.opened_at, lang)}
          </p>
          <h1>{t('Sessão de {name}', { name: s.caller ?? s.opener_character })}</h1>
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
          ) : (
            <p className="muted">
              {t('Ainda sem uma luta de verdade nesta sessão: os dois lados lutando (4+ jogadores de cada) e mortes.')}
            </p>
          )}
          <p className="muted small">
            {t('Abaixo, o relatório completo desta sessão: todas as lutas que ela gravou.')}
            <Tip
              text={t(
                'O relatório da sessão usa só as gravações desta sessão e mostra todas as lutas dela, até as pequenas. A página de cada batalha junta as gravações de todas as sessões que gravaram a mesma luta.',
              )}
            />
          </p>
        </div>
      </div>
      <SessionReport id={id} back={`/sessoes/${id}?gerenciar=1`} error={erro} />
    </main>
  )
}
