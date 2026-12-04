// The app in English: every text it shows has its English (packages/i18n/src/dict/recorder.ts), and the
// windows rendered in English keep no Portuguese. Portuguese stays the app's own language (the keys).

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseComp } from '@ang/analysis'
import { buildRoster, type RecorderPresence, ROLE_LABEL, ROW_LABEL, type SessionInfo } from '@ang/session'
import { afterEach, describe, expect, it } from 'vitest'
import { RECORDER } from '../../../packages/i18n/src/dict/recorder'
import { CAPTURE_STATUS, type Ctx, initialUi, SLOT_OPTIONS } from '../src/renderer/state'
import { compsPage } from '../src/renderer/views/comps'
import { recordingsPage } from '../src/renderer/views/recordings'
import { sessionPage } from '../src/renderer/views/session'
import { shell } from '../src/renderer/views/shell'
import type { AppState } from '../src/shared/api'
import { type CheckupProbe, checkupSteps, checkupVerdict } from '../src/shared/checkup'
import { MESSAGE_TEMPLATES, message, setLang, sizeText, t } from '../src/shared/i18n'

const root = join(import.meta.dirname, '..', '..', '..')
const sources = [
  ...readdirSync(join(root, 'apps/recorder/src'), { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.ts'))
    .map((f) => join(root, 'apps/recorder/src', f)),
  join(root, 'packages/session/src/rules.ts'),
]

afterEach(() => setLang('pt'))

describe('the English dictionary', () => {
  it('has every t() text of the app', () => {
    const keys = new Set<string>()
    for (const file of sources)
      for (const m of readFileSync(file, 'utf8').matchAll(/\bt\(\s*'((?:[^'\\]|\\.)*)'/g)) keys.add((m[1] as string).replace(/\\'/g, "'"))
    expect(keys.size).toBeGreaterThan(300)
    expect([...keys].filter((k) => !(k in RECORDER))).toEqual([])
  })

  it('has the texts kept as data (status, slots, roster, messages)', () => {
    const data = [
      ...Object.values(CAPTURE_STATUS).flatMap((s) => [s.label, s.hint]),
      ...SLOT_OPTIONS.map(([, label]) => label),
      ...Object.values(ROW_LABEL),
      ...Object.values(ROLE_LABEL),
      ...MESSAGE_TEMPLATES,
    ].filter((k) => k && !/^[QWE]$/.test(k))
    expect(data.filter((k) => !(k in RECORDER))).toEqual([])
  })

  it('keeps every {placeholder} of the Portuguese', () => {
    const names = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()
    expect(Object.entries(RECORDER).filter(([pt, en]) => names(pt).join() !== names(en).join())).toEqual([])
  })
})

describe('messages from the main process and the server', () => {
  it('are translated when shown, whole or by their template; Portuguese stays as it came', () => {
    setLang('en')
    expect(message('Senha da sessão incorreta')).toBe('Wrong session password')
    expect(message('Falha ao atualizar: nenhuma versão nova publicada')).toBe('Update failed: no new version published')
    expect(message('A captura parou (código 3). Reiniciando…')).toBe('The capture stopped (code 3). Restarting…')
    expect(message('Função "Pierce": escolha ao menos uma arma.')).toBe('Role "Pierce": pick at least one weapon.')
    // something the dictionary does not know passes as it is
    expect(message('ECONNRESET')).toBe('ECONNRESET')
    setLang('pt')
    expect(message('Senha da sessão incorreta')).toBe('Senha da sessão incorreta')
  })

  it('sizes follow the language', () => {
    expect(sizeText(1.44e9)).toBe('1,4 GB')
    setLang('en')
    expect(sizeText(1.44e9)).toBe('1.4 GB')
    expect(sizeText(320e6)).toBe('320 MB')
  })
})

// --- the windows rendered in English ----------------------------------------------------------------

