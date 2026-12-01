import { BRAND } from '@ang/brand'
import type { Metadata } from 'next'
import Link from 'next/link'
import { CopyCode } from '../../../components/copy'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Convite para gravar' }

const clean = (code: string) => {
  const m = code.toUpperCase().match(/([23456789A-HJ-NP-Z]{4})-?([23456789A-HJ-NP-Z]{3})/)
  return m ? `${m[1]}-${m[2]}` : null
}

/** The link the caller shares: opens the app straight into the session. */
export default async function Entrar({ params }: { params: Promise<{ code: string }> }) {
  const code = clean(decodeURIComponent((await params).code))
  return (
    <main>
      <section className="wrap hero hero-s">
        <h1 className="blur-in">
          Entre na sessão
          <br />
          <span>do seu caller.</span>
        </h1>
        <div className="hero-row blur-in d1">
          <p className="lead">
            Com o Albion Rage instalado, este link coloca você na sessão. Suas lutas são gravadas e enviadas sozinhas para o relatório do
            caller.
          </p>
        </div>
      </section>
      <section className="wrap dl blur-in d2">
        <div className="window dl-card">
          {code ? (
            <>
              <span className="fig-label">Código da sessão</span>
              <CopyCode code={code} />
              <div className="actions">
                <a className="btn btn-light" href={`${BRAND.protocol}://join/${code}`}>
                  Abrir no Albion Rage
                </a>
                <Link className="btn btn-dark" href="/baixar">
                  Ainda não tenho o app
                </Link>
              </div>
              <p className="muted small">Se o app não abrir, cole o código em &quot;Entrar numa sessão&quot;.</p>
            </>
          ) : (
            <p>Este link não tem um código de sessão válido. Peça o link de novo ao caller.</p>
          )}
        </div>
        <ol className="steps">
          {[
            ['Instale o app', 'Uma vez só, e entre com o Discord.'],
            ['Abra pelo link', 'Se a sessão tiver senha, o app pede.'],
            ['Jogue normalmente', 'O caller vê no painel dele que você está gravando.'],
          ].map(([t, d], i) => (
            <li key={t}>
              <span className="mono">0{i + 1}</span>
              <div>
                <b>{t}</b>
                <p>{d}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </main>
  )
}
