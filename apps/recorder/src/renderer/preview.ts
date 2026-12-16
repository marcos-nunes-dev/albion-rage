// The window without Electron: a simulated recording and fights list, for design work and screenshots.
// ?view=home (default) | signin | update | required | checkup | first | settings | empty
// ?ck=…: checkup cases (nonpcap, nonpcap-closed, adminonly, closed, noping, vpn, exitlag, warp, nochar)
// ?map=none: an app opened inside the map. ?lang=en: the app in English.

import type { AppState, PastFight, RecorderApi } from '../shared/api'
import type { CheckupProbe } from '../shared/checkup'
import { setLang } from '../shared/i18n'
import { mount } from './ui'

const params = new URLSearchParams(location.search)
const view = params.get('view') ?? 'home'
let previewLang: 'pt' | 'en' | null = params.get('lang') === 'en' ? 'en' : null
if (previewLang) setLang(previewLang)
const NOW = Date.now()
const me = 'Caller'

const listeners = new Set<(s: AppState) => void>()
let progress: number | null = null
let signingIn = false

/** Checkup cases (?view=checkup&ck=…, or ?view=first for the first run). */
const ck = params.get('ck') ?? 'ok'
let npcapInstalled = !['nonpcap', 'nonpcap-closed'].includes(ck)
const checkupProbe = (): CheckupProbe => ({
  at: Date.now(),
  windows: true,
  npcap: { installed: npcapInstalled, running: npcapInstalled && ck !== 'adminonly' },
  gameRunning: !['closed', 'nonpcap-closed'].includes(ck),
  tools:
    ck === 'exitlag'
      ? [{ name: 'ExitLag', kind: 'exitlag' }]
      : ck === 'warp'
        ? [{ name: 'Cloudflare WARP', kind: 'warp' }]
        : ck === 'noping'
          ? [{ name: 'NoPing', kind: 'booster' }]
          : [],
  vpnAdapters: ck === 'vpn' ? ['NordLynx Tunnel'] : [],
})
const captureCase = (): Pick<AppState['capture'], 'status' | 'helper' | 'error' | 'character'> => {
  const char = { name: me, guild: 'SLICED', alliance: 'ALIANCA' }
  if (!npcapInstalled || ck === 'adminonly')
    return { status: 'noCapture', helper: 'error', error: 'Npcap não encontrado ou sem permissão.', character: null }
  if (ck === 'noping' || ck === 'vpn') return { status: 'noTraffic', helper: 'searching', error: null, character: null }
  if (ck === 'closed' || ck === 'nonpcap-closed') return { status: 'outOfGame', helper: 'searching', error: null, character: null }
  if (ck === 'nochar') return { status: 'recording', helper: 'capturing', error: null, character: null }
  return { status: 'recording', helper: 'capturing', error: null, character: char }
}

let keepDays = 7
let openAtLogin = true
let discordPresence = true
let rawDays = 1
let maxBytes: number | null = 3e9
let recordingsDir: string | null = null

const fight = (n: number, hoursAgo: number, patch: Partial<PastFight>): PastFight => {
  const at = NOW - hoursAgo * 3600_000
  return {
    id: `demo@${n}`,
    from: at,
    to: at + 154_000 + n * 61_000,
    cluster: '0317',
    clusterName: 'Battlebrae Plain',
    recorder: me,
    deaths: 13,
    players: [
      { name: me, guild: 'SLICED', ours: true },
      { name: 'Arpoador', guild: 'SLICED', ours: true },
      { name: 'Socador', guild: 'SLICED', ours: true },
      { name: 'Inimigo01', guild: 'RIVAIS', ours: false },
    ],
    guilds: [
      { name: 'SLICED', players: 17, ours: true },
      { name: 'RIVAIS', players: 22, ours: false },
      { name: 'E F E', players: 9, ours: false },
    ],
    state: 'new',
    session: null,
    ...patch,
  }
}
let fights: PastFight[] =
  view === 'empty'
    ? []
    : [
        fight(1, 0.3, {}),
        fight(2, 2, { state: 'queued', session: '00000000-0000-0000-0000-000000000002', clusterName: 'Willowshade Pools' }),
        fight(3, 26, { state: 'sent', session: '00000000-0000-0000-0000-000000000003', deaths: 21 }),
        fight(4, 50, { state: 'failed', session: '00000000-0000-0000-0000-000000000004', clusterName: null, cluster: '4201' }),
      ]

