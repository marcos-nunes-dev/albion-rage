// The PC side of the checkup (shared/checkup.ts): is Npcap installed and usable, is the game open, which
// ping boosters and VPNs are open. One process at most per probe (tasklist, with a timeout): Npcap is its
// driver's library on disk plus whether the capture helper could use it, the network adapters come from
// the helper itself (it lists them to pick the game's), and the window probes only when the checkup opens
// or gets the focus back. It used to run sc and five reg queries too, 7 hidden processes every 10 s. No
// PowerShell anywhere in the app: a hidden PowerShell started by an unsigned app is what antivirus
// behaviour engines flag. Npcap's install opens the official installer's download in the browser.

import { execFile } from 'node:child_process'
import { type CheckupProbe, NPCAP_PAGE, toolsIn, VPN_ADAPTER } from '../shared/checkup'
import { isGameRunning, npcapInstalled } from './capture'

const run = (cmd: string, args: string[], timeout = 8000): Promise<string> =>
  new Promise((resolve) => {
    execFile(cmd, args, { windowsHide: true, timeout, encoding: 'latin1', maxBuffer: 4 * 1024 * 1024 }, (_error, stdout) =>
      resolve(stdout ?? ''),
    )
  })

/** Image names from `tasklist /FO CSV /NH`. */
export function parseTasklist(out: string): string[] {
  return out
    .split(/\r?\n/)
    .map((l) => /^"([^"]+)"/.exec(l)?.[1])
    .filter((n): n is string => !!n)
}

/** What the capture helper knows: it gave up for want of a usable Npcap, and the adapters that are up. */
export interface HelperView {
  npcapUnusable: boolean
  adapters: string[]
}

export async function probe(helper: HelperView): Promise<CheckupProbe> {
  const windows = process.platform === 'win32'
  if (!windows)
    return { at: Date.now(), windows, npcap: { installed: false, running: false }, gameRunning: false, tools: [], vpnAdapters: [] }
  const installed = npcapInstalled()
  const processes = parseTasklist(await run('tasklist', ['/FO', 'CSV', '/NH']))
  return {
    at: Date.now(),
    windows,
    // installed but the helper could not open it: stopped, or restricted to administrators
    npcap: { installed, running: installed && !helper.npcapUnusable },
    gameRunning: processes.some((p) => /^albion-online\.exe$/i.test(p)),
    tools: toolsIn(processes),
    vpnAdapters: helper.adapters.filter((l) => VPN_ADAPTER.test(l)),
  }
}

/** The current Npcap installer's address on npcap.com (read from its page), or null. */
export async function npcapInstallerUrl(): Promise<string | null> {
  const page = await (await fetch('https://npcap.com/', { signal: AbortSignal.timeout(15_000) })).text()
  const version = /dist\/npcap-(\d+\.\d+)\.exe/.exec(page)?.[1]
  return version ? `https://npcap.com/dist/npcap-${version}.exe` : null
}

/**
 * Opens the official Npcap installer's download in the browser (else Npcap's page): the player runs it
 * from there. The app used to download it to %TEMP%, check its signature with a hidden PowerShell and
 * run it: download + hidden PowerShell + run is what antivirus behaviour engines flag. Refused while
 * the game runs: the install resets the network adapters.
 */
export async function installNpcap(o: { openExternal(url: string): Promise<void> }): Promise<'link' | 'page'> {
  if (await isGameRunning()) throw new Error('Feche o Albion antes de instalar o Npcap: a instalação reinicia a rede e derrubaria o jogo.')
  try {
    const url = await npcapInstallerUrl()
    if (url) {
      await o.openExternal(url)
      return 'link'
    }
  } catch (error) {
    console.error('npcap', error)
  }
  await o.openExternal(NPCAP_PAGE)
  return 'page'
}
