// Electron entry: one window (hides to the tray: closing it keeps recording), IPC for the window,
// and the AppController doing the work.

import { accessSync, constants, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BRAND } from '@ang/brand'
import { loadGameData, MINI_FIXTURE_DIR } from '@ang/game-data/node'
import { langOfLocale } from '@ang/i18n/recorder'
import { fetchVersion } from '@ang/server'
import { SupabaseTransport } from '@ang/session/supabase'
import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeImage, safeStorage, shell, Tray } from 'electron'
import type { OpenSessionRequest, SendPastFightRequest } from '../shared/api'
import { setLang, sizeText, t } from '../shared/i18n'
import { helperCommand } from './capture'
import { installNpcap, probe } from './checkup'
import { CompLibrary, itemCatalog } from './comps'
import { AppController } from './controller'
import { createKeyListener } from './keys'
import { AppOps } from './ops'
import { ServerLink } from './server'
import { SettingsFile } from './settings'
import { type Installer, Updates } from './updates'

const here = dirname(fileURLToPath(import.meta.url))
const repoRoot = join(here, '..', '..', '..')
const resources = app.isPackaged ? process.resourcesPath : join(here, '..', 'resources')
const APP_VERSION = app.getVersion()

function gameDataDir(): string {
  const candidates = [process.env.ANG_GAME_DATA, join(resources, 'game-data'), join(repoRoot, 'packages', 'game-data', 'generated')].filter(
    (d): d is string => !!d,
  )
  return candidates.find((d) => existsSync(join(d, 'meta.json'))) ?? MINI_FIXTURE_DIR
}

/**
 * The app's server (Supabase project shared by every guild): from the environment in development,
 * from resources/server.json in the installer. The anon key is public by design; access is
 * enforced by the server's policies, never by the client.
 */
function serverConfig(): { url: string; anonKey: string } | null {
  if (process.env.ANG_SUPABASE_URL && process.env.ANG_SUPABASE_ANON_KEY) {
    return { url: process.env.ANG_SUPABASE_URL, anonKey: process.env.ANG_SUPABASE_ANON_KEY }
  }
  try {
    const file = JSON.parse(readFileSync(join(resources, 'server.json'), 'utf8'))
    return file.url && file.anonKey ? { url: file.url, anonKey: file.anonKey } : null
  } catch {
    return null
  }
}

/** Where the installers are published (latest.yml + installer), from server.json in the installer. */
function releasesUrl(): string | null {
  try {
    const file = JSON.parse(readFileSync(join(resources, 'server.json'), 'utf8'))
    return file.releases ? String(file.releases) : null
  } catch {
    return null
  }
}

/** electron-updater against the published releases (latest.yml + installer). */
async function electronInstaller(feedUrl: string): Promise<Installer | null> {
  try {
    // CommonJS module: from ESM its exports may only be on `default`.
    const mod = (await import('electron-updater')) as typeof import('electron-updater') & { default?: typeof import('electron-updater') }
    const autoUpdater = mod.autoUpdater ?? mod.default?.autoUpdater
    if (!autoUpdater) throw new Error('electron-updater sem autoUpdater')
    if (process.env.ANG_UPDATE_DEBUG) autoUpdater.logger = console
    autoUpdater.autoDownload = false
    autoUpdater.autoInstallOnAppQuit = false
    autoUpdater.setFeedURL({ provider: 'generic', url: feedUrl })
    return {
      download: async (onProgress) => {
        const listener = (p: { percent: number }) => onProgress(p.percent)
        autoUpdater.on('download-progress', listener)
        try {
          const found = await autoUpdater.checkForUpdates()
          if (!found?.isUpdateAvailable) throw new Error('nenhuma versão nova publicada')
          await autoUpdater.downloadUpdate()
        } finally {
          autoUpdater.off('download-progress', listener)
        }
      },
      quitAndInstall: () => autoUpdater.quitAndInstall(true, true),
    }
  } catch (error) {
    console.error(`Atualizador indisponível: ${(error as Error).message}`)
    return null
  }
}

function templatesDir(): string | null {
  return [join(resources, 'comps'), join(repoRoot, 'configs', 'comps')].find(existsSync) ?? null
}

