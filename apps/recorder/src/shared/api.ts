// Contract between the app's main process and its window (exposed as `window.recorder` by preload).

import type { Comp, SlotName } from '@ang/analysis'
import type { UpdateState } from '@ang/server'
import type { LocalStatus, Role, Roster, SessionInfo } from '@ang/session'
import type { CheckupProbe } from './checkup'

export interface AppSettings {
  /** Comp chosen last time (name in the comp library). */
  comp: string
  /** The caller's drop signal: a skill slot (any weapon) and/or a key. */
  dropSlot: SlotName | null
  dropKey: string | null
  /** Recordings older than this many days are cleaned (retention.ts); 0 = never. */
  keepDays: number
  /** Where the recordings go; null = Documents\Albion Rage. Takes effect on the next start. */
  recordingsDir: string | null
  /** The app's language; null = the system's (Portuguese for a Portuguese Windows, else English). */
  lang: 'pt' | 'en' | null
}

export type HelperState = 'starting' | 'searching' | 'capturing' | 'stopped' | 'error'

export interface CaptureInfo {
  status: LocalStatus
  helper: HelperState
  iface: string | null
  error: string | null
  packets: number
  character: { name: string; guild: string; alliance: string } | null
  cluster: string | null
  /** The zone's name ("Frostseep Crevasse"), when the game data knows it. */
  clusterName: string | null
  /** Where this run is being written. */
  folder: string | null
  savedSegments: number
  /** Global key listening available (needed for keys as signals). */
  keyHook: boolean
}

/** A comp in the library: bundled templates (read-only) and the caller's own (saved on this PC). */
export interface CompEntry {
  name: string
  source: 'template' | 'mine'
  comp: Comp
}

export interface SessionView {
  info: SessionInfo
  /** My character (null until the game is detected). */
  me: string | null
  /** Only for the caller: the code and the link to share. */
  code: string | null
  link: string | null
  myRoles: Role[]
  /** Only for the caller. */
  /** The caller's roster, with the name of the zone where the fight is. */
  roster: (Roster & { fightClusterName: string | null }) | null
}

export interface AppState {
  /** The app's own server (one for everyone): unconfigured = development build without a server. */
  server: 'online' | 'unconfigured' | 'error'
  serverError: string | null
  /** Discord account (null = signed out). */
  account: { name: string; avatarUrl: string | null } | null
  signingIn: boolean
  session: SessionView | null
  /** A join link was opened (site / Discord): the window confirms it (and asks the password if any). */
  pendingJoin: string | null
  uploads: { pending: number; uploading: boolean; lastUploadAt: number | null; error: string | null }
  update: { state: UpdateState; current: string; progress: number | null; error: string | null }
  capture: CaptureInfo
  settings: AppSettings
  comps: CompEntry[]
  /** Last drop call / defense mark recorded, for feedback. */
  lastSignal: { at: number; kind: 'attack' | 'defense' } | null
  /** The session whose report the app can open (the current one, or the last one left). */
  reportSession: string | null
  /** The checkup (Diagnóstico) was seen once: it opens by itself only on the first run. */
  checkupSeen: boolean
  /** The recordings folder in use, and the default one (settings.recordingsDir applies on the next start). */
  storage: { dir: string; defaultDir: string; unavailable: string | null }
  /** The language the app speaks: the setting, else the system's. */
  lang: 'pt' | 'en'
}

export interface OpenSessionRequest {
  comp: string
  /** Off: I run the session but someone else calls the fight (my skill/key are not drop calls). */
  iAmCaller: boolean
  dropSlot: SlotName | null
  dropKey: string | null
  /** Optional: needed to join and to see the full report on the site. */
  sessionPassword: string
  /** Optional: also unlocks the report and lets the caller delete it from the site. */
  callerPassword: string
}

export interface WeaponOption {
  base: string
  /** Name in the Brazilian client ("Quebra-reino"). */
  name: string
  /** English name ("Realmbreaker"): many players know the weapons by it. */
  en: string
}

