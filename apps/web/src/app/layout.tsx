import { BRAND, TOKENS_CSS } from '@ang/brand'
import { translator } from '@ang/i18n'
import type { Metadata } from 'next'
import { Inter, JetBrains_Mono, Saira } from 'next/font/google'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { CopyText } from '../components/copy'
import { GitHubIcon, REPO_URL } from '../components/open-source'
import { Logo } from '../components/ui'
import { getLang, i18n } from '../lib/i18n'
import { publicClient } from '../lib/supabase'
import './globals.css'
import { LangSwitch } from './lang-switch'

// Self-hosted at build time; the CSS variables feed the brand tokens' font stacks.
const body = Inter({ subsets: ['latin', 'latin-ext'], variable: '--font-inter', display: 'swap' })
const display = Saira({ subsets: ['latin', 'latin-ext'], weight: ['500', '600', '700', '800'], variable: '--font-saira', display: 'swap' })
const mono = JetBrains_Mono({ subsets: ['latin'], weight: ['500', '700'], variable: '--font-jetbrains', display: 'swap' })

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await i18n()
  return {
    title: { default: BRAND.name, template: `%s · ${BRAND.name}` },
    description: t(BRAND.tagline),
  }
}

/** The published app version (header badge); null when the server is out. */
async function appVersion(): Promise<string | null> {
  try {
    const { data } = await publicClient().from('app_versions').select('latest').eq('channel', 'stable').maybeSingle()
    return data?.latest ?? null
  } catch {
    return null
  }
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [version, lang] = await Promise.all([appVersion(), getLang()])
  const t = translator(lang)
  return (
    <html lang={lang === 'en' ? 'en' : 'pt-BR'} className={`${body.variable} ${display.variable} ${mono.variable}`}>
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: static design tokens from @ang/brand */}
        <style dangerouslySetInnerHTML={{ __html: TOKENS_CSS }} />
      </head>
      <body>
        <header className="top">
          <div className="top-inner">
            <Link href="/" className="brand" aria-label={`${BRAND.name}: ${t('início')}`}>
              <Logo size={22} />
              <span>Albion Rage</span>
            </Link>
            <nav className="nav">
              <Link href="/batalhas">{t('Batalhas')}</Link>
              <Link href="/#como-funciona">{t('Como funciona')}</Link>
              <Link href="/baixar">{t('Download')}</Link>
              <a href={REPO_URL} target="_blank" rel="noreferrer" className="nav-gh" title={t('Código aberto no GitHub')}>
                <GitHubIcon /> {t('Código')}
              </a>
              <span className="nav-sep" />
              <LangSwitch lang={lang} />
              <Link href="/baixar" className="btn btn-light btn-s">
                {t('Baixar o app')}
              </Link>
            </nav>
          </div>
        </header>
        {children}
        <footer className="foot">
          <div className="foot-inner">
            <div className="foot-brand">
              <Logo size={18} />
              {version ? <span className="mono">app v{version}</span> : null}
              <p>{t('Não é afiliado à Sandbox Interactive.')}</p>
            </div>
            <div className="foot-col">
              <span>{t('Produto')}</span>
              <Link href="/batalhas">{t('Batalhas')}</Link>
              <Link href="/#como-funciona">{t('Como funciona')}</Link>
              <Link href="/baixar">{t('Download')}</Link>
              <a href={REPO_URL} target="_blank" rel="noreferrer">
                {t('Código aberto (GitHub)')}
              </a>
            </div>
            <div className="foot-col">
              <span>{t('Captura passiva')}</span>
              <p>{t('O app só lê o tráfego de rede do jogo, como os damage meters. Nada é enviado ao Albion nem alterado nele.')}</p>
            </div>
            <div className="foot-col">
              <span>{t('Contato')}</span>
              <p>
                {t('Feito por')} <b>Marcos &quot;Sabio&quot; Nunes</b>.
              </p>
              <p>{t('Bugs, ideias e dúvidas no Discord:')}</p>
              <CopyText text="marcosnunes_" lang={lang} />
            </div>
          </div>
        </footer>
      </body>
    </html>
  )
}
