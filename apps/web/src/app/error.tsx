'use client'

// Any page that fails to load (the database out, a network blip): a way back instead of a crash page.
export default function PageError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main>
      <div className="empty">
        <h2>Não foi possível carregar esta página</h2>
        <p>O banco de dados pode estar fora do ar por alguns instantes.</p>
        <button className="btn btn-primary" type="button" onClick={reset}>
          Tentar de novo
        </button>
      </div>
    </main>
  )
}
