// One session's report inside a page: the embedded report, or the password form when it is protected.

import { Pill } from '../components/ui'
import { i18n } from '../lib/i18n'
import { sessionReport } from '../lib/supabase'
import { deleteSession, unlockSession } from './actions'
import { ReportFrame } from './report-frame'

export async function SessionReport({ id, back, error }: { id: string; back: string; error?: string }) {
  const [state, { lang, t }] = await Promise.all([sessionReport(id), i18n()])
  if (!state) {
    return (
      <div className="empty">
        <h3>{t('Relatório em preparo')}</h3>
        <p>{t('As gravações sobem no fim de cada luta e o servidor analisa em seguida. Atualize em instantes.')}</p>
      </div>
    )
  }
  if (state.locked) {
    return (
      <section className="card lock">
        <div className="lock-icon" aria-hidden="true">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
            <title>{t('Cadeado')}</title>
            <rect x="4.5" y="10.5" width="15" height="10" rx="2" />
            <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
          </svg>
        </div>
        <h2>{t('Relatório protegido')}</h2>
        <p className="muted">{t('O caller pôs uma senha nesta sessão. Quem gravou com o app recebeu a senha junto com o link.')}</p>
        <form action={unlockSession} className="pw-form">
          <input type="hidden" name="session" value={id} />
          <input type="hidden" name="back" value={back} />
          <input
            name="password"
            type="password"
            placeholder={t('Senha da sessão ou do caller')}
            aria-label={t('Senha')}
            autoComplete="off"
            required
          />
          <button className="btn btn-primary" type="submit">
            {t('Desbloquear')}
          </button>
        </form>
        {error === 'senha' ? <Pill tone="bad">{t('Senha incorreta')}</Pill> : null}
        {error === 'bloqueada' ? <Pill tone="bad">{t('Muitas senhas erradas: espere 10 minutos')}</Pill> : null}
      </section>
    )
  }
  return (
    <section className="report">
      <div className="report-bar">
        <a
          className="btn btn-ghost btn-s"
          href={`/sessoes/${id}/relatorio${lang === 'en' ? '?lang=en' : ''}`}
          target="_blank"
          rel="noreferrer"
        >
          {t('Abrir em tela cheia ↗')}
        </a>
        <details className="danger" open={error === 'caller'}>
          <summary>{t('Excluir esta sessão')}</summary>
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
                  placeholder={t('Senha do caller')}
                  aria-label={t('Senha do caller')}
                  autoComplete="off"
                  required
                />
              )}
              <button className="btn btn-danger btn-s" type="submit">
                {t('Excluir')}
              </button>
            </form>
            <p className="muted small">
              {t('Some do site para todos. Só o caller que abriu a sessão pode excluir; os dados ficam guardados.')}
            </p>
            {error === 'caller' ? <Pill tone="bad">{t('Senha do caller incorreta')}</Pill> : null}
          </div>
        </details>
      </div>
      <ReportFrame src={`/sessoes/${id}/relatorio${lang === 'en' ? '?lang=en' : ''}`} title={t('Relatório da sessão')} />
    </section>
  )
}
