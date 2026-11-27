// Update check: on start and every 30 min the app reads the published version from its server.
// "available" = optional (banner); "required" = below the minimum (the game protocol changed: the app
// stops sessions and uploads until updated). Installing uses electron-updater against the server's
// public releases bucket; without it (development) the download page is opened instead.

import { type AppVersion, type UpdateState, updateState } from '@ang/server'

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

  start(): void {
    void this.check()
    this.timer = setInterval(() => void this.check(), CHECK_EVERY_MS)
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
