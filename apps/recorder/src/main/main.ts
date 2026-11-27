// Electron entry: one window (hides to the tray: closing it keeps recording), IPC for the window,
// and the AppController doing the work.

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadGameData, MINI_FIXTURE_DIR } from '@ang/game-data/node'
import { fetchVersion } from '@ang/server'
import { SupabaseTransport } from '@ang/session/supabase'
import { app, BrowserWindow, clipboard, ipcMain, Menu, nativeImage, shell, Tray } from 'electron'
import type { OpenSessionRequest } from '../shared/api'
import { helperCommand } from './capture'
import { AppController } from './controller'
import { createKeyListener } from './keys'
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

/** electron-updater against the server's public releases bucket (latest.yml + installer). */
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

function compNames(): string[] {
  const dir = [join(resources, 'comps'), join(repoRoot, 'configs', 'comps')].find(existsSync)
  if (!dir) return []
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .flatMap((f) => {
      try {
        return [String(JSON.parse(readFileSync(join(dir, f), 'utf8')).name ?? f)]
      } catch {
        return []
      }
    })
}

// Development only: several app instances side by side (one per test player).
if (!app.isPackaged && process.env.ANG_PROFILE)
  app.setPath('userData', join(app.getPath('appData'), `Albion Recorder ${process.env.ANG_PROFILE}`))

if (!app.requestSingleInstanceLock()) app.quit()

let window: BrowserWindow | null = null
let tray: Tray | null = null
let quitting = false

app.whenReady().then(async () => {
  const settings = new SettingsFile(join(app.getPath('userData'), 'settings.json'))
  const server = serverConfig()
  const link = server ? new ServerLink({ ...server, store: settings.store, openExternal: (url) => shell.openExternal(url) }) : null
  let controller: AppController
  let installing = false
  const installer = server && app.isPackaged ? await electronInstaller(`${server.url}/storage/v1/object/public/releases`) : null
  const updates = new Updates({
    current: APP_VERSION,
    fetch: async () => (link ? fetchVersion(link.db) : null),
    installer,
    openUrl: (url) => shell.openExternal(url),
    beforeInstall: async () => {
      installing = true
      await controller.stop()
    },
    onChange: () => window?.webContents.send('state', controller.state()),
  })
  controller = new AppController({
    gd: loadGameData(gameDataDir()),
    settings,
    recordingsDir: (!app.isPackaged && process.env.ANG_RECORDINGS_DIR) || join(app.getPath('documents'), 'Albion Recorder'),
    helper: helperCommand(resources, repoRoot),
    appVersion: APP_VERSION,
    comps: compNames(),
    keys: createKeyListener(),
    link,
    transport: (l) => new SupabaseTransport({ client: l.db, privateChannels: true }),
    updates,
  })

  const icon = nativeImage.createFromPath(join(resources, 'icon.png'))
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
      title: 'Albion Recorder',
      icon,
      backgroundColor: '#14161c',
      autoHideMenuBar: true,
      webPreferences: { preload: join(here, 'preload.cjs'), contextIsolation: true, sandbox: true },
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
  tray.setToolTip('Albion Recorder: gravando em segundo plano')
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Abrir', click: show },
      { label: 'Salvar gravação agora', click: () => controller.saveNow() },
      { label: 'Abrir pasta das gravações', click: () => void shell.openPath(controller.folder) },
      { type: 'separator' },
      {
        label: 'Sair',
        click: () => app.quit(),
      },
    ]),
  )
  tray.on('click', show)
  app.on('second-instance', show)

  ipcMain.handle('getState', () => controller.state())
  ipcMain.handle('saveSettings', (_e, patch) => controller.saveSettings(patch))
  ipcMain.handle('openSession', (_e, request: OpenSessionRequest) => controller.openSession(request))
  ipcMain.handle('closeSession', () => controller.closeSession())
  ipcMain.handle('accept', (_e, id: string) => controller.accept(id))
  ipcMain.handle('decline', (_e, id: string) => controller.decline(id))
  ipcMain.handle('captureKey', () => controller.captureKey())
  ipcMain.handle('copy', (_e, text: string) => clipboard.writeText(text))
  ipcMain.handle('saveNow', () => controller.saveNow())
  ipcMain.handle('openFolder', () => shell.openPath(controller.folder))
  ipcMain.handle('signIn', () => controller.signIn())
  ipcMain.handle('signOut', () => controller.signOut())
  ipcMain.handle('installUpdate', () => controller.installUpdate())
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
  if (!app.isPackaged && process.env.ANG_DEV_OPEN_SESSION) {
    const timer = setInterval(() => {
      const s = controller.state()
      if (s.session?.me.character && !s.session.joined && s.membership) {
        clearInterval(timer)
        void controller.openSession({ scope: 'guild', comp: s.settings.comp, dropSlot: 'W', dropKey: null }).catch((e) => console.error(e))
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
          membership: s.membership,
          claimError: s.claimError,
          session: s.session?.joined
            ? { id: s.session.joined.id, isCaller: s.session.isCaller, roster: s.session.roster?.rows.length }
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
