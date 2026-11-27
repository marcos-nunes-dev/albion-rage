// The app's link to its server: Discord login (system browser + loopback redirect, PKCE), the
// character/guild claim, the session history and the uploads. The session (tokens) is kept in the
// app's settings so the player signs in once.

import { createServer, type Server } from 'node:http'
import { claimCharacter, type Membership, ServerError, saveSession, type UploadInput, uploadRecording } from '@ang/server'
import type { KeyValueStore, SessionInfo } from '@ang/session'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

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
  readonly db: SupabaseClient
  account: Account | null = null
  membership: Membership | null = null
  claimError: string | null = null
  private claimed = ''
  private readonly listeners = new Set<() => void>()

  constructor(private readonly o: ServerLinkOptions) {
    const store = o.store
    this.db = createClient(o.url, o.anonKey, {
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
    this.db.auth.onAuthStateChange((_event, session) => {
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
      if (!user) {
        this.membership = null
        this.claimed = ''
      }
      // Private realtime channels check this token.
      void this.db.realtime.setAuth(session?.access_token ?? null)
      this.emit()
    })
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

  /** Links the character seen in the game to the account (once per character/guild). */
  async claim(c: { name: string; guild: string; alliance: string }): Promise<void> {
    if (!this.account) return
    const key = `${c.name}|${c.guild}|${c.alliance}`
    if (key === this.claimed) return
    try {
      this.membership = await claimCharacter(this.db, c)
      this.claimError = null
      this.claimed = key
    } catch (error) {
      this.membership = null
      this.claimError = error instanceof ServerError ? error.message : String(error)
      // retry later only for network errors
      if (!(error instanceof ServerError) || error.code !== 'network') this.claimed = key
    }
    this.emit()
  }

  async saveSession(session: SessionInfo, closed = false): Promise<void> {
    if (this.account) await saveSession(this.db, session, closed)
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
    ? 'Login feito. Pode fechar esta aba e voltar ao Albion Recorder.'
    : 'O login não foi concluído. Volte ao app e tente de novo.'
  return `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Albion Recorder</title>
<body style="font:16px system-ui;background:#14161c;color:#eee;display:grid;place-items:center;height:100vh;margin:0">
<p>${text}</p></body></html>`
}
