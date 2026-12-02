// What the app tells the server about itself (docs/observabilidade.md): one row when it starts (its
// version, the PC's system, the game data), and its failures (a crash, an upload refused, the capture
// that cannot start). Never the recordings, chat or anything of the game: only the app's own state.
// The same failure goes at most once every REPEAT_MS, so a PC in trouble does not flood the table.

import { arch, platform, release } from 'node:os'
import type { SupabaseClient } from '@supabase/supabase-js'

const REPEAT_MS = 10 * 60_000

export class AppOps {
  private readonly sent = new Map<string, number>()

  constructor(
    private readonly db: () => SupabaseClient | null,
    private readonly version: string,
  ) {}

  report(kind: string, ok: boolean, detail: Record<string, unknown> = {}, ref: string | null = null): void {
    const db = this.db()
    if (!db) return
    const key = `${kind}|${String(detail.error ?? '')}`
    const now = Date.now()
    if (!ok && now - (this.sent.get(key) ?? 0) < REPEAT_MS) return
    this.sent.set(key, now)
    void Promise.resolve(
      db.rpc('ops_report', { p_service: 'app', p_kind: kind, p_ok: ok, p_ref: ref, p_detail: detail, p_version: this.version }),
    ).catch(() => {})
  }

  /** The app started: version, system and game data (counts the apps in use and their versions). */
  started(gameDataVersion: string): void {
    this.report('start', true, { os: platform(), os_release: release(), arch: arch(), game_data: gameDataVersion })
  }

  /** An error from anywhere in the app (message and the first lines of the stack). */
  failed(kind: string, error: unknown, detail: Record<string, unknown> = {}): void {
    const e = error instanceof Error ? error : new Error(String(error))
    this.report(kind, false, { error: e.message.slice(0, 300), stack: e.stack?.split('\n').slice(1, 6).join('\n'), ...detail })
  }
}
