// The app's brain, free of Electron APIs: capture helper + recorder + server link (login, sending a
// recorded fight, uploads) + update check, folded into one AppState. The app records all the time; a
// fight goes to the site only when the player sends it (no live sessions since 2026-12-04).

import { existsSync } from 'node:fs'
import { basename } from 'node:path'
import { AUTO_COMP, type Comp } from '@ang/analysis'
import type { GameData } from '@ang/game-data'
import { openPastSession, ServerError, updateRoles } from '@ang/server'
import {
  type AppSettings,
  type AppState,
  type CaptureInfo,
  FIGHT_OVER_MS,
  type HelperState,
  type PastFight,
  type SendPastFightRequest,
  type StorageUsage,
} from '../shared/api'
import { CaptureHelper, isGameRunning } from './capture'
import type { AppOps } from './ops'
import { type FoundFight, readSegmentFile, scanPastFights } from './past-fights'
import { Recorder, writeSessionParts } from './recorder'
import { cleanRecordings, clearRecordings, pendingParts, RAW_FILE, recordingsUsage, storageUsage } from './retention'
import type { ServerLink } from './server'
import { type SettingsFile, validMaxBytes, validRawDays } from './settings'
import { clearUpdaterCache, type Updates } from './updates'
import { Uploader } from './uploads'

export interface ControllerOptions {
  /** Reports the app's failures to the server (ops.ts). */
  ops?: AppOps
  gd: GameData
  settings: SettingsFile
  recordingsDir: string
  /** Documents\Albion Rage: where recordings go unless the player chose another folder. */
  defaultRecordingsDir: string
  /** The player's folder when it could not be used at start (a removed drive): recording in the default. */
  unavailableDir?: string | null
  helper: { command: string; args: string[] }
  appVersion: string
  /** The app's server, built in (null = development build without a server). */
  link: ServerLink | null
  updates: Updates
  /** The automatic comp, sent with every fight sent from here (null: the site uses its own). */
  comp: Comp | null
  /** The system's language (app.getLocale): the app's when the player chose none. */
  systemLang: 'pt' | 'en'
  /** The updater's download cache (updates.ts updaterCacheDir); null = unknown (development). */
  updaterCacheDir?: string | null
}

const HEARTBEAT_MS = 5000
/** On battery: the heartbeat (state, retries, saves, the space check) slows down to this. */
const HEARTBEAT_BATTERY_MS = 30_000
/** Game packets this recent: the game is surely open, no need to list the processes. */
const GAME_PACKETS_MS = 10_000
/**
 * Without game packets, the process list (tasklist) tells "game closed" from "game open but unseen":
 * only while the window shows it, this often. In the tray the app starts no process at all: a hidden
 * tasklist every 5 s was ~17 thousand processes a day with the game closed.
 */
const GAME_CHECK_MS = 15_000
/** What failed to go up (offline, server down) is tried again this often. */
const RETRY_UPLOAD_MS = 60_000
/**
 * Old recordings are cleaned at start, this often, when a new UTC day begins (a new journal) and when
 * the recording has used half of the room left under the space limit since the last clean (retention.ts).
 */
const CLEAN_EVERY_MS = 6 * 60 * 60_000
/** At least this much written between two cleans set off by the space limit (a folder stuck over it). */
const CLEAN_MIN_GROWTH = 50e6
/**
 * The map being recorded is saved this often (a finished map is written when it ends: recorder.ts), so
 * a crash or a power cut loses minutes, not the day. Never during a fight: it waits for a quiet minute.
 */
const AUTOSAVE_MS = 5 * 60_000
/** Exit waits this long at most for the last upload. */
const EXIT_UPLOAD_TIMEOUT_MS = 15_000
const STORE_CHECKUP_SEEN = 'checkup.seen'
const STORE_LOGIN_NOTICE_SEEN = 'loginNotice.seen'

export class AppController {
  private readonly recorder: Recorder
  private readonly helper: CaptureHelper
  private readonly uploader: Uploader | null
  private helperState: HelperState = 'starting'
  private iface: string | null = null
  private helperError: string | null = null
  private gameRunning = false
  private gameCheckedAt = 0
  /** The window is open and not minimized: what only it shows (game closed or unseen) is worked out. */
  private windowVisible = false
  private serverError: string | null = null
  private signingIn = false
  private lastUploadRunAt = 0
  private lastSaveAt = Date.now()
  /** What the last clean left (bytes in the folder) and what the run had written then. */
  private cleanedAt: { left: number; written: number } | null = null
  private timer: NodeJS.Timeout | null = null
  private cleanTimer: NodeJS.Timeout | null = null
  private readonly listeners = new Set<(state: AppState) => void>()

