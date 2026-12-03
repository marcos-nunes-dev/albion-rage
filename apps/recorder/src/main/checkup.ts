// The PC side of the checkup (shared/checkup.ts): is Npcap installed and running, is the game open,
// which ping boosters and VPNs are open. Windows' own tools (sc, reg, tasklist, PowerShell), each with a
// timeout: a probe that fails reads as "not found", never hangs the window. Also installs Npcap: the
// official installer from npcap.com, run only when its signature is Nmap's (else the page opens).

import { execFile } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { type CheckupProbe, NPCAP_PAGE, toolsIn, VPN_ADAPTER } from '../shared/checkup'

const run = (cmd: string, args: string[], timeout = 8000): Promise<string> =>
  new Promise((resolve) => {
    execFile(cmd, args, { windowsHide: true, timeout, encoding: 'latin1', maxBuffer: 4 * 1024 * 1024 }, (_error, stdout) =>
      resolve(stdout ?? ''),
    )
  })

/** `sc query npcap`: the state's number is the same in every Windows language (4 = RUNNING); 1060 = no such service. */
export function parseScQuery(out: string): { installed: boolean; running: boolean } {
  if (/\b1060\b/.test(out) || !/:\s*\d\s+[A-Z_]+/.test(out)) return { installed: false, running: false }
  const state = /:\s*(\d)\s+(RUNNING|STOPPED|START_PENDING|STOP_PENDING|PAUSED|CONTINUE_PENDING|PAUSE_PENDING)\b/.exec(out)
  return { installed: true, running: state?.[1] === '4' }
}

/** A REG_DWORD / REG_SZ value from `reg query` output, or null. */
export function regValue(out: string, name: string): string | null {
  const m = new RegExp(`^\\s*${name}\\s+REG_\\w+\\s+(.+?)\\s*$`, 'm').exec(out)
  return m?.[1] ?? null
}

/** Image names from `tasklist /FO CSV /NH`. */
export function parseTasklist(out: string): string[] {
  return out
    .split(/\r?\n/)
    .map((l) => /^"([^"]+)"/.exec(l)?.[1])
    .filter((n): n is string => !!n)
}

export async function probe(): Promise<CheckupProbe> {
  const windows = process.platform === 'win32'
  if (!windows) {
    return {
      at: Date.now(),
      windows,
      npcap: { installed: false, running: false, adminOnly: false, version: null },
      gameRunning: false,
      tools: [],
      vpnAdapters: [],
    }
  }
  const [sc, params, uninstall, tasks, adapters] = await Promise.all([
    run('sc', ['query', 'npcap']),
    run('reg', ['query', 'HKLM\\SYSTEM\\CurrentControlSet\\Services\\npcap\\Parameters', '/v', 'AdminOnly']),
    run('reg', ['query', 'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\NpcapInst', '/v', 'DisplayVersion']),
    run('tasklist', ['/FO', 'CSV', '/NH']),
    run('powershell', [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      "Get-NetAdapter | Where-Object Status -eq 'Up' | ForEach-Object { $_.InterfaceDescription }",
    ]),
  ])
  const processes = parseTasklist(tasks)
  return {
    at: Date.now(),
    windows,
    npcap: { ...parseScQuery(sc), adminOnly: regValue(params, 'AdminOnly') === '0x1', version: regValue(uninstall, 'DisplayVersion') },
    gameRunning: processes.some((p) => /^albion-online\.exe$/i.test(p)),
    tools: toolsIn(processes),
    vpnAdapters: adapters
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && VPN_ADAPTER.test(l)),
  }
}

/** The current Npcap installer from npcap.com, saved in tmpDir; throws unless signed by Nmap. */
export async function downloadNpcap(tmpDir: string): Promise<string> {
  const page = await (await fetch('https://npcap.com/', { signal: AbortSignal.timeout(15_000) })).text()
  const version = /dist\/npcap-(\d+\.\d+)\.exe/.exec(page)?.[1]
  if (!version) throw new Error('versão do Npcap não encontrada')
  const res = await fetch(`https://npcap.com/dist/npcap-${version}.exe`, { signal: AbortSignal.timeout(120_000) })
  if (!res.ok) throw new Error(`download ${res.status}`)
  const file = join(tmpDir, `npcap-${version}.exe`)
  writeFileSync(file, Buffer.from(await res.arrayBuffer()))
  await verifyNpcap(file)
  return file
}

/** Throws unless the file carries a valid Authenticode signature by Nmap (Npcap's publisher). */
export async function verifyNpcap(file: string): Promise<void> {
  const sig = await run('powershell', [
    '-NoProfile',
    '-NonInteractive',
    '-Command',
    `$s = Get-AuthenticodeSignature -LiteralPath '${file.replace(/'/g, "''")}'; "$($s.Status)|$($s.SignerCertificate.Subject)"`,
  ])
  const [status, subject = ''] = sig.trim().split('|')
  if (status !== 'Valid' || !NPCAP_SIGNER.test(subject)) throw new Error(`assinatura inválida: ${sig.trim()}`)
}

/** The signer of Npcap's installers. */
const NPCAP_SIGNER = /Nmap Software LLC/

/**
 * Downloads the current Npcap installer from npcap.com, checks its Authenticode signature and runs it
 * (Windows asks for admin). Any failure opens the download page instead. Refuses while the game runs:
 * the install resets the network adapters.
 */
export async function installNpcap(o: {
  tmpDir: string
  openPath(file: string): Promise<string>
  openExternal(url: string): Promise<void>
}): Promise<'installer' | 'page'> {
  const p = await probe()
  if (p.gameRunning) throw new Error('Feche o Albion antes de instalar o Npcap: a instalação reinicia a rede e derrubaria o jogo.')
  try {
    const file = await downloadNpcap(o.tmpDir)
    const error = await o.openPath(file)
    if (error) throw new Error(error)
    return 'installer'
  } catch (error) {
    console.error('npcap install', error)
    await o.openExternal(NPCAP_PAGE)
    return 'page'
  }
}
