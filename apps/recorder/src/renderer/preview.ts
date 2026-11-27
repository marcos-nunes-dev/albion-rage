// The window without Electron: a simulated guild on an in-memory hub, for design work and screenshots.
// ?view=caller (default) | member | invite | none | offline | ingame | signin | update | required

import type { SlotName } from '@ang/analysis'
import { MemoryHub, type RecorderPresence, SessionClient } from '@ang/session'
import type { AppSettings, AppState, CaptureInfo, RecorderApi } from '../shared/api'
import { mount } from './ui'

const view = new URLSearchParams(location.search).get('view') ?? 'caller'
const hub = new MemoryHub()
const NOW = Date.now()
let settings: AppSettings = { comp: 'Comp da guilda', dropSlot: 'E', dropKey: 'F9' }
const me = view === 'member' || view === 'update' ? 'Socador' : view === 'invite' ? 'Amigo' : 'Caller'
const myGuild = view === 'invite' ? 'OUTRA' : 'SLICED'

const client = new SessionClient({ transport: hub, clientId: 'me', appVersion: '0.1.0', gameDataVersion: 'gd' })
const listeners = new Set<(s: AppState) => void>()
let lastCallAt: number | null = null
let signingIn = false
let progress: number | null = null

const capture = (): CaptureInfo => ({
  status: view === 'ingame' ? 'noTraffic' : 'recording',
  helper: 'capturing',
  iface: 'Ethernet',
  error: null,
  packets: 184_302,
  character: view === 'ingame' ? null : { name: me, guild: myGuild, alliance: 'ALIANCA' },
  cluster: '0309',
  folder: 'C:\\Users\\voce\\Documents\\Albion Recorder\\2026-11-27',
  savedSegments: 0,
  keyHook: true,
})
const state = (): AppState => ({
  session: view === 'offline' ? null : client.state(),
  server: view === 'offline' ? 'error' : 'online',
  serverError: view === 'offline' ? 'sem internet' : null,
  account: view === 'signin' ? null : { name: 'caller.sliced', avatarUrl: null },
  signingIn,
  membership:
    view === 'signin' ? null : { guildSlug: 'sliced', guildName: myGuild, allianceSlug: 'alianca', role: 'admin', status: 'active' },
  claimError: null,
  uploads: { pending: 0, uploading: false, lastUploadAt: Date.now() - 120_000, error: null },
  update: {
    state:
      view === 'update' || view === 'required'
        ? {
            kind: view === 'update' ? 'available' : 'required',
            version: {
              latest: '0.2.0',
              minimum: view === 'required' ? '0.2.0' : '0.1.0',
              notes: 'Corrige a leitura após o patch de dezembro.',
              downloadUrl: '',
            },
          }
        : { kind: 'current' },
    current: '0.1.0',
    progress,
    error: null,
  },
  capture: capture(),
  settings,
  comps: ['Comp da guilda', 'Brawl'],
  lastCallAt,
})
const emit = () => {
  for (const l of listeners) l(state())
}
client.onChange(emit)

const member = async (id: string, character: string, patch: Partial<RecorderPresence> = {}, guild = 'SLICED') => {
  const c = new SessionClient({ transport: hub, clientId: id, appVersion: '0.1.0', gameDataVersion: patch.gameDataVersion ?? 'gd' })
  await c.update({ character, guild, alliance: 'ALIANCA', status: 'recording', cluster: '0309', lastPacketAt: NOW - 800, ...patch })
  return c
}

async function setup() {
  await client.update({ character: me, guild: myGuild, alliance: 'ALIANCA', status: 'recording', cluster: '0309', lastPacketAt: NOW - 500 })
  if (['none', 'offline', 'ingame', 'signin', 'required'].includes(view)) return
  if (view === 'caller') {
    await client.update({
      seen: ['Socador', 'Archeiro', 'Fenda', 'Reinolino', 'Geleira', 'Lanceiro', 'Punhos', 'Prismatico', 'Danado', 'Rotten'],
    })
    await client.open({ scope: 'guild', comp: 'Comp da guilda', caller: { dropSlot: 'E', dropKey: 'F9' } })
    await member('m1', 'Socador')
    await member('m2', 'Archeiro', { status: 'noTraffic', cluster: null, lastPacketAt: null })
    await member('m3', 'Punhos', { gameDataVersion: 'old' })
    await member('m4', 'Fenda', { cluster: '4201' })
    await member('m5', 'Geleira')
    await member('m6', 'Danado', { status: 'outOfGame', cluster: null, lastPacketAt: null })
    await member('m7', 'Prismatico')
    await member('m8', 'Talhador')
    // Talhador's app dies after joining: its last presence goes stale.
    await new Promise((r) => setTimeout(r, 50))
    for (const ch of ['ang:guild:sliced', 'ang:alliance:alianca']) hub.freeze(ch, 'm8', { updatedAt: NOW - 120_000 })
    lastCallAt = Date.now() - 1500
  } else {
    const caller = await member('c1', 'Caller')
    await caller.open({ scope: view === 'invite' ? 'alliance' : 'guild', comp: 'Comp da guilda', caller: { dropSlot: 'E', dropKey: null } })
  }
  emit()
}

const api: RecorderApi = {
  getState: async () => state(),
  onState: (l) => {
    listeners.add(l)
    return () => listeners.delete(l)
  },
  saveSettings: async (patch) => {
    settings = { ...settings, ...patch }
    emit()
  },
  openSession: async (r) => {
    settings = { ...settings, comp: r.comp, dropSlot: r.dropSlot as SlotName | null, dropKey: r.dropKey }
    return client.open({ scope: r.scope, comp: r.comp, caller: { dropSlot: r.dropSlot, dropKey: r.dropKey } })
  },
  closeSession: () => client.close(),
  accept: (id) => client.accept(id),
  decline: (id) => client.decline(id),
  captureKey: () => new Promise((resolve) => setTimeout(() => resolve('F9'), 900)),
  copy: async (text) => console.log('[copiado]', text),
  saveNow: async () => ['demo.ndjson.gz'],
  openFolder: async () => {},
  signIn: async () => {
    signingIn = true
    emit()
  },
  signOut: async () => {},
  installUpdate: async () => {
    for (let p = 0; p <= 100; p += 20) {
      progress = p
      emit()
      await new Promise((r) => setTimeout(r, 200))
    }
  },
}

mount(document.getElementById('app') as HTMLElement, api)
void setup()
