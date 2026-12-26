// Electron entry: one window (closing it keeps recording in the tray, which opens a new one), IPC for
// the window, and the AppController doing the work.

import { accessSync, constants, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BRAND } from '@ang/brand'
import { loadGameData, MINI_FIXTURE_DIR } from '@ang/game-data/node'
import { langOfLocale } from '@ang/i18n/recorder'
import { fetchVersion } from '@ang/server'
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, powerMonitor, safeStorage, shell, Tray } from 'electron'
import { validSendRequest } from '../shared/api'
import { setLang, sizeText, t } from '../shared/i18n'
import { helperCommand, npcapInstalled } from './capture'
import { installNpcap, probe } from './checkup'
import { loadAutoComp } from './comps'
import { AppController } from './controller'
import { DiscordPresence } from './discord-presence'
import { AppOps } from './ops'
import { readInWorker } from './scan-worker'
import { ServerLink } from './server'
import { inOneDrive, SettingsFile } from './settings'
import { type Installer, Updates, updaterCacheDir } from './updates'

const here = dirname(fileURLToPath(import.meta.url))
const repoRoot = join(here, '..', '..', '..')
const resources = app.isPackaged ? process.resourcesPath : join(here, '..', 'resources')
const APP_VERSION = app.getVersion()

/** The game data: the installer's; ANG_GAME_DATA and the repo's only in a development build. */
function gameDataDir(): string {
  const dev = !app.isPackaged
  const candidates = [
    dev ? process.env.ANG_GAME_DATA : undefined,
    join(resources, 'game-data'),
    dev ? join(repoRoot, 'packages', 'game-data', 'generated') : undefined,
  ].filter((d): d is string => !!d)
  return candidates.find((d) => existsSync(join(d, 'meta.json'))) ?? MINI_FIXTURE_DIR
}

/**
 * The app's server (Supabase project shared by every guild): from the environment in development only,
 * from resources/server.json in the installer (an installed app never takes its server, where the login
 * and the recordings go, from a variable someone else set on the PC). The anon key is public by design;
 * access is enforced by the server's policies, never by the client.
 */
