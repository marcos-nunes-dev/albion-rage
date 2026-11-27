// The app's brain, free of Electron APIs: capture helper + recorder + server link (login, sessions,
// uploads) + update check + key listener, folded into one AppState for the window.

import { SLOTS } from '@ang/analysis'
import type { GameData } from '@ang/game-data'
import { SessionClient, type SessionInfo, type SessionTransport } from '@ang/session'
import type { AppSettings, AppState, CaptureInfo, HelperState, OpenSessionRequest } from '../shared/api'
import { CaptureHelper, isGameRunning } from './capture'
import type { KeyListener } from './keys'
import { Recorder } from './recorder'
import type { ServerLink } from './server'
import type { SettingsFile } from './settings'
import type { Updates } from './updates'
import { Uploader } from './uploads'

export interface ControllerOptions {
  gd: GameData
  settings: SettingsFile
  recordingsDir: string
  helper: { command: string; args: string[] }
  appVersion: string
  comps: string[]
  keys: KeyListener
  /** The app's server, built in (null = development build without a server). */
  link: ServerLink | null
  /** Realtime transport over the signed-in link. */
  transport(link: ServerLink): SessionTransport
  updates: Updates
}

const HEARTBEAT_MS = 5000
/** Presses of the drop key closer than this are the same call. */
const CALL_DEBOUNCE_MS = 1500
/** A fight is uploaded this long after its last hit. */
const UPLOAD_AFTER_COMBAT_MS = 45_000
/** Long fights are also uploaded every so often, so a crash loses little. */
const UPLOAD_EVERY_MS = 5 * 60_000
/** Exit waits this long at most for the last upload. */
const EXIT_UPLOAD_TIMEOUT_MS = 15_000