/** Public site (session links). From the environment in development, from server.json in the installer. */
function siteUrl(): string {
  if (process.env.ANG_SITE_URL) return process.env.ANG_SITE_URL
  try {
    const file = JSON.parse(readFileSync(join(resources, 'server.json'), 'utf8'))
    if (file.site) return String(file.site)
  } catch {
    // no server.json (development)
  }
  return 'http://127.0.0.1:3100'
}

/** Session links open the app: albion-rage://join/<code> (the site's /s/<code> page uses it). */
const PROTOCOL = BRAND.protocol
/** Opens a web page in the browser: https only (and http on this PC, for local development). */
const openSafe = async (url: string): Promise<void> => {
  try {
    const u = new URL(url)
    if (u.protocol === 'https:' || (u.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(u.hostname)))
      await shell.openExternal(u.toString())
  } catch {
    // not a URL: ignored
  }
}
/** A folder the app can write recordings to (created if missing). */
const writableDir = (dir: string): boolean => {
  try {
    mkdirSync(dir, { recursive: true })
    accessSync(dir, constants.W_OK)
    return true
  } catch {
    return false
  }
}
const joinLinkIn = (argv: string[]) => argv.find((a) => a.startsWith(`${PROTOCOL}://`)) ?? null

// Development only: several app instances side by side (one per test player).
if (!app.isPackaged && process.env.ANG_PROFILE)
  app.setPath('userData', join(app.getPath('appData'), `${BRAND.name} ${process.env.ANG_PROFILE}`))

if (!app.requestSingleInstanceLock()) app.quit()
if (app.isPackaged) app.setAsDefaultProtocolClient(PROTOCOL)
else app.setAsDefaultProtocolClient(PROTOCOL, process.execPath, [join(here, '..')])

let window: BrowserWindow | null = null
let tray: Tray | null = null
/** The tray menu in the app's language (built again when it changes). */
let buildTray = (): void => {}
/** Whether the tray icon shows the update badge now. */
let trayShowsUpdate = false
let quitting = false

