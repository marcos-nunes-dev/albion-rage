// Contract between the app's main process and its window (exposed as `window.recorder` by preload).
// The app records all the time; the player picks a recorded fight and sends it (no live sessions).

import type { Lens, SlotName } from '@ang/analysis'
import type { UpdateState } from '@ang/server'
import type { LocalStatus } from '@ang/session'
import type { CheckupProbe } from './checkup'

/**
 * A fight is on while a hit between players is this recent: the app saves nothing and searches no
 * recordings until it is over (and the list then shows it by itself).
 */
export const FIGHT_OVER_MS = 60_000

export interface AppSettings {
  /** Recordings older than this many days are cleaned (retention.ts); 0 = never. */
  keepDays: number
  /** Where the recordings go; null = the default (%LOCALAPPDATA%\Albion Rage\gravacoes, Documents\Albion Rage for older installs). Takes effect on the next start. */
  recordingsDir: string | null
  /** The app's language; null = the system's (Portuguese for a Portuguese Windows, else English). */
  lang: 'pt' | 'en' | null
  /** Opens by itself (in the tray) when Windows starts. */
  openAtLogin: boolean
  /** Shows "Playing Albion Rage" on the player's Discord while the game is recorded (discord-presence.ts). */
  discordPresence: boolean
  /** Days the capture journals (captura-*.pcap.gz) stay; 0 = none is recorded (retention.ts RAW_DAYS_OPTIONS). */
  rawDays: number
  /** Ceiling for the recordings folder in bytes (retention.ts MAX_BYTES_OPTIONS); null = none. */
  maxBytes: number | null
}

/** The space used, by kind (Configs). */
export interface StorageUsage {
  raw: number
  fights: number
  pending: number
  updaterCache: number
  days: number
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
  savedSegments: number
  /** Why the capture journal is not being written (disk full, drive gone), null when fine. */
  journalError: string | null
  /** How often a broken journal is tried again, in minutes (recorder.ts JOURNAL_RETRY_MS). */
  journalRetryMinutes: number
  /** Last hit between players seen (ms), null before any. */
  lastCombatAt: number | null
}

export interface AppState {
  /** The app's own server (one for everyone): unconfigured = development build without a server. */
  server: 'online' | 'unconfigured' | 'error'
  serverError: string | null
  /** Discord account (null = signed out): needed to send fights. */
  account: { name: string; avatarUrl: string | null } | null
  signingIn: boolean
  uploads: { pending: number; uploading: boolean; lastUploadAt: number | null; error: string | null }
  update: { state: UpdateState; current: string; progress: number | null; error: string | null }
  capture: CaptureInfo
  settings: AppSettings
  /** The checkup (Diagnóstico) was seen once: it opens by itself only on the first run. */
  checkupSeen: boolean
  /** The "opens with Windows" notice was dismissed (shown once, on the first runs). */
  loginNoticeSeen: boolean
  /** The recordings folder in use, and the default one (settings.recordingsDir applies on the next start). */
  storage: {
    dir: string
    defaultDir: string
    unavailable: string | null
    /** The folder chosen (or in use) is inside OneDrive: Configs warns. */
    oneDrive: boolean
  }
  /** The language the app speaks: the setting, else the system's. */
  lang: 'pt' | 'en'
}

/** Where a recorded fight stands: only on this PC, waiting for its upload, on the server, or refused. */
export type FightState = 'new' | 'queued' | 'sent' | 'failed'

/** A fight found in this PC's recordings (main/past-fights.ts), as the window shows it. */
export interface PastFight {
  id: string
  from: number
  to: number
  cluster: string | null
  /** The zone's name, when the game data knows it. */
  clusterName: string | null
  recorder: string | null
  /**
   * Every player death this PC saw in the window, both sides. The app runs no analysis: who is on which side
   * and the score are the report's (the analysis' own ally rule), so the preview says only the total.
   */
  deaths: number
  players: { name: string; guild: string; ours: boolean }[]
  guilds: { name: string; players: number; ours: boolean }[]
  state: FightState
  /** The server session it was sent in (its report on the site), null when not sent. */
  session: string | null
}

/** How the sender says the call went ("Como foi o call?"): required to send. */
export type SendCall = Lens | 'unknown'

