import Link from 'next/link'

/** A link to a battle or session that does not exist (or was deleted). */
export default function NotFound() {
  return (
    <main className="wrap page">
      <section className="window notice-panel">
        <span className="code-tag">404</span>
        <h1>Esta página não existe</h1>
        <p className="muted">A batalha ou sessão pode ter sido excluída por quem gravou, ou o link está incompleto.</p>
        <div className="actions">
          <Link className="btn btn-primary" href="/batalhas">
            Ver as batalhas
          </Link>
          <Link className="btn btn-ghost" href="/baixar">
            Baixar o app
          </Link>
        </div>
      </section>
    </main>
  )
}
