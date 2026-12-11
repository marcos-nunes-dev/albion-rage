import { BRAND, TOKENS_CSS } from '@ang/brand'
import { type Lang, translator } from '@ang/i18n'
import type { SiteFooter, SiteFooterItem } from '@ang/report'
import type { Metadata } from 'next'
import { Inter, JetBrains_Mono, Saira } from 'next/font/google'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { CopyText } from '../components/copy'
import { GitHubIcon, REPO_URL } from '../components/open-source'
import { Logo } from '../components/ui'
import { appRelease } from '../lib/app-release'
import { getLang, i18n } from '../lib/i18n'
import { siteFooter } from '../lib/site-footer'
import './globals.css'
import { LangSwitch } from './lang-switch'
import { THEME_SCRIPT, ThemeSwitch } from './theme-switch'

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

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [release, lang] = await Promise.all([appRelease(), getLang()])
  const version = release?.latest ?? null
  const t = translator(lang)
  return (
    // data-theme is set by THEME_SCRIPT before React loads
    <html
      lang={lang === 'en' ? 'en' : 'pt-BR'}
      className={`${body.variable} ${display.variable} ${mono.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: the saved theme, before the first paint */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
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
              <ThemeSwitch label={t('Tema claro/escuro')} />
              <Link href="/baixar" className="btn btn-light btn-s">
                {t('Baixar o app')}
              </Link>
            </nav>
          </div>
        </header>
        {children}
        <Footer footer={siteFooter(lang, version)} lang={lang} />
      </body>
    </html>
  )
}

/** The site's footer (lib/site-footer.ts: the report pages draw the same one). */
function Footer({ footer, lang }: { footer: SiteFooter; lang: Lang }) {
  return (
    <footer className="foot">
      <div className="foot-inner">
        <div className="foot-brand">
          <Logo size={18} />
          {footer.version ? <span className="mono">app v{footer.version}</span> : null}
          <p>{footer.note}</p>
        </div>
        {footer.columns.map((col) => (
          <div key={col.title} className="foot-col">
            <span>{col.title}</span>
            {col.items.map((item, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list
              <FooterItem key={i} item={item} lang={lang} />
            ))}
          </div>
        ))}
      </div>
    </footer>
  )
}

function FooterItem({ item, lang }: { item: SiteFooterItem; lang: Lang }) {
  if (item.kind === 'link')
    return item.external ? (
      <a href={item.href} target="_blank" rel="noreferrer">
        {item.label}
      </a>
    ) : (
      <Link href={item.href}>{item.label}</Link>
    )
  if (item.kind === 'text')
    return (
      <p>
        {item.parts.map((p, i) =>
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list
          typeof p === 'string' ? p : <b key={i}>{p.b}</b>,
        )}
      </p>
    )
  return <CopyText text={item.text} lang={lang} />
}
