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
  openSession: (request) => ipcRenderer.invoke('openSession', request),
  pastFights: () => ipcRenderer.invoke('pastFights'),
  sendPastFight: (request) => ipcRenderer.invoke('sendPastFight', request),
  joinSession: (code, password) => ipcRenderer.invoke('joinSession', code, password),
  leaveSession: () => ipcRenderer.invoke('leaveSession'),
  dismissJoin: () => ipcRenderer.invoke('dismissJoin'),
  setRole: (character, role, on) => ipcRenderer.invoke('setRole', character, role, on),
  removePlayer: (userId) => ipcRenderer.invoke('removePlayer', userId),
  renewCode: () => ipcRenderer.invoke('renewCode'),
  closeSession: () => ipcRenderer.invoke('closeSession'),
  deleteSession: () => ipcRenderer.invoke('deleteSession'),
  setMySignal: (role, slot, key) => ipcRenderer.invoke('setMySignal', role, slot, key),
  captureKey: () => ipcRenderer.invoke('captureKey'),
  saveComp: (comp, previous) => ipcRenderer.invoke('saveComp', comp, previous),
  deleteComp: (name) => ipcRenderer.invoke('deleteComp', name),
  importComp: () => ipcRenderer.invoke('importComp'),
  exportComp: (name) => ipcRenderer.invoke('exportComp', name),
  catalog: () => ipcRenderer.invoke('catalog'),
  copy: (text) => ipcRenderer.invoke('copy', text),
  saveNow: () => ipcRenderer.invoke('saveNow'),
  openFolder: () => ipcRenderer.invoke('openFolder'),
  openReport: () => ipcRenderer.invoke('openReport'),
  installUpdate: () => ipcRenderer.invoke('installUpdate'),
  checkup: () => ipcRenderer.invoke('checkup'),
  installNpcap: () => ipcRenderer.invoke('installNpcap'),
  setCheckupSeen: () => ipcRenderer.invoke('setCheckupSeen'),
  storageUsage: () => ipcRenderer.invoke('storageUsage'),
  setKeepDays: (days) => ipcRenderer.invoke('setKeepDays', days),
  clearRecordings: () => ipcRenderer.invoke('clearRecordings'),
  chooseRecordingsDir: () => ipcRenderer.invoke('chooseRecordingsDir'),
  resetRecordingsDir: () => ipcRenderer.invoke('resetRecordingsDir'),
  relaunch: () => ipcRenderer.invoke('relaunch'),
  setLanguage: (lang) => ipcRenderer.invoke('setLanguage', lang),
}

contextBridge.exposeInMainWorld('recorder', api)
