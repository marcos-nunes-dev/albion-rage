import { BRAND, TOKENS_CSS } from '@ang/brand'
import type { Metadata } from 'next'
import { Figtree, Saira } from 'next/font/google'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { Logo } from '../components/ui'
import './globals.css'

// Self-hosted at build time; the CSS variables feed the brand tokens' font stacks.
const body = Figtree({ subsets: ['latin', 'latin-ext'], variable: '--font-figtree', display: 'swap' })
const display = Saira({ subsets: ['latin', 'latin-ext'], weight: ['500', '600', '700', '800'], variable: '--font-saira', display: 'swap' })

export const metadata: Metadata = {
  title: { default: BRAND.name, template: `%s · ${BRAND.name}` },
  description: BRAND.tagline,
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR" className={`${body.variable} ${display.variable}`}>
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: static design tokens from @ang/brand */}
        <style dangerouslySetInnerHTML={{ __html: TOKENS_CSS }} />
      </head>
      <body>
        <header className="top">
          <div className="top-inner">
            <Link href="/" className="brand" aria-label={`${BRAND.name}: início`}>
              <Logo size={28} />
              <span>
                Albion <b>Rage</b>
              </span>
            </Link>
            <nav className="nav">
              <Link href="/">Batalhas</Link>
              <Link href="/baixar" className="btn btn-primary btn-s">
                Baixar o app
              </Link>
            </nav>
          </div>
        </header>
        {children}
        <footer className="foot">
          <Logo size={18} />
          <span>{BRAND.name} · captura passiva: o app só lê o tráfego do jogo, como os damage meters. Nada é alterado no jogo.</span>
        </footer>
      </body>
    </html>
  )
}
