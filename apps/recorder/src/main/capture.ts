// Runs the capture helper (pcap stream on stdout, status lines on stderr) and restarts it if it dies:
// after 5 s, then twice as long each time it dies again without capturing, up to 5 min. Without Npcap
// (exit code 2) it waits for the checkup to see Npcap installed (retry), or looks every 10 min for
// Npcap's library on disk and only then starts the helper again (it started it 144 times a day).
// Helper resolution: ANG_CAPTURE_CMD (development builds only) > bundled bin/ang-capture/ang-capture.exe (installer,
// built from recorder-py with build-helper.ps1: a folder, not a one-file exe, see there) > `python recorder-py/record.py --stdout` (development).

import { type ChildProcess, execFile, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { HelperState } from '../shared/api'

export interface HelperEvents {
  onChunk(chunk: Buffer): void
  onState(state: HelperState, detail: { iface?: string; error?: string }): void
}

/** Npcap's library where its installer puts it (no sc, no registry: a file on disk). */
export function npcapInstalled(env: Record<string, string | undefined> = process.env): boolean {
  if (process.platform !== 'win32') return false
  return existsSync(join(env.SystemRoot ?? env.windir ?? 'C:\\Windows', 'System32', 'Npcap', 'wpcap.dll'))
}

const RESTART_MS = 5000
const RESTART_MAX_MS = 5 * 60_000
/** Without Npcap, the helper is tried again this rarely (the checkup retries at once when it sees Npcap). */
const NPCAP_RECHECK_MS = 10 * 60_000
/** The helper's exit code when Npcap is missing or not allowed (record.py). */
export const NO_NPCAP_EXIT = 2

/**
 * The capture helper to run. ANG_CAPTURE_CMD is read only by a development build (`dev`): in the installed
 * app an environment variable must never choose which program runs with capture rights.
 */
export function helperCommand(resourcesDir: string, repoRoot: string, dev = false): { command: string; args: string[] } {
  const override = dev ? process.env.ANG_CAPTURE_CMD : undefined
  if (override) {
    const [command = '', ...args] = override.split(' ')
    return { command, args }
  }
  const bundled = join(resourcesDir, 'bin', 'ang-capture', 'ang-capture.exe')
  if (existsSync(bundled)) return { command: bundled, args: ['--stdout'] }
  return { command: process.platform === 'win32' ? 'python' : 'python3', args: [join(repoRoot, 'recorder-py', 'record.py'), '--stdout'] }
}

export class CaptureHelper {
  private child: ChildProcess | null = null
  private stopped = false
  private timer: NodeJS.Timeout | null = null
  /** Deaths in a row without capturing: the next restart waits longer. */
  private failures = 0
  /** Stopped for want of Npcap: started again only by retry(). */
  private waitingNpcap = false
  /** The network adapters that are up, by description, as the helper last listed them (the checkup's VPN step). */
  adapters: string[] = []

  constructor(
    private readonly cmd: { command: string; args: string[] },
    private readonly events: HelperEvents,
    /** Npcap's library is on disk (npcapInstalled; a test passes its own). */
    private readonly npcapPresent: () => boolean = npcapInstalled,
  ) {}

  /** The helper gave up for want of a usable Npcap (missing, stopped, or for administrators only). */
  get npcapUnusable(): boolean {
    return this.waitingNpcap
  }

  start(): void {
    this.stopped = false
    this.events.onState('starting', {})
    let child: ChildProcess
    try {
      child = spawn(this.cmd.command, this.cmd.args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
    } catch (error) {
      this.fail(String(error))
      return
    }
    this.child = child
    child.stdout?.on('data', (chunk: Buffer) => this.events.onChunk(chunk))
    let buffered = ''
    child.stderr?.on('data', (data: Buffer) => {
      buffered += data.toString('utf8')
      const lines = buffered.split(/\r?\n/)
      buffered = lines.pop() ?? ''
      for (const line of lines) this.onLine(line)
    })
    child.on('error', (error) => this.fail(`Não foi possível iniciar a captura (${error.message}).`))
    child.on('exit', (code) => {
      this.child = null
      if (this.stopped) return
      // no Npcap: starting again changes nothing until it is installed; the checkup calls retry() once it sees
      // Npcap, and a rare retry covers a player who installs it without opening the checkup
      if (code === NO_NPCAP_EXIT) {
        this.waitingNpcap = true
        this.fail('Npcap não encontrado ou sem permissão.')
        this.recheckLater()
        return
      }
      this.events.onState('error', { error: `A captura parou (código ${code}). Reiniciando…` })
      this.timer = setTimeout(() => this.start(), Math.min(RESTART_MS * 2 ** this.failures, RESTART_MAX_MS))
      this.failures++
    })
  }

  /** Every NPCAP_RECHECK_MS: the helper starts again only once Npcap's library is on disk. */
  private recheckLater(): void {
    this.timer = setTimeout(() => (this.npcapPresent() ? this.retry() : this.recheckLater()), NPCAP_RECHECK_MS)
  }

  /** Starts the helper again if it stopped for want of Npcap (the checkup found Npcap installed). */
  retry(): void {
    if (!this.waitingNpcap || this.child || this.stopped) return
    if (this.timer) clearTimeout(this.timer)
    this.waitingNpcap = false
    this.failures = 0
    this.start()
  }

  stop(): void {
    this.stopped = true
    if (this.timer) clearTimeout(this.timer)
    // Closing stdin makes the helper exit by itself; kill as a fallback.
    this.child?.stdin?.end()
    const child = this.child
    setTimeout(() => child?.kill(), 1500)
    this.events.onState('stopped', {})
  }

  private onLine(line: string): void {
    if (!line.startsWith('ANG ')) return
    try {
      const status = JSON.parse(line.slice(4)) as { event: string; iface?: string; error?: string; list?: unknown }
      if (status.event === 'adapters') {
        this.adapters = Array.isArray(status.list) ? status.list.filter((x): x is string => typeof x === 'string').slice(0, 64) : []
        return
      }
      if (status.event === 'searching' || status.event === 'noTraffic') this.events.onState('searching', {})
      else if (status.event === 'capturing') {
        this.failures = 0
        this.events.onState('capturing', status.iface ? { iface: status.iface } : {})
      } else if (status.event === 'noCapture') this.events.onState('error', { error: status.error ?? 'Npcap não encontrado.' })
    } catch {
      // not a status line
    }
  }

  private fail(error: string): void {
    this.events.onState('error', { error })
  }
}

/** Is the Albion client running? (to tell "game closed" from "game open but invisible to us"). */
export function isGameRunning(): Promise<boolean> {
  if (process.platform !== 'win32') return Promise.resolve(false)
  return new Promise((resolve) => {
    execFile('tasklist', ['/FI', 'IMAGENAME eq Albion-Online.exe', '/NH'], { windowsHide: true }, (error, stdout) => {
      resolve(!error && /albion-online\.exe/i.test(stdout))
    })
  })
}
