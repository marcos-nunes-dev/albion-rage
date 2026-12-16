// Exposes the main process API to the window as `window.recorder` (context isolated).

import { contextBridge, ipcRenderer } from 'electron'
import type { AppState, RecorderApi } from './shared/api'

const api: RecorderApi = {
  getState: () => ipcRenderer.invoke('getState'),
  onState: (listener) => {
    const handler = (_e: unknown, state: AppState) => listener(state)
    ipcRenderer.on('state', handler)
    return () => ipcRenderer.removeListener('state', handler)
  },
  signIn: () => ipcRenderer.invoke('signIn'),
  signOut: () => ipcRenderer.invoke('signOut'),
  pastFights: () => ipcRenderer.invoke('pastFights'),
  sendPastFight: (request) => ipcRenderer.invoke('sendPastFight', request),
  openFolder: () => ipcRenderer.invoke('openFolder'),
  openReport: (sessionId) => ipcRenderer.invoke('openReport', sessionId),
  installUpdate: () => ipcRenderer.invoke('installUpdate'),
  checkup: () => ipcRenderer.invoke('checkup'),
  installNpcap: () => ipcRenderer.invoke('installNpcap'),
  setCheckupSeen: () => ipcRenderer.invoke('setCheckupSeen'),
  setLoginNoticeSeen: () => ipcRenderer.invoke('setLoginNoticeSeen'),
  storageUsage: () => ipcRenderer.invoke('storageUsage'),
  setKeepDays: (days) => ipcRenderer.invoke('setKeepDays', days),
  setRawDays: (days) => ipcRenderer.invoke('setRawDays', days),
  setMaxBytes: (bytes) => ipcRenderer.invoke('setMaxBytes', bytes),
  clearRaw: () => ipcRenderer.invoke('clearRaw'),
  clearUpdaterCache: () => ipcRenderer.invoke('clearUpdaterCache'),
  clearRecordings: () => ipcRenderer.invoke('clearRecordings'),
  chooseRecordingsDir: () => ipcRenderer.invoke('chooseRecordingsDir'),
  resetRecordingsDir: () => ipcRenderer.invoke('resetRecordingsDir'),
  relaunch: () => ipcRenderer.invoke('relaunch'),
  setLanguage: (lang) => ipcRenderer.invoke('setLanguage', lang),
  setOpenAtLogin: (on) => ipcRenderer.invoke('setOpenAtLogin', on),
  setDiscordPresence: (on) => ipcRenderer.invoke('setDiscordPresence', on),
}

contextBridge.exposeInMainWorld('recorder', api)
