// The window without Electron: a simulated session, for design work and screenshots.
// ?view=caller (default) | member | none | join | signin | update | required | comps | recordings

import { type Comp, checkComp, parseComp } from '@ang/analysis'
import { buildRoster, type RecorderPresence, rolesOf, type SessionInfo } from '@ang/session'
import type { AppState, CompEntry, RecorderApi } from '../shared/api'
import type { CheckupProbe } from '../shared/checkup'
import { message, setLang, t } from '../shared/i18n'
import { mount } from './ui'

const view = new URLSearchParams(location.search).get('view') ?? 'caller'
// ?lang=en: the app in English
let previewLang: 'pt' | 'en' | null = new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : null
if (previewLang) setLang(previewLang)
const NOW = Date.now()
const me = view === 'member' ? 'Socador' : 'Caller'

const kite: Comp = parseComp({
  name: 'Kite SLICED',
  attack: {
    anchorRole: 'perma',
    roles: [
      { id: 'pierce', label: 'Pierce', order: 1, color: '#3987e5', match: { weapons: ['2H_AXE_AVALON', '2H_CLEAVER_HELL'] } },
      { id: 'spiked', label: 'Spiked', order: 2, color: '#199e70', match: { weapons: ['2H_KNUCKLES_SET3'] } },
      { id: 'perma', label: 'Perma', order: 3, color: '#d55181', match: { weapons: ['2H_ICECRYSTAL_UNDEAD'] } },
    ],
  },
  defense: {
    roles: [
      {
        id: 'demon',
        label: 'Demon Armor',
        match: { items: ['ARMOR_PLATE_HELL'] },
        drop: { slots: ['armor'] },
        windowMs: [-1500, 1000],
        minTogether: 2,
      },
    ],
  },
})
let comps: CompEntry[] = [
  { name: 'ZvZ genérica', source: 'template', comp: { ...structuredClone(kite), name: 'ZvZ genérica' } },
  { name: 'Kite SLICED', source: 'template', comp: kite },
  { name: 'Brawl da guilda', source: 'mine', comp: { ...structuredClone(kite), name: 'Brawl da guilda' } },
]

const sessionOf = (caller: string, patch: Partial<SessionInfo> = {}): SessionInfo => ({
  id: 's1',
  iAmCaller: false,
  comp: 'Kite SLICED',
  compConfig: kite,
  caller,
  callers: [{ name: caller, dropSlot: 'E', dropKey: 'F9' }],
  defenseCallers: [],
  openedBy: caller,
  openedAt: NOW - 600_000,
  closedAt: null,
  callerSeenAt: NOW,
  ...patch,
})
let session: SessionInfo | null = ['caller', 'member'].includes(view)
  ? sessionOf('Caller', {
      callers: [
        { name: 'Caller', dropSlot: 'E', dropKey: 'F9' },
        { name: 'Socador', dropSlot: null, dropKey: null },
      ],
      defenseCallers: [{ name: view === 'member' ? 'Socador' : 'Golemzin', slot: 'armor', key: null }],
    })
  : null

const presence = (character: string, patch: Partial<RecorderPresence> = {}): RecorderPresence => ({
  clientId: `c-${character}`,
  userId: `u-${character}`,
  character,
  guild: 'SLICED',
  alliance: 'ALIANCA',
  appVersion: '0.1.0',
  gameDataVersion: 'gd',
  status: 'recording',
  cluster: '0309',
  lastPacketAt: NOW - 800,
  lastCombatAt: null,
  seen: [],
  queued: 0,
  updatedAt: NOW,
  ...patch,
})
const presences = [
  presence('Caller', { seen: ['Socador', 'Reinolino', 'Lanceiro', 'Rotten'] }),
  presence('Socador'),
  presence('Archeiro', { status: 'noTraffic', cluster: null, lastPacketAt: null }),
  presence('Punhos', { gameDataVersion: 'old' }),
  presence('Fenda', { cluster: '4201' }),
  presence('Golemzin'),
  presence('Talhador', { updatedAt: NOW - 120_000 }),
]

const listeners = new Set<(s: AppState) => void>()
const lastSignal: AppState['lastSignal'] = view === 'caller' ? { at: Date.now() - 1000, kind: 'attack' } : null
let progress: number | null = null
let signingIn = false

