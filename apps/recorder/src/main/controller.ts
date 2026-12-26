// The app's brain, free of Electron APIs: capture helper + recorder + server link (login, sending a
// recorded fight, uploads) + update check, folded into one AppState. The app records all the time; a
// fight goes to the site only when the player sends it (no live sessions since 2026-12-04).

import { existsSync } from 'node:fs'
import { basename } from 'node:path'
import { AUTO_COMP, type Comp } from '@ang/analysis'
import type { GameData } from '@ang/game-data'
import { ServerError, sendPastFight } from '@ang/server'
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
import { t } from '../shared/i18n'
import { CaptureHelper, isGameRunning } from './capture'
import type { DigestRead } from './digest'
import type { DiscordPresence } from './discord-presence'
import type { AppOps } from './ops'
import {
  type FoundFight,
  loadScanCache,
  newScanCache,
  readSegmentFile,
  type ScanCache,
  saveScanCache,
  scanPastFights,
  setDigest,
} from './past-fights'
import { JOURNAL_RETRY_MS, LIVE_KEY, Recorder, writeSessionParts } from './recorder'
import { cleanRecordings, clearRecordings, pendingParts, RAW_FILE, recordingsUsage, storageUsage } from './retention'
import type { ServerLink } from './server'
import { type SettingsFile, validMaxBytes, validRawDays } from './settings'
import { clearUpdaterCache, type Updates } from './updates'
import { Uploader } from './uploads'

export interface ControllerOptions {
  /** Reports the app's failures to the server (ops.ts). */
  ops?: AppOps
  /** "Playing Albion Rage" on the player's Discord (discord-presence.ts); none in tests. */
  presence?: DiscordPresence
  gd: GameData
  settings: SettingsFile
  recordingsDir: string
  /** Where recordings go unless the player chose another folder (main.ts: %LOCALAPPDATA%, or Documents for older installs). */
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
  /** Where the fights list keeps its digests between runs (the app's data folder); null = memory only. */
  scanCacheDir?: string | null
  /** Reads recordings' digests for the fights list (a worker thread in the app); default: in this thread. */
  readDigests?: (files: string[]) => Promise<DigestRead[]>
  /** Whether a folder is inside OneDrive (Configs warns). */
  oneDrive?: (dir: string) => boolean
}

const HEARTBEAT_MS = 5000
/**
 * On battery, and with no game packet for IDLE_AFTER_MS while the window is not on screen (the game
 * closed, the PC idle), the heartbeat (state, retries, saves, the space check) slows down to this. A
 * packet wakes it up at once.
 */
const HEARTBEAT_SLOW_MS = 30_000
const IDLE_AFTER_MS = 60_000
/**
 * The game quiet this long (closed, logging off, the PC shutting down): the map being recorded is saved
 * and the journal's tail written at once. Windows does not tell an app in the tray it is shutting down
 * (no window, no session-end), so this and the save when a fight ends are what keep the last fight.
 */
const QUIET_SAVE_MS = 15_000
/** Game packets this recent: the game is surely open, no need to list the processes. */
const GAME_PACKETS_MS = 10_000
/**
 * Without game packets, the process list (tasklist) tells "game closed" from "game open but unseen":
 * only while the window shows it, this often. In the tray the app starts no process at all: a hidden
 * tasklist every 5 s was ~17 thousand processes a day with the game closed.
 */
