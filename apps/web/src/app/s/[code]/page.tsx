import { BRAND } from '@ang/brand'
import Link from 'next/link'

export const dynamic = 'force-dynamic'

const clean = (code: string) => {
  const m = code.toUpperCase().match(/([23456789A-HJ-NP-Z]{4})-?([23456789A-HJ-NP-Z]{3})/)
  return m ? `${m[1]}-${m[2]}` : null
}

/** The link the caller shares: opens the app straight into the session. */
export default async function Entrar({ params }: { params: Promise<{ code: string }> }) {
  const code = clean(decodeURIComponent((await params).code))
  return (
    <main>
      <section className="hero">
        <div>
          <p className="eyebrow">Convite para gravar</p>
          <h1>Entrar na sessão do caller</h1>
          {code ? (
            <>
              <p className="lead">
                Com o Albion Rage instalado, este link coloca você na sessão. Suas lutas são gravadas e enviadas sozinhas para o relatório
                do caller.
              </p>
              <p className="code-big">{code}</p>
              <div className="actions">
                <a className="btn btn-primary btn-l" href={`${BRAND.protocol}://join/${code}`}>
                  Abrir no Albion Rage
                </a>
                <Link className="btn btn-ghost btn-l" href="/baixar">
                  Ainda não tenho o app
                </Link>
              </div>
              <p className="muted">Se o app não abrir, cole o código acima em &quot;Entrar numa sessão&quot;.</p>
            </>
          ) : (
            <p className="lead">Este link não tem um código de sessão válido. Peça o link de novo ao caller.</p>
          )}
        </div>
        <ol className="steps">
          <li>
            <b>Instale o app</b> (uma vez só) e entre com o Discord.
          </li>
          <li>
            <b>Clique em &quot;Abrir no Albion Rage&quot;.</b> Se a sessão tiver senha, o app pede.
          </li>
          <li>
            <b>Jogue normalmente.</b> O caller vê no painel dele que você está gravando.
          </li>
        </ol>
      </section>
    </main>
  )
}
