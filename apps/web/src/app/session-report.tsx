// A sent fight's report inside a page: the embedded report, or the password form when it is protected
// (passwords existed up to app 0.8.x; a sent fight stays on the site for good, nobody deletes it).

import { Pill } from '../components/ui'
import { i18n } from '../lib/i18n'
import { sessionAccess } from '../lib/supabase'
import { unlockSession } from './actions'
import { ReportFrame } from './report-frame'

export async function SessionReport({ id, back, error }: { id: string; back: string; error?: string }) {
  // whether it can be shown, without reading the report (its frame reads it)
  const [access, { lang, t }] = await Promise.all([sessionAccess(id), i18n()])
  if (access.state === 'missing' || access.state === 'preparing') {
    return (
      <div className="empty">
        <h3>{t('Relatório em preparo')}</h3>
        <p>{t('O servidor analisa a luta logo depois do envio. Atualize em instantes.')}</p>
      </div>
    )
  }
  if (access.state === 'locked') {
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
        <p className="muted">
          {t('Este relatório foi enviado com senha por uma versão antiga do app. Quem gravou recebeu a senha do caller.')}
        </p>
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
      </div>
      <ReportFrame src={`/sessoes/${id}/relatorio${lang === 'en' ? '?lang=en' : ''}`} title={t('Relatório da sessão')} />
    </section>
  )
}
