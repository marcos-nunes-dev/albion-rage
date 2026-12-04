// Settings and small persistent state in the app's data folder (settings.json).

import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { AppSettings } from '../shared/api'
import { DEFAULT_KEEP_DAYS } from './retention'

/** Small persistent strings (login tokens, the session the app is in). */
export interface KeyValueStore {
  get(key: string): string | null
  set(key: string, value: string | null): void
}

interface Stored {
  clientId: string
  settings: AppSettings
  /** Login tokens and the current session, across restarts (in memory; on disk sealed when possible). */
  kv: Record<string, string>
}

/** On disk: kv sealed by the OS (kvSealed) or, where the OS cannot seal, in plain text (kv). */
type OnDisk = Omit<Stored, 'kv'> & { kv?: Record<string, string>; kvSealed?: string }

/** Encrypts the login tokens with the OS's user keychain (Electron safeStorage); null where unavailable. */
export interface Sealer {
  seal(text: string): string
  open(sealed: string): string
}

/** comp '' = the first comp of the library. */
const DEFAULTS: AppSettings = { comp: '', dropSlot: 'E', dropKey: null, keepDays: DEFAULT_KEEP_DAYS, recordingsDir: null, lang: null }

/** Only known keys (older versions stored the server connection here). */
function pick(s: Partial<AppSettings> | undefined): Partial<AppSettings> {
  if (!s) return {}
  const out: Partial<AppSettings> = {}
  if (typeof s.comp === 'string') out.comp = s.comp
  if (s.dropSlot !== undefined) out.dropSlot = s.dropSlot
  if (s.dropKey !== undefined) out.dropKey = s.dropKey
  if (typeof s.keepDays === 'number' && Number.isInteger(s.keepDays) && s.keepDays >= 0 && s.keepDays <= 365) out.keepDays = s.keepDays
  if (s.recordingsDir === null || (typeof s.recordingsDir === 'string' && s.recordingsDir.trim())) out.recordingsDir = s.recordingsDir
  if (s.lang === null || s.lang === 'pt' || s.lang === 'en') out.lang = s.lang
  return out
}

export class SettingsFile {
  private data: Stored

  constructor(
    private readonly file: string,
    private readonly sealer: Sealer | null = null,
  ) {
    let stored: Partial<OnDisk> = {}
    try {
      if (existsSync(file)) stored = JSON.parse(readFileSync(file, 'utf8'))
    } catch {
      stored = {}
    }
    this.data = {
      clientId: stored.clientId ?? randomUUID(),
      settings: { ...DEFAULTS, ...pick(stored.settings) },
      kv: this.openKv(stored),
    }
    this.write()
  }

  get clientId(): string {
    return this.data.clientId
  }

  get settings(): AppSettings {
    return this.data.settings
  }

  update(patch: Partial<AppSettings>): AppSettings {
    this.data.settings = { ...this.data.settings, ...patch }
    this.write()
    return this.data.settings
  }

  readonly store: KeyValueStore = {
    get: (key) => this.data.kv[key] ?? null,
    set: (key, value) => {
      if (value == null) delete this.data.kv[key]
      else this.data.kv[key] = value
      this.write()
    },
  }

  /** Tokens from disk: sealed ones, else plain ones (older versions; sealed on the next write). */
  private openKv(stored: Partial<OnDisk>): Record<string, string> {
    if (stored.kvSealed && this.sealer) {
      try {
        return JSON.parse(this.sealer.open(stored.kvSealed))
      } catch {
        return {} // sealed by another user/machine: log in again
      }
    }
    return stored.kv ?? {}
  }

  private write(): void {
    mkdirSync(dirname(this.file), { recursive: true })
    const { kv, ...rest } = this.data
    const onDisk: OnDisk = this.sealer ? { ...rest, kvSealed: this.sealer.seal(JSON.stringify(kv)) } : this.data
    writeFileSync(this.file, JSON.stringify(onDisk, null, 2))
  }
}