  constructor(private readonly o: ControllerOptions) {
    this.recorder = new Recorder(o.gd, o.recordingsDir, o.appVersion, {
      rawCapture: o.settings.settings.rawDays > 0,
      // a new day, a new journal: the day that ended may be past the player's choice
      onRotate: () => setTimeout(() => this.clean(), 1000),
    })
    this.helper = new CaptureHelper(o.helper, {
      onChunk: (chunk) => this.recorder.handleChunk(chunk),
      onState: (state, detail) => {
        this.helperState = state
        if (detail.iface) this.iface = detail.iface
        this.helperError = state === 'error' ? (detail.error ?? null) : null
        if (state === 'error') o.ops?.failed('capture_error', new Error(detail.error ?? 'captura parada'))
        this.emit()
      },
    })
    const link = o.link
    this.uploader = link
      ? new Uploader(
          o.recordingsDir,
          (u) => link.upload(u),
          () => this.emit(),
          (p) => link.uploadMode({ sessionId: p.sessionId, server: p.server, cluster: p.cluster, start: p.start, end: p.end }),
          (error, p) => o.ops?.failed('upload_error', error, { code: (error as { code?: string }).code, mode: p.mode }),
        )
      : null
    link?.onChange(() => this.emit())
  }

  private onBattery = false
  private started = false