function serverConfig(): { url: string; anonKey: string } | null {
  const url = !app.isPackaged ? process.env.ANG_SUPABASE_URL : undefined
  const anonKey = !app.isPackaged ? process.env.ANG_SUPABASE_ANON_KEY : undefined
  if (url && anonKey) return { url, anonKey }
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

/**
 * electron-updater against the published releases, loaded only when an update is installed: it was
 * imported at every start (also at login, in the tray), for a check the app does through its server.
 */
function lazyInstaller(feedUrl: string): Installer {
  let loaded: Promise<Installer | null> | null = null
  const load = async () => {
    loaded ??= electronInstaller(feedUrl)
    const installer = await loaded
    if (!installer) throw new Error('atualizador indisponível')
    return installer
  }
  let ready: Installer | null = null
  return {
    download: async (onProgress) => {
      ready = await load()
      await ready.download(onProgress)
    },
    quitAndInstall: () => ready?.quitAndInstall(),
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

/** The automatic comp's folder: the installer's resources, else the repo's configs (development). */
function compsDir(): string | null {
  return [join(resources, 'comps'), join(repoRoot, 'configs', 'comps')].find(existsSync) ?? null
}

/**
 * Public site (reports of the fights sent). From the environment in development only, from
 * server.json in the installer (the links an installed app opens never come from a variable).
 */
function siteUrl(): string {
  const dev = !app.isPackaged ? process.env.ANG_SITE_URL : undefined
  if (dev) return dev
  try {
    const file = JSON.parse(readFileSync(join(resources, 'server.json'), 'utf8'))
    if (file.site) return String(file.site)
  } catch {
    // no server.json (development)
  }
  return 'http://127.0.0.1:3100'
}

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

// Development only: several app instances side by side (one per test player).
if (!app.isPackaged && process.env.ANG_PROFILE)
  app.setPath('userData', join(app.getPath('appData'), `${BRAND.name} ${process.env.ANG_PROFILE}`))

if (!app.requestSingleInstanceLock()) app.quit()

/** Started by Windows at login (the Run entry below): straight to the tray, no window. */
const STARTUP_ARG = '--hidden'
/** Opened hidden at login, the app starts its work this much later. */
const HIDDEN_START_DELAY_MS = 45_000
const startedHidden = process.argv.includes(STARTUP_ARG)
/** The Run entry of the current user (HKCU): named after the app, the uninstaller removes it (installer.nsh). */
const loginItem = { name: BRAND.name, args: [STARTUP_ARG] }
/**
 * Keeps Windows' Run entry as the setting says. At start only when it differs (installed in another
 * folder, removed by hand): a disable in Task Manager's Startup tab stays respected. Installed app only.
 */
function applyOpenAtLogin(on: boolean, force = false): void {
  if (!app.isPackaged || process.platform !== 'win32') return
  if (!force && app.getLoginItemSettings(loginItem).openAtLogin === on) return
  app.setLoginItemSettings({ ...loginItem, openAtLogin: on })
}

let window: BrowserWindow | null = null
let tray: Tray | null = null
/** The tray menu in the app's language (built again when it changes). */
let buildTray = (): void => {}
/** Whether the tray icon shows the update badge now. */
let trayShowsUpdate = false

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
  const comp = loadAutoComp(compsDir())
  const server = serverConfig()
  const link = server ? new ServerLink({ ...server, store: settings.store, openExternal: (url) => openSafe(url) }) : null
  // the app's own state to the server: its start and its failures (ops.ts)
  const ops = new AppOps(() => link?.db ?? null, APP_VERSION)
  process.on('uncaughtException', (error) => ops.failed('crash', error))
  process.on('unhandledRejection', (error) => ops.failed('crash', error, { rejection: true }))
  let controller: AppController
  let started = false
  const startNow = () => {
    if (started) return
    started = true
    // the network waits for the start too (45 s after a login to Windows): the start row, the login
    ops.started(gd.version)
    controller.start()
  }
  let installing = false
  const feed = releasesUrl()
  const installer = feed && app.isPackaged ? lazyInstaller(feed) : null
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
  // The default folder: %LOCALAPPDATA%\Albion Rage\gravacoes for a new install (Documents is often synced
  // by OneDrive, which uploads every recording, and watched by anti-ransomware tools); a player who already
  // records in Documents\Albion Rage stays there (nothing is moved). The player's folder (Configs) when
  // it is still writable (a removed USB drive falls back).
  const legacyDir = join(app.getPath('documents'), BRAND.name)
  const defaultRecordingsDir =
    process.env.LOCALAPPDATA && !existsSync(legacyDir) ? join(process.env.LOCALAPPDATA, BRAND.name, 'gravacoes') : legacyDir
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
    helper: helperCommand(resources, repoRoot, !app.isPackaged),
    appVersion: APP_VERSION,
    comp,
    link,
    updates,
    ops,
    presence: new DiscordPresence({ enabled: settings.settings.discordPresence }),
    // the system's own language list: the app ships only pt-BR and en-US locales (electronLanguages), so
    // getLocale() would say en-US on a pt-PT Windows
    systemLang: langOfLocale(app.getPreferredSystemLanguages()[0] ?? app.getLocale()),
    updaterCacheDir: app.isPackaged && process.platform === 'win32' ? updaterCacheDir(process.env.LOCALAPPDATA, resources) : null,
    scanCacheDir: join(app.getPath('userData'), 'fights-cache'),
    // the recordings not digested yet are read in a worker thread; if it fails, they stay unread (tried
    // again on the next scan), never read on this thread
    readDigests: (files) => readInWorker(join(here, 'scan-worker.mjs'), files),
    oneDrive: (dir) => inOneDrive(dir, process.env),
  })
  applyOpenAtLogin(settings.settings.openAtLogin)
  // the main process speaks the app's language too (tray, dialogs, errors shown in the window)
  setLang(controller.lang)

  const icon = nativeImage.createFromPath(join(resources, 'icon.png'))
  // the same icon with an amber "!" badge (scripts/tray-badge.py): an update waits
  const updateIcon = nativeImage.createFromPath(join(resources, 'icon-update.png'))
  const show = () => {
    startNow()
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
    // Closing the window closes it for real (its renderer's memory and timers go); the app keeps recording
    // in the tray and the tray opens a new window. A hidden window kept its renderer alive, fed the
    // state every 5 s, for hours nobody looked at it.
    window.on('closed', () => {
      window = null
      controller.setWindowVisible(false)
    })
    // what only the window shows (game closed or unseen: a process list) is worked out while it shows
    const visible = () => controller.setWindowVisible(!!window && window.isVisible() && !window.isMinimized())
    window.on('show', visible)
    window.on('hide', visible)
    window.on('minimize', visible)
    window.on('restore', visible)
    // back on screen: the state it missed, once
    const resend = () => window?.webContents.send('state', controller.state())
    window.on('show', resend)
    window.on('restore', resend)
    window.on('session-end', () => controller.saveAll())
    controller.setWindowVisible(true)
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
  // opening the app again shows the one running
  app.on('second-instance', () => show())

  ipcMain.handle('getState', () => controller.state())
  ipcMain.handle('pastFights', () => controller.pastFights())
  ipcMain.handle('sendPastFight', (_e, request: unknown) => {
    if (!validSendRequest(request)) throw new Error('Escolha como foi o call antes de enviar.')
    return controller.sendPastFight(request)
  })
  ipcMain.handle('openFolder', () => shell.openPath(controller.folder))
  // only a session id (a uuid) from the window: never a URL of its own
  ipcMain.handle('openReport', (_e, id: unknown) => {
    if (typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id)) void openSafe(`${siteUrl().replace(/\/$/, '')}/sessoes/${id}`)
  })
  ipcMain.handle('signIn', () => controller.signIn())
  ipcMain.handle('signOut', () => controller.signOut())
  ipcMain.handle('installUpdate', () => controller.installUpdate())
  ipcMain.handle('checkup', async () => {
    const helper = controller.helperView()
    // Npcap installed since the capture gave up on it: it starts now, no restart of the app (the probe
    // says "installed, not usable" until the helper tries it)
    if (helper.npcapUnusable && npcapInstalled()) controller.retryCapture()
    return probe(helper)
  })
  ipcMain.handle('installNpcap', () => installNpcap({ openExternal: (url) => openSafe(url) }))
  ipcMain.handle('setCheckupSeen', () => controller.setCheckupSeen())
  ipcMain.handle('setLoginNoticeSeen', () => controller.setLoginNoticeSeen())
  ipcMain.handle('storageUsage', () => controller.storageUsage())
  ipcMain.handle('setKeepDays', (_e, days: number) => controller.setKeepDays(days))
  ipcMain.handle('setRawDays', (_e, days: unknown) => controller.setRawDays(days as number))
  ipcMain.handle('setMaxBytes', (_e, bytes: unknown) => controller.setMaxBytes(bytes as number | null))
  ipcMain.handle('clearRaw', () => controller.clearRaw())
  ipcMain.handle('clearUpdaterCache', () => controller.clearUpdaterCache())
  // "Limpar tudo" (Gravações): a native confirmation, louder when something has not gone up yet
  ipcMain.handle('clearRecordings', async () => {
    const info = await controller.clearInfo()
    const size = sizeText(info.bytes)
    const kept = t('A gravação em andamento fica. As lutas que você não enviou também somem.')
    const options = {
      type: 'warning' as const,
      title: t('Limpar tudo'),
      message: t('Apagar todas as gravações deste PC?'),
      detail: info.pending
        ? `${t('São {size} em {days} dia(s). {pending} trecho(s) de luta enviada ainda não subiram para o servidor (sem internet?): se apagar, essas lutas não chegam ao relatório.', { size, days: info.days, pending: info.pending })}\n\n${kept}`
        : `${t('São {size} em {days} dia(s). Tudo o que você enviou já subiu para o servidor.', { size, days: info.days })}\n\n${kept}`,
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
  ipcMain.handle('setOpenAtLogin', async (_e, on: unknown) => {
    if (typeof on !== 'boolean') return
    applyOpenAtLogin(on, true)
    await controller.saveSettings({ openAtLogin: on })
  })
  ipcMain.handle('setDiscordPresence', async (_e, on: unknown) => {
    if (typeof on !== 'boolean') return
    await controller.saveSettings({ discordPresence: on })
  })
  ipcMain.handle('relaunch', () => {
    app.relaunch()
    app.quit()
  })
  // the window gets the state only while it is on screen: minimized or hidden it renders nothing
  // (it got one every 5 s, for hours), and once when it comes back
  const onScreen = () => !!window && window.isVisible() && !window.isMinimized()
  controller.onState((state) => {
    if (onScreen()) window?.webContents.send('state', state)
  })

  // Windows ending the session (shut down, restart, log off): the window, when open, is told; and macOS
  // and Linux tell powerMonitor. In the tray Windows tells nothing: the saves when a fight ends and when
  // the game goes quiet (controller.ts) are what keep the last fight then.
  powerMonitor.on('shutdown', () => controller.saveAll())

  // Save the recording before leaving (tray "Sair", the updater; a Windows shutdown never gets here).
  let stopping = false
  app.on('before-quit', (e) => {
    // The updater already saved everything and is quitting to run the installer.
    if (stopping || installing) return
    stopping = true
    e.preventDefault()
    void controller.stop().finally(() => app.exit(0))
  })

  // opened by Windows at login: recording in the tray, the window only when the player asks; the capture,
  // the server and the update check wait a little (the PC is busy logging in, the game is not open yet),
  // unless the player opens the window first
  if (!startedHidden) createWindow()
  if (startedHidden) setTimeout(startNow, HIDDEN_START_DELAY_MS)
  else startNow()
  // on battery the app's background work slows down (controller.setOnBattery)
  controller.setOnBattery(powerMonitor.isOnBatteryPower())
  powerMonitor.on('on-battery', () => controller.setOnBattery(true))
  powerMonitor.on('on-ac', () => controller.setOnBattery(false))

  // Development only: sign in with a local test account (the Discord login needs a person), to exercise
  // sending a fight against the local Supabase.
  const devLogin = !app.isPackaged ? process.env.ANG_DEV_LOGIN : undefined
  if (devLogin && link) {
    const [email = '', password = ''] = devLogin.split(':')
    void link.db.auth.signInWithPassword({ email, password }).then(({ error }) => error && console.error(`ANG_DEV_LOGIN: ${error.message}`))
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
