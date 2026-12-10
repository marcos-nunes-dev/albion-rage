// The app in English: every text it shows has its English (packages/i18n/src/dict/recorder.ts), and the
// windows rendered in English keep no Portuguese. Portuguese stays the app's own language (the keys).

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { RECORDER } from '../../../packages/i18n/src/dict/recorder'
import { CAPTURE_STATUS, type Ctx, initialUi, SLOT_OPTIONS } from '../src/renderer/state'
import { homePage } from '../src/renderer/views/home'
import { shell } from '../src/renderer/views/shell'
import type { AppState, PastFight } from '../src/shared/api'
import { type CheckupProbe, checkupSteps, checkupVerdict } from '../src/shared/checkup'
import { MESSAGE_TEMPLATES, message, setLang, sizeText } from '../src/shared/i18n'

const root = join(import.meta.dirname, '..', '..', '..')
const sources = [
  ...readdirSync(join(root, 'apps/recorder/src'), { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.ts'))
    .map((f) => join(root, 'apps/recorder/src', f)),
]

afterEach(() => setLang('pt'))

describe('the English dictionary', () => {
  it('has every t() text of the app', () => {
    const keys = new Set<string>()
    for (const file of sources)
      for (const m of readFileSync(file, 'utf8').matchAll(/\bt\(\s*'((?:[^'\\]|\\.)*)'/g)) keys.add((m[1] as string).replace(/\\'/g, "'"))
    expect(keys.size).toBeGreaterThan(150)
    expect([...keys].filter((k) => !(k in RECORDER))).toEqual([])
  })

  it('has the texts kept as data (status, slots, messages)', () => {
    const data = [
      ...Object.values(CAPTURE_STATUS).flatMap((s) => [s.label, s.hint]),
      ...SLOT_OPTIONS.map(([, label]) => label),
      ...MESSAGE_TEMPLATES,
    ].filter((k) => k && !/^[QWE]$/.test(k))
    expect(data.filter((k) => !(k in RECORDER))).toEqual([])
  })

  it('has no text the app no longer shows', () => {
    // a key is alive when some source still has it, or the server raises it (supabase/migrations)
    const tree = (dir: string) =>
      readdirSync(join(root, dir), { recursive: true, encoding: 'utf8' })
        .filter((f) => f.endsWith('.ts'))
        .map((f) => join(root, dir, f))
    const code = [...sources, ...tree('packages/server/src'), ...tree('packages/analysis/src')]
      .map((f) => readFileSync(f, 'utf8'))
      .join('\n')
    const raised = readdirSync(join(root, 'supabase/migrations'))
      .map((f) => readFileSync(join(root, 'supabase/migrations', f), 'utf8'))
      .join('\n')
    const quoted = (k: string) => [`'${k}'`, `'${k.replace(/'/g, "\\'")}'`, `"${k}"`, `\`${k}\``]
    const alive = (k: string) => quoted(k).some((q) => code.includes(q)) || raised.includes(`'${k}'`)
    expect(Object.keys(RECORDER).filter((k) => !alive(k))).toEqual([])
  })

  it('keeps every {placeholder} of the Portuguese', () => {
    const names = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()
    expect(Object.entries(RECORDER).filter(([pt, en]) => names(pt).join() !== names(en).join())).toEqual([])
  })
})