/** A fight found in this PC's recordings made without a session (main/past-fights.ts). */
export interface PastFight {
  id: string
  files: string[]
  folder: string
  from: number
  to: number
  cluster: string | null
  /** The zone's name, when the game data knows it. */
  clusterName: string | null
  recorder: string | null
  deaths: number
  ourDeaths: number
  ourKills: number
  players: { name: string; guild: string; ours: boolean }[]
  guilds: { name: string; players: number; ours: boolean }[]
  /** Some of it already went up in a session. */
  sent: boolean
}

/** Sending a fight recorded without a session: a session is opened for its window, after the fact. */
export interface SendPastFightRequest {
  fightId: string
  comp: string
  /** Who called the drops (characters seen in the fight); empty = nobody marked. */
  callers: string[]
  dropSlot: SlotName | null
  sessionPassword: string
  callerPassword: string
}

export interface RecorderApi {
  getState(): Promise<AppState>
  onState(listener: (state: AppState) => void): () => void
  signIn(): Promise<void>
  signOut(): Promise<void>
  openSession(request: OpenSessionRequest): Promise<void>
  /** Code or link; fails with a message containing "senha" when the session asks for a password. */
  joinSession(codeOrLink: string, password?: string): Promise<void>
  leaveSession(): Promise<void>
  dismissJoin(): Promise<void>
  /** Caller only. */
  setRole(character: string, role: 'caller' | 'subCaller' | 'defense', on: boolean): Promise<void>
  removePlayer(userId: string): Promise<void>
  renewCode(): Promise<void>
  closeSession(): Promise<void>
  deleteSession(): Promise<void>
  /** The player's own signal for a role. */
  setMySignal(role: 'attack' | 'defense', slot: SlotName | null, key: string | null): Promise<void>
  /** Waits for the next key press (to choose a key); null after a few seconds without one. */
  captureKey(): Promise<string | null>
  saveComp(comp: unknown, previousName?: string): Promise<void>
  deleteComp(name: string): Promise<void>
  /** Opens a file dialog; returns the imported comp name. */
  importComp(): Promise<string | null>
  exportComp(name: string): Promise<boolean>
  catalog(): Promise<{ weapons: WeaponOption[]; items: WeaponOption[] }>
  copy(text: string): Promise<void>
  saveNow(): Promise<string[]>
  openFolder(): Promise<void>
  /** Opens the current (or last) session's report on the site. */
  openReport(): Promise<void>
  /** Fights in this PC's recordings of the last days made without a session (reads the files: slow). */
  pastFights(): Promise<PastFight[]>
  /** Opens a session for that fight's window, after the fact, and queues its parts for upload. */
  sendPastFight(request: SendPastFightRequest): Promise<{ link: string | null }>
  installUpdate(): Promise<void>
  /** Probes the PC for the checkup: Npcap, the game, ping boosters and VPNs (shared/checkup.ts). */
  checkup(): Promise<CheckupProbe>
  /** Runs Npcap's official installer (or opens its page): refused while the game runs. */
  installNpcap(): Promise<'installer' | 'page'>
  /** The checkup was seen: it no longer opens by itself. */
  setCheckupSeen(): Promise<void>
  /** Space used by the recordings (walks the folder: on demand). */
  storageUsage(): Promise<{ bytes: number; days: number }>
  /**
   * Removes every recording of this PC (the run being recorded stays), after a confirmation that warns
   * about what still waits for its upload. Null = cancelled.
   */
  clearRecordings(): Promise<{ files: number; bytes: number } | null>
  /** Keeps recordings this many days (0 = never cleans); cleans right away. */
  setKeepDays(days: number): Promise<{ files: number; bytes: number }>
  /** Opens a folder picker; the new folder applies on the next start. Null = cancelled. */
  chooseRecordingsDir(): Promise<string | null>
  /** Back to Documents\Albion Rage (on the next start). */
  resetRecordingsDir(): Promise<void>
  /** Restarts the app (to use a new recordings folder); the recording is saved first. */
  relaunch(): Promise<void>
  /** The app's language (PT | EN), kept in the settings. */
  setLanguage(lang: 'pt' | 'en'): Promise<void>
}

declare global {
  interface Window {
    recorder: RecorderApi
  }
}
