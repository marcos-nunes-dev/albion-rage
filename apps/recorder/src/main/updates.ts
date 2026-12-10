// Update check: on start and every 30 min the app reads the published version from its server.
// "available" = optional (banner); "required" = below the minimum (the game protocol changed: the app
// stops sending until updated). Installing uses electron-updater against the published
// releases (GitHub); without it (development) the download page is opened instead.

import { existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { type AppVersion, compareVersions, type UpdateState, updateState } from '@ang/server'

export interface Installer {
  /** Downloads the new version; resolves when ready to install. */
  download(onProgress: (percent: number) => void): Promise<void>
  /** Closes the app and runs the installer (the caller has saved everything first). */
  quitAndInstall(): void
}

export interface UpdateInfo {
  state: UpdateState
  current: string
  /** Download progress (0-100) while installing. */
  progress: number | null
  error: string | null
}

const CHECK_EVERY_MS = 30 * 60_000
/** On battery (setSlow). */
const CHECK_SLOW_MS = 2 * 60 * 60_000

/**
 * electron-updater's download cache (%LOCALAPPDATA%\\<updaterCacheDirName>): a downloaded installer waits
 * in pending/ and stayed there after it was installed (136 MB a version, never cleaned). A stale one (a
 * version not newer than the app's) goes; `all` empties the whole cache (Configs; the next update is then
 * downloaded whole, with no delta from the previous installer). Resolves with the bytes freed.
 */
export function clearUpdaterCache(dir: string, o: { current: string; all: boolean }): number {
  if (!existsSync(dir)) return 0
  const targets: string[] = []
  if (o.all) targets.push(...readdirSync(dir).map((name) => join(dir, name)))
  else {
    let waiting: string | null = null
    try {
      const info = JSON.parse(readFileSync(join(dir, 'pending', 'update-info.json'), 'utf8')) as { fileName?: string }
      waiting = /(\d+\.\d+\.\d+)/.exec(info.fileName ?? '')?.[1] ?? null
    } catch {
      // nothing pending, or no info about it
    }
    if (existsSync(join(dir, 'pending')) && (!waiting || compareVersions(waiting, o.current) <= 0)) targets.push(join(dir, 'pending'))
  }
  let freed = 0
  for (const target of targets) {
    const size = sizeOf(target)
    try {
      rmSync(target, { recursive: true, force: true })
      freed += size
    } catch {
      // in use: next time
    }
  }
  return freed
}

const sizeOf = (path: string): number => {
  try {
    const st = statSync(path)
    if (!st.isDirectory()) return st.size
    return readdirSync(path).reduce((sum, name) => sum + sizeOf(join(path, name)), 0)
  } catch {
    return 0
  }
}

/** The updater's cache folder named in the installed app's app-update.yml (electron-builder writes it). */
export function updaterCacheDir(localAppData: string | undefined, resourcesDir: string): string | null {
  if (!localAppData) return null
  let name = '@angrecorder-updater'
  try {
    name =
      /^updaterCacheDirName:\s*['"]?([^'"\r\n]+)/m.exec(readFileSync(join(resourcesDir, 'app-update.yml'), 'utf8'))?.[1]?.trim() || name
  } catch {
    // development: no app-update.yml
  }
  // a name only (no '.', '..' nor separators), never a path out of %LOCALAPPDATA%
  return /^[\w@][\w@.-]*$/.test(name) ? join(localAppData, name) : null
}

export class Updates {
  info: UpdateInfo
  private timer: NodeJS.Timeout | null = null

  constructor(
    private readonly o: {
      current: string
      fetch(): Promise<AppVersion | null>
      installer: Installer | null
      openUrl(url: string): Promise<void>
      /** Saves and uploads everything before the installer replaces the app. */
      beforeInstall(): Promise<void>
      onChange(): void
    },
  ) {
    this.info = { state: { kind: 'current' }, current: o.current, progress: null, error: null }
  }

  private slow = false

  start(): void {
    void this.check()
    this.timer = setInterval(() => void this.check(), this.slow ? CHECK_SLOW_MS : CHECK_EVERY_MS)
  }

  /** On battery: the version is checked every 2 h instead of every 30 min. */
  setSlow(slow: boolean): void {
    if (slow === this.slow) return
    this.slow = slow
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = setInterval(() => void this.check(), slow ? CHECK_SLOW_MS : CHECK_EVERY_MS)
    }
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
  }

  async check(): Promise<void> {
    try {
      this.info = { ...this.info, state: updateState(this.o.current, await this.o.fetch()), error: null }
    } catch {
      // offline: keep the last known state
    }
    this.o.onChange()
  }

  async install(): Promise<void> {
    const state = this.info.state
    if (state.kind === 'current') return
    if (!this.o.installer) {
      if (state.version.downloadUrl) await this.o.openUrl(state.version.downloadUrl)
      return
    }
    try {
      this.info = { ...this.info, progress: 0, error: null }
      this.o.onChange()
      await this.o.installer.download((percent) => {
        this.info = { ...this.info, progress: Math.round(percent) }
        this.o.onChange()
      })
      await this.o.beforeInstall()
      this.o.installer.quitAndInstall()
    } catch (error) {
      this.info = { ...this.info, progress: null, error: `Falha ao atualizar: ${(error as Error).message}` }
      this.o.onChange()
    }
  }
}