const state = (): AppState => ({
  server: 'online',
  serverError: null,
  account: view === 'signin' || ck === 'nochar' || view === 'first' ? null : { name: 'caller.sliced', avatarUrl: null },
  signingIn,
  uploads: { pending: 0, uploading: false, lastUploadAt: NOW - 120_000, error: null },
  update: {
    state:
      view === 'update' || view === 'required'
        ? {
            kind: view === 'update' ? 'available' : 'required',
            version: {
              latest: '0.2.0',
              minimum: view === 'required' ? '0.2.0' : '0.1.0',
              notes: 'Corrige a leitura após o patch.',
              downloadUrl: '',
            },
          }
        : { kind: 'current' },
    current: '0.1.0',
    progress,
    error: null,
  },
  capture: {
    ...(view === 'checkup' || view === 'first'
      ? captureCase()
      : { status: 'recording', helper: 'capturing', error: null, character: { name: me, guild: 'SLICED', alliance: 'ALIANCA' } }),
    iface: 'Ethernet',
    packets: 184_302,
    cluster: params.get('map') === 'none' ? null : '0309',
    clusterName: params.get('map') === 'none' ? null : 'Widemoor Shore',
    savedSegments: 3,
    journalError: params.get('journal') === 'broken' ? 'ENOSPC: no space left on device, write' : null,
    journalRetryMinutes: 10,
    lastCombatAt: null,
  },
  settings: { keepDays, recordingsDir, lang: previewLang, openAtLogin, discordPresence, rawDays, maxBytes },
  checkupSeen: view !== 'first',
  loginNoticeSeen: view !== 'login',
  storage: {
    dir:
      params.get('dir') === 'onedrive'
        ? 'C:\\Users\\voce\\OneDrive\\Documentos\\Albion Rage'
        : 'C:\\Users\\voce\\AppData\\Local\\Albion Rage\\gravacoes',
    defaultDir: 'C:\\Users\\voce\\AppData\\Local\\Albion Rage\\gravacoes',
    unavailable: null,
    oneDrive: params.get('dir') === 'onedrive',
  },
  lang: previewLang ?? 'pt',
})
const emit = () => {
  for (const l of listeners) l(state())
}

const api: RecorderApi = {
  getState: async () => state(),
  onState: (l) => {
    listeners.add(l)
    return () => listeners.delete(l)
  },
  signIn: async () => {
    signingIn = true
    emit()
  },
  signOut: async () => {},
  pastFights: async () => {
    await new Promise((r) => setTimeout(r, 400))
    return fights.map((f) => ({ ...f }))
  },
  sendPastFight: async (r) => {
    await new Promise((res) => setTimeout(res, 500))
    const session = '00000000-0000-0000-0000-000000000009'
    fights = fights.map((f) => (f.id === r.fightId ? { ...f, state: 'queued', session } : f))
    return { session }
  },
  openFolder: async () => {},
  openReport: async (id) => console.log('[relatório]', id),
  checkup: async () => {
    await new Promise((r) => setTimeout(r, 300))
    return checkupProbe()
  },
  installNpcap: async () => {
    await new Promise((r) => setTimeout(r, 1200))
    npcapInstalled = true
    emit()
    return 'link'
  },
  setCheckupSeen: async () => {},
  setLoginNoticeSeen: async () => {},
  storageUsage: async () => ({ raw: 310_200_000, fights: 205_700_000, pending: 7_500_000, updaterCache: 136_300_000, days: 5 }),
  setKeepDays: async (days) => {
    keepDays = days
    emit()
    return { files: days && days < 7 ? 41 : 0, bytes: days && days < 7 ? 180_000_000 : 0 }
  },
  setRawDays: async (days) => {
    rawDays = days
    emit()
    return { files: 0, bytes: 0 }
  },
  setMaxBytes: async (bytes) => {
    maxBytes = bytes
    emit()
    return { files: 0, bytes: 0 }
  },
  clearRaw: async () => ({ files: 3, bytes: 310_200_000 }),
  clearUpdaterCache: async () => ({ bytes: 136_300_000 }),
  clearRecordings: async () => ({ files: 214, bytes: 498_000_000 }),
  chooseRecordingsDir: async () => {
    recordingsDir = 'D:\\Gravacoes Albion'
    emit()
    return recordingsDir
  },
  resetRecordingsDir: async () => {
    recordingsDir = null
    emit()
  },
  relaunch: async () => console.log('[reiniciar]'),
  setLanguage: async (l) => {
    previewLang = l
    setLang(l)
    emit()
  },
  setOpenAtLogin: async (on) => {
    openAtLogin = on
    emit()
  },
  setDiscordPresence: async (on) => {
    discordPresence = on
    emit()
  },
  installUpdate: async () => {
    for (let p = 0; p <= 100; p += 20) {
      progress = p
      emit()
      await new Promise((r) => setTimeout(r, 200))
    }
  },
}

mount(document.getElementById('app') as HTMLElement, api)
const click = (act: string) => setTimeout(() => (document.querySelector(`[data-act=${act}]`) as HTMLElement | null)?.click(), 50)
if (view === 'checkup') click('checkup-open')
if (view === 'settings') click('settings-open')
