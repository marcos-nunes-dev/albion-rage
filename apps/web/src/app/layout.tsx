import type { Metadata } from 'next'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { currentUser } from '../lib/supabase'
import './globals.css'

export const metadata: Metadata = {
  title: 'Albion Recorder',
  description: 'Gravação e análise de ZvZ da sua guilda: drops, calls, timing e miras.',
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const { user } = await currentUser()
  const name = user ? String(user.user_metadata.full_name ?? user.user_metadata.name ?? 'Discord') : null
  const avatar = user?.user_metadata.avatar_url as string | undefined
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
            {user ? (
              <>
                <Link href="/painel">Lutas</Link>
                <Link href="/baixar" className="hide-sm">
                  Baixar o app
                </Link>
                <span className="user">
                  {/* biome-ignore lint/performance/noImgElement: tiny Discord avatar from an external CDN */}
                  {avatar ? <img src={avatar} alt="" referrerPolicy="no-referrer" /> : null}
                  <span className="hide-sm">{name}</span>
                </span>
                <a href="/sair">Sair</a>
              </>
            ) : (
              <>
                <Link href="/baixar">Baixar o app</Link>
                <a href="/entrar" className="btn discord small">
                  Entrar com Discord
                </a>
              </>
            )}
          </nav>
        </header>
        {children}
        <footer className="foot">Captura passiva: o app só lê o tráfego do jogo, como os damage meters. Nada é alterado no jogo.</footer>
      </body>
    </html>
  )
}