/** Checkup cases (?view=checkup&ck=…, or ?view=first for the first run). */
const ck = new URLSearchParams(location.search).get('ck') ?? 'ok'
let npcapInstalled = !['nonpcap', 'nonpcap-closed'].includes(ck)
const checkupProbe = (): CheckupProbe => ({
  at: Date.now(),
  windows: true,
  npcap: { installed: npcapInstalled, running: npcapInstalled, adminOnly: ck === 'adminonly', version: npcapInstalled ? '1.84' : null },
  gameRunning: !['closed', 'nonpcap-closed'].includes(ck),
  tools: ck === 'exitlag' ? [{ name: 'ExitLag', kind: 'exitlag' }] : ck === 'noping' ? [{ name: 'NoPing', kind: 'booster' }] : [],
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
let recordingsDir: string | null = null

const state = (): AppState => {
  const roles = session ? rolesOf(session, me) : []
  const caller = roles.includes('caller')
  return {
    server: 'online',
    serverError: null,
    account: view === 'signin' || ck === 'nochar' || view === 'first' ? null : { name: 'caller.sliced', avatarUrl: null },
    signingIn,
    session: session
      ? {
          info: session,
          me,
          code: caller ? 'K7QX-2MZ' : null,
          link: caller ? 'http://127.0.0.1:3100/s/K7QX-2MZ' : null,
          myRoles: roles,
          roster: caller ? { ...buildRoster(session, presences, new Map(), NOW, t), fightClusterName: 'Widemoor Shore' } : null,
        }
      : null,
    pendingJoin: view === 'join' ? 'K7QX-2MZ' : null,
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
      // ?map=none: an app opened inside the map (the character known, the map not)
      cluster: new URLSearchParams(location.search).get('map') === 'none' ? null : '0309',
      clusterName: new URLSearchParams(location.search).get('map') === 'none' ? null : 'Widemoor Shore',
      folder: 'C:\\Users\\voce\\Documents\\Albion Rage\\2026-11-27',
      savedSegments: 0,
      keyHook: true,
    },
    settings: { comp: 'Kite SLICED', dropSlot: 'E', dropKey: 'F9', keepDays, recordingsDir, lang: previewLang },
    comps,
    lastSignal,
    reportSession: session ? session.id : null,
    checkupSeen: view !== 'first',
    storage: { dir: 'C:\\Users\\voce\\Documents\\Albion Rage', defaultDir: 'C:\\Users\\voce\\Documents\\Albion Rage', unavailable: null },
    lang: previewLang ?? 'pt',
  }
}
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
  openSession: async () => {
    session = sessionOf(me)
    emit()
  },
  joinSession: async (_code, password) => {
    if (!password) throw new Error('Senha da sessão incorreta')
    session = sessionOf('Outro')
    emit()
  },
  leaveSession: async () => {
    session = null
    emit()
  },
  pastFights: async () => {
    const at = Date.now() - 2 * 3600_000
    return [
      {
        id: 'demo@1',
        files: [],
        folder: '',
        from: at,
        to: at + 154_000,
        cluster: '0317',
        clusterName: 'Battlebrae Plain',
        recorder: me,
        deaths: 13,
        ourDeaths: 0,
        ourKills: 13,
        players: [
          { name: me, guild: 'SLICED', ours: true },
          { name: 'Arpoador', guild: 'SLICED', ours: true },
          { name: 'Socador', guild: 'SLICED', ours: true },
          { name: 'Inimigo01', guild: 'RIVAIS', ours: false },
        ],
        guilds: [
          { name: 'RIVAIS', players: 15, ours: false },
          { name: 'SLICED', players: 11, ours: true },
        ],
        sent: false,
      },
    ]
  },
  sendPastFight: async () => ({ link: 'https://albionrage.com/s/DEMO-123' }),
  dismissJoin: async () => emit(),
  setRole: async (character, role, on) => {
    if (!session) return
    if (role === 'defense')
      session.defenseCallers = on
        ? [...session.defenseCallers, { name: character, slot: 'armor', key: null }]
        : session.defenseCallers.filter((c) => c.name !== character)
    if (role === 'subCaller')
      session.callers = on
        ? [...session.callers, { name: character, dropSlot: 'E', dropKey: null }]
        : session.callers.filter((c) => c.name !== character)
    if (role === 'caller') session.caller = character
    emit()
  },
  removePlayer: async () => emit(),
  renewCode: async () => emit(),
  closeSession: async () => {
    session = null
    emit()
  },
  deleteSession: async () => {
    session = null
    emit()
  },
  setMySignal: async () => emit(),
  captureKey: () => new Promise((r) => setTimeout(() => r('F2'), 600)),
  saveComp: async (comp) => {
    const checked = checkComp(comp)
    if (!checked.comp) throw new Error(checked.problems.map(message).join(' '))
    const c = checked.comp
    comps = [...comps.filter((x) => x.name !== c.name), { name: c.name, source: 'mine', comp: c }]
    emit()
  },
  deleteComp: async (name) => {
    comps = comps.filter((c) => c.name !== name)
    emit()
  },
  importComp: async () => null,
  exportComp: async () => true,
  catalog: async () => ({
    weapons: [
      { base: '2H_AXE_AVALON', name: 'Quebra-reino', en: 'Realmbreaker' },
      { base: '2H_KNUCKLES_SET3', name: 'Manoplas Cravadas', en: 'Spiked Gauntlets' },
      { base: '2H_ICECRYSTAL_UNDEAD', name: 'Prisma Permagelo', en: 'Permafrost Prism' },
      { base: '2H_CLEAVER_HELL', name: 'Espada Entalhada', en: 'Carving Sword' },
    ],
    items: [{ base: 'ARMOR_PLATE_HELL', name: 'Armadura Demoníaca', en: 'Demon Armor' }],
  }),
  copy: async (text) => console.log('[copiado]', text),
  saveNow: async () => ['demo.ndjson.gz'],
  openFolder: async () => {},
  openReport: async () => {},
  checkup: async () => {
    await new Promise((r) => setTimeout(r, 300))
    return checkupProbe()
  },
  installNpcap: async () => {
    await new Promise((r) => setTimeout(r, 1200))
    npcapInstalled = true
    emit()
    return 'installer'
  },
  setCheckupSeen: async () => {},
  storageUsage: async () => ({ bytes: 523_400_000, days: 5 }),
  setKeepDays: async (days) => {
    keepDays = days
    emit()
    return { files: days && days < 7 ? 41 : 0, bytes: days && days < 7 ? 180_000_000 : 0 }
  },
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
    // as the main process does: its texts (the roster's) in the new language before the state goes out
    setLang(l)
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
if (view === 'checkup') setTimeout(() => (document.querySelector('[data-act=checkup-open]') as HTMLElement | null)?.click(), 50)
if (view === 'comps' || view === 'recordings')
  setTimeout(() => (document.querySelector(`[data-act=nav][data-page=${view}]`) as HTMLElement | null)?.click(), 50)
