import Link from 'next/link'
import { i18n } from '../lib/i18n'

/** A link to a battle or session that does not exist (or was deleted). */
export default async function NotFound() {
  const { t } = await i18n()
  return (
    <main className="wrap page">
      <section className="window notice-panel">
        <span className="code-tag">404</span>
        <h1>{t('Esta página não existe')}</h1>
        <p className="muted">{t('A batalha ou sessão pode ter sido excluída por quem gravou, ou o link está incompleto.')}</p>
        <div className="actions">
          <Link className="btn btn-primary" href="/batalhas">
            {t('Ver as batalhas')}
          </Link>
          <Link className="btn btn-ghost" href="/baixar">
            {t('Baixar o app')}
          </Link>
        </div>
      </section>
    </main>
  )
}
