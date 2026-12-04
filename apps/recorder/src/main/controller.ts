// The app's brain, free of Electron APIs: capture helper + recorder + server link (login, the session
// joined by link, its roles, uploads) + update check + key listener, folded into one AppState.

import { basename } from 'node:path'
import { AUTO_COMP, SLOTS, type SlotName } from '@ang/analysis'
import type { GameData } from '@ang/game-data'
import {
  callerHeartbeat,
  claimCaller,
  closeSession,
  deleteSession,
  fetchSession,
  joinSession,
  openPastSession,
  openSession,
  removeMember,
  ServerError,
  sessionCode,
  setMyCharacter,
  setMySignal,
  updateRoles,
} from '@ang/server'
import {
  type AttackCaller,
  buildRoster,
  type DefenseCaller,
  emptyPresence,
  PresenceClient,
  type RecorderPresence,
  type Roster,
  rolesOf,
  type SessionInfo,
  type SessionTransport,
  shouldClaimCaller,
} from '@ang/session'
import type { AppSettings, AppState, CaptureInfo, HelperState, OpenSessionRequest, PastFight, SendPastFightRequest } from '../shared/api'
import { t } from '../shared/i18n'
import { CaptureHelper, isGameRunning } from './capture'
import type { CompLibrary } from './comps'
import type { KeyListener } from './keys'
import type { AppOps } from './ops'
import { type PastFight as FoundFight, readSegmentFile, scanPastFights } from './past-fights'
import { Recorder, writeSessionParts } from './recorder'
import { cleanRecordings, clearRecordings, pendingParts, recordingsUsage } from './retention'
import type { ServerLink } from './server'
import type { SettingsFile } from './settings'
import type { Updates } from './updates'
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
  keys: KeyListener
  /** The app's server, built in (null = development build without a server). */
  link: ServerLink | null
  /** Presence transport over the signed-in link (the server's session_presence table). */
  transport(link: ServerLink): SessionTransport
  updates: Updates
  comps: CompLibrary
  /** Public site: session links are `<site>/s/<code>`. */
  siteUrl: string
  /** The system's language (app.getLocale): the app's when the player chose none. */
  systemLang: 'pt' | 'en'
}

const HEARTBEAT_MS = 5000
/** Game packets this recent: the game is surely open, no need to list the processes. */
const GAME_PACKETS_MS = 10_000
const CALLER_HEARTBEAT_MS = 15_000
/** Presses of the same key closer than this are the same call. */
const SIGNAL_DEBOUNCE_MS = 1500
/** A fight is uploaded this long after its last hit. */
const UPLOAD_AFTER_COMBAT_MS = 45_000
/** Long fights are also uploaded every so often, so a crash loses little. */
const UPLOAD_EVERY_MS = 5 * 60_000
/** Old recordings are cleaned at start and this often (retention.ts). */
const CLEAN_EVERY_MS = 6 * 60 * 60_000
/** Exit waits this long at most for the last upload. */
const EXIT_UPLOAD_TIMEOUT_MS = 15_000
const STORE_SESSION = 'session.id'
const STORE_CODE = 'session.code'
const STORE_SESSION_AT = 'session.enteredAt'
const STORE_CHECKUP_SEEN = 'checkup.seen'
/** A session the app was in is resumed after a restart only within this long. */
const RESUME_WITHIN_MS = 12 * 60 * 60 * 1000

export class AppController {
  private readonly recorder: Recorder
  private readonly helper: CaptureHelper
  private readonly uploader: Uploader | null
  private presence: PresenceClient | null = null
  private readonly known = new Map<string, RecorderPresence>()
  private session: SessionInfo | null = null
  private sessionId: string | null
  private code: string | null
  private pendingJoin: string | null = null
  private helperState: HelperState = 'starting'
  private iface: string | null = null
  private helperError: string | null = null
  private gameRunning = false
  private serverError: string | null = null
  private signingIn = false
  private lastSignal: AppState['lastSignal'] = null
  private previousSessionId: string | null = null
  private lastKeyAt: Record<'attack' | 'defense', number> = { attack: 0, defense: 0 }
  private lastHeartbeatAt = 0
  /** `${session}|${character}` the server already knows. */
  private characterSent: string | null = null
  private uploadedCombatAt: number | null = null
  private lastUploadRunAt = 0
  private packetsAtUpload = 0
  private timer: NodeJS.Timeout | null = null
  private cleanTimer: NodeJS.Timeout | null = null
  private readonly listeners = new Set<(state: AppState) => void>()

