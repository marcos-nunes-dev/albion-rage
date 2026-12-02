import { BRAND } from '@ang/brand'
import type { Metadata } from 'next'
import Link from 'next/link'
import { CopyCode } from '../../../components/copy'
import { i18n } from '../../../lib/i18n'

export const dynamic = 'force-dynamic'
export async function generateMetadata(): Promise<Metadata> {
  const { t } = await i18n()
  return { title: t('Convite para gravar') }
}

const clean = (code: string) => {
  const m = code.toUpperCase().match(/([23456789A-HJ-NP-Z]{4})-?([23456789A-HJ-NP-Z]{3})/)
  return m ? `${m[1]}-${m[2]}` : null
}

/** The link the caller shares: opens the app straight into the session. */
export default async function Entrar({ params }: { params: Promise<{ code: string }> }) {
  const code = clean(decodeURIComponent((await params).code))
  const { lang, t } = await i18n()
  return (
    <main>
      <section className="wrap hero hero-s">
        <h1 className="blur-in">
          {t('Entre na sessão')}
          <br />
          <span>{t('do seu caller.')}</span>
        </h1>
        <div className="hero-row blur-in d1">
          <p className="lead">
            {t(
              'Com o Albion Rage instalado, este link coloca você na sessão. Suas lutas são gravadas e enviadas sozinhas para o relatório do caller.',
            )}
          </p>
        </div>
      </section>
      <section className="wrap dl blur-in d2">
        <div className="window dl-card">
          {code ? (
            <>
              <span className="fig-label">{t('Código da sessão')}</span>
              <CopyCode code={code} lang={lang} />
              <div className="actions">
                <a className="btn btn-light" href={`${BRAND.protocol}://join/${code}`}>
                  {t('Abrir no Albion Rage')}
                </a>
                <Link className="btn btn-dark" href="/baixar">
                  {t('Ainda não tenho o app')}
                </Link>
              </div>
              <p className="muted small">{t('Se o app não abrir, cole o código em "Entrar numa sessão".')}</p>
            </>
          ) : (
            <p>{t('Este link não tem um código de sessão válido. Peça o link de novo ao caller.')}</p>
          )}
        </div>
        <ol className="steps">
          {[
            ['Instale o app', 'Uma vez só, e entre com o Discord.'],
            ['Abra pelo link', 'Se a sessão tiver senha, o app pede.'],
            ['Jogue normalmente', 'O caller vê no painel dele que você está gravando.'],
          ].map(([title, d], i) => (
            <li key={title}>
              <span className="mono">0{i + 1}</span>
              <div>
                <b>{t(title as string)}</b>
                <p>{t(d as string)}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </main>
  )
}
