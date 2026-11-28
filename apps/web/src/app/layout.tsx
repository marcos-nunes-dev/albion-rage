import type { Metadata } from 'next'
import Link from 'next/link'
import type { ReactNode } from 'react'
import './globals.css'

export const metadata: Metadata = {
  title: 'Albion Recorder',
  description: 'Batalhas de ZvZ gravadas pelas guildas: drops, calls, timing e miras.',
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600&family=Chakra+Petch:wght@500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <header className="top">
          <Link href="/" className="brand">
            <span className="mark" />
            Albion <span className="dim">/</span> <b>Recorder</b>
          </Link>
          <nav className="nav">
            <Link href="/">Batalhas</Link>
            <Link href="/baixar" className="btn small">
              Baixar o app
            </Link>
          </nav>
        </header>
        {children}
        <footer className="foot">Captura passiva: o app só lê o tráfego do jogo, como os damage meters. Nada é alterado no jogo.</footer>
      </body>
    </html>
  )
}