const NOW = Date.now()
const comp = parseComp({
  name: 'Kite',
  attack: {
    anchorRole: 'perma',
    roles: [{ id: 'perma', label: 'Perma', order: 1, color: '#d55181', match: { weapons: ['2H_ICECRYSTAL_UNDEAD'] } }],
  },
})
const session: SessionInfo = {
  id: 's1',
  iAmCaller: true,
  comp: 'Kite',
  compConfig: comp,
  caller: 'Lead',
  callers: [{ name: 'Lead', dropSlot: 'E', dropKey: 'F9' }],
  defenseCallers: [],
  openedBy: 'Lead',
  openedAt: NOW - 600_000,
  closedAt: null,
  callerSeenAt: NOW,
}
const presence = (character: string | null, patch: Partial<RecorderPresence> = {}): RecorderPresence => ({
  clientId: `c-${character}`,
  userId: `u-${character}`,
  character,
  guild: 'GUILD',
  alliance: '',
  appVersion: '0.8.2',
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
// one row of every status
const presences = [
  presence('Lead', { seen: ['Stranger'] }),
  presence('Blind', { status: 'noTraffic', cluster: null, lastPacketAt: null }),
  presence('Old', { gameDataVersion: 'old' }),
  presence('Away', { cluster: '4201' }),
  presence('Nomap', { cluster: null }),
  presence('Closed', { status: 'outOfGame' }),
  presence('Nocap', { status: 'noCapture' }),
  presence('Gone', { updatedAt: NOW - 120_000 }),
  presence(null),
]

const base = (o: Partial<AppState> = {}): AppState => ({
  server: 'online',
  serverError: null,
  account: { name: 'lead', avatarUrl: null },
  signingIn: false,
  session: null,
  pendingJoin: null,
  uploads: { pending: 2, uploading: false, lastUploadAt: null, error: 'Sem conexão com o servidor.' },
  update: { state: { kind: 'current' }, current: '0.8.2', progress: null, error: null },
  capture: {
    status: 'recording',
    helper: 'capturing',
    error: null,
    character: { name: 'Lead', guild: 'GUILD', alliance: '' },
    iface: 'Ethernet',
    packets: 1000,
    cluster: null,
    clusterName: null,
    folder: 'C:\\recordings',
    savedSegments: 3,
    keyHook: true,
  },
  settings: { comp: 'Kite', dropSlot: 'E', dropKey: 'F9', keepDays: 3, recordingsDir: null, lang: 'en' },
  comps: [{ name: 'Kite', source: 'template', comp }],
  lastSignal: null,
  reportSession: 's1',
  checkupSeen: true,
  storage: { dir: 'C:\\recordings', defaultDir: 'C:\\recordings', unavailable: 'D:\\gone' },
  lang: 'en',
  ...o,
})

const render = (s: AppState, page: 'session' | 'comps' | 'recordings', patch: (ui: Ctx['ui']) => void = () => {}) => {
  const ui = initialUi()
  ui.page = page
  patch(ui)
  const c: Ctx = {
    s,
    ui,
    openDraft: () => (ui.open ??= { comp: 'Kite', iAmCaller: true, dropSlot: 'E', dropKey: null, sessionPassword: '', callerPassword: '' }),
  }
  const content = page === 'comps' ? compsPage(c) : page === 'recordings' ? recordingsPage(c) : sessionPage(c)
  return shell(c, content)
}

/** The visible text (and titles/placeholders) of some HTML. */
const visible = (html: string) =>
  html
    .replace(/<svg[\s\S]*?<\/svg>/g, ' ')
    .replace(/(?:title|placeholder|aria-label)="([^"]*)"/g, ' $1 ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z#0-9]+;/g, ' ')
const PORTUGUESE =
  /[ãõçáéíóúâêô]|\b(não|você|sessão|gravando|gravação|luta|lutas|jogo|para|uma|está|são|abrir|entrar|sair|pelo|pela|mapa|senha|ou|ainda|também|sem|guilda|escolha|falha|nenhum|nenhuma)\b/i
const leftovers = (html: string) =>
  visible(html)
    .split(/\s{2,}|\n/)
    .map((x) => x.trim())
    .filter((x) => x && PORTUGUESE.test(x))

describe('the windows in English', () => {
  it('the check sees Portuguese: the same window in Portuguese fails it', () => {
    expect(leftovers(render(base({ account: null }), 'session')).length).toBeGreaterThan(3)
  })

  it('session page: sign in, open/join, the caller with the roster, the member, offline', () => {
    setLang('en')
    const roster = { ...buildRoster(session, presences, new Map(), NOW, t), fightClusterName: null }
    const caller = base({
      session: { info: session, me: 'Lead', code: 'K7QX', link: 'http://x/s/K7QX', myRoles: ['caller', 'subCaller'], roster },
      lastSignal: { at: Date.now(), kind: 'attack' },
    })
    const member = base({
      session: {
        info: { ...session, defenseCallers: [{ name: 'Lead', slot: 'armor', key: null }] },
        me: 'Lead',
        code: null,
        link: null,
        myRoles: ['defense'],
        roster: null,
      },
    })
    const pages = [
      render(base({ account: null }), 'session'),
      render(base({ account: null, signingIn: true }), 'session'),
      render(base(), 'session', (ui) => {
        ui.join.needsPassword = true
        ui.error = 'Senha da sessão incorreta'
      }),
      render(base({ server: 'error', serverError: 'Sem conexão com o servidor.' }), 'session'),
      render(base({ pendingJoin: 'K7QX', capture: { ...base().capture, character: null } }), 'session'),
      render(caller, 'session'),
      render(member, 'session'),
      render(base({ server: 'unconfigured' }), 'session'),
    ]
    expect(pages.flatMap(leftovers)).toEqual([])
  })

  it('every capture status, the update banner and the required update', () => {
    setLang('en')
    const pages = [
      ...Object.keys(CAPTURE_STATUS).map((status) =>
        render(base({ capture: { ...base().capture, status: status as AppState['capture']['status'], helper: 'searching' } }), 'session'),
      ),
      render(
        base({
          update: {
            state: { kind: 'available', version: { latest: '0.9.0', minimum: '0.8.0', notes: 'Fixes.', downloadUrl: '' } },
            current: '0.8.2',
            progress: null,
            error: 'Falha ao atualizar: rede',
          },
        }),
        'session',
      ),
      render(
        base({
          update: {
            state: { kind: 'required', version: { latest: '0.9.0', minimum: '0.9.0', notes: 'Fixes.', downloadUrl: '' } },
            current: '0.8.2',
            progress: null,
            error: null,
          },
        }),
        'session',
      ),
    ]
    expect(pages.flatMap(leftovers)).toEqual([])
  })

  it('recordings (with the fights recorded without a session) and comps (with the editor)', () => {
    setLang('en')
    const fight = {
      id: 'f1',
      from: NOW - 900_000,
      to: NOW - 600_000,
      cluster: '0309',
      clusterName: null,
      deaths: 5,
      ourKills: 3,
      ourDeaths: 2,
      guilds: [
        { name: 'GUILD', players: 10, ours: true },
        { name: '(sem guilda)', players: 2, ours: false },
      ],
      players: [
        { name: 'Lead', ours: true },
        { name: 'Foe', ours: false },
      ],
      recorder: 'Lead',
      sent: false,
    }
    const pages = [
      render(base(), 'recordings'),
      render(
        base({
          session: { info: session, me: 'Lead', code: null, link: null, myRoles: [], roster: null },
          settings: { ...base().settings, keepDays: 0, recordingsDir: 'E:\\x' },
          storage: { ...base().storage, unavailable: null },
        }),
        'recordings',
        (ui) => {
          ui.past.fights = [fight, { ...fight, id: 'f2', deaths: 1, ourKills: 0, ourDeaths: 0, cluster: null, sent: true }] as never
          ui.past.open = 'f1'
          ui.past.scannedAt = NOW
          ui.past.sent = { id: 'f0', link: 'http://x' }
          ui.storage.usage = { bytes: 2.5e9, days: 4 }
        },
      ),
      render(base(), 'comps'),
      render(base(), 'comps', (ui) => {
        ui.compDraft = parseComp({
          name: 'Mine',
          attack: { anchorRole: 'a', roles: [{ id: 'a', label: 'A', order: 1, color: '#fff', match: { weapons: ['X'] } }] },
          defense: { roles: [{ id: 'd', label: 'D', match: { items: ['Y'] }, drop: { slots: ['armor'] }, windowMs: [-1500, 1000] }] },
        })
        ui.compPrevious = 'Mine'
        // the game's names: the Brazilian client's in Portuguese, the English one in English
        ui.catalog = {
          weapons: [{ base: 'X', name: 'Machado Grande do Avalon', en: 'Great Axe of Avalon' }],
          items: [{ base: 'Y', name: 'Armadura Demoníaca', en: 'Demon Armor' }],
        }
      }),
    ]
    expect(pages.flatMap(leftovers)).toEqual([])
  })

  it('the checkup in every case', () => {
    setLang('en')
    const probe = (o: Partial<CheckupProbe> = {}, npcap: Partial<CheckupProbe['npcap']> = {}): CheckupProbe => ({
      at: 0,
      windows: true,
      gameRunning: true,
      tools: [],
      vpnAdapters: [],
      ...o,
      npcap: { installed: true, running: true, adminOnly: false, version: '1.84', ...npcap },
    })
    const cases: [CheckupProbe, AppState][] = [
      [probe(), base()],
      [
        probe({}, { installed: false, running: false }),
        base({ capture: { ...base().capture, status: 'noCapture', helper: 'error', error: 'Npcap não encontrado.' } }),
      ],
      [
        probe({ gameRunning: false }, { adminOnly: true }),
        base({ capture: { ...base().capture, status: 'noCapture', helper: 'searching' } }),
      ],
      [probe({}, { running: false }), base({ account: null })],
      [
        probe({ tools: [{ name: 'NoPing', kind: 'booster' }] }),
        base({ capture: { ...base().capture, status: 'noTraffic', helper: 'searching', character: null } }),
      ],
      [
        probe({
          tools: [
            { name: 'NoPing', kind: 'booster' },
            { name: 'WTFast', kind: 'booster' },
          ],
        }),
        base({ capture: { ...base().capture, status: 'outdated' } }),
      ],
      [
        probe({ vpnAdapters: ['NordLynx'], tools: [{ name: 'ExitLag', kind: 'exitlag' }] }),
        base({ capture: { ...base().capture, status: 'noTraffic', helper: 'capturing' }, server: 'error', serverError: 'x' }),
      ],
      [
        probe({ windows: false }),
        base({
          server: 'unconfigured',
          update: {
            state: { kind: 'required', version: { latest: '1', minimum: '1', notes: '', downloadUrl: '' } },
            current: '0',
            progress: null,
            error: null,
          },
        }),
      ],
      [
        probe(),
        base({
          capture: { ...base().capture, character: null },
          update: {
            state: { kind: 'available', version: { latest: '1', minimum: '0', notes: '', downloadUrl: '' } },
            current: '0',
            progress: null,
            error: null,
          },
        }),
      ],
    ]
    const out = cases.flatMap(([p, s]) => {
      const steps = checkupSteps(p, s)
      const page = render(s, 'session', (ui) => {
        ui.checkup.open = true
        ui.checkup.firstRun = true
        ui.checkup.probe = p
        ui.checkup.note =
          'Não deu para baixar o instalador aqui: abrimos a página do Npcap no navegador. Baixe "Npcap installer", instale com as opções padrão e volte.'
      })
      return [
        ...leftovers(page),
        ...steps.flatMap((x) => [x.title, x.summary, ...x.detail.map(message)]).filter((x) => PORTUGUESE.test(x)),
        checkupVerdict(steps).title,
      ].filter((x) => PORTUGUESE.test(x))
    })
    expect(out).toEqual([])
  })
})

describe('the errors thrown by the app and the server', () => {
  it('every one is shown in English (whole, or by its template)', () => {
    const files = [
      ...readdirSync(join(root, 'apps/recorder/src/main'), { encoding: 'utf8' }).map((f) => join(root, 'apps/recorder/src/main', f)),
      join(root, 'packages/server/src/index.ts'),
      join(root, 'packages/analysis/src/comp.ts'),
    ]
    const thrown = new Set<string>()
    for (const file of files) {
      const src = readFileSync(file, 'utf8')
      // new Error('…'), new ServerError('…'), problems.push('…'), fail(null, '…'), onState('error', { error: '…' })
      for (const m of src.matchAll(/(?:Error\(|problems\.push\(|fail\(null, |error: )\s*'((?:[^'\\]|\\.)*)'/g)) thrown.add(m[1] as string)
      // the same with a value inside: `…${x}…` (a sample value stands in)
      for (const m of src.matchAll(/(?:Error\(|problems\.push\(|error: )\s*`([^`]*)`/g))
        thrown.add((m[1] as string).replace(/\$\{[^}]*\}/g, 'Pierce'))
    }
    // programmer errors and internal codes, never shown to a player
    const internal =
      /^(not signed in|unknown|service|role must|character name|only callers|not a member|not_member|not allowed|download|electron-updater)/
    const shown = [...thrown].filter((x) => /[a-zà-ú]/i.test(x) && !internal.test(x) && !/^[a-z_]+$/.test(x))
    expect(shown.length).toBeGreaterThan(15)
    setLang('en')
    expect(shown.filter((x) => message(x) === x)).toEqual([])
  })
})
