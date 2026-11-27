// Electron entry: one window (hides to the tray: closing it keeps recording), IPC for the window,
// and the AppController doing the work.

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadGameData, MINI_FIXTURE_DIR } from '@ang/game-data/node'
import { SupabaseTransport } from '@ang/session/supabase'
import { app, BrowserWindow, clipboard, ipcMain, Menu, nativeImage, shell, Tray } from 'electron'
import type { OpenSessionRequest } from '../shared/api'
import { helperCommand } from './capture'
import { AppController } from './controller'
import { createKeyListener } from './keys'
import { SettingsFile } from './settings'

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

function compNames(): string[] {
  const dir = [join(resources, 'comps'), join(repoRoot, 'configs', 'comps')].find(existsSync)
  if (!dir) return ['Kite SLICED']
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

if (!app.requestSingleInstanceLock()) app.quit()

let window: BrowserWindow | null = null
let tray: Tray | null = null
let quitting = false

app.whenReady().then(() => {
  const settings = new SettingsFile(join(app.getPath('userData'), 'settings.json'))
  const controller = new AppController({
    gd: loadGameData(gameDataDir()),
    settings,
    recordingsDir: join(app.getPath('documents'), 'Albion Recorder'),
    helper: helperCommand(resources, repoRoot),
    appVersion: APP_VERSION,
    comps: compNames(),
    keys: createKeyListener(),
    transport: () => {
      const server = serverConfig()
      return server ? new SupabaseTransport(server) : null
    },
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
  controller.onState((state) => window?.webContents.send('state', state))

  // Save the recording before leaving (tray "Sair", system shutdown…).
  let stopping = false
  app.on('before-quit', (e) => {
    quitting = true
    if (stopping) return
    stopping = true
    e.preventDefault()
    void controller.stop().finally(() => app.exit(0))
  })

  createWindow()
  controller.start()

  // Smoke test (CI / development): print the state and quit after N ms.
  const smoke = Number(process.env.ANG_SMOKE_MS ?? 0)
  if (smoke > 0) {
    setTimeout(() => {
      const s = controller.state()
      console.log(`ANG_SMOKE ${JSON.stringify({ capture: s.capture, server: s.server, comps: s.comps })}`)
      app.quit()
    }, smoke)
  }
})

app.on('window-all-closed', () => {
  // keep running in the tray
})
