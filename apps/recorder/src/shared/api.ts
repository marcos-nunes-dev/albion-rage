// Contract between the app's main process and its window (exposed as `window.recorder` by preload).

import type { SlotName } from '@ang/analysis'
import type { Membership, UpdateState } from '@ang/server'
import type { LocalStatus, ScopeKind, SessionState } from '@ang/session'

export interface AppSettings {
  comp: string
  /** The caller's drop call: a skill slot (any weapon) and/or a key. */
  dropSlot: SlotName | null
  dropKey: string | null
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
  /** Where this run is being written. */
  folder: string | null
  savedSegments: number
  /** Global key listening available (needed for the drop key). */
  keyHook: boolean
}

export interface AppState {
  /** Null while the app's server is unavailable (recording keeps working without it). */
  session: SessionState | null
  /**
   * The app's own server (one for every guild): built into the app, nobody configures it.
   * unconfigured = development build without a server.
   */
  server: 'online' | 'unconfigured' | 'error'
  serverError: string | null
  /** Discord account (null = signed out). */
  account: { name: string; avatarUrl: string | null } | null
  signingIn: boolean
  /** Guild membership of the character in the game (from the server). */
  membership: Membership | null
  /** Why the character could not be linked (owned by another account, blocked…). */
  claimError: string | null
  uploads: { pending: number; uploading: boolean; lastUploadAt: number | null; error: string | null }
  update: { state: UpdateState; current: string; progress: number | null; error: string | null }
  capture: CaptureInfo
  settings: AppSettings
  comps: string[]
  /** Last drop call recorded (key or slot), for feedback in the caller's panel. */
  lastCallAt: number | null
}

export interface OpenSessionRequest {
  scope: ScopeKind
  comp: string
  dropSlot: SlotName | null
  dropKey: string | null
}

export interface RecorderApi {
  getState(): Promise<AppState>
  onState(listener: (state: AppState) => void): () => void
  saveSettings(patch: Partial<AppSettings>): Promise<void>
  openSession(request: OpenSessionRequest): Promise<'opened' | 'subCaller'>
  closeSession(): Promise<void>
  accept(sessionId: string): Promise<void>
  decline(sessionId: string): Promise<void>
  /** Waits for the next key press (to choose the drop key); null after a few seconds without one. */
  captureKey(): Promise<string | null>
  copy(text: string): Promise<void>
  saveNow(): Promise<string[]>
  openFolder(): Promise<void>
  signIn(): Promise<void>
  signOut(): Promise<void>
  installUpdate(): Promise<void>
}

declare global {
  interface Window {
    recorder: RecorderApi
  }
}
