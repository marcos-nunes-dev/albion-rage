import { redirect } from 'next/navigation'
import { currentUser } from '../lib/supabase'

export default async function Home({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const { user } = await currentUser()
  if (user) redirect('/painel')
  const { erro } = await searchParams
  return (
    <main>
      <section className="hero">
        <div>
          <p className="eyebrow">Para callers e guildas de ZvZ</p>
          <h1>Veja cada drop da sua guilda como ele realmente aconteceu.</h1>
          <p className="lead">
            O app grava o tráfego do jogo de quem estiver na luta, junta as gravações de todos e mostra quem dropou na hora certa, na ordem
            certa e no lugar certo. Funciona com qualquer composição.
          </p>
          {erro ? <p className="pill bad">Não deu para entrar. Tente de novo.</p> : null}
          <div className="actions">
            <a className="btn discord" href="/entrar">
              Entrar com Discord
            </a>
            <a className="btn" href="/baixar">
              Baixar o app
            </a>
          </div>
        </div>
        <ol className="steps">
          <li>
            <b>Instale o app</b> e entre com o Discord. Ele reconhece seu personagem e sua guilda direto do jogo.
          </li>
          <li>
            <b>O caller abre a sessão</b> e escolhe o sinal de drop (uma skill ou uma tecla). A guilda entra sozinha.
          </li>
          <li>
            <b>Joguem normalmente.</b> No fim de cada luta as gravações sobem sozinhas.
          </li>
          <li>
            <b>Abra o relatório aqui</b>: fases, calls, timing, miras e quem precisa ajustar o quê. Só a sua guilda vê.
          </li>
        </ol>
      </section>
    </main>
  )
}