/** The skills a caller can call with (the picker's list, checked in main too). */
export const CALL_SLOTS: SlotName[] = ['Q', 'W', 'E', 'armor', 'head', 'shoes']

/** Sending a recorded fight: the server opens a session for its window, after the fact. */
export interface SendPastFightRequest {
  fightId: string
  /** 'brawl': no count; 'count': the team fired on a count; 'unknown': the sender does not know. */
  call: SendCall
  /**
   * Who called (characters seen in the fight), whatever the style: a brawl has a shotcaller too, and naming
   * them never marks the fight a count (A-16-5: picking the caller was the only way to name them, and it said
   * "count" for brawls).
   */
  callers: string[]
  dropSlot: SlotName | null
}

/** A request from the window, checked in main (the window is never trusted). */
export function validSendRequest(r: unknown): r is SendPastFightRequest {
  const x = r as Partial<SendPastFightRequest> | null
  return (
    typeof x?.fightId === 'string' &&
    (x.call === 'brawl' || x.call === 'count' || x.call === 'unknown') &&
    Array.isArray(x.callers) &&
    x.callers.length <= 4 &&
    x.callers.every((c) => typeof c === 'string' && c.length > 0 && c.length <= 64) &&
    // the call skill only with a count and a caller: it marks their counted drops
    (x.dropSlot === null || (x.call === 'count' && x.callers.length > 0 && CALL_SLOTS.includes(x.dropSlot as SlotName)))
  )
}

export interface RecorderApi {
  getState(): Promise<AppState>
  onState(listener: (state: AppState) => void): () => void
  signIn(): Promise<void>
  signOut(): Promise<void>
  openFolder(): Promise<void>
  /** Opens a sent fight's report on the site. */
  openReport(sessionId: string): Promise<void>
  /** Fights in this PC's recordings of the last days (reads the files: slow). */
  pastFights(): Promise<PastFight[]>
  /** Opens a session for that fight's window, after the fact, and queues its parts for upload. */
  sendPastFight(request: SendPastFightRequest): Promise<{ session: string }>
  installUpdate(): Promise<void>
  /** Probes the PC for the checkup: Npcap, the game, ping boosters and VPNs (shared/checkup.ts). */
  checkup(): Promise<CheckupProbe>
  /** Opens the official Npcap installer's download in the browser (or its page): refused while the game runs. */
  installNpcap(): Promise<'link' | 'page'>
  /** The checkup was seen: it no longer opens by itself. */
  setCheckupSeen(): Promise<void>
  /** The "opens with Windows" notice was read. */
  setLoginNoticeSeen(): Promise<void>
  /** Space used by the recordings, by kind, and the update download (walks the folders: on demand). */
  storageUsage(): Promise<StorageUsage>
  /**
   * Removes every recording of this PC (the run being recorded stays), after a confirmation that warns
   * about what still waits for its upload. Null = cancelled.
   */
  clearRecordings(): Promise<{ files: number; bytes: number } | null>
  /** Keeps recordings this many days (0 = never cleans); cleans right away. */
  setKeepDays(days: number): Promise<{ files: number; bytes: number }>
  /** Keeps the capture journals this many days (0 = none recorded); cleans right away. */
  setRawDays(days: number): Promise<{ files: number; bytes: number }>
  /** The recordings folder's ceiling (null = none); cleans right away. */
  setMaxBytes(bytes: number | null): Promise<{ files: number; bytes: number }>
  /** Deletes the capture journals now (the open one stays). */
  clearRaw(): Promise<{ files: number; bytes: number }>
  /** Empties the updater's download cache. */
  clearUpdaterCache(): Promise<{ bytes: number }>
  /** Opens a folder picker; the new folder applies on the next start. Null = cancelled. */
  chooseRecordingsDir(): Promise<string | null>
  /** Back to Documents\Albion Rage (on the next start). */
  resetRecordingsDir(): Promise<void>
  /** Restarts the app (to use a new recordings folder); the recording is saved first. */
  relaunch(): Promise<void>
  /** The app's language (PT | EN), kept in the settings. */
  setLanguage(lang: 'pt' | 'en'): Promise<void>
  /** Opens the app (in the tray) when Windows starts, or not. */
  setOpenAtLogin(on: boolean): Promise<void>
  setDiscordPresence(on: boolean): Promise<void>
}

declare global {
  interface Window {
    recorder: RecorderApi
  }
}