app.whenReady().then(async () => {
  // login tokens sealed by the OS keychain (DPAPI on Windows) when it is available
  const sealer = safeStorage.isEncryptionAvailable()
    ? {
        seal: (text: string) => safeStorage.encryptString(text).toString('base64'),
        open: (sealed: string) => safeStorage.decryptString(Buffer.from(sealed, 'base64')),
      }
    : null
  const settings = new SettingsFile(join(app.getPath('userData'), 'settings.json'), sealer)
  const gd = loadGameData(gameDataDir())
  const comps = new CompLibrary(templatesDir(), join(app.getPath('userData'), 'comps'))
  const server = serverConfig()
  const link = server ? new ServerLink({ ...server, store: settings.store, openExternal: (url) => openSafe(url) }) : null
  // the app's own state to the server: its start and its failures (ops.ts)
  const ops = new AppOps(() => link?.db ?? null, APP_VERSION)
  ops.started(gd.version)
  process.on('uncaughtException', (error) => ops.failed('crash', error))
  process.on('unhandledRejection', (error) => ops.failed('crash', error, { rejection: true }))
  let controller: AppController
  let installing = false
  const feed = releasesUrl()
  const installer = feed && app.isPackaged ? await electronInstaller(feed) : null
  const updates = new Updates({
    current: APP_VERSION,
    fetch: async () => (link ? fetchVersion(link.db) : null),
    installer,
    openUrl: (url) => openSafe(url),
    beforeInstall: async () => {
      installing = true
      await controller.stop()
    },
    onChange: () => {
      window?.webContents.send('state', controller.state())
      // the tray icon shows a waiting update (built only when that changes: no flicker every check)
      if (trayShowsUpdate !== (updates.info.state.kind !== 'current')) buildTray()
    },
  })
  // the player's folder (Gravações page) when it is still writable (a removed USB drive falls back)
  const defaultRecordingsDir = join(app.getPath('documents'), BRAND.name)
  const chosenDir = settings.settings.recordingsDir
  const devDir = !app.isPackaged ? process.env.ANG_RECORDINGS_DIR : undefined
  const chosenOk = !!chosenDir && writableDir(chosenDir)
  const recordingsDir = devDir || (chosenOk && chosenDir ? chosenDir : defaultRecordingsDir)
  controller = new AppController({
    gd,
    settings,
    recordingsDir,
    defaultRecordingsDir,
    unavailableDir: !devDir && chosenDir && !chosenOk ? chosenDir : null,
    helper: helperCommand(resources, repoRoot),
    appVersion: APP_VERSION,
    comps,
    siteUrl: siteUrl(),
    keys: createKeyListener(),
    link,
    transport: (l) => new SupabaseTransport({ client: l.db }),
    updates,
    ops,
    systemLang: langOfLocale(app.getLocale()),
  })
  // the main process speaks the app's language too (tray, dialogs, errors shown in the window)
  setLang(controller.lang)

  const icon = nativeImage.createFromPath(join(resources, 'icon.png'))
  // the same icon with an amber "!" badge (scripts/tray-badge.py): an update waits
  const updateIcon = nativeImage.createFromPath(join(resources, 'icon-update.png'))
  const show = () => {
    if (!window) createWindow()
    window?.show()
    window?.focus()
  }
  const createWindow = () => {
    window = new BrowserWindow({
      width: 1120,
      height: 780,
      minWidth: 860,
      minHeight: 600,
      title: BRAND.name,
      icon,
      backgroundColor: '#0e1015',
      autoHideMenuBar: true,
      // Blitz-like window: the page draws the title bar, Windows keeps its buttons on top of it.
      titleBarStyle: 'hidden',
      titleBarOverlay: { color: '#0e1015', symbolColor: '#b0b3ba', height: 52 },
      webPreferences: { preload: join(here, 'preload.cjs'), contextIsolation: true, sandbox: true },
    })
    // The window only ever shows the app's own page: no new windows, no navigating away (a link that
    // escaped would hand the preload's API to a remote page); web links open in the browser instead.
    window.webContents.setWindowOpenHandler(({ url }) => {
      void openSafe(url)
      return { action: 'deny' }
    })
    window.webContents.on('will-navigate', (e, url) => {
      if (!url.startsWith('file:')) {
        e.preventDefault()
        void openSafe(url)
      }
    })
    void window.loadFile(join(here, 'renderer', 'index.html'))
    window.on('close', (e) => {
      // Closing the window keeps recording in the tray; quit from the tray menu.
      if (!quitting) {
        e.preventDefault()
        window?.hide()
      }
    })
    window.on('closed', () => {
      window = null
    })
  }

  tray = new Tray(icon)
  // built again when the language changes and when an update shows up: the window usually stays closed
  // in the tray, so the badge next to the clock is where the player sees there is something to do
  buildTray = () => {
    const update = updates.info.state.kind !== 'current'
    trayShowsUpdate = update
    tray?.setImage(update ? updateIcon : icon)
    tray?.setToolTip(`${BRAND.name}: ${update ? t('Atualização disponível: abra o app para atualizar') : t('gravando em segundo plano')}`)
    tray?.setContextMenu(
      Menu.buildFromTemplate([
        ...(update ? [{ label: t('Atualizar o {app}', { app: BRAND.name }), click: show }, { type: 'separator' as const }] : []),
        { label: t('Abrir'), click: show },
        { label: t('Salvar gravação agora'), click: () => void controller.saveNow().catch((e) => console.error('salvar', e)) },
        { label: t('Abrir pasta das gravações'), click: () => void shell.openPath(controller.folder) },
        { type: 'separator' },
        { label: t('Sair'), click: () => app.quit() },
      ]),
    )
  }
  buildTray()
  tray.on('click', show)
  // A session link opened while the app runs arrives as a second instance.
  app.on('second-instance', (_e, argv) => {
    const join = joinLinkIn(argv)
    if (join) controller.offerJoin(join)
    show()
  })
  const startLink = joinLinkIn(process.argv)
  if (startLink) controller.offerJoin(startLink)

  ipcMain.handle('getState', () => controller.state())
  ipcMain.handle('openSession', (_e, request: OpenSessionRequest) => controller.openSession(request))
  ipcMain.handle('pastFights', () => controller.pastFights())
  ipcMain.handle('sendPastFight', (_e, request: SendPastFightRequest) => controller.sendPastFight(request))
  ipcMain.handle('joinSession', (_e, code: string, password?: string) => controller.joinSession(code, password))
  ipcMain.handle('leaveSession', () => controller.leaveSession())
  ipcMain.handle('dismissJoin', () => controller.dismissJoin())
  ipcMain.handle('setRole', (_e, character: string, role: 'caller' | 'subCaller' | 'defense', on: boolean) =>
    controller.setRole(character, role, on),
  )
  ipcMain.handle('removePlayer', (_e, userId: string) => controller.removePlayer(userId))
  ipcMain.handle('renewCode', () => controller.renewCode())
  ipcMain.handle('closeSession', () => controller.closeSession())
  ipcMain.handle('deleteSession', () => controller.deleteSession())
  ipcMain.handle('setMySignal', (_e, role: 'attack' | 'defense', slot, key) => controller.setMySignal(role, slot, key))
  ipcMain.handle('captureKey', () => controller.captureKey())
  ipcMain.handle('saveComp', (_e, comp: unknown, previous?: string) => {
    comps.save(comp, previous)
    controller.refresh()
  })
  ipcMain.handle('deleteComp', (_e, name: string) => {
    comps.delete(name)
    controller.refresh()
  })
  ipcMain.handle('importComp', async () => {
    const picked = await dialog.showOpenDialog({
      title: t('Importar comp'),
      filters: [{ name: 'Comp', extensions: ['json'] }],
      properties: ['openFile'],
    })
    const file = picked.filePaths[0]
    if (picked.canceled || !file) return null
    const comp = comps.importFile(file)
    controller.refresh()
    return comp.name
  })
  ipcMain.handle('exportComp', async (_e, name: string) => {
    const picked = await dialog.showSaveDialog({
      title: t('Exportar comp'),
      defaultPath: `${name}.json`,
      filters: [{ name: 'Comp', extensions: ['json'] }],
    })
    if (picked.canceled || !picked.filePath) return false
    comps.exportFile(name, picked.filePath)
    return true
  })
  let catalog: ReturnType<typeof itemCatalog> | null = null
  ipcMain.handle('catalog', () => (catalog ??= itemCatalog(gd)))
  ipcMain.handle('copy', (_e, text: string) => clipboard.writeText(text))
  ipcMain.handle('saveNow', () => controller.saveNow())
  ipcMain.handle('openFolder', () => shell.openPath(controller.folder))
  ipcMain.handle('openReport', () => {
    const id = controller.lastSessionId
    if (id) void shell.openExternal(`${siteUrl().replace(/\/$/, '')}/sessoes/${id}`)
  })
  ipcMain.handle('signIn', () => controller.signIn())
  ipcMain.handle('signOut', () => controller.signOut())
  ipcMain.handle('installUpdate', () => controller.installUpdate())
  ipcMain.handle('checkup', () => probe())
  ipcMain.handle('installNpcap', () =>
    installNpcap({ tmpDir: app.getPath('temp'), openPath: (file) => shell.openPath(file), openExternal: (url) => openSafe(url) }),
  )
  ipcMain.handle('setCheckupSeen', () => controller.setCheckupSeen())
  ipcMain.handle('storageUsage', () => controller.storageUsage())
  ipcMain.handle('setKeepDays', (_e, days: number) => controller.setKeepDays(days))
  // "Limpar tudo" (Gravações): a native confirmation, louder when something has not gone up yet
  ipcMain.handle('clearRecordings', async () => {
    const info = controller.clearInfo()
    const size = sizeText(info.bytes)
    const kept = t('A gravação em andamento fica. Lutas gravadas sem sessão que você não enviou também somem.')
    const options = {
      type: 'warning' as const,
      title: t('Limpar tudo'),
      message: t('Apagar todas as gravações deste PC?'),
      detail: info.pending
        ? `${t('São {size} em {days} dia(s). {pending} trecho(s) de luta ainda não subiram para o servidor (sem internet, ou a sessão ainda aberta): se apagar, essas lutas não chegam ao relatório.', { size, days: info.days, pending: info.pending })}\n\n${kept}`
        : `${t('São {size} em {days} dia(s). Tudo o que foi gravado em sessão já subiu para o servidor.', { size, days: info.days })}\n\n${kept}`,
      buttons: info.pending
        ? [t('Apagar só o que já subiu'), t('Apagar tudo, até o que não subiu'), t('Cancelar')]
        : [t('Apagar tudo'), t('Cancelar')],
      defaultId: info.pending ? 0 : 1,
      cancelId: info.pending ? 2 : 1,
      noLink: true,
    }
    const { response } = window ? await dialog.showMessageBox(window, options) : await dialog.showMessageBox(options)
    if (response === options.cancelId) return null
    return controller.clearAll(info.pending > 0 && response === 0)
  })
  ipcMain.handle('chooseRecordingsDir', async () => {
    const picked = await dialog.showOpenDialog({
      title: t('Pasta das gravações'),
      defaultPath: recordingsDir,
      properties: ['openDirectory', 'createDirectory'],
    })
    const dir = picked.filePaths[0]
    if (picked.canceled || !dir) return null
    if (!writableDir(dir)) throw new Error('O app não consegue gravar nessa pasta: escolha outra.')
    controller.setRecordingsDir(dir === defaultRecordingsDir ? null : dir)
    return dir
  })
  ipcMain.handle('resetRecordingsDir', () => controller.setRecordingsDir(null))
  ipcMain.handle('setLanguage', async (_e, lang: unknown) => {
    if (lang !== 'pt' && lang !== 'en') return
    setLang(lang)
    buildTray()
    await controller.saveSettings({ lang })
  })
  ipcMain.handle('relaunch', () => {
    app.relaunch()
    app.quit()
  })
  controller.onState((state) => window?.webContents.send('state', state))

  // Save the recording before leaving (tray "Sair", system shutdown…).
  let stopping = false
  app.on('before-quit', (e) => {
    quitting = true
    // The updater already saved everything and is quitting to run the installer.
    if (stopping || installing) return
    stopping = true
    e.preventDefault()
    void controller.stop().finally(() => app.exit(0))
  })

  createWindow()
  controller.start()

  // Development only: sign in with a local test account (the Discord login needs a person) and open a
  // session automatically, to exercise the whole flow against the local Supabase.
  const devLogin = !app.isPackaged ? process.env.ANG_DEV_LOGIN : undefined
  if (devLogin && link) {
    const [email = '', password = ''] = devLogin.split(':')
    void link.db.auth.signInWithPassword({ email, password }).then(({ error }) => error && console.error(`ANG_DEV_LOGIN: ${error.message}`))
  }
  // ANG_DEV_OPEN_SESSION=<file>: open a session as caller and write its code to <file>;
  // ANG_DEV_JOIN=<file>: wait for that file and join with the code (multi-instance tests).
  const devOpen = !app.isPackaged ? process.env.ANG_DEV_OPEN_SESSION : undefined
  const devJoin = !app.isPackaged ? process.env.ANG_DEV_JOIN : undefined
  if (devOpen || devJoin) {
    const timer = setInterval(() => {
      const s = controller.state()
      if (!s.account || !s.capture.character || s.session) return
      if (devOpen) {
        clearInterval(timer)
        const comp = s.comps[0]?.name ?? ''
        void controller
          .openSession({ comp, iAmCaller: true, dropSlot: 'W', dropKey: null, sessionPassword: '', callerPassword: '' })
          .then(() => writeFileSync(devOpen, controller.state().session?.code ?? ''))
          .catch((e) => console.error(e))
      } else if (devJoin && existsSync(devJoin) && readFileSync(devJoin, 'utf8')) {
        clearInterval(timer)
        void controller.joinSession(readFileSync(devJoin, 'utf8')).catch((e) => console.error(e))
      }
    }, 500)
  }

  // Smoke test (CI / development): print the state and quit after N ms. ANG_SMOKE_DOWNLOAD also downloads
  // the published update (without installing it) to prove the update feed works.
  const smoke = Number(process.env.ANG_SMOKE_MS ?? 0)
  if (smoke > 0 && process.env.ANG_SMOKE_DOWNLOAD && installer) {
    setTimeout(() => {
      let last = -1
      installer
        .download((p) => {
          if (Math.floor(p / 25) !== last) console.log(`ANG_DOWNLOAD ${Math.round(p)}%`)
          last = Math.floor(p / 25)
        })
        .then(() => console.log('ANG_DOWNLOAD ok'))
        .catch((e: Error) => console.log(`ANG_DOWNLOAD erro ${e.message}`))
    }, 2000)
  }
  if (smoke > 0) {
    setTimeout(() => {
      const s = controller.state()
      console.log(
        `ANG_SMOKE ${JSON.stringify({
          character: s.capture.character,
          packets: s.capture.packets,
          server: s.server,
          serverError: s.serverError,
          account: s.account,
          session: s.session
            ? { id: s.session.info.id, roles: s.session.myRoles, code: s.session.code, roster: s.session.roster?.rows.length }
            : null,
          update: s.update.state.kind,
          uploads: s.uploads,
        })}`,
      )
      app.quit()
    }, smoke)
  }
})

app.on('window-all-closed', () => {
  // keep running in the tray
})
