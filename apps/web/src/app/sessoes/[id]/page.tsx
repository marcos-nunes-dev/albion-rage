import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { fmtDate } from '../../../lib/data'
import { currentUser } from '../../../lib/supabase'

export const dynamic = 'force-dynamic'

export default async function Sessao({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { db, user } = await currentUser()
  if (!user) redirect('/')
  const { data: s } = await db
    .from('sessions')
    .select('id, scope_kind, scope_name, comp, opener_character, opened_at, reports(report, error, generated_at), recordings(character)')
    .eq('id', id)
    .maybeSingle()
  if (!s) notFound()
  const report = s.reports as unknown as { report: unknown; error: string | null; generated_at: string | null } | null
  const recorders = [...new Set((s.recordings as unknown as { character: string }[]).map((r) => r.character))]

  return (
    <main>
      <div className="head">
        <div>
          <p className="eyebrow">
            {s.scope_kind === 'guild' ? 'Guilda' : 'Aliança'} {s.scope_name} · {s.comp} · {fmtDate(s.opened_at)}
          </p>
          <h1>Sessão de {s.opener_character}</h1>
          <p className="dim">
            {recorders.length} gravador{recorders.length === 1 ? '' : 'es'}: {recorders.join(', ') || '—'}
          </p>
        </div>
        <div>
          <Link className="btn" href="/painel">
            Voltar
          </Link>{' '}
          {report?.report ? (
            <a className="btn primary" href={`/sessoes/${id}/relatorio`} target="_blank" rel="noreferrer">
              Abrir em tela cheia
            </a>
          ) : null}
        </div>
      </div>
      {report?.report ? (
        <iframe className="report-frame" src={`/sessoes/${id}/relatorio`} title="Relatório da sessão" />
      ) : (
        <section className="card">
          <p className="empty">
            {report?.error
              ? `A análise falhou: ${report.error}`
              : recorders.length
                ? 'As gravações chegaram e estão sendo analisadas. Atualize em instantes.'
                : 'Ainda não chegou nenhuma gravação desta sessão. Elas sobem sozinhas no fim de cada luta.'}
          </p>
        </section>
      )}
    </main>
  )
}
