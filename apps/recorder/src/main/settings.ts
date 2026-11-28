// Settings and small persistent state in the app's data folder (settings.json).

import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { AppSettings } from '../shared/api'

/** Small persistent strings (login tokens, the session the app is in). */
export interface KeyValueStore {
  get(key: string): string | null
  set(key: string, value: string | null): void
}

interface Stored {
  clientId: string
  settings: AppSettings
  /** Login tokens and the current session, across restarts. */
  kv: Record<string, string>
}

/** comp '' = the first comp of the library. */
const DEFAULTS: AppSettings = { comp: '', dropSlot: 'E', dropKey: null }

/** Only known keys (older versions stored the server connection here). */
function pick(s: Partial<AppSettings> | undefined): Partial<AppSettings> {
  if (!s) return {}
  const out: Partial<AppSettings> = {}
  if (typeof s.comp === 'string') out.comp = s.comp
  if (s.dropSlot !== undefined) out.dropSlot = s.dropSlot
  if (s.dropKey !== undefined) out.dropKey = s.dropKey
  return out
}

export class SettingsFile {
  private data: Stored

  constructor(private readonly file: string) {
    let stored: Partial<Stored> = {}
    try {
      if (existsSync(file)) stored = JSON.parse(readFileSync(file, 'utf8'))
    } catch {
      stored = {}
    }
    this.data = {
      clientId: stored.clientId ?? randomUUID(),
      settings: { ...DEFAULTS, ...pick(stored.settings) },
      kv: stored.kv ?? {},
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

  private write(): void {
    mkdirSync(dirname(this.file), { recursive: true })
    writeFileSync(this.file, JSON.stringify(this.data, null, 2))
  }
}
