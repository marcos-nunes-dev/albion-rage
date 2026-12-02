'use client'

import { translator } from '@ang/i18n/web'

// Any page that fails to load (the database out, a network blip): a way back instead of a crash page.
// In the reader's language: the layout sets it on <html lang>.
export default function PageError({ reset }: { error: Error; reset: () => void }) {
  const t = translator(typeof document !== 'undefined' && document.documentElement.lang === 'en' ? 'en' : 'pt')
  return (
    <main className="wrap page">
      <section className="window notice-panel">
        <span className="code-tag">{t('erro')}</span>
        <h1>{t('Não foi possível carregar esta página')}</h1>
        <p className="muted">{t('O banco de dados pode estar fora do ar por alguns instantes.')}</p>
        <div className="actions">
          <button className="btn btn-primary" type="button" onClick={reset}>
            {t('Tentar de novo')}
          </button>
        </div>
      </section>
    </main>
  )
}