  constructor(private readonly o: ControllerOptions) {
    this.recorder = new Recorder(o.gd, o.recordingsDir, o.appVersion)
    this.sessionId = o.settings.store.get(STORE_SESSION)
    this.code = o.settings.store.get(STORE_CODE)
    // a session entered long ago is not resumed (the next day's fights must not land in it)
    const enteredAt = Number(o.settings.store.get(STORE_SESSION_AT) ?? 0)
    if (this.sessionId && Date.now() - enteredAt > RESUME_WITHIN_MS) {
      this.sessionId = null
      this.code = null
      o.settings.store.set(STORE_SESSION, null)
      o.settings.store.set(STORE_CODE, null)
    }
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
    // a lapsed sign-in (expired token, offline start) keeps the session: only signOut() leaves it
    link?.onChange(() => this.emit())
    // Skill slots as signals: the analysis reads them from the recording; here only the feedback.
    this.recorder.live.onSelfCast = (slot) => {
      const mine = this.mySignals()
      if (mine.attack?.dropSlot && SLOTS[mine.attack.dropSlot] === slot) this.markSignal('attack')
      if (mine.defense?.slot && SLOTS[mine.defense.slot] === slot) this.markSignal('defense')
    }
    // Keys as signals: recorded as local events (they work even when silenced in game).
    o.keys.onKey((key) => {
      const mine = this.mySignals()
      if (mine.attack?.dropKey === key) this.keySignal(key, 'attack')
      if (mine.defense?.key === key) this.keySignal(key, 'defense')
    })
  }

  start(): void {
    this.helper.start()
    void this.o.link
      ?.restore()
      .then(() => this.resume())
      .catch((e: Error) => {
        this.serverError = e.message
      })
    this.o.updates.start()
    this.timer = setInterval(() => void this.tick(), HEARTBEAT_MS)
    void this.tick()
    // after the start settles: the first clean walks every day folder
    setTimeout(() => this.clean(), 30_000)
    this.cleanTimer = setInterval(() => this.clean(), CLEAN_EVERY_MS)
  }

  /** Removes recordings older than the player's choice (never what waits for upload). */
  clean(): { files: number; bytes: number } {
    try {
      const r = cleanRecordings(this.o.recordingsDir, this.o.settings.settings.keepDays, { currentFolder: this.recorder.folder })
      if (r.files) console.log(`limpeza: ${r.files} arquivos, ${Math.round(r.bytes / 1e6)} MB`)
      return r
    } catch (e) {
      console.error('limpeza', e)
      return { files: 0, bytes: 0 }
    }
  }

  storageUsage(): { bytes: number; days: number } {
    return recordingsUsage(this.o.recordingsDir)
  }

  /** What "clear everything" would remove, and the parts still waiting for their upload (the warning). */
  clearInfo(): { bytes: number; days: number; pending: number } {
    return { ...recordingsUsage(this.o.recordingsDir), pending: pendingParts(this.o.recordingsDir) }
  }

