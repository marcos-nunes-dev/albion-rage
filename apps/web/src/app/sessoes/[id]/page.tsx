import { notFound, redirect } from 'next/navigation'
import { fmtDate } from '../../../lib/battles'
import { publicClient } from '../../../lib/supabase'
import { SessionReport } from '../../session-report'

export const dynamic = 'force-dynamic'

/** A session's own page (linked from the app): its battle when there is one, otherwise the report alone. */
export default async function Sessao({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ erro?: string; gerenciar?: string }>
}) {
  const { id } = await params
  const { erro, gerenciar } = await searchParams
  const db = publicClient()
  const { data: s } = await db.from('sessions').select('id, comp, caller, opener_character, opened_at').eq('id', id).maybeSingle()
  if (!s) notFound()
  const { data: link } = await db
    .from('battle_sessions')
    .select('battle_id')
    .eq('session_id', id)
    .order('battle_index')
    .limit(1)
    .maybeSingle()
  // the battle's single report is the public view; ?gerenciar shows this session alone (password, delete)
  if (link && !erro && !gerenciar) redirect(`/batalhas/${link.battle_id}`)

  return (
    <main>
      <div className="head">
        <div>
          <p className="eyebrow">
            {s.comp} · {fmtDate(s.opened_at)}
          </p>
          <h1>Sessão de {s.caller ?? s.opener_character}</h1>
          <p className="muted">
            {link ? (
              <a href={`/batalhas/${link.battle_id}`}>Ver o relatório da batalha (todas as sessões juntas) →</a>
            ) : (
              'Ainda sem batalha grande o bastante para a lista pública (10+ jogadores).'
            )}
          </p>
        </div>
      </div>
      <SessionReport id={id} back={`/sessoes/${id}?gerenciar=1`} error={erro} />
    </main>
  )
}
