// One session's report inside a page: the embedded report, or the password form when it is protected.

import { Pill } from '../components/ui'
import { sessionReport } from '../lib/supabase'
import { deleteSession, unlockSession } from './actions'

export async function SessionReport({ id, back, error }: { id: string; back: string; error?: string }) {
  const state = await sessionReport(id)
  if (!state) {
    return (
      <div className="empty">
        <h3>Relatório em preparo</h3>
        <p>As gravações sobem no fim de cada luta e o servidor analisa em seguida. Atualize em instantes.</p>
      </div>
    )
  }
  if (state.locked) {
    return (
      <section className="card lock">
        <div className="lock-icon" aria-hidden="true">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
            <title>Cadeado</title>
            <rect x="4.5" y="10.5" width="15" height="10" rx="2" />
            <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
          </svg>
        </div>
        <h2>Relatório protegido</h2>
        <p className="muted">O caller pôs uma senha nesta sessão. Quem gravou com o app recebeu a senha junto com o link.</p>
        <form action={unlockSession} className="pw-form">
          <input type="hidden" name="session" value={id} />
          <input type="hidden" name="back" value={back} />
          <input
            name="password"
            type="password"
            placeholder="Senha da sessão ou do caller"
            aria-label="Senha"
            autoComplete="off"
            required
          />
          <button className="btn btn-primary" type="submit">
            Desbloquear
          </button>
        </form>
        {error === 'senha' ? <Pill tone="bad">Senha incorreta</Pill> : null}
        {error === 'bloqueada' ? <Pill tone="bad">Muitas senhas erradas: espere 10 minutos</Pill> : null}
      </section>
    )
  }
  return (
    <section className="report">
      <div className="report-bar">
        <a className="btn btn-ghost btn-s" href={`/sessoes/${id}/relatorio`} target="_blank" rel="noreferrer">
          Abrir em tela cheia ↗
        </a>
        <details className="danger" open={error === 'caller'}>
          <summary>Excluir esta sessão</summary>
          <div className="danger-body">
            <form action={deleteSession} className="pw-form">
              <input type="hidden" name="session" value={id} />
              <input type="hidden" name="back" value={back} />
              {state.canDelete ? (
                <input type="hidden" name="password" value="" />
              ) : (
                <input
                  name="password"
                  type="password"
                  placeholder="Senha do caller"
                  aria-label="Senha do caller"
                  autoComplete="off"
                  required
                />
              )}
              <button className="btn btn-danger btn-s" type="submit">
                Excluir
              </button>
            </form>
            <p className="muted small">Some do site para todos. Só o caller que abriu a sessão pode excluir; os dados ficam guardados.</p>
            {error === 'caller' ? <Pill tone="bad">Senha do caller incorreta</Pill> : null}
          </div>
        </details>
      </div>
      {/* sandboxed: the report runs its charts but never sees the site's cookies or page */}
      <iframe className="report-frame" src={`/sessoes/${id}/relatorio`} title="Relatório da sessão" sandbox="allow-scripts allow-popups" />
    </section>
  )
}
