// Settings and small persistent state in the app's data folder (settings.json).

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { AppSettings } from '../shared/api'
import { DEFAULT_KEEP_DAYS, DEFAULT_MAX_BYTES, DEFAULT_RAW_DAYS, MAX_BYTES_OPTIONS, RAW_DAYS_OPTIONS } from './retention'

/** Small persistent strings (login tokens, the checkup seen). */
export interface KeyValueStore {
  get(key: string): string | null
  set(key: string, value: string | null): void
}

interface Stored {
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

const DEFAULTS: AppSettings = {
  keepDays: DEFAULT_KEEP_DAYS,
  recordingsDir: null,
  lang: null,
  openAtLogin: true,
  discordPresence: true,
  rawDays: DEFAULT_RAW_DAYS,
  maxBytes: DEFAULT_MAX_BYTES,
}

/**
 * A folder inside OneDrive (its folders from the environment, or a "OneDrive" / "OneDrive - Company"
 * folder on the path): OneDrive uploads every recording and may hold a file while the app writes it.
 */
export function inOneDrive(dir: string, env: Record<string, string | undefined>): boolean {
  const norm = (p: string) => `${p.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase()}\\`
  const roots = [env.OneDrive, env.OneDriveConsumer, env.OneDriveCommercial].filter((r): r is string => !!r)
  if (roots.some((r) => norm(dir).startsWith(norm(r)))) return true
  return /[\\/]onedrive( - [^\\/]+)?[\\/]/i.test(`${dir}\\`)
}

export const validRawDays = (v: unknown): v is number => (RAW_DAYS_OPTIONS as readonly unknown[]).includes(v)
export const validMaxBytes = (v: unknown): v is number | null => v === null || (MAX_BYTES_OPTIONS as readonly unknown[]).includes(v)

/** Only known keys (older versions stored the server connection here). */
function pick(s: Partial<AppSettings> | undefined): Partial<AppSettings> {
  if (!s) return {}
  const out: Partial<AppSettings> = {}
  if (typeof s.keepDays === 'number' && Number.isInteger(s.keepDays) && s.keepDays >= 0 && s.keepDays <= 365) out.keepDays = s.keepDays
  if (s.recordingsDir === null || (typeof s.recordingsDir === 'string' && s.recordingsDir.trim())) out.recordingsDir = s.recordingsDir
  if (s.lang === null || s.lang === 'pt' || s.lang === 'en') out.lang = s.lang
  if (typeof s.openAtLogin === 'boolean') out.openAtLogin = s.openAtLogin
  if (typeof s.discordPresence === 'boolean') out.discordPresence = s.discordPresence
  if (validRawDays(s.rawDays)) out.rawDays = s.rawDays
  if (validMaxBytes(s.maxBytes)) out.maxBytes = s.maxBytes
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
      settings: { ...DEFAULTS, ...pick(stored.settings) },
      kv: this.openKv(stored),
    }
    this.write()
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