export class AppController {
  private readonly recorder: Recorder
  private readonly helper: CaptureHelper
  private readonly uploader: Uploader | null
  private client: SessionClient | null = null
  private helperState: HelperState = 'starting'
  private iface: string | null = null
  private helperError: string | null = null
  private gameRunning = false
  private serverError: string | null = null
  private signingIn = false
  private lastCallAt: number | null = null
  private lastSavedSession = ''
  private uploadedCombatAt: number | null = null
  private lastUploadRunAt = 0
  private packetsAtUpload = 0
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
    const link = o.link
    this.uploader = link
      ? new Uploader(
          o.recordingsDir,
          (u) => link.upload(u),
          () => this.emit(),
        )
      : null
    link?.onChange(() => {
      this.syncSessionClient()
      this.emit()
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
    void this.o.link?.restore().catch((e: Error) => {
      this.serverError = e.message
    })
    this.o.updates.start()
    this.timer = setInterval(() => void this.tick(), HEARTBEAT_MS)
    void this.tick()
  }

  async stop(): Promise<string[]> {
    if (this.timer) clearInterval(this.timer)
    this.o.updates.stop()
    this.helper.stop()
    const session = this.client?.state().joined ?? null
    if (session && this.isCaller()) await this.o.link?.saveSession(session).catch(() => {})
    const files = this.recorder.close(session)
    if (this.canUpload()) await Promise.race([this.uploader?.run(), new Promise((r) => setTimeout(r, EXIT_UPLOAD_TIMEOUT_MS))])
    await this.client?.stop()
    this.o.keys.stop()
    return files
  }

  onState(listener: (state: AppState) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  state(): AppState {
    const link = this.o.link
    const u = this.o.updates.info
    return {
      session: this.client?.state() ?? null,
      server: !link ? 'unconfigured' : this.serverError ? 'error' : 'online',
      serverError: this.serverError,
      account: link?.account ? { name: link.account.name, avatarUrl: link.account.avatarUrl } : null,
      signingIn: this.signingIn,
      membership: link?.membership ?? null,
      claimError: link?.claimError ?? null,
      uploads: this.uploader?.status ?? { pending: 0, uploading: false, lastUploadAt: null, error: null },
      update: { state: u.state, current: u.current, progress: u.progress, error: u.error },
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

  async signIn(): Promise<void> {
    if (!this.o.link) throw new Error('Esta versão não tem servidor.')
    this.signingIn = true
    this.emit()
    try {
      await this.o.link.signIn()
    } finally {
      this.signingIn = false
      this.emit()
    }
    await this.tick()
  }

  async signOut(): Promise<void> {
    await this.o.link?.signOut()
    await this.dropSessionClient()
    this.emit()
  }

  async openSession(r: OpenSessionRequest): Promise<'opened' | 'subCaller'> {
    if (!this.client) throw new Error('Entre com o Discord e no jogo para abrir uma sessão.')
    this.o.settings.update({ comp: r.comp, dropSlot: r.dropSlot, dropKey: r.dropKey })
    const mode = await this.client.open({ scope: r.scope, comp: r.comp, caller: { dropSlot: r.dropSlot, dropKey: r.dropKey } })
    await this.persistSession()
    return mode
  }

  async closeSession(): Promise<void> {
    const session = this.client?.state().joined
    await this.client?.close()
    if (session) await this.o.link?.saveSession(session, true).catch(() => {})
  }

  accept = async (id: string) => this.client?.accept(id)
  decline = async (id: string) => this.client?.decline(id)
  captureKey = () => this.o.keys.next(6000)
  installUpdate = () => this.o.updates.install()

  /** Saves now and uploads what is pending (when signed in). */
  async saveNow(): Promise<string[]> {
    const files = this.recorder.save(this.client?.state().joined ?? null)
    this.uploader?.refresh()
    if (this.canUpload()) void this.uploader?.run()
    this.emit()
    return files
  }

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

  private blockedByUpdate(): boolean {
    return this.o.updates.info.state.kind === 'required'
  }

  private canUpload(): boolean {
    return !!this.o.link?.account && !!this.o.link.membership && !this.blockedByUpdate()
  }

  /** Sessions need a signed-in member of a guild (private channels) and an up-to-date app. */
  private syncSessionClient(): void {
    const link = this.o.link
    const ready = !!link?.account && link.membership?.status === 'active' && !this.blockedByUpdate()
    if (!ready) {
      void this.dropSessionClient()
      return
    }
    if (this.client || !link) return
    this.client = new SessionClient({
      transport: this.o.transport(link),
      clientId: this.o.settings.clientId,
      appVersion: this.o.appVersion,
      gameDataVersion: this.o.gd.version,
      store: this.o.settings.store,
    })
    this.client.onChange(() => {
      void this.persistSession()
      this.emit()
    })
  }

  private async dropSessionClient(): Promise<void> {
    const client = this.client
    this.client = null
    await client?.stop()
  }

  /** Keeps the server's copy of the session (history + report) in step, when I am one of its callers. */
  private async persistSession(): Promise<void> {
    const state = this.client?.state()
    if (!state?.joined || !state.isCaller) return
    const key = JSON.stringify(state.joined)
    if (key === this.lastSavedSession) return
    this.lastSavedSession = key
    await this.o.link?.saveSession(state.joined as SessionInfo).catch((e: Error) => {
      this.lastSavedSession = ''
      this.serverError = e.message
    })
  }

  private async tick(): Promise<void> {
    this.gameRunning = await isGameRunning()
    const live = this.recorder.live
    const me = live.identity
    if (me && this.o.link?.account) await this.o.link.claim(me)
    this.syncSessionClient()
    const scope = this.client?.state().joined?.scope.kind ?? 'guild'
    await this.client
      ?.update({
        character: me?.name ?? null,
        guild: me?.guild ?? '',
        alliance: me?.alliance ?? '',
        status: this.captureInfo().status,
        cluster: live.cluster,
        lastPacketAt: live.lastPacketAt,
        lastCombatAt: live.lastCombatAt,
        seen: live.seenMembers(scope),
        queued: this.uploader?.status.pending ?? 0,
      })
      .then(() => {
        this.serverError = null
      })
      .catch((e: Error) => {
        this.serverError = e.message
      })
    this.autoUpload()
    this.emit()
  }

  /** Upload at the end of each combat (and every few minutes in long ones). */
  private autoUpload(): void {
    if (!this.canUpload() || !this.uploader) return
    const now = Date.now()
    const combat = this.recorder.live.lastCombatAt
    const fightOver = combat != null && combat !== this.uploadedCombatAt && now - combat > UPLOAD_AFTER_COMBAT_MS
    const longFight = combat != null && now - combat < UPLOAD_AFTER_COMBAT_MS && now - this.lastUploadRunAt > UPLOAD_EVERY_MS
    const newData = this.recorder.packets > this.packetsAtUpload
    if ((fightOver || longFight) && newData) {
      this.uploadedCombatAt = fightOver ? combat : this.uploadedCombatAt
      this.lastUploadRunAt = now
      this.packetsAtUpload = this.recorder.packets
      void this.saveNow()
    } else if (this.uploader.status.pending && !this.uploader.status.uploading && now - this.lastUploadRunAt > 60_000) {
      // retry what failed (offline, server down)
      this.lastUploadRunAt = now
      void this.uploader.run()
    }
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