describe('messages from the main process and the server', () => {
  it('are translated when shown, whole or by their template; Portuguese stays as it came', () => {
    setLang('en')
    expect(message('janela da luta inválida')).toBe('invalid fight window')
    expect(message('Falha ao atualizar: nenhuma versão nova publicada')).toBe('Update failed: no new version published')
    expect(message('A captura parou (código 3). Reiniciando…')).toBe('The capture stopped (code 3). Restarting…')
    expect(message('Falha no login: tempo esgotado')).toBe('Sign-in failed: tempo esgotado')
    // something the dictionary does not know passes as it is
    expect(message('ECONNRESET')).toBe('ECONNRESET')
    setLang('pt')
    expect(message('janela da luta inválida')).toBe('janela da luta inválida')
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

const base = (o: Partial<AppState> = {}): AppState => ({
  server: 'online',
  serverError: null,
  account: { name: 'lead', avatarUrl: null },
  signingIn: false,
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
    savedSegments: 3,
    journalError: null,
    lastCombatAt: null,
  },
  settings: { keepDays: 3, recordingsDir: null, lang: 'en', openAtLogin: true, rawDays: 1, maxBytes: 3e9 },
  checkupSeen: true,
  loginNoticeSeen: false,
  storage: { dir: 'C:\\recordings', defaultDir: 'C:\\recordings', unavailable: 'D:\\gone', oneDrive: true },
  lang: 'en',
  ...o,
})

const fight = (id: string, state: PastFight['state'], o: Partial<PastFight> = {}): PastFight => ({
  id,
  from: NOW - 900_000,
  to: NOW - 600_000,
  cluster: '0309',
  clusterName: null,
  ourKills: 3,
  ourDeaths: 2,
  guilds: [
    { name: 'GUILD', players: 10, ours: true },
    { name: '(sem guilda)', players: 2, ours: false },
  ],
  players: [
    { name: 'Lead', guild: 'GUILD', ours: true },
    { name: 'Foe', guild: '', ours: false },
  ],
  recorder: 'Lead',
  state,
  session: state === 'new' ? null : '00000000-0000-0000-0000-000000000001',
  ...o,
})

const render = (s: AppState, patch: (ui: Ctx['ui']) => void = () => {}) => {
  const ui = initialUi()
  patch(ui)
  const c: Ctx = { s, ui }
  return shell(c, homePage(c))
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
    expect(leftovers(render(base({ account: null }))).length).toBeGreaterThan(3)
  })

  it('the one screen: signed out, signing in, offline, no server, the fights in every state, a send form', () => {
    setLang('en')
    const pages = [
      render(base({ account: null })),
      render(base({ account: null, signingIn: true })),
      render(base({ server: 'error', serverError: 'Sem conexão com o servidor.' })),
      render(base({ server: 'unconfigured', account: null })),
      render(base({ capture: { ...base().capture, character: null } })),
      render(base({ uploads: { pending: 1, uploading: true, lastUploadAt: null, error: null } }), (ui) => {
        ui.fights.fights = []
        ui.fights.scannedAt = NOW
      }),
      render(base(), (ui) => {
        ui.fights.loading = true
      }),
      render(base({ uploads: { pending: 0, uploading: false, lastUploadAt: NOW, error: null } }), (ui) => {
        ui.fights.fights = [
          fight('f1', 'new'),
          fight('f2', 'queued'),
          fight('f3', 'sent', { clusterName: 'Widemoor Shore' }),
          fight('f4', 'failed', { cluster: null }),
        ]
        ui.fights.open = 'f1'
        ui.fights.scannedAt = NOW
        ui.error = 'Luta não encontrada: procure as lutas de novo.'
      }),
      render(base({ account: null }), (ui) => {
        ui.fights.fights = [fight('f1', 'new')]
      }),
    ]
    expect(pages.flatMap(leftovers)).toEqual([])
  })

  it('the settings: folder lost or changed, every keep, raw and space option', () => {
    setLang('en')
    const pages = [
      render(base(), (ui) => {
        ui.settings.open = true
      }),
      ...[
        [0, 0, null],
        [1, 1, 1e9],
        [7, 7, 10e9],
      ].map(([keepDays, rawDays, maxBytes]) =>
        render(
          base({
            settings: {
              ...base().settings,
              keepDays: keepDays as number,
              rawDays: rawDays as number,
              maxBytes: maxBytes ?? null,
              recordingsDir: 'E:\\x',
            },
            storage: { ...base().storage, unavailable: null },
          }),
          (ui) => {
            ui.settings.open = true
            ui.storage.usage = { raw: 1.5e9, fights: 0.9e9, pending: 0.1e9, updaterCache: 136e6, days: 4 }
          },
        ),
      ),
    ]
    expect(pages.flatMap(leftovers)).toEqual([])
  })

  it('every capture status, the update banner and the required update', () => {
    setLang('en')
    const pages = [
      ...Object.keys(CAPTURE_STATUS).map((status) =>
        render(base({ capture: { ...base().capture, status: status as AppState['capture']['status'], helper: 'searching' } })),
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
      ),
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
      const page = render(s, (ui) => {
        ui.checkup.open = true
        ui.checkup.firstRun = true
        ui.checkup.probe = p
        ui.checkup.note = 'Abrimos a página do Npcap no navegador. Baixe "Npcap installer", instale com as opções padrão e volte.'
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
