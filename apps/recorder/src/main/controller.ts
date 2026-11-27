// The app's brain, free of Electron APIs: capture helper + recorder + session client + key listener,
// folded into one AppState for the window.

import { SLOTS } from '@ang/analysis'
import type { GameData } from '@ang/game-data'
import { SessionClient, type SessionTransport } from '@ang/session'
import type { AppSettings, AppState, CaptureInfo, HelperState, OpenSessionRequest } from '../shared/api'
import { CaptureHelper, isGameRunning } from './capture'
import type { KeyListener } from './keys'
import { Recorder } from './recorder'
import type { SettingsFile } from './settings'

export interface ControllerOptions {
  gd: GameData
  settings: SettingsFile
  recordingsDir: string
  helper: { command: string; args: string[] }
  appVersion: string
  comps: string[]
  keys: KeyListener
  /** The app's realtime server, built in (null = development build without a server). */
  transport(): SessionTransport | null
}

const HEARTBEAT_MS = 5000
/** Presses of the drop key closer than this are the same call. */
const CALL_DEBOUNCE_MS = 1500

export class AppController {
  private readonly recorder: Recorder
  private readonly helper: CaptureHelper
  private client: SessionClient | null = null
  private helperState: HelperState = 'starting'
  private iface: string | null = null
  private helperError: string | null = null
  private gameRunning = false
  private server: AppState['server'] = 'unconfigured'
  private serverError: string | null = null
  private lastCallAt: number | null = null
  private timer: NodeJS.Timeout | null = null
  private readonly listeners = new Set<(state: AppState) => void>()

  constructor(private readonly o: ControllerOptions) {
    this.recorder = new Recorder(o.gd, o.recordingsDir, o.appVersion)
    this.helper = new CaptureHelper(o.helper, {
      onChunk: (chunk) => this.recorder.handleChunk(chunk),
      onState: (state, detail) => {
        this.helperState = state
        if (detail.iface) this.iface = detail.iface
        this.helperError = state === 'error' ? (detail.error ?? null) : null
        this.emit()
      },
    })
    this.recorder.live.onSelfCast = (slot) => {
      const s = this.o.settings.settings
      if (this.isCaller() && s.dropSlot != null && SLOTS[s.dropSlot] === slot) this.markCall()
    }
    o.keys.onKey((key) => {
      if (this.isCaller() && key === this.o.settings.settings.dropKey) {
        if (this.lastCallAt == null || Date.now() - this.lastCallAt > CALL_DEBOUNCE_MS) this.recorder.signal(key)
        this.markCall()
      }
    })
  }

  start(): void {
    this.helper.start()
    this.connect()
    this.timer = setInterval(() => void this.tick(), HEARTBEAT_MS)
    void this.tick()
  }

  async stop(): Promise<string[]> {
    if (this.timer) clearInterval(this.timer)
    this.helper.stop()
    const files = this.recorder.close(this.client?.state().joined ?? null)
    await this.client?.stop()
    this.o.keys.stop()
    return files
  }

  onState(listener: (state: AppState) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  state(): AppState {
    return {
      session: this.client?.state() ?? null,
      server: this.server,
      serverError: this.serverError,
      capture: this.captureInfo(),
      settings: this.o.settings.settings,
      comps: this.o.comps,
      lastCallAt: this.lastCallAt,
    }
  }

  async saveSettings(patch: Partial<AppSettings>): Promise<void> {
    this.o.settings.update(patch)
    this.emit()
  }

  async openSession(r: OpenSessionRequest): Promise<'opened' | 'subCaller'> {
    if (!this.client) throw new Error('Servidor indisponível agora: a gravação continua, tente abrir a sessão de novo em instantes.')
    this.o.settings.update({ comp: r.comp, dropSlot: r.dropSlot, dropKey: r.dropKey })
    return this.client.open({ scope: r.scope, comp: r.comp, caller: { dropSlot: r.dropSlot, dropKey: r.dropKey } })
  }

  closeSession = async () => this.client?.close()
  accept = async (id: string) => this.client?.accept(id)
  decline = async (id: string) => this.client?.decline(id)
  saveNow = () => this.recorder.save(this.client?.state().joined ?? null)
  captureKey = () => this.o.keys.next(6000)
  get folder(): string {
    return this.recorder.folder
  }

  private isCaller(): boolean {
    return this.client?.state().isCaller ?? false
  }

  private markCall(): void {
    this.lastCallAt = Date.now()
    this.emit()
  }

  private connect(): void {
    try {
      const transport = this.o.transport()
      this.server = transport ? 'online' : 'unconfigured'
      this.serverError = null
      if (!transport) return
      this.client = new SessionClient({
        transport,
        clientId: this.o.settings.clientId,
        appVersion: this.o.appVersion,
        gameDataVersion: this.o.gd.version,
        store: this.o.settings.store,
      })
      this.client.onChange(() => this.emit())
    } catch (error) {
      this.client = null
      this.server = 'error'
      this.serverError = (error as Error).message
    }
  }

  private async tick(): Promise<void> {
    this.gameRunning = await isGameRunning()
    const live = this.recorder.live
    const me = live.identity
    const scope = this.client?.state().joined?.scope.kind ?? 'guild'
    await this.client?.update({
      character: me?.name ?? null,
      guild: me?.guild ?? '',
      alliance: me?.alliance ?? '',
      status: this.captureInfo().status,
      cluster: live.cluster,
      lastPacketAt: live.lastPacketAt,
      lastCombatAt: live.lastCombatAt,
      seen: live.seenMembers(scope),
      queued: 0,
    })
    this.emit()
  }

  private captureInfo(): CaptureInfo {
    const live = this.recorder.live
    return {
      status: live.status({ captureError: this.helperState === 'error' && this.recorder.packets === 0, gameRunning: this.gameRunning }),
      helper: this.helperState,
      iface: this.iface,
      error: this.helperError,
      packets: this.recorder.packets,
      character: live.identity,
      cluster: live.cluster,
      folder: this.recorder.folder,
      savedSegments: this.recorder.savedSegments,
      keyHook: this.o.keys.available,
    }
  }

  private emit(): void {
    const state = this.state()
    for (const l of this.listeners) l(state)
  }
}
