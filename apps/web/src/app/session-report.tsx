// One session's report inside a page: the embedded report, or the password form when it is protected.

import { sessionReport } from '../lib/supabase'
import { deleteSession, unlockSession } from './actions'

export async function SessionReport({ id, back, error }: { id: string; back: string; error?: string }) {
  const state = await sessionReport(id)
  if (!state) {
    return (
      <section className="card">
        <p className="empty">
          O relatório desta sessão ainda não ficou pronto. As gravações sobem no fim de cada luta; atualize em instantes.
        </p>
      </section>
    )
  }
  if (state.locked) {
    return (
      <section className="card lock">
        <h2>Relatório protegido</h2>
        <p className="dim">O caller pôs uma senha nesta sessão. Quem gravou com o app recebeu a senha junto com o link.</p>
        <form action={unlockSession} className="pw-form">
          <input type="hidden" name="session" value={id} />
          <input type="hidden" name="back" value={back} />
          <input name="password" type="password" placeholder="Senha da sessão ou do caller" aria-label="Senha" required />
          <button className="btn primary" type="submit">
            Desbloquear
          </button>
        </form>
        {error === 'senha' ? <p className="pill bad">Senha incorreta</p> : null}
      </section>
    )
  }
  return (
    <>
      <div className="report-bar">
        <a className="btn small" href={`/sessoes/${id}/relatorio`} target="_blank" rel="noreferrer">
          Abrir em tela cheia
        </a>
        <details className="danger">
          <summary>Excluir esta sessão</summary>
          <form action={deleteSession} className="pw-form">
            <input type="hidden" name="session" value={id} />
            <input type="hidden" name="back" value={back} />
            {state.canDelete ? (
              <input type="hidden" name="password" value="" />
            ) : (
              <input name="password" type="password" placeholder="Senha do caller" aria-label="Senha do caller" required />
            )}
            <button className="btn small bad" type="submit">
              Excluir
            </button>
          </form>
          <p className="dim small">Some do site para todos. Só o caller que abriu a sessão pode excluir.</p>
          {error === 'caller' ? <p className="pill bad">Senha do caller incorreta</p> : null}
        </details>
      </div>
      <iframe className="report-frame" src={`/sessoes/${id}/relatorio`} title="Relatório da sessão" />
    </>
  )
}
