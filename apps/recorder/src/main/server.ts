// The app's link to its server: Discord login (system browser + loopback redirect, PKCE) and the
// uploads. The login (tokens) is kept in the app's settings so the player signs in once. Session
// operations use @ang/server with this client (`db`).

import { createServer, type Server } from 'node:http'
import { ServerError, type UploadInput, uploadMode, uploadRecording } from '@ang/server'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { locale, t } from '../shared/i18n'
import type { KeyValueStore } from './settings'

// The login redirect listens on a port Windows picks at the moment: fixed ports fall into the ranges
// Hyper-V/Docker reserve, which change on reboot. The server allows any 127.0.0.1 port (config.jsonc).
const LOGIN_TIMEOUT_MS = 5 * 60_000

export interface Account {
  id: string
  name: string
  avatarUrl: string | null
}

export interface ServerLinkOptions {
  url: string
  anonKey: string
  store: KeyValueStore
  /** Opens the Discord consent page in the player's browser. */
  openExternal(url: string): Promise<void>
}

export class ServerLink {
  account: Account | null = null
  private readonly listeners = new Set<() => void>()
  private client: SupabaseClient | null = null

  constructor(private readonly o: ServerLinkOptions) {}

  /**
   * The server's client, made on first use: making it restores the saved login, which may refresh the
   * token over the network. Opened hidden at login, the app touches no network before its delayed start.
   */
  get db(): SupabaseClient {
    this.client ??= this.connect()
    return this.client
  }

  private connect(): SupabaseClient {
    const store = this.o.store
    const db = createClient(this.o.url, this.o.anonKey, {
      auth: {
        flowType: 'pkce',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        storageKey: 'ang-auth',
        storage: {
          getItem: (key) => store.get(`auth.${key}`),
          setItem: (key, value) => store.set(`auth.${key}`, value),
          removeItem: (key) => store.set(`auth.${key}`, null),
        },
      },
    })
    db.auth.onAuthStateChange((_event, session) => {
      const user = session?.user
      this.account = user
        ? {
            id: user.id,
            name: String(
              user.user_metadata.full_name ?? user.user_metadata.name ?? user.user_metadata.user_name ?? user.email ?? 'Discord',
            ),
            avatarUrl: (user.user_metadata.avatar_url as string | undefined) ?? null,
          }
        : null
      this.emit()
    })
    return db
  }

  onChange(listener: () => void): void {
    this.listeners.add(listener)
  }

  /** Restores the saved login (refreshing the token if needed). */
  async restore(): Promise<void> {
    await this.db.auth.getSession()
  }

  /** Discord login: opens the browser and waits for the redirect back to 127.0.0.1. */
  async signIn(): Promise<void> {
    let redirectTo = 'http://127.0.0.1/callback'
    const code = await new Promise<string>((resolve, reject) => {
      let server: Server | null = null
      const timer = setTimeout(() => {
        server?.close()
        reject(new Error('O login não foi concluído a tempo. Tente de novo.'))
      }, LOGIN_TIMEOUT_MS)
      server = createServer((req, res) => {
        const url = new URL(req.url ?? '/', redirectTo)
        if (url.pathname !== '/callback') {
          res.writeHead(404).end()
          return
        }
        const code = url.searchParams.get('code')
        const error = url.searchParams.get('error_description') ?? url.searchParams.get('error')
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(callbackPage(!error && !!code))
        clearTimeout(timer)
        server?.close()
        if (code) resolve(code)
        else reject(new Error(error ?? 'Login cancelado.'))
      })
      server.on('error', (e) => {
        clearTimeout(timer)
        reject(new Error(`Não foi possível iniciar o login: ${e.message}`))
      })
      server.listen(0, '127.0.0.1', async () => {
        const address = server?.address()
        redirectTo = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}/callback`
        const { data, error } = await this.db.auth.signInWithOAuth({
          provider: 'discord',
          options: { redirectTo, skipBrowserRedirect: true },
        })
        if (error || !data.url) {
          clearTimeout(timer)
          server?.close()
          reject(error ?? new Error('Login indisponível.'))
          return
        }
        await this.o.openExternal(data.url)
      })
    })
    const { error } = await this.db.auth.exchangeCodeForSession(code)
    if (error) throw new Error(`Falha no login: ${error.message}`)
  }

  async signOut(): Promise<void> {
    await this.db.auth.signOut()
  }

  /** Whole or light for this stretch of a fight (see uploadMode); signed out: whole. */
  async uploadMode(u: Pick<UploadInput, 'sessionId' | 'server' | 'cluster' | 'start' | 'end'>): Promise<'full' | 'light'> {
    if (!this.account) return 'full'
    return uploadMode(this.db, u)
  }

  async upload(u: Omit<UploadInput, 'userId'>): Promise<string> {
    if (!this.account) throw new ServerError('Entre com o Discord para enviar as gravações.', 'not_signed_in')
    return uploadRecording(this.db, { ...u, userId: this.account.id })
  }

  private emit(): void {
    for (const l of this.listeners) l()
  }
}

function callbackPage(ok: boolean): string {
  const text = ok
    ? t('Login feito. Pode fechar esta aba e voltar ao Albion Rage.')
    : t('O login não foi concluído. Volte ao app e tente de novo.')
  return `<!doctype html><html lang="${locale()}"><meta charset="utf-8"><title>Albion Rage</title>
<body style="font:16px system-ui;background:#0e1015;color:#f3f4f6;display:grid;place-items:center;height:100vh;margin:0">
<p>${text}</p></body></html>`
}