const GAME_CHECK_MS = 15_000
/** What failed to go up (offline, server down) is tried again this often, outside fights. */
const RETRY_UPLOAD_MS = 60_000
/**
 * Old recordings are cleaned at start, this often, when a new UTC day begins (a new journal) and when
 * the recording has used half of the room left under the space limit since the last clean (retention.ts).
 * These cleans wait for a quiet moment, like the autosave: the new UTC day is 21h in Brazil, mid-ZvZ.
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
  private captureErrorSent = false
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
  /** The heartbeat waits HEARTBEAT_SLOW_MS for want of game packets: a packet wakes it up. */
  private idleBeat = false
  /** The fight (its last hit) and the game's last packet already saved for: each saved once. */
  private savedFight: number | null = null
  private savedQuiet: number | null = null
  /** The fights list's digests (memory, and on disk in scanCacheDir), loaded from disk on the first search. */
  private readonly scanCache: ScanCache = newScanCache()
  private scanCacheLoaded = false
  /** The name the last search listed the map being recorded under (it may have no file yet). */
  private listedLiveFile: string | null = null
  private cleanTimer: NodeJS.Timeout | null = null
  /** A clean asked for in the background (start, the timer, a new day, the space limit): run outside fights. */
  private cleanDue = false
  /** Cleans run one at a time (a setting changed while the background one walks the folder). */
  private cleanChain: Promise<unknown> = Promise.resolve()
  private cleaning = 0
  private readonly listeners = new Set<(state: AppState) => void>()

  constructor(private readonly o: ControllerOptions) {
    this.recorder = new Recorder(o.gd, o.recordingsDir, o.appVersion, {
      rawCapture: o.settings.settings.rawDays > 0,
      // a new day, a new journal: the day that ended may be past the player's choice
      onRotate: () => {
        this.cleanDue = true
      },
      // a map written: the fights list knows it without reading it
      onWritten: (file, key, digest) => setDigest(this.scanCache, file, key, digest),
    })
    this.helper = new CaptureHelper(o.helper, {
      onChunk: (chunk) => {
        this.recorder.handleChunk(chunk)
        if (this.idleBeat) this.beat(0)
      },
      onState: (state, detail) => {
        this.helperState = state
        if (detail.iface) this.iface = detail.iface
        this.helperError = state === 'error' ? (detail.error ?? null) : null
        // once per run: a PC without Npcap reported it at every retry
        if (state === 'error' && !this.captureErrorSent) {
          this.captureErrorSent = true
          o.ops?.failed('capture_error', new Error(detail.error ?? 'captura parada'))
        }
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
    if (this.timer) this.beat()
  }

  /** The next heartbeat, in `ms` or as the state says (slow on battery, or idle in the tray). */
  private beat(ms?: number): void {
    if (this.stopped) return
    if (this.timer) clearTimeout(this.timer)
    const packetAt = this.recorder.live.lastPacketAt
    const idle = !this.windowVisible && (packetAt == null || Date.now() - packetAt > IDLE_AFTER_MS)
    const delay = ms ?? (this.onBattery || idle ? HEARTBEAT_SLOW_MS : HEARTBEAT_MS)
    this.idleBeat = delay >= HEARTBEAT_SLOW_MS && !this.onBattery
    this.timer = setTimeout(() => void this.tick().finally(() => this.beat()), delay)
  }

  private stopped = false

  start(): void {
    if (this.started) return
    this.started = true
    this.helper.start()
    void this.o.link?.restore().catch((e: Error) => {
      this.serverError = e.message
    })
    this.o.updates.start()
    this.beat(0)
    // after the start settles: the first clean walks every day folder
    setTimeout(() => {
      this.cleanDue = true
    }, 30_000)
    this.cleanTimer = setInterval(() => {
      this.cleanDue = true
    }, CLEAN_EVERY_MS)
  }

  /**
   * Removes what the player's choices say (age, capture journals, space limit), never what waits for
   * upload nor the files being written; and a stale update download.
   */
  clean(): Promise<{ files: number; bytes: number }> {
    this.cleaning++
    const run = this.cleanChain.then(() => this.cleanOnce()).finally(() => this.cleaning--)
    this.cleanChain = run
    return run
  }

  private async cleanOnce(): Promise<{ files: number; bytes: number }> {
    try {
      const s = this.o.settings.settings
      const written = this.recorder.bytesWritten()
      const { left, ...r } = await cleanRecordings(this.o.recordingsDir, {
        keepDays: s.keepDays,
        rawDays: s.rawDays,
        maxBytes: s.maxBytes,
        open: this.recorder.openFiles(),
      })
      this.cleanedAt = { left, written }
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

  async setRawDays(days: number): Promise<{ files: number; bytes: number }> {
    if (!validRawDays(days)) throw new Error('Prazo inválido.')
    this.o.settings.update({ rawDays: days })
    this.recorder.setRawCapture(days > 0)
    const r = await this.clean()
    this.emit()
    return r
  }

  async setMaxBytes(bytes: number | null): Promise<{ files: number; bytes: number }> {
    if (!validMaxBytes(bytes)) throw new Error('Limite inválido.')
    this.o.settings.update({ maxBytes: bytes })
    const r = await this.clean()
    this.emit()
    return r
  }

  /** Deletes the capture journals now (the one being written stays). */
  clearRaw(): Promise<{ files: number; bytes: number }> {
    return clearRecordings(this.o.recordingsDir, { keepPending: true, open: this.recorder.openFiles(), only: RAW_FILE })
  }

  /** Empties the updater's download cache (refused while an update downloads). */
  clearUpdaterCache(): { bytes: number } {
    if (this.o.updates.info.progress != null) throw new Error('A atualização está baixando: espere terminar.')
    const dir = this.o.updaterCacheDir
    return { bytes: dir ? clearUpdaterCache(dir, { current: this.o.appVersion, all: true }) : 0 }
  }

  /** What "clear everything" would remove, and the parts still waiting for their upload (the warning). */
  async clearInfo(): Promise<{ bytes: number; days: number; pending: number }> {
    return { ...(await recordingsUsage(this.o.recordingsDir)), pending: await pendingParts(this.o.recordingsDir) }
  }

  /** Removes every recording of this PC but the run being recorded (and, with keepPending, what waits to go up). */
  async clearAll(keepPending: boolean): Promise<{ files: number; bytes: number }> {
    const r = await clearRecordings(this.o.recordingsDir, { keepPending, open: this.recorder.openFiles() })
    this.uploader?.refresh()
    this.pastFightsById.clear()
    this.emit()
    return r
  }

  async setKeepDays(days: number): Promise<{ files: number; bytes: number }> {
    if (!Number.isInteger(days) || days < 0 || days > 365) throw new Error('Prazo inválido.')
    this.o.settings.update({ keepDays: days })
    const r = await this.clean()
    this.emit()
    return r
  }

  setRecordingsDir(dir: string | null): void {
    this.o.settings.update({ recordingsDir: dir })
    this.emit()
  }

  async stop(): Promise<string[]> {
    this.stopped = true
    if (this.timer) clearTimeout(this.timer)
    if (this.cleanTimer) clearInterval(this.cleanTimer)
    this.o.updates.stop()
    this.o.presence?.dispose()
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
      storage: {
        dir: this.o.recordingsDir,
        defaultDir: this.o.defaultRecordingsDir,
        unavailable: this.o.unavailableDir ?? null,
        oneDrive: this.o.oneDrive?.(this.o.settings.settings.recordingsDir ?? this.o.recordingsDir) ?? false,
      },
      lang: this.lang,
    }
  }

  /** The language the app speaks: the player's choice, else the system's. */
  get lang(): 'pt' | 'en' {
    return this.o.settings.settings.lang ?? this.o.systemLang
  }

  async saveSettings(patch: Partial<AppSettings>): Promise<void> {
    this.o.settings.update(patch)
    if (patch.discordPresence != null) this.o.presence?.setEnabled(patch.discordPresence)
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
      if (this.started) this.beat(0)
    }
  }

  /** The checkup found Npcap installed: the capture starts again if it is waiting for it. */
  retryCapture(): void {
    this.helper.retry()
  }

  /** What the capture helper knows of the PC (the checkup): Npcap usable or not, the adapters up. */
  helperView(): { npcapUnusable: boolean; adapters: string[] } {
    return { npcapUnusable: this.helper.npcapUnusable, adapters: this.helper.adapters }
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
   * Fights in this PC's recordings of the last days (past-fights.ts). The map being recorded comes from
   * the recorder's memory (never saved nor read for it), the other files from their digests (kept in
   * memory and on disk; a new file read in a worker thread).
   */
  async pastFights(): Promise<PastFight[]> {
    const dir = this.o.scanCacheDir
    if (!this.scanCacheLoaded) {
      this.scanCacheLoaded = true
      if (dir) await loadScanCache(dir, this.scanCache)
    }
    const current = this.recorder.currentDigest()
    this.listedLiveFile = current?.file ?? null
    const found = await scanPastFights(this.o.recordingsDir, this.o.gd, this.scanCache, Date.now(), {
      known: new Map(current ? [[current.file, current]] : []),
      read: this.o.readDigests,
    })
    if (dir) void saveScanCache(dir, this.scanCache, (key) => key.startsWith(LIVE_KEY)).catch((e) => console.error('cache das lutas', e))
    this.pastFightsById.clear()
    for (const f of found) this.pastFightsById.set(f.id, f)
    // the window gets what it shows: no paths of this PC
    return found.map(({ files, folder, ...shown }) => shown)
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
    // the map being recorded (listed from memory) is written now, under its name of now
    const live = this.listedLiveFile
    if (fight.files.some((f) => f === live || f === this.recorder.currentFile())) {
      await this.saveNow()
      const now = this.recorder.currentFile()
      fight.files = fight.files.map((f) => (f === live && now ? now : f))
    }
    // cleaned meanwhile (age, space limit, "Limpar tudo"): no session is opened for a fight with nothing to send
    const files = fight.files.filter((f) => existsSync(f))
    if (!files.length) throw new Error('Os arquivos dessa luta não estão mais neste PC: procure as lutas de novo.')
    const character = fight.recorder ?? this.recorder.live.identity?.name ?? 'desconhecido'
    const guild = fight.players.find((p) => p.name === character)?.guild ?? ''
    // who called (a hint to find the drops; their call skill only with a count) and the sender's mark (a clue
    // for the style, from the style answer alone), in one call
    const { id } = await sendPastFight(db, {
      character,
      guild,
      comp: AUTO_COMP,
      from: fight.from,
      to: fight.to,
      callers: r.callers.map((name) => ({ name, dropSlot: r.call === 'count' ? r.dropSlot : null, dropKey: null })),
      declaredStyle: r.call === 'unknown' ? null : r.call,
    })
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

  /**
   * The map being recorded and the journal's tail on disk right now, without waiting (the game closed,
   * Windows ending the session): what a shutdown would otherwise take with it.
   */
  saveAll(): void {
    this.recorder.flushJournal(true)
    void this.saveNow().catch((e) => console.error('salvar', e))
  }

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
      // a clean the background asked for, or over half the room left under the space limit since the
      // last one: outside fights, one at a time, without holding the thread (the walk is asynchronous)
      if ((this.cleanDue || this.overLimit()) && !this.cleaning && !this.inCombat()) {
        this.cleanDue = false
        void this.clean()
      }
      const combat = this.recorder.live.lastCombatAt
      if (packetAt != null && now - packetAt >= QUIET_SAVE_MS && this.savedQuiet !== packetAt) {
        // the game went quiet (closed, logging off, the PC shutting down): everything on disk now
        this.savedQuiet = packetAt
        this.saveAll()
      } else if (combat != null && now - combat >= FIGHT_OVER_MS && this.savedFight !== combat) {
        // a fight just ended: on disk at once, not at the next autosave (Windows may shut down before)
        this.savedFight = combat
        void this.saveNow().catch((e) => console.error('salvar', e))
      } else if (this.recorder.packets && Date.now() - this.lastSaveAt >= AUTOSAVE_MS && !this.inCombat())
        // the map being recorded, now and then, outside fights
        void this.saveNow().catch((e) => console.error('salvar', e))
      // what failed to go up (offline, server down) is tried again, never during a fight: each try reads,
      // filters and packs a whole part again on this thread (tens of ms each, every minute with the server down)
      const u = this.uploader
      if (
        u &&
        this.canUpload() &&
        u.status.pending &&
        !u.status.uploading &&
        !this.inCombat() &&
        Date.now() - this.lastUploadRunAt > RETRY_UPLOAD_MS
      ) {
        this.lastUploadRunAt = Date.now()
        void u.run()
      }
      // the Discord card follows the recording (not gameRunning: in the tray nothing ever sets it back to false)
      this.o.presence?.update(this.recorder.live.status({ captureError: false, gameRunning: false }) === 'recording', {
        details: t('Gravando as lutas'),
      })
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
      journalError: this.recorder.journalError,
      journalRetryMinutes: JOURNAL_RETRY_MS / 60_000,
      lastCombatAt: live.lastCombatAt,
    }
  }

  private emit(): void {
    const state = this.state()
    for (const l of this.listeners) l(state)
  }
}
