'use client'

// Any page that fails to load (the database out, a network blip): a way back instead of a crash page.
export default function PageError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="wrap page">
      <section className="window notice-panel">
        <span className="code-tag">erro</span>
        <h1>Não foi possível carregar esta página</h1>
        <p className="muted">O banco de dados pode estar fora do ar por alguns instantes.</p>
        <div className="actions">
          <button className="btn btn-primary" type="button" onClick={reset}>
            Tentar de novo
          </button>
        </div>
      </section>
    </main>
  )
}