  /** Notebook on battery (powerMonitor): less background work, slower update check. */
  setOnBattery(on: boolean): void {
    if (on === this.onBattery) return
    this.onBattery = on
    this.o.updates.setSlow(on)
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = setInterval(() => void this.tick(), on ? HEARTBEAT_BATTERY_MS : HEARTBEAT_MS)
    }
  }

  start(): void {
    if (this.started) return
    this.started = true
    this.helper.start()
    void this.o.link?.restore().catch((e: Error) => {
      this.serverError = e.message
    })
    this.o.updates.start()
    this.timer = setInterval(() => void this.tick(), this.onBattery ? HEARTBEAT_BATTERY_MS : HEARTBEAT_MS)
    void this.tick()
    // after the start settles: the first clean walks every day folder
    setTimeout(() => this.clean(), 30_000)
    this.cleanTimer = setInterval(() => this.clean(), CLEAN_EVERY_MS)
  }

  /**
   * Removes what the player's choices say (age, capture journals, space limit), never what waits for
   * upload nor the files being written; and a stale update download.
   */
  clean(): { files: number; bytes: number } {
    try {
      const s = this.o.settings.settings
      const r = cleanRecordings(this.o.recordingsDir, {
        keepDays: s.keepDays,
        rawDays: s.rawDays,
        maxBytes: s.maxBytes,
        open: this.recorder.openFiles(),
      })
      this.cleanedAt = { left: recordingsUsage(this.o.recordingsDir).bytes, written: this.recorder.bytesWritten() }
      if (r.files) console.log(`limpeza: ${r.files} arquivos, ${Math.round(r.bytes / 1e6)} MB`)
      // never while an update downloads
      if (this.o.updaterCacheDir && this.o.updates.info.progress == null)
        clearUpdaterCache(this.o.updaterCacheDir, { current: this.o.appVersion, all: false })
      return r
    } catch (e) {
      console.error('limpeza', e)
      return { files: 0, bytes: 0 }
    }
  }

  /** The recording used half of the room left under the space limit since the last clean. */
  private overLimit(): boolean {
    const max = this.o.settings.settings.maxBytes
    const last = this.cleanedAt
    if (max == null || !last) return false
    const grown = this.recorder.bytesWritten() - last.written
    return grown > Math.max(CLEAN_MIN_GROWTH, (max - last.left) / 2)
  }

  storageUsage(): Promise<StorageUsage> {
    return storageUsage(this.o.recordingsDir, this.o.updaterCacheDir ?? null)
  }

  setRawDays(days: number): { files: number; bytes: number } {
    if (!validRawDays(days)) throw new Error('Prazo inválido.')
    this.o.settings.update({ rawDays: days })
    this.recorder.setRawCapture(days > 0)
    const r = this.clean()
    this.emit()
    return r
  }

  setMaxBytes(bytes: number | null): { files: number; bytes: number } {
    if (!validMaxBytes(bytes)) throw new Error('Limite inválido.')
    this.o.settings.update({ maxBytes: bytes })
    const r = this.clean()
    this.emit()
    return r
  }

  /** Deletes the capture journals now (the one being written stays). */
  clearRaw(): { files: number; bytes: number } {
    return clearRecordings(this.o.recordingsDir, { keepPending: true, open: this.recorder.openFiles(), only: RAW_FILE })
  }

  /** Empties the updater's download cache (refused while an update downloads). */
  clearUpdaterCache(): { bytes: number } {
    if (this.o.updates.info.progress != null) throw new Error('A atualização está baixando: espere terminar.')
    const dir = this.o.updaterCacheDir
    return { bytes: dir ? clearUpdaterCache(dir, { current: this.o.appVersion, all: true }) : 0 }
  }

  /** What "clear everything" would remove, and the parts still waiting for their upload (the warning). */
  clearInfo(): { bytes: number; days: number; pending: number } {
    return { ...recordingsUsage(this.o.recordingsDir), pending: pendingParts(this.o.recordingsDir) }
  }

  /** Removes every recording of this PC but the run being recorded (and, with keepPending, what waits to go up). */
  clearAll(keepPending: boolean): { files: number; bytes: number } {
    const r = clearRecordings(this.o.recordingsDir, { keepPending, open: this.recorder.openFiles() })
    this.uploader?.refresh()
    this.pastFightsById.clear()
    this.emit()
    return r
  }

  setKeepDays(days: number): { files: number; bytes: number } {
    if (!Number.isInteger(days) || days < 0 || days > 365) throw new Error('Prazo inválido.')
    this.o.settings.update({ keepDays: days })
    const r = this.clean()
    this.emit()
    return r
  }

  setRecordingsDir(dir: string | null): void {
    this.o.settings.update({ recordingsDir: dir })
    this.emit()
  }

  async stop(): Promise<string[]> {
    if (this.timer) clearInterval(this.timer)
    if (this.cleanTimer) clearInterval(this.cleanTimer)
    this.o.updates.stop()
    this.helper.stop()
    const files = await this.recorder.close()
    if (this.canUpload()) await Promise.race([this.uploader?.run(), new Promise((r) => setTimeout(r, EXIT_UPLOAD_TIMEOUT_MS))])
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
      server: !link ? 'unconfigured' : this.serverError ? 'error' : 'online',
      serverError: this.serverError,
      account: link?.account ? { name: link.account.name, avatarUrl: link.account.avatarUrl } : null,
      signingIn: this.signingIn,
      uploads: this.uploader?.status ?? { pending: 0, uploading: false, lastUploadAt: null, error: null },
      update: { state: u.state, current: u.current, progress: u.progress, error: u.error },
      capture: this.captureInfo(),
      settings: this.o.settings.settings,
      checkupSeen: this.o.settings.store.get(STORE_CHECKUP_SEEN) === '1',
      loginNoticeSeen: this.o.settings.store.get(STORE_LOGIN_NOTICE_SEEN) === '1',
      storage: { dir: this.o.recordingsDir, defaultDir: this.o.defaultRecordingsDir, unavailable: this.o.unavailableDir ?? null },
      lang: this.lang,
    }
  }

  /** The language the app speaks: the player's choice, else the system's. */
  get lang(): 'pt' | 'en' {
    return this.o.settings.settings.lang ?? this.o.systemLang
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
  }

  async signOut(): Promise<void> {
    await this.o.link?.signOut()
    this.emit()
  }

  /** The window opened, closed or was minimized: what only it shows is worked out while it shows. */
  setWindowVisible(visible: boolean): void {
    if (visible === this.windowVisible) return
    this.windowVisible = visible
    if (visible) {
      // the status it opens on is current: the game is checked right away
      this.gameCheckedAt = 0
      void this.tick()
    }
  }

  /** The checkup found Npcap installed and running: the capture starts again if it is waiting for it. */
  retryCapture(): void {
    this.helper.retry()
  }

  /** The "opens with Windows" notice was read. */
  setLoginNoticeSeen(): void {
    this.o.settings.store.set(STORE_LOGIN_NOTICE_SEEN, '1')
    this.emit()
  }

  /** The checkup no longer opens by itself (it was seen once). */
  setCheckupSeen(): void {
    this.o.settings.store.set(STORE_CHECKUP_SEEN, '1')
    this.emit()
  }

  // --- recorded fights ------------------------------------------------------------------------------

  /** The last scan's fights, by id: sending one never trusts a path sent back by the window. */
  private readonly pastFightsById = new Map<string, FoundFight>()

  /**
   * Fights in this PC's recordings of the last days (past-fights.ts); the recording in progress is saved
   * first, unless a fight is on (the list then shows what was saved before it).
   */
  async pastFights(): Promise<PastFight[]> {
    if (!this.inCombat()) await this.saveNow().catch(() => undefined)
    const found = await scanPastFights(this.o.recordingsDir, this.o.gd)
    this.pastFightsById.clear()
    for (const f of found) this.pastFightsById.set(f.id, f)
    // the window gets what it shows: no paths of this PC
    return found.map(({ files, folder, deaths, ...shown }) => shown)
  }

  /**
   * Sends a recorded fight: opens a session for its window after the fact (the server checks the window),
   * marks who called, and queues the window's parts of each segment for upload.
   */
  async sendPastFight(r: SendPastFightRequest): Promise<{ session: string }> {
    const db = this.db()
    const fight = this.pastFightsById.get(r.fightId)
    if (!fight) throw new Error('Luta não encontrada: procure as lutas de novo.')
    if (fight.state !== 'new' && fight.state !== 'failed') throw new Error('Essa luta já foi enviada.')
    // cleaned meanwhile (age, space limit, "Limpar tudo"): no session is opened for a fight with nothing to send
    const files = fight.files.filter((f) => existsSync(f))
    if (!files.length) throw new Error('Os arquivos dessa luta não estão mais neste PC: procure as lutas de novo.')
    const character = fight.recorder ?? this.recorder.live.identity?.name ?? 'desconhecido'
    const guild = fight.players.find((p) => p.name === character)?.guild ?? ''
    const { id } = await openPastSession(db, {
      character,
      guild,
      comp: AUTO_COMP,
      compConfig: this.o.comp,
      dropSlot: r.dropSlot,
      dropKey: null,
      from: fight.from,
      to: fight.to,
    })
    await updateRoles(db, id, { callers: r.callers.map((name) => ({ name, dropSlot: r.dropSlot, dropKey: null })) })
    const window = { id, from: fight.from, to: fight.to }
    for (const file of files) {
      const segment = await readSegmentFile(file, this.o.gd)
      if (!segment) continue
      const base = basename(file).replace(/\.ndjson\.gz$/, '')
      await writeSessionParts(segment, { folder: fight.folder, base, character, guild, window })
    }
    fight.state = 'queued'
    fight.session = id
    this.uploader?.refresh()
    if (this.canUpload()) void this.uploader?.run()
    this.emit()
    return { session: id }
  }

  installUpdate = () => this.o.updates.install()

  /** Saves the recording in progress now. */
  async saveNow(): Promise<string[]> {
    this.lastSaveAt = Date.now()
    const files = await this.recorder.save()
    this.emit()
    return files
  }

  get folder(): string {
    return this.recorder.folder
  }

  // --- internals ------------------------------------------------------------------------------------

  private db() {
    const link = this.o.link
    if (!link) throw new Error('Esta versão não tem servidor.')
    if (!link.account) throw new ServerError('Entre com o Discord primeiro.', 'not_signed_in')
    return link.db
  }

  private inCombat(now = Date.now()): boolean {
    const combat = this.recorder.live.lastCombatAt
    return combat != null && now - combat < FIGHT_OVER_MS
  }

  private canUpload(): boolean {
    return !!this.o.link?.account && this.o.updates.info.state.kind !== 'required'
  }

  /** A tick still running (a slow disk): the next one waits its turn instead of running alongside. */
  private ticking = false

  private async tick(): Promise<void> {
    if (this.ticking) return
    this.ticking = true
    try {
      // packets coming in: the game is open (no process list every 5 s)
      const packetAt = this.recorder.live.lastPacketAt
      const now = Date.now()
      if (packetAt != null && now - packetAt < GAME_PACKETS_MS) this.gameRunning = true
      else if (this.windowVisible && now - this.gameCheckedAt >= GAME_CHECK_MS) {
        this.gameCheckedAt = now
        this.gameRunning = await isGameRunning()
      }
      this.recorder.flushJournal()
      // over half the room left under the space limit since the last clean
      if (this.overLimit()) this.clean()
      // the map being recorded, now and then, outside fights
      if (this.recorder.packets && Date.now() - this.lastSaveAt >= AUTOSAVE_MS && !this.inCombat())
        void this.saveNow().catch((e) => console.error('salvar', e))
      // what failed to go up (offline, server down) is tried again
      const u = this.uploader
      if (u && this.canUpload() && u.status.pending && !u.status.uploading && Date.now() - this.lastUploadRunAt > RETRY_UPLOAD_MS) {
        this.lastUploadRunAt = Date.now()
        void u.run()
      }
      this.emit()
    } finally {
      this.ticking = false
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
      clusterName: live.cluster ? this.o.gd.clusterName(live.cluster) : null,
      savedSegments: this.recorder.savedSegments,
      lastCombatAt: live.lastCombatAt,
    }
  }

  private emit(): void {
    const state = this.state()
    for (const l of this.listeners) l(state)
  }
}