  /** Removes every recording of this PC but the run being recorded (and, with keepPending, what waits to go up). */
  clearAll(keepPending: boolean): { files: number; bytes: number } {
    const r = clearRecordings(this.o.recordingsDir, { keepPending, currentRun: this.recorder.stamp })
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
    const files = await this.recorder.close(this.session)
    if (this.canUpload()) await Promise.race([this.uploader?.run(), new Promise((r) => setTimeout(r, EXIT_UPLOAD_TIMEOUT_MS))])
    await this.presence?.leave()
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
    const me = this.recorder.live.identity?.name ?? null
    const session = this.session
    // the caller is decided by account (the server says so); the character only adds sub-caller/defense
    const myRoles = session ? [...new Set([...rolesOf(session, me), ...(session.iAmCaller ? (['caller'] as const) : [])])] : []
    const isCaller = myRoles.includes('caller')
    return {
      server: !link ? 'unconfigured' : this.serverError ? 'error' : 'online',
      serverError: this.serverError,
      account: link?.account ? { name: link.account.name, avatarUrl: link.account.avatarUrl } : null,
      signingIn: this.signingIn,
      session: session
        ? {
            info: session,
            me,
            code: isCaller ? this.code : null,
            link: isCaller && this.code ? this.linkOf(this.code) : null,
            myRoles,
            roster:
              isCaller && this.presence ? this.rosterOf(buildRoster(session, this.presence.presences(), this.known, Date.now(), t)) : null,
          }
        : null,
      pendingJoin: this.pendingJoin,
      uploads: this.uploader?.status ?? { pending: 0, uploading: false, lastUploadAt: null, error: null },
      update: { state: u.state, current: u.current, progress: u.progress, error: u.error },
      capture: this.captureInfo(),
      settings: this.o.settings.settings,
      comps: this.o.comps.list(),
      lastSignal: this.lastSignal,
      reportSession: this.lastSessionId,
      checkupSeen: this.o.settings.store.get(STORE_CHECKUP_SEEN) === '1',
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

  /** Something outside changed (comp library): send the state again. */
  refresh(): void {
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
    await this.resume()
  }

  async signOut(): Promise<void> {
    await this.leaveSession()
    await this.o.link?.signOut()
    this.emit()
  }

  // --- the session ----------------------------------------------------------------------------------

  /** Opens a session: I run it (code/link to share) and, unless told otherwise, I call the fight. */
  async openSession(r: OpenSessionRequest): Promise<void> {
    const db = this.db()
    const me = this.recorder.live.identity
    if (!me) throw new Error('Entre no jogo com o app aberto: o personagem ainda não foi detectado.')
    // no comp picked: the automatic one
    const entry = this.o.comps.get(r.comp || AUTO_COMP) ?? this.o.comps.get(AUTO_COMP)
    if (!entry) throw new Error('Escolha uma comp.')
    this.o.settings.update({ comp: r.comp, dropSlot: r.dropSlot, dropKey: r.dropKey })
    const { id, code } = await openSession(db, {
      character: me.name,
      guild: me.guild,
      comp: entry.name,
      compConfig: entry.comp,
      dropSlot: r.dropSlot,
      dropKey: r.dropKey,
      sessionPassword: r.sessionPassword,
      callerPassword: r.callerPassword,
    })
    // I run the session but someone else calls: my skill and key must not count as drop calls
    if (!r.iAmCaller) await updateRoles(db, id, { callers: [] })
    if (this.sessionId && this.sessionId !== id) await this.leaveSession()
    this.enter(id, code)
    await this.refreshSession()
  }

  // --- fights recorded without a session ----------------------------------------------------------

  /** The last scan's fights, by id: sending one never trusts a path sent back by the window. */
  private readonly pastFightsById = new Map<string, FoundFight>()

  /** Fights in this PC's recordings of the last days made without a session (past-fights.ts). */
  async pastFights(): Promise<PastFight[]> {
    await this.saveNow().catch(() => undefined)
    const found = await scanPastFights(this.o.recordingsDir, this.o.gd)
    this.pastFightsById.clear()
    for (const f of found) this.pastFightsById.set(f.id, f)
    return found
  }

  /**
   * Sends a fight recorded without a session: opens a session for its window after the fact (the server
   * checks the window), marks who called, and queues the window's parts of each segment for upload, the
   * same parts a live session would have produced.
   */
  /** The checkup no longer opens by itself (it was seen once). */
  setCheckupSeen(): void {
    this.o.settings.store.set(STORE_CHECKUP_SEEN, '1')
    this.emit()
  }

  async sendPastFight(r: SendPastFightRequest): Promise<{ link: string | null }> {
    const db = this.db()
    const fight = this.pastFightsById.get(r.fightId)
    if (!fight) throw new Error('Luta não encontrada: procure as lutas de novo.')
    if (fight.sent) throw new Error('Essa luta já foi enviada numa sessão.')
    const entry = this.o.comps.get(r.comp || AUTO_COMP) ?? this.o.comps.get(AUTO_COMP)
    if (!entry) throw new Error('Escolha uma comp.')
    const character = fight.recorder ?? this.recorder.live.identity?.name ?? 'desconhecido'
    const guild = fight.players.find((p) => p.name === character)?.guild ?? ''
    const { id, code } = await openPastSession(db, {
      character,
      guild,
      comp: entry.name,
      compConfig: entry.comp,
      dropSlot: r.dropSlot,
      dropKey: null,
      sessionPassword: r.sessionPassword,
      callerPassword: r.callerPassword,
      from: fight.from,
      to: fight.to,
    })
    await updateRoles(db, id, { callers: r.callers.map((name) => ({ name, dropSlot: r.dropSlot, dropKey: null })) })
    const window = { id, from: fight.from, to: fight.to }
    for (const file of fight.files) {
      const segment = await readSegmentFile(file, this.o.gd)
      if (!segment) continue
      const base = basename(file).replace(/\.ndjson\.gz$/, '')
      await writeSessionParts(segment, { folder: fight.folder, base, character, guild, window })
    }
    fight.sent = true
    this.previousSessionId = id
    this.uploader?.refresh()
    if (this.canUpload()) void this.uploader?.run()
    this.emit()
    return { link: this.linkOf(code) }
  }

  async joinSession(codeOrLink: string, password?: string): Promise<void> {
    const id = await joinSession(this.db(), codeOrLink, this.recorder.live.identity?.name ?? null, password)
    this.pendingJoin = null
    if (this.sessionId && this.sessionId !== id) await this.leaveSession()
    this.enter(id, null)
    await this.refreshSession()
  }

  /** A join link opened from the site or Discord (albion-rage://join/<code>). */
  offerJoin(codeOrLink: string): void {
    this.pendingJoin = codeOrLink
    this.emit()
  }

  dismissJoin = async () => {
    this.pendingJoin = null
    this.emit()
  }

  /** The current session, or the last one left: its report is one click away. */
  get lastSessionId(): string | null {
    return this.sessionId ?? this.previousSessionId
  }

  async leaveSession(): Promise<void> {
    // what was recorded in the session is saved (and queued for upload) before leaving it
    if (this.sessionId) await this.saveNow().catch(() => [])
    this.previousSessionId = this.sessionId ?? this.previousSessionId
    this.recorder.leaveSession()
    await this.presence?.leave()
    this.presence = null
    this.known.clear()
    this.session = null
    this.sessionId = null
    this.code = null
    this.o.settings.store.set(STORE_SESSION, null)
    this.o.settings.store.set(STORE_CODE, null)
    this.emit()
  }

  /**
   * The session owner: hand over the session ('caller', members only), callers ('subCaller') and defense
   * callers. Anyone can be a caller, the owner included or not, and players without the app too: their
   * skill in the slot (E for drops, armor for defense), seen by the recorders, then helps the analysis.
   * Members set their own slot/key afterwards.
   */
  async setRole(character: string, role: 'caller' | 'subCaller' | 'defense', on: boolean): Promise<void> {
    const run = this.roleChanges.then(() => this.applyRole(character, role, on))
    this.roleChanges = run.catch(() => undefined)
    return run
  }

  private roleChanges: Promise<unknown> = Promise.resolve()

  private async applyRole(character: string, role: 'caller' | 'subCaller' | 'defense', on: boolean): Promise<void> {
    // built from the server's latest lists (a member may have just set their slot/key)
    await this.refreshSession()
    const s = this.requireSession()
    let callers: AttackCaller[] = [...s.callers]
    let defenseCallers: DefenseCaller[] = [...s.defenseCallers]
    const me = this.recorder.live.identity?.name ?? null
    const member = [...this.known.values()].some((p) => p.character === character)
    const attackEntry = (name: string): AttackCaller =>
      callers.find((c) => c.name === name) ??
      (name === me
        ? { name, dropSlot: this.o.settings.settings.dropSlot, dropKey: this.o.settings.settings.dropKey }
        : { name, dropSlot: member ? null : 'E', dropKey: null })
    if (role === 'caller' && on) {
      // the new owner goes first in the callers; the previous one stays a caller
      callers = [attackEntry(character), ...callers.filter((c) => c.name !== character)]
      await updateRoles(this.db(), s.id, { caller: character, callers })
    } else if (role === 'subCaller') {
      const entry = attackEntry(character)
      const rest = callers.filter((c) => c.name !== character)
      callers = !on ? rest : character === me ? [entry, ...rest] : [...rest, entry]
      await updateRoles(this.db(), s.id, { callers })
    } else if (role === 'defense') {
      defenseCallers = on
        ? [...defenseCallers.filter((c) => c.name !== character), { name: character, slot: 'armor', key: null }]
        : defenseCallers.filter((c) => c.name !== character)
      await updateRoles(this.db(), s.id, { defenseCallers })
    }
    await this.refreshSession()
  }

  async removePlayer(userId: string): Promise<void> {
    await removeMember(this.db(), this.requireSession().id, userId)
    for (const [k, p] of this.known) if (p.userId === userId) this.known.delete(k)
    this.emit()
  }

  /** A new code when the link leaked: the old one stops working; members already in stay. */
  async renewCode(): Promise<void> {
    this.code = await sessionCode(this.db(), this.requireSession().id, true)
    this.o.settings.store.set(STORE_CODE, this.code)
    this.emit()
  }

  async closeSession(): Promise<void> {
    await closeSession(this.db(), this.requireSession().id)
    await this.saveNow()
    await this.leaveSession()
  }

  /** Soft delete: the session leaves the public site for everyone (data kept). */
  async deleteSession(): Promise<void> {
    await deleteSession(this.db(), this.requireSession().id)
    await this.leaveSession()
  }

  async setMySignal(role: 'attack' | 'defense', slot: SlotName | null, key: string | null): Promise<void> {
    await setMySignal(this.db(), this.requireSession().id, role, slot, key)
    if (role === 'attack' && this.session?.caller === this.recorder.live.identity?.name)
      this.o.settings.update({ dropSlot: slot, dropKey: key })
    await this.refreshSession()
  }

  captureKey = () => this.o.keys.next(6000)
  installUpdate = () => this.o.updates.install()

  /** Saves now and uploads what is pending (when in a session). */
  async saveNow(): Promise<string[]> {
    const files = await this.recorder.save(this.session)
    this.uploader?.refresh()
    if (this.canUpload()) void this.uploader?.run()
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

  private requireSession(): SessionInfo {
    if (!this.session) throw new Error('Você não está numa sessão.')
    return this.session
  }

  private linkOf(code: string): string {
    return `${this.o.siteUrl.replace(/\/$/, '')}/s/${code}`
  }

  private enter(id: string, code: string | null): void {
    const same = this.sessionId === id
    if (!same) this.known.clear()
    this.recorder.enterSession(id)
    this.sessionId = id
    this.code = code ?? (same ? this.code : null)
    this.o.settings.store.set(STORE_SESSION, id)
    this.o.settings.store.set(STORE_SESSION_AT, String(Date.now()))
    this.o.settings.store.set(STORE_CODE, this.code)
    const link = this.o.link
    if (!link) return
    if (!this.presence) {
      this.presence = new PresenceClient(
        this.o.transport(link),
        emptyPresence(this.o.settings.clientId, this.o.appVersion, this.o.gd.version),
      )
      this.presence.onChange(() => this.emit())
    }
    this.presence.join(id)
  }

  /** After a restart: back into the session the app was in. */
  private async resume(): Promise<void> {
    if (!this.o.link?.account || !this.sessionId) return
    this.enter(this.sessionId, this.code)
    await this.refreshSession()
  }

  private async refreshSession(): Promise<void> {
    if (!this.sessionId || !this.o.link?.account) return
    const id = this.sessionId
    try {
      const s = await fetchSession(this.o.link.db, id)
      // the player left or switched sessions while this was in flight: drop the stale answer
      if (this.sessionId !== id) return
      // closed by the caller, or deleted: leave it (what was recorded is saved and uploaded)
      if (!s || s.closedAt) {
        await this.saveNow()
        await this.leaveSession()
        return
      }
      this.session = s
      if (s.iAmCaller && !this.code) {
        this.code = await sessionCode(this.o.link.db, s.id)
        this.o.settings.store.set(STORE_CODE, this.code)
      }
      this.serverError = null
    } catch (e) {
      this.serverError = (e as Error).message
    }
    this.emit()
  }

  private mySignals(): { attack: AttackCaller | null; defense: DefenseCaller | null } {
    const me = this.recorder.live.identity?.name
    const s = this.session
    if (!me || !s) return { attack: null, defense: null }
    return { attack: s.callers.find((c) => c.name === me) ?? null, defense: s.defenseCallers.find((c) => c.name === me) ?? null }
  }

  private keySignal(key: string, kind: 'attack' | 'defense'): void {
    if (Date.now() - this.lastKeyAt[kind] > SIGNAL_DEBOUNCE_MS) this.recorder.signal(key, kind)
    this.lastKeyAt[kind] = Date.now()
    this.markSignal(kind)
  }

  private markSignal(kind: 'attack' | 'defense'): void {
    this.lastSignal = { at: Date.now(), kind }
    this.emit()
  }

  private blockedByUpdate(): boolean {
    return this.o.updates.info.state.kind === 'required'
  }

  private canUpload(): boolean {
    return !!this.o.link?.account && !this.blockedByUpdate()
  }

  /** A tick still running (a slow network): the next one waits its turn instead of running alongside. */
  private ticking = false

  private async tick(): Promise<void> {
    if (this.ticking) return
    this.ticking = true
    try {
      await this.tickOnce()
    } finally {
      this.ticking = false
    }
  }

  private async tickOnce(): Promise<void> {
    // packets coming in: the game is open (no process list every 5 s)
    const packetAt = this.recorder.live.lastPacketAt
    this.gameRunning = packetAt != null && Date.now() - packetAt < GAME_PACKETS_MS ? true : await isGameRunning()
    const live = this.recorder.live
    const me = live.identity
    // also while the first fetch failed (joined offline): keep trying until the session is known
    if (this.sessionId) await this.refreshSession()
    const s = this.session
    const db = this.o.link?.db
    // the session learns our character once the game shows it (joined by link before playing, or switched)
    if (s && db && me && this.characterSent !== `${s.id}|${me.name}`) {
      try {
        await setMyCharacter(db, s.id, me.name)
        this.characterSent = `${s.id}|${me.name}`
      } catch (e) {
        this.serverError = (e as Error).message
        // another member holds this character: retrying every tick changes nothing
        if (/character_taken|já está na sessão/i.test(this.serverError)) this.characterSent = `${s.id}|${me.name}`
      }
    }
    // the caller's heartbeat goes by account: it keeps going after a restart before the game shows the character
    const now = Date.now()
    if (s && db && s.iAmCaller && now - this.lastHeartbeatAt > CALLER_HEARTBEAT_MS) {
      this.lastHeartbeatAt = now
      await callerHeartbeat(db, s.id).catch(() => {})
    }
    if (s && db && me && !this.blockedByUpdate() && !s.iAmCaller) {
      if (this.presence && shouldClaimCaller(s, me.name, this.presence.presences(), now)) {
        if (await claimCaller(db, s.id).catch(() => false)) await this.refreshSession()
      }
    }
    // only the caller (its list) and the sub-callers (taking over when it drops) read the others' presence
    this.presence?.setListening(!!s && (s.iAmCaller || s.callers.some((c) => c.name === me?.name)))
    await this.presence
      ?.update({
        userId: this.o.link?.account?.id ?? null,
        character: me?.name ?? null,
        guild: me?.guild ?? '',
        alliance: me?.alliance ?? '',
        status: this.captureInfo().status,
        cluster: live.cluster,
        lastPacketAt: live.lastPacketAt,
        lastCombatAt: live.lastCombatAt,
        seen: [...new Set([...live.seenMembers('guild'), ...live.seenMembers('alliance')])],
        queued: this.uploader?.status.pending ?? 0,
      })
      .catch((e: Error) => {
        this.serverError = e.message
      })
    this.autoUpload()
    this.emit()
  }

  /** Upload at the end of each combat (and every few minutes in long ones), while in a session. */
  private autoUpload(): void {
    if (!this.canUpload() || !this.uploader) return
    const now = Date.now()
    const combat = this.recorder.live.lastCombatAt
    const fightOver = combat != null && combat !== this.uploadedCombatAt && now - combat > UPLOAD_AFTER_COMBAT_MS
    const longFight = combat != null && now - combat < UPLOAD_AFTER_COMBAT_MS && now - this.lastUploadRunAt > UPLOAD_EVERY_MS
    const newData = this.recorder.packets > this.packetsAtUpload
    if (this.session && (fightOver || longFight) && newData) {
      this.uploadedCombatAt = fightOver ? combat : this.uploadedCombatAt
      this.lastUploadRunAt = now
      this.packetsAtUpload = this.recorder.packets
      // a failed autosave (disk full…) is retried on the next combat; the app keeps recording
      this.saveNow().catch((e) => console.error('autosave', e))
    } else if (this.uploader.status.pending && !this.uploader.status.uploading && now - this.lastUploadRunAt > 60_000) {
      // retry what failed (offline, server down)
      this.lastUploadRunAt = now
      void this.uploader.run()
    }
  }

  /** The roster with the zone's name where the fight is (the renderer has no game data). */
  private rosterOf(roster: Roster): Roster & { fightClusterName: string | null } {
    return { ...roster, fightClusterName: roster.fightCluster ? this.o.gd.clusterName(roster.fightCluster) : null }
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
